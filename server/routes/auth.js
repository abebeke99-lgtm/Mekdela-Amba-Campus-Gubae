import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import { HttpError } from '../errors.js';
import {
  adminLoginSchema,
  adminPasswordUpdateSchema,
  publicStudentRegistrationSchema,
  studentAccountUpdateSchema,
  studentLoginSchema,
  studentPasswordUpdateSchema,
  unifiedLoginSchema,
  normalizePhone,
  validate,
} from '../validation.js';
import {
  clearSessionCookie,
  createSession,
  currentSessionTokenHash,
  deleteSession,
  requireRole,
} from '../sessions.js';
import {
  adminIdentity,
  routeDatabase,
  studentIdentity,
  generatedStudentUsername,
  findStudent,
  requireActiveDepartment,
  resolveLocationNames,
  transaction,
  writeAudit,
} from '../services/apiHelpers.js';
import { readSystemStatus, systemClosedError } from '../services/systemStatus.js';

const router = Router();
const requireAdmin = requireRole('admin');
const requireStudent = requireRole('student');
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many sign-in attempts. Try again later.', message: 'Too many sign-in attempts. Try again later.' },
});
const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many registration attempts. Try again later.', message: 'Too many registration attempts. Try again later.' },
});

router.post('/auth/login', authLimiter, async (request, response) => {
  const { identifier, password } = validate(unifiedLoginSchema, request.body);
  const database = routeDatabase();
  const [admins, studentsByUsername] = await Promise.all([
    database.query(
      'SELECT id, username, first_name, last_name, password_hash, is_active FROM admins WHERE lower(username) = lower($1) AND is_active = TRUE',
      [identifier],
    ),
    database.query(
      `SELECT id, username, first_name, last_name, email, password_hash, is_active
       FROM students
       WHERE lower(username) = lower($1) AND is_active = TRUE
       ORDER BY id`,
      [identifier],
    ),
  ]);
  const students = studentsByUsername.rowCount
    ? studentsByUsername
    : await database.query(
      `SELECT id, username, first_name, last_name, email, password_hash, is_active
       FROM students
       WHERE lower(first_name) = lower($1) AND is_active = TRUE
       ORDER BY id`,
      [identifier],
    );
  const candidates = [
    ...admins.rows.map((account) => ({ account, role: 'admin' })),
    ...students.rows.map((account) => ({ account, role: 'student' })),
  ];
  const matches = [];
  for (const candidate of candidates) {
    if (await bcrypt.compare(password, candidate.account.password_hash)) matches.push(candidate);
  }
  const isSystemOpen = request.systemStatus?.isOpen !== false;
  const adminMatches = matches.filter((candidate) => candidate.role === 'admin');
  if (!isSystemOpen && !adminMatches.length && matches.some((candidate) => candidate.role === 'student')) {
    throw systemClosedError(request.systemStatus);
  }
  const allowedMatches = isSystemOpen ? matches : adminMatches;
  if (!allowedMatches.length) throw new HttpError(401, 'Incorrect username or first name/password.');
  if (allowedMatches.length > 1) {
    throw new HttpError(409, 'These credentials match multiple accounts. Contact the university administrator.');
  }

  const [{ account, role }] = allowedMatches;
  await createSession(database, response, role, account.id);
  response.json({
    user: role === 'admin' ? adminIdentity(account) : studentIdentity(account),
  });
});

router.get('/auth/me', async (request, response) => {
  if (!request.auth) return response.json({ user: null });
  if (request.auth.role === 'admin') {
    const result = await routeDatabase().query(
      'SELECT id, username, first_name, last_name, is_active FROM admins WHERE id = $1',
      [request.auth.userId],
    );
    if (!result.rowCount) throw new HttpError(401, 'Your administrator session has expired.');
    return response.json({ user: adminIdentity(result.rows[0]) });
  }
  const result = await routeDatabase().query(
    'SELECT id, username, first_name, last_name, email, is_active FROM students WHERE id = $1',
    [request.auth.userId],
  );
  if (!result.rowCount) throw new HttpError(401, 'Your student session has expired.');
  return response.json({ user: studentIdentity(result.rows[0]) });
});

