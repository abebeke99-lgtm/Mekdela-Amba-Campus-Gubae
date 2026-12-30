import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import { HttpError } from '../errors.js';
import {
  adminPasswordUpdateSchema,
  publicStudentRegistrationSchema,
  unifiedLoginSchema,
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
  normalizeStudentIdentity,
  findExistingStudent,
  studentDuplicateError,
  requireActiveReferences,
  findStudent,
  createStudentWithDuplicateCheck,
  resolveLocationNames,
  studentRecord,
  transaction,
  writeAudit,
} from '../services/apiHelpers.js';
import { readSystemStatus, systemClosedError } from '../services/systemStatus.js';
import { authenticateStudentByFirstName } from '../services/studentAuthentication.js';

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

function validateLoginCredentials(credentials) {
  const result = unifiedLoginSchema.safeParse(credentials);
  if (result.success) return result.data;

  const errors = Object.fromEntries(
    Object.entries(result.error.flatten().fieldErrors)
      .filter(([, messages]) => messages?.length)
      .map(([field, messages]) => [field, messages[0]]),
  );
  if (!Object.keys(errors).length) {
    errors.request = 'Send identifier and password as a JSON object.';
  }
  throw new HttpError(400, 'Please correct the submitted information.', { errors });
}

async function authenticateLogin(request, response) {
  const { identifier, password } = validateLoginCredentials(request.body);
  const database = routeDatabase();
  const result = await database.query(
    `SELECT id, username, first_name, middle_name, last_name, email, password_hash, is_active,
            id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles
     FROM admins WHERE lower(btrim(username)) = lower($1) AND is_active = TRUE`,
    [identifier],
  );
  const admin = result.rows[0];
  if (admin && await bcrypt.compare(password, admin.password_hash)) {
    await createSession(database, response, 'admin', admin.id);
    return response.json({
      user: adminIdentity(admin),
      redirectTo: '/admin/dashboard',
    });
  }

  if (request.systemStatus && !request.systemStatus.isOpen) {
    throw systemClosedError(request.systemStatus);
  }

  const studentMatch = await authenticateStudentByFirstName(database, identifier, password);
  if (studentMatch.ambiguous) {
    throw new HttpError(
      409,
      'This first name and password match more than one student. Use a different first name or password.',
    );
  }
  const student = studentMatch.student;
  if (!student) {
    throw new HttpError(401, 'Invalid username/first name or password');
  }
  const profile = await findStudent(database, student.id);
  if (!profile) {
    throw new HttpError(401, 'Invalid username/first name or password');
  }

  await createSession(database, response, 'student', student.id);
  return response.json({
    user: studentIdentity(profile),
    redirectTo: '/student/dashboard',
  });
}

router.post('/auth/login', authLimiter, authenticateLogin);

router.get('/auth/me', async (request, response) => {
  if (!request.auth) throw new HttpError(401, 'Sign in is required.');
  if (request.auth.role === 'admin') {
    const result = await routeDatabase().query(
      `SELECT id, username, first_name, middle_name, last_name, email, is_active,
              id = (SELECT id FROM admins ORDER BY created_at, id LIMIT 1) AS can_manage_roles
       FROM admins WHERE id = $1`,
      [request.auth.userId],
    );
    if (!result.rowCount) throw new HttpError(401, 'Your administrator session has expired.');
    return response.json({ user: adminIdentity(result.rows[0]) });
  }
  const result = await routeDatabase().query(
    'SELECT id, username, first_name, middle_name, last_name, email, is_active FROM students WHERE id = $1',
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
  const database = routeDatabase();
  const identity = normalizeStudentIdentity(input);
  const [systemStatus, existingStudent, passwordHash] = await Promise.all([
    readSystemStatus(database),
    findExistingStudent(database, identity),
    bcrypt.hash(input.password, 12),
  ]);
  if (!systemStatus.isOpen) throw systemClosedError(systemStatus);
  if (existingStudent) throw studentDuplicateError(existingStudent);
  const student = await createStudentWithDuplicateCheck(database, input, async (_identity, preparedPasswordHash) => {
    const studentId = randomUUID();
    const username = generatedStudentUsername(input.firstName, studentId);
    return transaction(async (client) => {
      const references = await requireActiveReferences(client, input.departmentId, input.registrationYearId);
      const { regionId, zoneId, woredaId } = await resolveLocationNames(client, input);
      const result = await client.query(
        `INSERT INTO students
           (id, username, first_name, middle_name, last_name, spiritual_name, birth_year, email, phone_number,
            gender, year_level, registration_year_id, department_id, region_id, zone_id, woreda_id, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         RETURNING id, created_at, updated_at`,
        [
          studentId,
          username,
          input.firstName,
          input.middleName,
          input.lastName,
          input.spiritualName,
          input.birthYear,
          identity.email,
          identity.phoneNumber,
          input.gender,
          input.yearLevel,
          input.registrationYearId,
          input.departmentId,
          regionId,
          zoneId,
          woredaId,
          preparedPasswordHash,
        ],
      );
      const row = result.rows[0];
      const created = studentRecord({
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
        is_active: true,
        gender: input.gender,
        year_level: input.yearLevel,
        registration_year_id: input.registrationYearId,
        registration_year: references.year,
        department_id: input.departmentId,
        department_name: references.department_name,
        region_id: regionId,
        region_name: input.regionName,
        zone_id: zoneId,
        zone_name: input.zoneName,
        woreda_id: woredaId,
        woreda_name: input.woredaName,
        registration_status: 'Pending',
        created_at: row.created_at,
        updated_at: row.updated_at,
      });
      await writeAudit(client, request, 'student.registered', 'student', created.id, {
        departmentId: input.departmentId,
        regionId,
        zoneId,
        woredaId,
      });
      return created;
    });
  }, { identity, existing: existingStudent, passwordHash });
  response.status(201).json({ student });
});

router.put(['/auth/admin/password', '/admin/password'], requireAdmin, async (request, response) => {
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

function denyStudentEndpoint(_request, _response, next) {
  next(new HttpError(403, 'Students may only access their own information.'));
}

router.all('/auth/student/me', requireStudent, denyStudentEndpoint);
router.all('/auth/student/logout', requireStudent, denyStudentEndpoint);
router.all('/auth/student/account', requireStudent, denyStudentEndpoint);
router.all('/auth/student/password', requireStudent, denyStudentEndpoint);

export default router;
