import { Router } from 'express';
import { requireRole } from '../sessions.js';
import {
  departmentCreateSchema,
  departmentStatusSchema,
  departmentUpdateSchema,
  locationIdQuerySchema,
  referenceNameSchema,
  validate,
  woredaCreateSchema,
  zoneCreateSchema,
} from '../validation.js';
import { HttpError } from '../errors.js';
import {
  idParam,
  routeDatabase,
  transaction,
  writeAudit,
} from '../services/apiHelpers.js';

const router = Router();
const requireAdmin = requireRole('admin');
const requireStudent = requireRole('student');

async function listDepartments(_request, response) {
  const result = await routeDatabase().query(
    'SELECT id, name, is_active AS "isActive" FROM departments WHERE is_active = TRUE ORDER BY name',
  );
  response.json({ items: result.rows });
}

async function listStudentDepartments(request, response) {
  const result = await routeDatabase().query(
    `SELECT id, name, is_active AS "isActive"
     FROM departments
     WHERE is_active = TRUE
        OR id = (SELECT department_id FROM students WHERE id = $1)
     ORDER BY name`,
    [request.auth.userId],
  );
  response.json({ items: result.rows });
}

async function listAdminDepartments(_request, response) {
  const result = await routeDatabase().query(
    `SELECT d.id, d.name, d.is_active AS "isActive",
            d.created_at AS "createdAt", d.updated_at AS "updatedAt",
            count(s.id)::int AS "studentCount"
     FROM departments d
     LEFT JOIN students s ON s.department_id = d.id
     GROUP BY d.id
     ORDER BY d.name`,
  );
  response.json({ items: result.rows });
}

async function listRegions(_request, response) {
  const result = await routeDatabase().query('SELECT id, name FROM regions ORDER BY name');
  response.json({ items: result.rows });
}

async function listZones(request, response) {
  const { regionId } = validate(locationIdQuerySchema, request.query);
  if (!regionId) return response.json({ items: [] });
  const result = await routeDatabase().query(
    'SELECT id, name, region_id AS "regionId" FROM zones WHERE region_id = $1 ORDER BY name',
    [regionId],
  );
  return response.json({ items: result.rows });
}

async function listWoredas(request, response) {
  const { zoneId } = validate(locationIdQuerySchema, request.query);
  if (!zoneId) return response.json({ items: [] });
  const result = await routeDatabase().query(
    'SELECT id, name, zone_id AS "zoneId" FROM woredas WHERE zone_id = $1 ORDER BY name',
    [zoneId],
  );
  return response.json({ items: result.rows });
}

router.get('/admin/departments', requireAdmin, listAdminDepartments);
router.get('/student/departments', requireStudent, listStudentDepartments);
router.get('/departments', listDepartments);
router.get('/locations/regions', listRegions);
router.get('/locations/zones', listZones);
router.get('/locations/woredas', listWoredas);
router.get('/admin/locations/regions', requireAdmin, listRegions);
router.get('/student/locations/regions', requireStudent, listRegions);
router.get('/admin/locations/zones', requireAdmin, listZones);
router.get('/student/locations/zones', requireStudent, listZones);
router.get('/admin/locations/woredas', requireAdmin, listWoredas);
router.get('/student/locations/woredas', requireStudent, listWoredas);

