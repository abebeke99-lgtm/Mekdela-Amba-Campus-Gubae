import { Router } from 'express';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { currentSessionTokenHash, requireRole } from '../sessions.js';
import { HttpError } from '../errors.js';
import {
  normalizePhone,
  adminUserListQuerySchema,
  adminUserBulkSchema,
  adminProfileUpdateSchema,
  adminAccountProfileUpdateSchema,
  adminSystemStatusSchema,
  adminUserPasswordResetSchema,
  adminUserStatusSchema,
  adminUsernameUpdateSchema,
  adminUsernameChangeSchema,
  managedAdminUpdateSchema,
  managedUserCreateSchema,
  contactMessageListQuerySchema,
  contactMessageStatusSchema,
  studentCreateSchema,
  studentListQuerySchema,
  studentUpdateSchema,
  validate,
} from '../validation.js';
import {
  requireActiveDepartment,
  requireActiveYear,
  requireActiveReferences,
  normalizeStudentIdentity,
  findExistingStudent,
  studentDuplicateError,
  findStudent,
  idParam,
  routeDatabase,
  adminIdentity,
  findAdmin,
  resolveLocationNames,
  generatedStudentUsername,
  studentRecord,
  studentSchemaFeatures,
  createStudentWithDuplicateCheck,
  normalizeStudentEmail,
  transaction,
  writeAudit,
} from '../services/apiHelpers.js';
import { readSystemStatus } from '../services/systemStatus.js';
import {
  removeStoredImage,
  saveImageFile,
  singleImageUpload,
} from '../services/imageStorage.js';

const router = Router();
const requireAdmin = requireRole('admin');

async function removeImageWithLogging(imageUrl, operation) {
  try {
    await removeStoredImage(imageUrl);
  } catch (error) {
    console.error(`Unable to remove an old ${operation} image.`, {
      code: error?.code || 'IMAGE_CLEANUP_FAILED',
    });
  }
}

async function removeNewImageAfterFailure(imageUrl) {
  try {
    await removeStoredImage(imageUrl);
  } catch (error) {
    console.error('Unable to remove a newly uploaded image after its database update failed.', {
      code: error?.code || 'IMAGE_CLEANUP_FAILED',
    });
  }
}

function buildUserListCte(adminYearLevelExpression) {
  return `WITH users AS (
  SELECT s.id, s.id AS "studentId", s.first_name AS "firstName", s.middle_name AS "middleName",
         s.last_name AS "lastName",
         s.spiritual_name AS "spiritualName", s.birth_year AS "birthYear",
         s.username, s.phone_number AS "phoneNumber",
         d.name AS department, 'student'::text AS role,
         s.is_active AS "isActive", s.created_at AS "registrationDate",
         s.created_at AS "createdAt", s.updated_at AS "updatedAt",
         false AS "isProtected", s.department_id AS "departmentId", s.email,
         r.name AS region, z.name AS zone, w.name AS woreda,
         s.registration_status AS "registrationStatus",
         s.gender, s.year_level AS "yearLevel", y.year::text AS "registrationYear"
  FROM students s
  LEFT JOIN departments d ON d.id = s.department_id
  LEFT JOIN years y ON y.id = s.registration_year_id
  JOIN regions r ON r.id = s.region_id
  JOIN zones z ON z.id = s.zone_id
  JOIN woredas w ON w.id = s.woreda_id
  UNION ALL
  SELECT a.id, a.id AS "studentId", a.first_name AS "firstName",
         a.middle_name AS "middleName", a.last_name AS "lastName",
         a.spiritual_name AS "spiritualName", a.birth_year AS "birthYear",
         a.username, a.phone_number AS "phoneNumber", d.name AS department,
         'admin'::text AS role, a.is_active AS "isActive",
         a.created_at AS "registrationDate",
         a.created_at AS "createdAt", a.updated_at AS "updatedAt",
         a.id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS "isProtected",
         a.department_id AS "departmentId", a.email,
         r.name AS region, z.name AS zone, w.name AS woreda,
         NULL::text AS "registrationStatus", a.gender,
         ${adminYearLevelExpression} AS "yearLevel",
         NULL::text AS "registrationYear"
  FROM admins a
  LEFT JOIN departments d ON d.id = a.department_id
  LEFT JOIN batch_sections bs ON bs.id = a.batch_section_id
  LEFT JOIN regions r ON r.id = a.region_id
  LEFT JOIN zones z ON z.id = a.zone_id
  LEFT JOIN woredas w ON w.id = a.woreda_id
)`;
}

const userSortColumns = {
  id: 'id',
  firstName: '"firstName"',
  lastName: '"lastName"',
  username: 'username',
  phoneNumber: '"phoneNumber"',
  gender: 'gender',
  department: 'department',
  role: 'role',
  status: '"isActive"',
  registrationDate: '"registrationDate"',
};
const studentSortColumns = {
  registrationDate: 's.created_at',
  firstName: 's.first_name',
  middleName: 's.middle_name',
  lastName: 's.last_name',
  spiritualName: 's.spiritual_name',
  birthYear: 's.birth_year',
  email: 's.email',
  phoneNumber: 's.phone_number',
  gender: 's.gender',
  department: 'd.name',
  yearLevel: 's.year_level',
  region: 'r.name',
  zone: 'z.name',
  woreda: 'w.name',
  status: 's.registration_status',
};

function userRoleParam(request) {
  if (!['admin', 'student'].includes(request.params.role)) {
    throw new HttpError(400, 'The requested user role is invalid.');
  }
  return request.params.role;
}

async function isInitialAdmin(database, id) {
  const result = await database.query(
    'SELECT id FROM admins ORDER BY created_at, id LIMIT 1',
  );
  return result.rows[0]?.id === id;
}

async function lockBulkUsers(client, users) {
  const groups = {};
  for (const { id, role } of users) {
    groups[role] ||= { ids: [] };
    groups[role].ids.push(id);
  }
  for (const role of ['admin', 'student']) {
    const group = groups[role];
    if (!group) continue;
    group.ids.sort();
    const table = role === 'admin' ? 'admins' : 'students';
    const result = await client.query(
      `SELECT id FROM ${table} WHERE id = ANY($1::uuid[]) FOR UPDATE`,
      [group.ids],
    );
    if (result.rowCount !== group.ids.length) throw new HttpError(404, 'One or more user accounts could not be found.');
  }
  return groups;
}