router.post('/auth/logout', async (request, response) => {
  const tokenHash = currentSessionTokenHash(request);
  if (pool && tokenHash) await deleteSession(pool, tokenHash);
  clearSessionCookie(response);
  response.status(204).end();
});

router.post('/auth/register', registrationLimiter, async (request, response) => {
  const input = validate(publicStudentRegistrationSchema, request.body);
  const systemStatus = await readSystemStatus(routeDatabase());
  if (!systemStatus.isOpen) throw systemClosedError(systemStatus);
  const passwordHash = await bcrypt.hash(input.password, 12);
  const studentId = randomUUID();
  const username = generatedStudentUsername(input.firstName, studentId);
  const student = await transaction(async (client) => {
    if (input.departmentId) await requireActiveDepartment(client, input.departmentId);
    const { regionId, zoneId, woredaId } = await resolveLocationNames(client, input);
    const result = await client.query(
      `INSERT INTO students
         (id, username, first_name, last_name, phone_number, gender, year_level,
          department_id, region_id, zone_id, woreda_id, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id`,
      [
        studentId,
        username,
        input.firstName,
        input.lastName,
        normalizePhone(input.phoneNumber),
        input.gender,
        input.yearLevel,
        input.departmentId,
        regionId,
        zoneId,
        woredaId,
        passwordHash,
      ],
    );
    const created = await findStudent(client, result.rows[0].id);
    await writeAudit(client, request, 'student.registered', 'student', created.id, {
      departmentId: input.departmentId,
      regionId,
      zoneId,
      woredaId,
    });
    return created;
  });
  response.status(201).json({ student });
});

router.post('/auth/admin/login', authLimiter, async (request, response) => {
  const input = validate(adminLoginSchema, request.body);
  const result = await routeDatabase().query(
    'SELECT id, username, first_name, last_name, password_hash, is_active FROM admins WHERE lower(username) = lower($1) AND is_active = TRUE',
    [input.username],
  );
  const admin = result.rows[0];
  if (!admin || !(await bcrypt.compare(input.password, admin.password_hash))) {
    throw new HttpError(401, 'Incorrect username or password.');
  }
  await createSession(routeDatabase(), response, 'admin', admin.id);
  response.json({ user: adminIdentity(admin) });
});

router.get('/auth/admin/me', requireAdmin, async (request, response) => {
  const result = await routeDatabase().query(
    'SELECT id, username, first_name, last_name, is_active FROM admins WHERE id = $1',
    [request.auth.userId],
  );
  if (!result.rowCount) throw new HttpError(401, 'Your administrator session has expired.');
  response.json({ user: adminIdentity(result.rows[0]) });
});

router.post('/auth/admin/logout', async (request, response) => {
  const tokenHash = currentSessionTokenHash(request);
  if (pool && tokenHash) await deleteSession(pool, tokenHash);
  clearSessionCookie(response);
  response.status(204).end();
});

router.put('/auth/admin/password', requireAdmin, async (request, response) => {
  const input = validate(adminPasswordUpdateSchema, request.body);
  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, 'The new password must be different from the current password.');
  }
  await transaction(async (client) => {
    const account = await client.query(
      'SELECT password_hash FROM admins WHERE id = $1 AND is_active = TRUE FOR UPDATE',
      [request.auth.userId],
    );
    if (!account.rowCount || !(await bcrypt.compare(input.currentPassword, account.rows[0].password_hash))) {
      throw new HttpError(401, 'The current password is incorrect.');
    }
    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await client.query(
      'UPDATE admins SET password_hash = $1, updated_at = now() WHERE id = $2',
      [passwordHash, request.auth.userId],
    );
    await client.query('DELETE FROM app_sessions WHERE admin_id = $1', [request.auth.userId]);
    await writeAudit(client, request, 'admin.password.changed', 'admin', request.auth.userId);
  });
  await createSession(routeDatabase(), response, 'admin', request.auth.userId);
  response.json({ message: 'Password updated. Your other sessions have been signed out.' });
});