router.post('/admin/departments', requireAdmin, async (request, response) => {
  const { name, isActive } = validate(departmentCreateSchema, request.body);
  const result = await transaction(async (client) => {
    const insert = await client.query(
      `INSERT INTO departments (name, is_active)
       VALUES ($1, $2)
       ON CONFLICT (lower(name)) DO NOTHING
       RETURNING id, name, is_active AS "isActive",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [name, isActive],
    );
    if (!insert.rowCount) throw new HttpError(409, 'A department with this name already exists.');
    await writeAudit(client, request, 'department.created', 'department', insert.rows[0].id);
    return insert.rows[0];
  });
  response.status(201).json({ item: result });
});

router.put('/admin/departments/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const { name, isActive } = validate(departmentUpdateSchema, request.body);
  const result = await transaction(async (client) => {
    const existing = await client.query('SELECT id FROM departments WHERE id = $1 FOR UPDATE', [id]);
    if (!existing.rowCount) throw new HttpError(404, 'Department not found.');

    const duplicate = await client.query(
      'SELECT id FROM departments WHERE lower(name) = lower($1) AND id <> $2',
      [name, id],
    );
    if (duplicate.rowCount) throw new HttpError(409, 'A department with this name already exists.');

    const updated = await client.query(
      `UPDATE departments
       SET name = $1, is_active = coalesce($2, is_active), updated_at = now()
       WHERE id = $3
       RETURNING id, name, is_active AS "isActive",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [name, isActive, id],
    );
    await writeAudit(client, request, 'department.updated', 'department', id);
    return updated.rows[0];
  });
  response.json({ item: result });
});

router.patch('/admin/departments/:id/status', requireAdmin, async (request, response) => {
  const id = idParam(request);
  const { isActive } = validate(departmentStatusSchema, request.body);
  const result = await transaction(async (client) => {
    const updated = await client.query(
      `UPDATE departments
       SET is_active = $1, updated_at = now()
       WHERE id = $2
       RETURNING id, name, is_active AS "isActive",
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [isActive, id],
    );
    if (!updated.rowCount) throw new HttpError(404, 'Department not found.');
    await writeAudit(
      client,
      request,
      isActive ? 'department.activated' : 'department.deactivated',
      'department',
      id,
      { isActive },
    );
    return updated.rows[0];
  });
  response.json({ item: result });
});

router.delete('/admin/departments/:id', requireAdmin, async (request, response) => {
  const id = idParam(request);
  await transaction(async (client) => {
    const department = await client.query(
      'SELECT id, name FROM departments WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!department.rowCount) throw new HttpError(404, 'Department not found.');

    const references = await client.query(
      'SELECT count(*)::int AS total FROM students WHERE department_id = $1',
      [id],
    );
    if (references.rows[0].total > 0) {
      throw new HttpError(409, 'This department has registered students and cannot be deleted. Deactivate it instead.');
    }

    await writeAudit(client, request, 'department.deleted', 'department', id);
    await client.query('DELETE FROM departments WHERE id = $1', [id]);
  });
  response.status(204).end();
});

router.post('/admin/locations/regions', requireAdmin, async (request, response) => {
  const { name } = validate(referenceNameSchema, request.body);
  const result = await transaction(async (client) => {
    const insert = await client.query(
      'INSERT INTO regions (name) VALUES ($1) RETURNING id, name',
      [name],
    );
    await writeAudit(client, request, 'region.created', 'region', insert.rows[0].id);
    return insert.rows[0];
  });
  response.status(201).json({ item: result });
});

router.post('/admin/locations/zones', requireAdmin, async (request, response) => {
  const input = validate(zoneCreateSchema, request.body);
  const result = await transaction(async (client) => {
    const insert = await client.query(
      'INSERT INTO zones (name, region_id) VALUES ($1, $2) RETURNING id, name, region_id AS "regionId"',
      [input.name, input.regionId],
    );
    await writeAudit(client, request, 'zone.created', 'zone', insert.rows[0].id);
    return insert.rows[0];
  });
  response.status(201).json({ item: result });
});

router.post('/admin/locations/woredas', requireAdmin, async (request, response) => {
  const input = validate(woredaCreateSchema, request.body);
  const result = await transaction(async (client) => {
    const insert = await client.query(
      'INSERT INTO woredas (name, zone_id) VALUES ($1, $2) RETURNING id, name, zone_id AS "zoneId"',
      [input.name, input.zoneId],
    );
    await writeAudit(client, request, 'woreda.created', 'woreda', insert.rows[0].id);
    return insert.rows[0];
  });
  response.status(201).json({ item: result });
});

export default router;