async function updateBulkUserStatus(users, isActive, request) {
  return transaction(async (client) => {
    const groups = await lockBulkUsers(client, users);
    if (!isActive) {
      if (groups.admin?.ids.includes(request.auth.userId)) {
        throw new HttpError(409, 'You cannot deactivate your own administrator account.');
      }
      const initialAdminId = (await client.query(
        'SELECT id FROM admins ORDER BY created_at, id LIMIT 1',
      )).rows[0]?.id;
      if (initialAdminId && groups.admin?.ids.includes(initialAdminId)) {
        throw new HttpError(409, 'The initial administrator account cannot be deactivated.');
      }
    }
    for (const role of ['admin', 'student']) {
      const group = groups[role];
      if (!group) continue;
      const table = role === 'admin' ? 'admins' : 'students';
      await client.query(
        `UPDATE ${table} SET is_active = $1, updated_at = now() WHERE id = ANY($2::uuid[])`,
        [isActive, group.ids],
      );
      if (!isActive) {
        const sessionColumn = role === 'admin' ? 'admin_id' : 'student_id';
        await client.query(`DELETE FROM app_sessions WHERE ${sessionColumn} = ANY($1::uuid[])`, [group.ids]);
      }
    }
    for (const user of users) {
      await writeAudit(client, request, `user.${isActive ? 'activated' : 'deactivated'}`, user.role, user.id, { isActive });
    }
    return users.length;
  });
}

router.get('/admin/dashboard/statistics', requireAdmin, async (_request, response) => {
  const result = await routeDatabase().query(
    `SELECT count(*)::int AS "totalStudents",
            count(*) FILTER (WHERE created_at >= date_trunc('month', now()))::int AS "newStudents",
            (SELECT count(*)::int FROM departments) AS "totalDepartments",
           (SELECT count(*)::int FROM departments WHERE is_active = TRUE) AS "activeDepartments",
           (SELECT count(*)::int FROM departments WHERE is_active = FALSE) AS "inactiveDepartments",
            CASE WHEN count(*) = 0 THEN 0
                 ELSE round(100.0 * count(*) FILTER (WHERE registration_status IN ('Active', 'Registered')) / count(*), 1)
            END AS "registrationRate"
     FROM students`,
  );
  response.json({ statistics: result.rows[0] });
});

router.get('/admin/dashboard/analytics', requireAdmin, async (_request, response) => {
  const database = routeDatabase();
  const [departments, regions, recentRegistrations, registrationTrends, genderStatistics] = await Promise.all([
    database.query(
      `SELECT d.id, d.name, d.is_active AS "isActive",
              count(s.id)::int AS "studentCount"
       FROM departments d
       LEFT JOIN students s ON s.department_id = d.id
       GROUP BY d.id
       ORDER BY count(s.id) DESC, d.name`,
    ),
    database.query(
      `SELECT r.id, r.name, count(s.id)::int AS "studentCount"
       FROM regions r
       LEFT JOIN students s ON s.region_id = r.id
       GROUP BY r.id
       ORDER BY count(s.id) DESC, r.name`,
    ),
    database.query(
      `SELECT s.id, s.first_name AS "firstName", s.last_name AS "lastName",
              s.gender,
              d.name AS "departmentName", s.registration_status AS "registrationStatus",
              s.created_at AS "registeredAt"
       FROM students s
       LEFT JOIN departments d ON d.id = s.department_id
       ORDER BY s.created_at DESC, s.id
       LIMIT 8`,
    ),
    database.query(
      `WITH months AS (
         SELECT (
           date_trunc('month', CURRENT_DATE) - (month_offset * interval '1 month')
         )::date AS month
         FROM generate_series(0, 11) AS offsets(month_offset)
       ),
       registrations AS (
         SELECT date_trunc('month', created_at)::date AS month, count(*)::int AS total
         FROM students
         WHERE created_at >= date_trunc('month', CURRENT_DATE) - interval '11 months'
           AND created_at < date_trunc('month', CURRENT_DATE) + interval '1 month'
         GROUP BY date_trunc('month', created_at)::date
       )
       SELECT to_char(months.month, 'YYYY-MM') AS month,
              coalesce(registrations.total, 0)::int AS registrations
       FROM months
       LEFT JOIN registrations ON registrations.month = months.month
       ORDER BY months.month`,
    ),
    database.query(
      `SELECT gender, count(*)::int AS "studentCount"
       FROM students
       GROUP BY gender
       ORDER BY gender NULLS LAST`,
    ),
  ]);
  response.json({
    analytics: {
      departmentStatistics: departments.rows,
      regionStatistics: regions.rows,
      recentRegistrations: recentRegistrations.rows,
      registrationTrends: registrationTrends.rows,
      genderStatistics: genderStatistics.rows,
    },
  });
});

router.get('/admin/contact-messages', requireAdmin, async (request, response) => {
  const query = validate(contactMessageListQuerySchema, request.query);
  const database = routeDatabase();
  const offset = (query.page - 1) * query.pageSize;
  const conditions = [];
  const values = [];
  if (query.search) {
    values.push(`%${query.search}%`);
    const index = values.length;
    conditions.push(`(full_name ILIKE $${index} OR email ILIKE $${index} OR coalesce(mobile_phone, '') ILIKE $${index})`);
  }
  if (query.status) {
    values.push(query.status);
    conditions.push(`message_status = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [count, messages] = await Promise.all([
    database.query(`SELECT count(*)::int AS total FROM contact_messages ${where}`, values),
    database.query(
      `SELECT id, full_name AS "fullName", mobile_phone AS "mobilePhone", email, message,
              submitted_at AS "submittedAt", verification_status AS "verificationStatus",
              phone_verified AS "phoneVerified", email_verified AS "emailVerified",
              message_status AS "messageStatus"
       FROM contact_messages ${where}
       ORDER BY submitted_at DESC, id DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, query.pageSize, offset],
    ),
  ]);
  const unread = await database.query("SELECT count(*)::int AS total FROM contact_messages WHERE message_status = 'New'");
  response.json({ items: messages.rows, total: count.rows[0].total, unread: unread.rows[0].total });
});