router.post('/auth/student/login', authLimiter, async (request, response) => {
  const input = validate(studentLoginSchema, request.body);
  const database = routeDatabase();
  const systemStatus = await readSystemStatus(database);
  if (!systemStatus.isOpen) throw systemClosedError(systemStatus);
  let result = await database.query(
    `SELECT id, username, first_name, last_name, email, password_hash, is_active
     FROM students
     WHERE lower(username) = lower($1) AND is_active = TRUE
     ORDER BY id`,
    [input.firstName],
  );
  if (!result.rowCount) {
    result = await database.query(
      `SELECT id, username, first_name, last_name, email, password_hash, is_active
       FROM students
       WHERE lower(first_name) = lower($1) AND is_active = TRUE
       ORDER BY id`,
      [input.firstName],
    );
  }

  const matches = [];
  for (const candidate of result.rows) {
    if (await bcrypt.compare(input.password, candidate.password_hash)) matches.push(candidate);
  }
  if (matches.length === 0) throw new HttpError(401, 'Incorrect username or first name/password.');
  if (matches.length > 1) {
    throw new HttpError(409, 'More than one student account matches these credentials. Contact the registrar.');
  }

  const student = matches[0];
  await createSession(database, response, 'student', student.id);
  response.json({ student: studentIdentity(student) });
});

router.get('/auth/student/me', requireStudent, async (request, response) => {
  const result = await routeDatabase().query(
    'SELECT id, username, first_name, last_name, email, is_active FROM students WHERE id = $1',
    [request.auth.userId],
  );
  if (!result.rowCount) throw new HttpError(401, 'Your student session has expired.');
  response.json({ student: studentIdentity(result.rows[0]) });
});

router.post('/auth/student/logout', async (request, response) => {
  const tokenHash = currentSessionTokenHash(request);
  if (pool && tokenHash) await deleteSession(pool, tokenHash);
  clearSessionCookie(response);
  response.status(204).end();
});

router.put('/auth/student/account', requireStudent, async (request, response) => {
  const { username } = validate(studentAccountUpdateSchema, request.body);
  let student;
  try {
    student = await transaction(async (client) => {
      const current = await client.query(
        'SELECT id FROM students WHERE id = $1 FOR UPDATE',
        [request.auth.userId],
      );
      if (!current.rowCount) throw new HttpError(404, 'Student account not found.');
      const duplicate = await client.query(
        `SELECT 1
         FROM students
         WHERE lower(username) = lower($1) AND id <> $2
         UNION ALL
         SELECT 1
         FROM admins
         WHERE lower(username) = lower($1)
         LIMIT 1`,
        [username, request.auth.userId],
      );
      if (duplicate.rowCount) throw new HttpError(409, 'That username is already in use.');
      const updated = await client.query(
        `UPDATE students
         SET username = $1, updated_at = now()
         WHERE id = $2
         RETURNING id, username, first_name, last_name, email, is_active`,
        [username, request.auth.userId],
      );
      await writeAudit(client, request, 'student.username.updated', 'student', request.auth.userId);
      return studentIdentity(updated.rows[0]);
    });
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'students_username_ci_uq') {
      throw new HttpError(409, 'That username is already in use.');
    }
    throw error;
  }
  response.json({ student });
});

router.put('/auth/student/password', requireStudent, async (request, response) => {
  const input = validate(studentPasswordUpdateSchema, request.body);
  if (input.currentPassword === input.newPassword) {
    throw new HttpError(400, 'The new password must be different from the current password.');
  }
  const result = await routeDatabase().query(
    'SELECT password_hash FROM students WHERE id = $1',
    [request.auth.userId],
  );
  const student = result.rows[0];
  if (!student) throw new HttpError(404, 'Student account not found.');
  if (!(await bcrypt.compare(input.currentPassword, student.password_hash))) {
    throw new HttpError(401, 'The current password is incorrect.');
  }

  const passwordHash = await bcrypt.hash(input.newPassword, 12);
  await transaction(async (client) => {
    await client.query(
      'UPDATE students SET password_hash = $1, updated_at = now() WHERE id = $2',
      [passwordHash, request.auth.userId],
    );
    await client.query(
      'DELETE FROM app_sessions WHERE student_id = $1 AND token_hash <> $2',
      [request.auth.userId, currentSessionTokenHash(request)],
    );
    await writeAudit(client, request, 'student.password.changed', 'student', request.auth.userId);
  });
  response.json({ message: 'Password updated.' });
});

export default router;
