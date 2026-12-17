import { Router } from 'express';
import { requireRole } from '../sessions.js';
import { HttpError } from '../errors.js';
import { normalizePhone, studentProfileUpdateSchema, validate } from '../validation.js';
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

router.get('/student/dashboard', requireStudent, async (_request, response) => {
  const result = await routeDatabase().query(
    `SELECT count(*)::int AS "totalStudents",
            count(*) FILTER (WHERE registration_status IN ('Active', 'Registered'))::int AS "registeredStudents",
            count(*) FILTER (WHERE registration_status = 'Pending')::int AS "pendingStudents"
     FROM students`,
  );
  response.json({ statistics: result.rows[0] });
});

router.get('/student/profile', requireStudent, async (request, response) => {
  const profile = await findStudent(routeDatabase(), request.auth.userId);
  response.json({ profile });
});

router.get('/student/information', requireStudent, async (request, response) => {
  const student = await findStudent(routeDatabase(), request.auth.userId);
  if (!student) throw new HttpError(404, 'Student information not found.');
  response.json({ student });
});

router.put('/student/profile', requireStudent, async (request, response) => {
  const input = validate(studentProfileUpdateSchema, request.body);
  const profile = await transaction(async (client) => {
    const existing = await client.query(
      'SELECT department_id FROM students WHERE id = $1 FOR UPDATE',
      [request.auth.userId],
    );
    if (!existing.rowCount) throw new HttpError(404, 'Student registration not found.');
    if (existing.rows[0].department_id !== input.departmentId) {
      await requireActiveDepartment(client, input.departmentId);
    }
    const { regionId, zoneId, woredaId } = await resolveLocationNames(client, input);
    const result = await client.query(
      `UPDATE students
       SET phone_number = $1, gender = $2, department_id = $3,
           region_id = $4, zone_id = $5, woreda_id = $6, updated_at = now()
       WHERE id = $7 RETURNING id`,
      [
        normalizePhone(input.phoneNumber),
        input.gender,
        input.departmentId,
        regionId,
        zoneId,
        woredaId,
        request.auth.userId,
      ],
    );
    const updated = await findStudent(client, request.auth.userId);
    await writeAudit(client, request, 'student.profile.updated', 'student', request.auth.userId);
    return updated;
  });
  response.json({ profile });
});

export default router;