router.patch('/admin/contact-messages/:id/status', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const status = validate(contactMessageStatusSchema, request.body);
  await routeDatabase().query(
    'UPDATE contact_messages SET message_status = $1, updated_at = now() WHERE id = $2',
    [status.messageStatus, id],
  );
  response.status(204).end();
});

router.post('/admin/contact-messages/:id/reply', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const message = String(request.body?.message || '').trim();
  if (!message || message.length > 4000) throw new HttpError(400, 'Enter a reply of 4000 characters or fewer.');
  const result = await routeDatabase().query('SELECT email FROM contact_messages WHERE id = $1', [id]);
  if (!result.rowCount) throw new HttpError(404, 'Contact message not found.');
  const env = process.env;
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD || !env.SMTP_FROM) {
    throw new HttpError(503, 'SMTP is not configured.');
  }
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT),
    secure: String(env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
  });
  await transporter.sendMail({ from: env.SMTP_FROM, to: result.rows[0].email, subject: 'Reply from Mekdela Amba Campus Gubae', text: message });
  await routeDatabase().query("UPDATE contact_messages SET message_status = 'Replied', replied_at = now(), updated_at = now() WHERE id = $1", [id]);
  response.json({ message: 'Reply sent.' });
});

router.delete('/admin/contact-messages/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const result = await routeDatabase().query('DELETE FROM contact_messages WHERE id = $1', [id]);
  if (!result.rowCount) throw new HttpError(404, 'Contact message not found.');
  response.status(204).end();
});

router.get('/admin/users/summary', requireAdmin, async (_request, response) => {
  const result = await routeDatabase().query(
    `SELECT
       (SELECT count(*)::int FROM students) + (SELECT count(*)::int FROM admins) AS "totalUsers",
       (SELECT count(*)::int FROM students) AS "totalStudents",
       (SELECT count(*)::int FROM students WHERE is_active = TRUE)
         + (SELECT count(*)::int FROM admins WHERE is_active = TRUE) AS "activeUsers",
       (SELECT count(*)::int FROM students WHERE is_active = FALSE)
         + (SELECT count(*)::int FROM admins WHERE is_active = FALSE) AS "inactiveUsers"`,
  );
  response.json({ summary: result.rows[0] });
});

router.get('/admin/profile', requireAdmin, async (request, response) => {
  const result = await routeDatabase().query(
    `SELECT id, username, first_name, middle_name, last_name, email, phone_number,
            avatar_url, is_active,
            id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles
     FROM admins WHERE id = $1`,
    [request.auth.userId],
  );
  if (!result.rowCount) throw new HttpError(404, 'Administrator account not found.');
  response.json({ profile: adminIdentity(result.rows[0]) });
});

router.put('/admin/profile', requireAdmin, async (request, response) => {
  const input = validate(adminAccountProfileUpdateSchema, request.body);
  const profile = await transaction(async (client) => {
    const result = await client.query(
      `UPDATE admins
       SET first_name = $1, middle_name = $2, last_name = $3, email = $4,
           phone_number = $5, updated_at = now()
       WHERE id = $6 AND is_active = TRUE
       RETURNING id, username, first_name, middle_name, last_name, email, phone_number,
                 avatar_url, is_active,
                 id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles`,
      [input.firstName, input.middleName, input.lastName, input.email, input.phone, request.auth.userId],
    );
    if (!result.rowCount) throw new HttpError(404, 'Administrator account not found.');
    await writeAudit(client, request, 'admin.profile.updated', 'admin', request.auth.userId);
    return adminIdentity(result.rows[0]);
  }).catch((error) => {
    if (error?.code === '23505' && error.constraint === 'admins_email_ci_uq') {
      throw new HttpError(409, 'An administrator account already uses this email address.', {
        fieldErrors: { email: 'This email address is already registered.' },
      });
    }
    if (error?.code === '23505' && error.constraint === 'admins_phone_number_uq') {
      throw new HttpError(409, 'An administrator account already uses this phone number.', {
        fieldErrors: { phone: 'This phone number is already registered.' },
      });
    }
    throw error;
  });
  response.json({ profile });
});

router.post('/admin/avatar', requireAdmin, singleImageUpload, async (request, response) => {
  if (!request.file) throw new HttpError(400, 'Choose a JPG, PNG, or WEBP image to upload.');
  const avatarUrl = await saveImageFile(request.file.buffer);
  let updated;
  try {
    updated = await transaction(async (client) => {
      const current = await client.query(
        'SELECT avatar_url FROM admins WHERE id = $1 AND is_active = TRUE FOR UPDATE',
        [request.auth.userId],
      );
      if (!current.rowCount) throw new HttpError(404, 'Administrator account not found.');
      const result = await client.query(
        `UPDATE admins SET avatar_url = $1, updated_at = now()
         WHERE id = $2
         RETURNING id, username, first_name, middle_name, last_name, email, phone_number,
                   avatar_url, is_active,
                   id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles`,
        [avatarUrl, request.auth.userId],
      );
      await writeAudit(client, request, 'admin.avatar.updated', 'admin', request.auth.userId);
      return {
        profile: adminIdentity(result.rows[0]),
        previousAvatarUrl: current.rows[0].avatar_url,
      };
    });
  } catch (error) {
    await removeNewImageAfterFailure(avatarUrl);
    throw error;
  }
  await removeImageWithLogging(updated.previousAvatarUrl, 'administrator avatar');
  response.json({ profile: updated.profile });
});

