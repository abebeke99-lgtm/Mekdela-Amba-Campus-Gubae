import { requirePool } from '../db.js';
import { HttpError } from '../errors.js';

export function routeDatabase() {
  return requirePool();
}

export function generatedStudentUsername(firstName, studentId) {
  return `${firstName.slice(0, 45)}-${studentId.replaceAll('-', '')}`;
}

export function studentIdentity(row) {
  return {
    id: row.id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    name: `${row.first_name} ${row.last_name}`,
    email: row.email,
    role: 'student',
    isActive: row.is_active,
  };
}

export function adminIdentity(row) {
  const firstName = row.first_name || '';
  const lastName = row.last_name || '';
  return {
    id: row.id,
    username: row.username,
    firstName: firstName || null,
    lastName: lastName || null,
    name: `${firstName} ${lastName}`.trim() || row.username,
    email: null,
    role: 'admin',
    isActive: row.is_active,
  };
}

export function studentRecord(row) {
  return {
    id: row.id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    phoneNumber: row.phone_number,
    email: row.email,
    gender: row.gender,
    yearLevel: row.year_level,
    departmentId: row.department_id,
    department: row.department_id ? { id: row.department_id, name: row.department_name } : null,
    departmentName: row.department_name,
    regionId: row.region_id,
    region: { id: row.region_id, name: row.region_name },
    regionName: row.region_name,
    zoneId: row.zone_id,
    zone: { id: row.zone_id, name: row.zone_name },
    zoneName: row.zone_name,
    woredaId: row.woreda_id,
    woreda: { id: row.woreda_id, name: row.woreda_name },
    woredaName: row.woreda_name,
    registrationStatus: row.registration_status,
    isActive: row.is_active,
    registrationDate: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findStudent(database, studentId) {
  const result = await database.query(
    `SELECT s.id, s.username, s.first_name, s.last_name, s.phone_number, s.email, s.is_active,
            s.gender, s.year_level,
            s.department_id, d.name AS department_name,
            s.region_id, r.name AS region_name,
            s.zone_id, z.name AS zone_name,
            s.woreda_id, w.name AS woreda_name,
            s.registration_status, s.created_at, s.updated_at
     FROM students s
     LEFT JOIN departments d ON d.id = s.department_id
     JOIN regions r ON r.id = s.region_id
     JOIN zones z ON z.id = s.zone_id
     JOIN woredas w ON w.id = s.woreda_id
     WHERE s.id = $1`,
    [studentId],
  );
  return result.rows[0] ? studentRecord(result.rows[0]) : null;
}

export async function requireActiveDepartment(database, departmentId) {
  const result = await database.query(
    'SELECT id FROM departments WHERE id = $1 AND is_active = TRUE',
    [departmentId],
  );
  if (!result.rowCount) {
    throw new HttpError(400, 'Choose an active department.', {
      fieldErrors: { departmentId: 'Choose an active department.' },
    });
  }
}

export async function resolveLocationNames(database, { regionName, zoneName, woredaName }) {
  const region = await database.query(
    `INSERT INTO regions (name)
     VALUES ($1)
     ON CONFLICT (lower(name)) DO UPDATE SET name = regions.name
     RETURNING id`,
    [regionName],
  );
  const regionId = region.rows[0].id;
  const zone = await database.query(
    `INSERT INTO zones (name, region_id)
     VALUES ($1, $2)
     ON CONFLICT (region_id, lower(name)) DO UPDATE SET name = zones.name
     RETURNING id`,
    [zoneName, regionId],
  );
  const zoneId = zone.rows[0].id;
  const woreda = await database.query(
    `INSERT INTO woredas (name, zone_id)
     VALUES ($1, $2)
     ON CONFLICT (zone_id, lower(name)) DO UPDATE SET name = woredas.name
     RETURNING id`,
    [woredaName, zoneId],
  );
  return { regionId, zoneId, woredaId: woreda.rows[0].id };
}

export async function transaction(callback) {
  const client = await routeDatabase().connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      console.error('Database transaction rollback failed.');
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function writeAudit(database, request, action, entityType, entityId, metadata = {}) {
  await database.query(
    `INSERT INTO audit_logs
       (actor_admin_id, actor_student_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      request.auth?.role === 'admin' ? request.auth.userId : null,
      request.auth?.role === 'student' ? request.auth.userId : null,
      action,
      entityType,
      entityId,
      JSON.stringify(metadata),
    ],
  );
}

export function idParam(request) {
  const id = request.params.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new HttpError(400, 'The requested ID is invalid.');
  }
  return id;
}
