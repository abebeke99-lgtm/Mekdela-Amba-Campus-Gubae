import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createSession, requireRole } from '../sessions.js';
import { HttpError } from '../errors.js';
import { normalizePhone, studentSelfUpdateSchema, validate, studentNameUpdateSchema, studentPasswordUpdateSchema } from '../validation.js';
import bcrypt from 'bcryptjs';
import {
  findStudent,
  requireActiveDepartment,
  resolveLocationNames,
  routeDatabase,
  transaction,
  writeAudit,
} from '../services/apiHelpers.js';

const router = Router();
const requireStudent = requireRole('student');
const studentPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    error: 'Too many password attempts. Try again later.',
    message: 'Too many password attempts. Try again later.',
  },
});

function denyStudentRecordAccess(_request, _response, next) {
  next(new HttpError(403, 'Students may only access their own information.'));
}

router.get('/students/me', requireStudent, async (request, response) => {
  const student = await findStudent(routeDatabase(), request.auth.userId);
  if (!student) throw new HttpError(404, 'Student information not found.');
  response.json({ student });
});

async function updateOwnStudent(request, response) {
  const input = validate(studentSelfUpdateSchema, request.body);
  const studentId = request.auth.userId;
  let student;
  try {
    student = await transaction(async (client) => {
      const current = await findStudent(client, studentId);
      if (!current) throw new HttpError(404, 'Student information not found.');
      if (String(current.departmentId).toLowerCase() !== input.departmentId.toLowerCase()) {
        await requireActiveDepartment(client, input.departmentId);
      }

      const phoneNumber = normalizePhone(input.mobileNumber);
      const duplicate = await client.query(
        `SELECT CASE WHEN phone_number = $1 THEN 'mobileNumber' ELSE 'email' END AS field
         FROM students
         WHERE id <> $3
           AND (phone_number = $1
             OR ($2::text IS NOT NULL AND lower(btrim(email)) = lower($2)))
         LIMIT 1`,
        [phoneNumber, input.email ?? null, studentId],
      );
      if (duplicate.rowCount) {
        const field = duplicate.rows[0].field;
        const message = field === 'email'
          ? 'A student with this email address is already registered.'
          : 'A student with this mobile number is already registered.';
        throw new HttpError(409, 'Student contact information is already in use.', {
          fieldErrors: { [field]: message },
        });
      }

      const locations = await resolveLocationNames(client, {
        regionName: input.region ?? current.regionName,
        zoneName: input.zone ?? current.zoneName,
        woredaName: input.woreda ?? current.woredaName,
      });
      await client.query(
        `UPDATE students
         SET first_name = $1,
             middle_name = CASE WHEN $2::boolean THEN $3::text ELSE middle_name END,
             last_name = $4,
             email = CASE WHEN $5::boolean THEN $6::text ELSE email END,
             phone_number = $7,
             gender = CASE WHEN $8::boolean THEN $9::text ELSE gender END,
             department_id = $10,
             year_level = $11,
             region_id = $12,
             zone_id = $13,
             woreda_id = $14,
             updated_at = now()
         WHERE id = $15`,
        [
          input.firstName,
          input.middleName !== undefined,
          input.middleName ?? null,
          input.lastName,
          input.email !== undefined,
          input.email ?? null,
          phoneNumber,
          input.gender !== undefined,
          input.gender ?? null,
          input.departmentId,
          input.yearLevel,
          locations.regionId,
          locations.zoneId,
          locations.woredaId,
          studentId,
        ],
      );

      const updated = await findStudent(client, studentId);
      await writeAudit(client, request, 'student.profile.updated', 'student', studentId);
      return updated;
    });
  } catch (error) {
    const duplicateFields = {
      students_phone_number_uq: 'mobileNumber',
      students_email_ci_uq: 'email',
      students_email_normalized_uq: 'email',
    };
    const field = duplicateFields[error?.constraint];
    if (error?.code === '23505' && field) {
      const message = field === 'email'
        ? 'A student with this email address is already registered.'
        : 'A student with this mobile number is already registered.';
      throw new HttpError(409, 'Student contact information is already in use.', {
        fieldErrors: { [field]: message },
      });
    }
    throw error;
  }
  response.json({ student });
}