router.post('/admin/logo', requireAdmin, singleImageUpload, async (request, response) => {
  if (!request.file) throw new HttpError(400, 'Choose a JPG, PNG, or WEBP image to upload.');
  const logoUrl = await saveImageFile(request.file.buffer);
  let previousLogoUrl;
  try {
    previousLogoUrl = await transaction(async (client) => {
      const current = await client.query(
        'SELECT logo_url FROM system_settings WHERE id = 1 FOR UPDATE',
      );
      if (!current.rowCount) throw new HttpError(503, 'Site branding settings are unavailable.');
      await client.query(
        'UPDATE system_settings SET logo_url = $1, updated_at = now(), updated_by = $2 WHERE id = 1',
        [logoUrl, request.auth.userId],
      );
      await writeAudit(client, request, 'admin.logo.updated', 'system_settings', null);
      return current.rows[0].logo_url;
    });
  } catch (error) {
    await removeNewImageAfterFailure(logoUrl);
    throw error;
  }
  await removeImageWithLogging(previousLogoUrl, 'site logo');
  response.json({ logoUrl });
});

router.delete('/admin/logo', requireAdmin, async (request, response) => {
  const previousLogoUrl = await transaction(async (client) => {
    const current = await client.query(
      'SELECT logo_url FROM system_settings WHERE id = 1 FOR UPDATE',
    );
    if (!current.rowCount) throw new HttpError(503, 'Site branding settings are unavailable.');
    await client.query(
      'UPDATE system_settings SET logo_url = NULL, updated_at = now(), updated_by = $1 WHERE id = 1',
      [request.auth.userId],
    );
    await writeAudit(client, request, 'admin.logo.reset', 'system_settings', null);
    return current.rows[0].logo_url;
  });
  await removeImageWithLogging(previousLogoUrl, 'site logo');
  response.json({ logoUrl: null });
});

router.get('/admin/settings/profile', requireAdmin, async (request, response) => {
  const result = await routeDatabase().query(
    `SELECT id, username, first_name, middle_name, last_name, email, is_active,
            id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles
     FROM admins WHERE id = $1`,
    [request.auth.userId],
  );
  if (!result.rowCount) throw new HttpError(404, 'Administrator account not found.');
  response.json({ profile: adminIdentity(result.rows[0]) });
});

router.put('/admin/settings/profile', requireAdmin, async (request, response) => {
  const input = validate(adminProfileUpdateSchema, request.body);
  const profile = await transaction(async (client) => {
    const accountResult = await client.query(
      `SELECT username, password_hash
       FROM admins
       WHERE id = $1 AND is_active = TRUE
       FOR UPDATE`,
      [request.auth.userId],
    );
    if (!accountResult.rowCount) throw new HttpError(404, 'Administrator account not found.');
    const account = accountResult.rows[0];
    const username = input.username ?? account.username;
    const usernameChanged = username !== account.username;

    if (usernameChanged) {
      validate(adminUsernameUpdateSchema, { username });
      if (!input.currentPassword) {
        throw new HttpError(400, 'Enter your current password to change your username.', {
          fieldErrors: { currentPassword: 'Enter your current password.' },
        });
      }
      if (!(await bcrypt.compare(input.currentPassword, account.password_hash))) {
        throw new HttpError(401, 'The current password is incorrect.', {
          fieldErrors: { currentPassword: 'The current password is incorrect.' },
        });
      }
      const duplicate = await client.query(
        `SELECT id FROM admins WHERE lower(username) = lower($1) AND id <> $2
         UNION ALL
         SELECT id FROM students WHERE lower(username) = lower($1)
         LIMIT 1`,
        [username, request.auth.userId],
      );
      if (duplicate.rowCount) {
        throw new HttpError(409, 'That username is already in use.', {
          fieldErrors: { username: 'That username is already in use.' },
        });
      }
    }

    let result;
    try {
      result = await client.query(
        `UPDATE admins
         SET first_name = $1, username = $2, updated_at = now()
         WHERE id = $3
         RETURNING id, username, first_name, middle_name, last_name, email, is_active,
                   id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles`,
        [input.firstName, username, request.auth.userId],
      );
    } catch (error) {
      if (error?.code === '23505') {
        throw new HttpError(409, 'That username is already in use.', {
          fieldErrors: { username: 'That username is already in use.' },
        });
      }
      throw error;
    }
    if (!result.rowCount) throw new HttpError(404, 'Administrator account not found.');
    if (usernameChanged) {
      await client.query(
        'DELETE FROM app_sessions WHERE admin_id = $1 AND token_hash <> $2',
        [request.auth.userId, currentSessionTokenHash(request)],
      );
    }
    await writeAudit(client, request, usernameChanged ? 'admin.username.updated' : 'admin.profile.updated', 'admin', request.auth.userId);
    return adminIdentity(result.rows[0]);
  });
  response.json({ profile });
});

router.put('/admin/settings/username', requireAdmin, async (request, response) => {
  const input = validate(adminUsernameChangeSchema, request.body);
  const profile = await transaction(async (client) => {
    const accountResult = await client.query(
      `SELECT username, password_hash, first_name, middle_name, last_name, email, is_active
       FROM admins
       WHERE id = $1 AND is_active = TRUE
       FOR UPDATE`,
      [request.auth.userId],
    );
    if (!accountResult.rowCount) throw new HttpError(404, 'Administrator account not found.');
    const account = accountResult.rows[0];
    if (!(await bcrypt.compare(input.currentPassword, account.password_hash))) {
      throw new HttpError(401, 'The current password is incorrect.', {
        fieldErrors: { currentPassword: 'The current password is incorrect.' },
      });
    }
    if (input.username.toLowerCase() === account.username.toLowerCase()) {
      throw new HttpError(400, 'Choose a username different from your current username.', {
        fieldErrors: { username: 'Choose a username different from your current username.' },
      });
    }
    const duplicate = await client.query(
      `SELECT id FROM admins WHERE lower(username) = lower($1) AND id <> $2
       UNION ALL
       SELECT id FROM students WHERE lower(username) = lower($1)
       LIMIT 1`,
      [input.username, request.auth.userId],
    );
    if (duplicate.rowCount) {
      throw new HttpError(409, 'That username is already in use.', {
        fieldErrors: { username: 'That username is already in use.' },
      });
    }
    let updated;
    try {
      updated = await client.query(
        `UPDATE admins SET username = $1, updated_at = now()
         WHERE id = $2
         RETURNING id, username, first_name, middle_name, last_name, email, is_active,
                   id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles`,
        [input.username, request.auth.userId],
      );
    } catch (error) {
      if (error?.code === '23505') {
        throw new HttpError(409, 'That username is already in use.', {
          fieldErrors: { username: 'That username is already in use.' },
        });
      }
      throw error;
    }
    await client.query(
      'DELETE FROM app_sessions WHERE admin_id = $1 AND token_hash <> $2',
      [request.auth.userId, currentSessionTokenHash(request)],
    );
    await writeAudit(client, request, 'admin.username.updated', 'admin', request.auth.userId);
    return adminIdentity(updated.rows[0]);
  });
  response.json({ profile });
});

