import { Router } from 'express';
import { requireRole } from '../sessions.js';
import { HttpError } from '../errors.js';
import { normalizePhone, studentProfileUpdateSchema, validate } from '../validation.js';
import {
  findStudent,
  requireActiveDepartment,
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
    const result = await client.query(
      `UPDATE students
       SET first_name = $1, last_name = $2, phone_number = $3,
           department_id = $4, region_id = $5, zone_id = $6, woreda_id = $7,
           updated_at = now()
       WHERE id = $8 RETURNING id`,
      [
        input.firstName,
        input.lastName,
        normalizePhone(input.phoneNumber),
        input.departmentId,
        input.regionId,
        input.zoneId,
        input.woredaId,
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