router.put('/students/me', requireStudent, updateOwnStudent);
router.patch('/students/me', requireStudent, updateOwnStudent);
router.all('/students/me', requireStudent, denyStudentRecordAccess);
router.all('/students/export', requireStudent, denyStudentRecordAccess);
router.all('/students/:id/export', requireStudent, denyStudentRecordAccess);
router.all('/students', requireStudent, denyStudentRecordAccess);
router.all('/students/:id', requireStudent, denyStudentRecordAccess);
router.all('/student/dashboard', requireStudent, denyStudentRecordAccess);
router.all('/student/dashboard/:id', requireStudent, denyStudentRecordAccess);
router.all('/student/profile', requireStudent, denyStudentRecordAccess);
router.all('/student/profile/:id', requireStudent, denyStudentRecordAccess);
router.all('/student/information', requireStudent, denyStudentRecordAccess);
router.all('/student/information/:id', requireStudent, denyStudentRecordAccess);

router.patch('/students/me/name', requireStudent, async (request, response) => {
  const input = validate(studentNameUpdateSchema, request.body);
  const studentId = request.auth.userId;
  const student = await transaction(async (client) => {
    const current = await client.query(
      'SELECT first_name FROM students WHERE id = $1 FOR UPDATE',
      [studentId],
    );
    if (!current.rowCount) throw new HttpError(404, 'Student information not found.');

    const currentFirstName = current.rows[0].first_name.trim().toLowerCase();
    const nextFirstName = input.firstName.toLowerCase();
    if (currentFirstName !== nextFirstName) {
      const duplicate = await client.query(
        `SELECT 1
         FROM students
        WHERE id <> $1 AND is_active = true
          AND lower(btrim(first_name)) = lower($2)
         LIMIT 1`,
        [studentId, input.firstName],
      );
      if (duplicate.rowCount) {
        throw new HttpError(409, 'This first name is already in use. Choose a different first name to avoid an ambiguous login.', {
          fieldErrors: {
            firstName: 'This first name is already in use. Choose a different first name to avoid an ambiguous login.',
          },
        });
      }
    }

    await client.query(
      `UPDATE students
       SET first_name = $1,
           middle_name = CASE WHEN $2::boolean THEN $3::text ELSE middle_name END,
           last_name = $4,
           updated_at = now()
       WHERE id = $5`,
      [input.firstName, input.middleName !== undefined, input.middleName ?? null, input.lastName, studentId],
    );

    const updated = await findStudent(client, studentId);
    await writeAudit(client, request, 'student.profile.name_updated', 'student', studentId, {
      firstName: input.firstName,
      middleName: input.middleName,
      lastName: input.lastName,
    });
    return updated;
  });

  response.json({ student });
});

router.patch('/students/me/password', requireStudent, studentPasswordLimiter, async (request, response) => {
  const input = validate(studentPasswordUpdateSchema, request.body);
  const studentId = request.auth.userId;
  await transaction(async (client) => {
    const current = await client.query(
      'SELECT password_hash FROM students WHERE id = $1 FOR UPDATE',
      [studentId],
    );
    if (!current.rowCount) throw new HttpError(404, 'Student information not found.');
    if (!(await bcrypt.compare(input.currentPassword, current.rows[0].password_hash))) {
      throw new HttpError(400, 'Current password is incorrect.', {
        fieldErrors: { currentPassword: 'Current password is incorrect.' },
      });
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await client.query(
      `UPDATE students
       SET password_hash = $1, updated_at = now()
       WHERE id = $2`,
      [passwordHash, studentId],
    );

    const tokenHash = await createSession(client, response, 'student', studentId);
    await client.query(
      'DELETE FROM app_sessions WHERE student_id = $1 AND token_hash <> $2',
      [studentId, tokenHash],
    );
    await writeAudit(client, request, 'student.password.changed', 'student', studentId);
  });

  response.json({ message: 'Password changed.' });
});

export default router;