router.get('/admin/settings/system-status', requireAdmin, async (_request, response) => {
  const status = await readSystemStatus(routeDatabase());
  response.json({ status });
});

router.get('/admin/settings/social-links', requireAdmin, async (_request, response) => {
  const status = await readSystemStatus(routeDatabase());
  response.json({ socialLinks: status.socialLinks });
});

router.put('/admin/settings/social-links', requireAdmin, async (request, response) => {
  const socialLinks = request.body?.socialLinks || request.body;
  const allowed = ['telegram', 'youtube', 'whatsapp', 'facebook', 'linkedin'];
  const normalized = {};
  for (const platform of allowed) {
    const value = typeof socialLinks?.[platform] === 'string' ? socialLinks[platform].trim() : '';
    if (value && !/^https?:\/\//i.test(value)) throw new HttpError(400, `${platform} link must use http or https.`);
    normalized[platform] = value || null;
  }
  await routeDatabase().query(
    `UPDATE system_settings
     SET social_telegram = $1, social_youtube = $2, social_whatsapp = $3,
         social_facebook = $4, social_linkedin = $5, updated_at = now()
     WHERE id = 1`,
    [normalized.telegram, normalized.youtube, normalized.whatsapp, normalized.facebook, normalized.linkedin],
  );
  response.json({ socialLinks: Object.fromEntries(Object.entries(normalized).map(([key, value]) => [key, value || ''])) });
});

router.put('/admin/settings/system-status', requireAdmin, async (request, response) => {
  const input = validate(adminSystemStatusSchema, request.body);
  const status = await transaction(async (client) => {
    const result = await client.query(
      `UPDATE system_settings
       SET is_open = $1, closed_message = $2, updated_at = now(), updated_by = $3
       WHERE id = 1
       RETURNING is_open AS "isOpen", closed_message AS "closedMessage",
                 updated_at AS "updatedAt"`,
      [input.isOpen, input.closedMessage || null, request.auth.userId],
    );
    if (!result.rowCount) throw new HttpError(503, 'System availability settings are unavailable.');
    await writeAudit(client, request, 'system.status.updated', 'system', null, { isOpen: input.isOpen });
    return result.rows[0];
  });
  response.json({ status });
});

router.get('/admin/users', requireAdmin, async (request, response) => {
  const query = validate(adminUserListQuerySchema, request.query);
  const conditions = [];
  const values = [];
  if (query.role) {
    values.push(query.role);
    conditions.push(`role = $${values.length}`);
  }
  if (query.status) {
    values.push(query.status === 'active');
    conditions.push(`"isActive" = $${values.length}`);
  }
  if (query.departmentId) {
    values.push(query.departmentId);
    conditions.push(`"departmentId" = $${values.length}`);
  }
  if (query.gender) {
    values.push(query.gender);
    conditions.push(`gender = $${values.length}`);
  }
  if (query.year) {
    values.push(query.year);
    conditions.push(`"registrationYear" = $${values.length}`);
  }
  if (query.search) {
    values.push(`%${query.search}%`);
    const position = values.length;
    conditions.push(`(
      coalesce("firstName", '') ILIKE $${position}
      OR coalesce("middleName", '') ILIKE $${position}
      OR coalesce("lastName", '') ILIKE $${position}
      OR concat_ws(' ', coalesce("firstName", ''), coalesce("middleName", ''), coalesce("lastName", '')) ILIKE $${position}
      OR coalesce("spiritualName", '') ILIKE $${position}
      OR coalesce(username, '') ILIKE $${position}
      OR coalesce("phoneNumber", '') ILIKE $${position}
      OR coalesce(email, '') ILIKE $${position}
      OR coalesce("yearLevel", '') ILIKE $${position}
      OR CASE gender WHEN 'M' THEN 'Male' WHEN 'F' THEN 'Female' ELSE '' END ILIKE $${position}
    )`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const database = routeDatabase();
  const adminYearLevelColumn = await database.query(
    `SELECT EXISTS (
       SELECT 1
       FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = 'admins'
         AND column_name = 'year_level'
     ) AS available`,
  );
  // Before migration 020, administrator year levels are stored through their legacy batch-section link.
  const adminYearLevelExpression = adminYearLevelColumn.rows[0].available
    ? 'COALESCE(a.year_level, bs.name)'
    : 'bs.name';
  const userListCte = buildUserListCte(adminYearLevelExpression);
  const count = await database.query(`${userListCte} SELECT count(*)::int AS total FROM users ${where}`, values);
  const offset = (query.page - 1) * query.pageSize;
  const pageValues = [...values, query.pageSize, offset];
  const result = await database.query(
    `${userListCte}
     SELECT * FROM users
     ${where}
     ORDER BY ${userSortColumns[query.sortBy]} ${query.sortOrder.toUpperCase()} NULLS LAST,
              role ASC, id ASC
     LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  );
  response.json({ items: result.rows, total: count.rows[0].total });
});

router.post('/admin/users/bulk/activate', requireAdmin, async (request, response) => {
  const { users } = validate(adminUserBulkSchema, request.body);
  const count = await updateBulkUserStatus(users, true, request);
  response.json({ count });
});

router.post('/admin/users/bulk/deactivate', requireAdmin, async (request, response) => {
  const { users } = validate(adminUserBulkSchema, request.body);
  const count = await updateBulkUserStatus(users, false, request);
  response.json({ count });
});

router.post('/admin/users/bulk/delete', requireAdmin, async (request, response) => {
  const { users } = validate(adminUserBulkSchema, request.body);
  const count = await transaction(async (client) => {
    const groups = await lockBulkUsers(client, users);
    if (groups.admin?.ids.includes(request.auth.userId)) {
      throw new HttpError(409, 'You cannot delete your own administrator account.');
    }
    const initialAdminId = (await client.query(
      'SELECT id FROM admins ORDER BY created_at, id LIMIT 1',
    )).rows[0]?.id;
    if (initialAdminId && groups.admin?.ids.includes(initialAdminId)) {
      throw new HttpError(409, 'The initial administrator account cannot be deleted.');
    }
    for (const user of users) {
      await writeAudit(client, request, 'user.deleted', user.role, user.id);
    }
    for (const role of ['admin', 'student']) {
      const group = groups[role];
      if (!group) continue;
      const table = role === 'admin' ? 'admins' : 'students';
      await client.query(`DELETE FROM ${table} WHERE id = ANY($1::uuid[])`, [group.ids]);
    }
    return users.length;
  });
  response.json({ count });
});

router.post('/admin/users', requireAdmin, async (request, response) => {
  const input = validate(managedUserCreateSchema, request.body);
  if (input.role === 'admin' && !await isInitialAdmin(routeDatabase(), request.auth.userId)) {
    throw new HttpError(403, 'Only the initial administrator can create administrator accounts.');
  }
  const studentIdentity = input.role === 'student' ? normalizeStudentIdentity(input) : null;
  const [existingStudent, passwordHash] = studentIdentity
    ? await Promise.all([
      findExistingStudent(routeDatabase(), studentIdentity),
      bcrypt.hash(input.password, 12),
    ])
    : [null, null];
  if (existingStudent) throw studentDuplicateError(existingStudent);
  const createUser = async (identity = null, preparedPasswordHash = null) => {
    const passwordHash = preparedPasswordHash || await bcrypt.hash(input.password, 12);
    const id = randomUUID();
    const username = input.role === 'student'
      ? generatedStudentUsername(input.firstName, id)
      : `${input.firstName.slice(0, 7)}-${id.replaceAll('-', '').slice(0, 12)}`;
    return transaction(async (client) => {
      if (input.role === 'admin' && !await isInitialAdmin(client, request.auth.userId)) {
        throw new HttpError(403, 'Only the initial administrator can create administrator accounts.');
      }
      let references = null;
      if (input.role === 'student') {
        references = await requireActiveReferences(client, input.departmentId, input.registrationYearId);
      } else {
        await requireActiveDepartment(client, input.departmentId);
      }
      const locations = await resolveLocationNames(client, input);
      let created;
      if (input.role === 'admin') {
        const result = await client.query(
          `INSERT INTO admins
             (id, username, password_hash, is_active, first_name, middle_name, last_name,
              spiritual_name, birth_year, email, phone_number, gender, year_level, department_id,
              region_id, zone_id, woreda_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
           RETURNING id, created_at, updated_at`,
          [
            id, username, passwordHash, input.isActive ?? true, input.firstName, input.middleName,
            input.lastName, input.spiritualName, input.birthYear, input.email ?? null, normalizePhone(input.phoneNumber),
            input.gender, input.yearLevel, input.departmentId, locations.regionId,
            locations.zoneId, locations.woredaId,
          ],
        );
        created = await findAdmin(client, result.rows[0].id);
      } else {
        const result = await client.query(
          `INSERT INTO students
             (id, username, password_hash, is_active, first_name, middle_name, last_name,
              spiritual_name, birth_year, email, phone_number, gender, year_level, registration_year_id,
              department_id, region_id, zone_id, woreda_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
           RETURNING id, created_at, updated_at`,
          [
            id, username, passwordHash, input.isActive ?? true, input.firstName, input.middleName,
            input.lastName, input.spiritualName, input.birthYear, identity.email, identity.phoneNumber, input.gender,
            input.yearLevel, input.registrationYearId, input.departmentId, locations.regionId,
            locations.zoneId, locations.woredaId,
          ],
        );
        const row = result.rows[0];
        created = studentRecord({
          id: row.id,
          student_id: row.id,
          username,
          first_name: input.firstName,
          middle_name: input.middleName,
          last_name: input.lastName,
          spiritual_name: input.spiritualName,
          birth_year: input.birthYear,
          phone_number: identity.phoneNumber,
          email: identity.email,
          is_active: input.isActive ?? true,
          gender: input.gender,
          year_level: input.yearLevel,
          registration_year_id: input.registrationYearId,
          registration_year: references.year,
          department_id: input.departmentId,
          department_name: references.department_name,
          region_id: locations.regionId,
          region_name: input.regionName,
          zone_id: locations.zoneId,
          zone_name: input.zoneName,
          woreda_id: locations.woredaId,
          woreda_name: input.woredaName,
          registration_status: 'Pending',
          created_at: row.created_at,
          updated_at: row.updated_at,
        });
      }
      await writeAudit(client, request, 'user.created', input.role, id, {
        departmentId: input.departmentId,
      });
      return created;
    });
  };
  const user = input.role === 'student'
    ? await createStudentWithDuplicateCheck(routeDatabase(), input, createUser, {
      identity: studentIdentity,
      existing: existingStudent,
      passwordHash,
    })
    : await createUser();
  response.status(201).json({ user: { ...user, role: input.role } });
});

router.get('/admin/users/:role/:id', requireAdmin, async (request, response) => {
  const role = userRoleParam(request);
  const id = idParam(request);
  if (role === 'student') {
    const student = await findStudent(routeDatabase(), id);
    if (!student) throw new HttpError(404, 'Student record not found.');
    return response.json({ user: { ...student, role } });
  }
  const admin = await findAdmin(routeDatabase(), id);
  if (!admin) throw new HttpError(404, 'Administrator account not found.');
  const protectedAccount = await isInitialAdmin(routeDatabase(), id);
  return response.json({
    user: {
      ...admin,
      role,
      isProtected: protectedAccount,
    },
  });
});

router.put('/admin/users/admin/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const input = validate(managedAdminUpdateSchema, request.body);
  const user = await transaction(async (client) => {
    const existing = await client.query('SELECT id FROM admins WHERE id = $1 FOR UPDATE', [id]);
    if (!existing.rowCount) throw new HttpError(404, 'Administrator account not found.');
    await requireActiveDepartment(client, input.departmentId);
    const locations = await resolveLocationNames(client, input);
    await client.query(
      `UPDATE admins
       SET first_name = $1, middle_name = $2, last_name = $3,
           spiritual_name = $4, birth_year = $5, email = $6, phone_number = $7,
           gender = $8, department_id = $9, year_level = $10,
           region_id = $11, zone_id = $12, woreda_id = $13,
           updated_at = now()
       WHERE id = $14`,
      [
        input.firstName, input.middleName, input.lastName,
        input.spiritualName ?? null, input.birthYear ?? null,
        normalizeStudentEmail(input.email),
        normalizePhone(input.phoneNumber), input.gender, input.departmentId, input.yearLevel,
        locations.regionId, locations.zoneId, locations.woredaId, id,
      ],
    );
    await writeAudit(client, request, 'admin.profile.updated', 'admin', id);
    return findAdmin(client, id);
  });
  response.json({ user: { ...user, role: 'admin' } });
});

router.patch('/admin/users/:role/:id/status', requireAdmin, async (request, response) => {
  const role = userRoleParam(request);
  const id = idParam(request);
  const { isActive } = validate(adminUserStatusSchema, request.body);
  const user = await transaction(async (client) => {
    const table = role === 'admin' ? 'admins' : 'students';
    const existing = await client.query(
      `SELECT id FROM ${table} WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!existing.rowCount) throw new HttpError(404, 'User account not found.');
    if (role === 'admin' && !isActive && id === request.auth.userId) {
      throw new HttpError(409, 'You cannot deactivate your own administrator account.');
    }
    if (role === 'admin' && !isActive && await isInitialAdmin(client, id)) {
      throw new HttpError(409, 'The initial administrator account cannot be deactivated.');
    }
    const result = await client.query(
      `UPDATE ${table} SET is_active = $1, updated_at = now()
       WHERE id = $2 RETURNING id, is_active`,
      [isActive, id],
    );
    if (!isActive) {
      await client.query(
        `DELETE FROM app_sessions WHERE ${role === 'admin' ? 'admin_id' : 'student_id'} = $1`,
        [id],
      );
    }
    await writeAudit(client, request, `user.${isActive ? 'activated' : 'deactivated'}`, role, id, { isActive });
    return result.rows[0];
  });
  response.json({ user: { id: user.id, role, isActive: user.is_active } });
});

router.post('/admin/users/:role/:id/password-reset', requireAdmin, async (request, response) => {
  const role = userRoleParam(request);
  const id = idParam(request);
  const { password } = validate(adminUserPasswordResetSchema, request.body);
  const passwordHash = await bcrypt.hash(password, 12);
  await transaction(async (client) => {
    const table = role === 'admin' ? 'admins' : 'students';
    const existing = await client.query(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    if (!existing.rowCount) throw new HttpError(404, 'User account not found.');
    await client.query(
      `UPDATE ${table} SET password_hash = $1, updated_at = now() WHERE id = $2`,
      [passwordHash, id],
    );
    await client.query(
      `DELETE FROM app_sessions WHERE ${role === 'admin' ? 'admin_id' : 'student_id'} = $1`,
      [id],
    );
    await writeAudit(client, request, 'user.password.reset', role, id);
  });
  response.json({ message: 'Password reset. The user must sign in again with the new temporary password.' });
});

router.delete('/admin/users/:role/:id', requireAdmin, async (request, response) => {
  const role = userRoleParam(request);
  const id = idParam(request);
  await transaction(async (client) => {
    const table = role === 'admin' ? 'admins' : 'students';
    const existing = await client.query(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    if (!existing.rowCount) throw new HttpError(404, 'User account not found.');
    if (role === 'admin' && id === request.auth.userId) {
      throw new HttpError(409, 'You cannot delete your own administrator account.');
    }
    if (role === 'admin' && await isInitialAdmin(client, id)) {
      throw new HttpError(409, 'The initial administrator account cannot be deleted.');
    }
    await writeAudit(client, request, 'user.deleted', role, id);
    await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  });
  response.status(204).end();
});

router.get('/admin/students', requireAdmin, async (request, response) => {
  const query = validate(studentListQuerySchema, request.query);
  const database = routeDatabase();
  const features = await studentSchemaFeatures(database);
  const middleNameColumn = features.has_middle_name ? 's.middle_name' : 'NULL::text';
  const emailColumn = features.has_email ? 's.email' : 'NULL::text';
  const conditions = [];
  const values = [];
  if (query.departmentId) {
    values.push(query.departmentId);
    conditions.push(`s.department_id = $${values.length}`);
  }
  if (query.yearLevel) {
    values.push(query.yearLevel);
    conditions.push(`s.year_level = $${values.length}`);
  }
  if (query.year) {
    values.push(query.year);
    conditions.push(`y.year = $${values.length}`);
  }
  if (query.gender) {
    values.push(query.gender);
    conditions.push(`s.gender = $${values.length}`);
  }
  if (query.search) {
    values.push(`%${query.search}%`);
    conditions.push(`(
      s.first_name ILIKE $${values.length}
      OR coalesce(${middleNameColumn}, '') ILIKE $${values.length}
      OR s.last_name ILIKE $${values.length}
      OR coalesce(s.spiritual_name, '') ILIKE $${values.length}
      OR coalesce(${emailColumn}, '') ILIKE $${values.length}
      OR s.phone_number ILIKE $${values.length}
      OR s.year_level ILIKE $${values.length}
      OR CASE s.gender WHEN 'M' THEN 'Male' WHEN 'F' THEN 'Female' ELSE '' END ILIKE $${values.length}
    )`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const count = await database.query(
    `SELECT count(*)::int AS total
     FROM students s
     LEFT JOIN years y ON y.id = s.registration_year_id
     ${where}`,
    values,
  );
  const offset = (query.page - 1) * query.pageSize;
  const pageValues = [...values, query.pageSize, offset];
  const result = await database.query(
    `SELECT s.id, s.id AS student_id, s.username, s.is_active, s.first_name,
            ${middleNameColumn} AS middle_name, s.last_name,
            s.spiritual_name, s.birth_year,
            s.phone_number, ${emailColumn} AS email, s.gender, s.year_level,
            s.registration_year_id, y.year AS registration_year,
            s.department_id, d.name AS department_name,
            s.region_id, r.name AS region_name,
            s.zone_id, z.name AS zone_name,
            s.woreda_id, w.name AS woreda_name,
            s.registration_status, s.created_at, s.updated_at
     FROM students s
     LEFT JOIN departments d ON d.id = s.department_id
     LEFT JOIN years y ON y.id = s.registration_year_id
     JOIN regions r ON r.id = s.region_id
     JOIN zones z ON z.id = s.zone_id
     JOIN woredas w ON w.id = s.woreda_id
     ${where}
     ORDER BY ${studentSortColumns[query.sortBy]} ${query.sortOrder.toUpperCase()} NULLS LAST, s.id ASC
     LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  );
  response.json({ items: result.rows.map(studentRecord), total: count.rows[0].total });
});

router.get('/admin/students/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const student = await findStudent(routeDatabase(), id);
  if (!student) throw new HttpError(404, 'Student record not found.');
  response.json({ student: { ...student, role: 'student' } });
});

router.post('/admin/students', requireAdmin, async (request, response) => {
  const input = validate(studentCreateSchema, request.body);
  const student = await createStudentWithDuplicateCheck(routeDatabase(), input, async (identity) => {
    const passwordHash = await bcrypt.hash(input.password, 12);
    const studentId = randomUUID();
    const username = generatedStudentUsername(input.firstName, studentId);
    return transaction(async (client) => {
      await requireActiveDepartment(client, input.departmentId);
      await requireActiveYear(client, input.registrationYearId);
      const locations = 'regionName' in input
        ? await resolveLocationNames(client, input)
        : { regionId: input.regionId, zoneId: input.zoneId, woredaId: input.woredaId };
      const result = await client.query(
        `INSERT INTO students
           (id, username, first_name, middle_name, last_name, email, phone_number,
            gender, year_level, registration_year_id, department_id, region_id, zone_id, woreda_id, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING id`,
        [
          studentId,
          username,
          input.firstName,
          input.middleName,
          input.lastName,
          identity.email,
          identity.phoneNumber,
          input.gender,
          input.yearLevel,
          input.registrationYearId,
          input.departmentId,
          locations.regionId,
          locations.zoneId,
          locations.woredaId,
          passwordHash,
        ],
      );
      const created = await findStudent(client, result.rows[0].id);
      await writeAudit(client, request, 'student.registered', 'student', created.id, {
        departmentId: input.departmentId,
        regionId: locations.regionId,
        zoneId: locations.zoneId,
        woredaId: locations.woredaId,
      });
      return created;
    });
  });
  response.status(201).json({ student });
});

router.put('/admin/students/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const input = validate(studentUpdateSchema, request.body);
  const updated = await transaction(async (client) => {
    const existing = await client.query(
      'SELECT department_id, registration_year_id FROM students WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!existing.rowCount) throw new HttpError(404, 'Student record not found.');
    if (!input.departmentId) {
      throw new HttpError(400, 'Choose a department for this student.', {
        fieldErrors: { departmentId: 'Select a department.' },
      });
    }
    const currentStudent = existing.rows[0];
    const departmentChanged = String(currentStudent.department_id || '').toLowerCase()
      !== input.departmentId.toLowerCase();
    if (departmentChanged) await requireActiveDepartment(client, input.departmentId);
    if (input.registrationYearId
      && input.registrationYearId !== currentStudent.registration_year_id) {
      await requireActiveYear(client, input.registrationYearId);
    }
    const locations = 'regionName' in input
      ? await resolveLocationNames(client, input)
      : { regionId: input.regionId, zoneId: input.zoneId, woredaId: input.woredaId };
    await client.query(
      `UPDATE students
       SET first_name = $1,
           middle_name = CASE WHEN $2::boolean THEN $3::text ELSE middle_name END,
           last_name = $4,
           spiritual_name = CASE WHEN $5::boolean THEN $6::text ELSE spiritual_name END,
           birth_year = CASE WHEN $7::boolean THEN $8::integer ELSE birth_year END,
           email = CASE WHEN $9::boolean THEN $10::text ELSE email END,
           phone_number = $11,
           gender = $12,
           year_level = $13,
           registration_year_id = CASE WHEN $14::boolean THEN $15::uuid ELSE registration_year_id END,
           department_id = $16,
           region_id = $17,
           zone_id = $18,
           woreda_id = $19,
           registration_status = $20,
           updated_at = now()
       WHERE id = $21 RETURNING id`,
      [
        input.firstName,
        input.middleName !== undefined,
        input.middleName ?? null,
        input.lastName,
        input.spiritualName !== undefined,
        input.spiritualName ?? null,
        input.birthYear !== undefined,
        input.birthYear ?? null,
        input.email !== undefined,
        input.email ?? null,
        normalizePhone(input.phoneNumber),
        input.gender,
        input.yearLevel,
        input.registrationYearId !== undefined,
        input.registrationYearId ?? null,
        input.departmentId,
        locations.regionId,
        locations.zoneId,
        locations.woredaId,
        input.registrationStatus,
        id,
      ],
    );
    const student = await findStudent(client, id);
    await writeAudit(client, request, 'student.updated', 'student', id, {
      registrationStatus: input.registrationStatus,
      yearLevel: input.yearLevel,
    });
    return student;
  });
  response.json({ student: updated });
});

router.delete('/admin/students/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  await transaction(async (client) => {
    const result = await client.query('SELECT id FROM students WHERE id = $1', [id]);
    if (!result.rowCount) throw new HttpError(404, 'Student record not found.');
    await writeAudit(client, request, 'student.deleted', 'student', id);
    await client.query('DELETE FROM students WHERE id = $1', [id]);
  });
  response.status(204).end();
});

export default router;
