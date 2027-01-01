import { requirePool } from '../db.js';
import { HttpError } from '../errors.js';
import { normalizePhone } from '../validation.js';

const studentIdentityConstraints = new Set([
  'students_phone_number_uq',
  'students_email_ci_uq',
  'students_email_normalized_uq',
]);

export function normalizeStudentEmail(email) {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return normalized || null;
}

export async function requireActiveYear(database, yearId) {
  const result = await database.query(
    'SELECT id FROM years WHERE id = $1 AND is_active = TRUE',
    [yearId],
  );
  if (!result.rowCount) {
    throw new HttpError(400, 'Choose an active year.', {
      fieldErrors: { registrationYearId: 'Select an active year.' },
    });
  }
}

export function studentDuplicateError(existing) {
  const field = existing.duplicate_field;
  return new HttpError(409, 'Student already registered.', {
    existingStudentId: existing.id,
    duplicateField: field,
    fieldErrors: field === 'email'
      ? { email: 'A student with this email address is already registered.' }
      : { phoneNumber: 'A student with this mobile number is already registered.' },
  });
}

export function normalizeStudentIdentity(input) {
  return {
    phoneNumber: normalizePhone(input.phoneNumber),
    email: normalizeStudentEmail(input.email),
  };
}

export async function findExistingStudent(database, identity) {
  return findExistingStudentRecord(database, identity);
}

async function findExistingStudentRecord(database, identity) {
  const result = await database.query(
    `SELECT id, duplicate_field
     FROM (
       SELECT id, 'phoneNumber'::text AS duplicate_field
       FROM students WHERE phone_number = $1
       UNION ALL
       SELECT id, 'email'::text AS duplicate_field
       FROM students WHERE email = $2
     ) candidates
     ORDER BY CASE WHEN duplicate_field = 'phoneNumber' THEN 0 ELSE 1 END
     LIMIT 1`,
    [identity.phoneNumber, identity.email],
  );
  return result.rows[0] || null;
}

export async function createStudentWithDuplicateCheck(database, input, create, preflight = null) {
  const identity = preflight?.identity || normalizeStudentIdentity(input);
  const existing = preflight && Object.hasOwn(preflight, 'existing')
    ? preflight.existing
    : await findExistingStudent(database, identity);
  if (existing) throw studentDuplicateError(existing);

  try {
    return await create(identity, preflight?.passwordHash);
  } catch (error) {
    if (error?.code !== '23505' || !studentIdentityConstraints.has(error.constraint)) throw error;
    const concurrentDuplicate = await findExistingStudent(database, identity);
    if (concurrentDuplicate) throw studentDuplicateError(concurrentDuplicate);
    throw error;
  }
}

export function routeDatabase() {
  return requirePool();
}

export function generatedStudentUsername(firstName, studentId) {
  return `${firstName.slice(0, 45)}-${studentId.replaceAll('-', '')}`;
}

export function studentIdentity(row) {
  const firstName = row.first_name || '';
  const middleName = row.middle_name || '';
  const lastName = row.last_name || '';
  return {
    id: row.id,
    studentId: row.id,
    username: row.username,
    firstName: firstName || null,
    middleName: middleName || null,
    lastName: lastName || null,
    name: [firstName, middleName, lastName].filter(Boolean).join(' '),
    email: row.email,
    role: 'student',
    isActive: row.is_active,
  };
}

export function adminIdentity(row) {
  const firstName = row.first_name || '';
  const middleName = row.middle_name || '';
  const lastName = row.last_name || '';
  const identity = {
    id: row.id,
    username: row.username,
    firstName: firstName || null,
    middleName: middleName || null,
    lastName: lastName || null,
    name: `${firstName} ${middleName} ${lastName}`.trim() || row.username,
    email: row.email || null,
    role: 'admin',
    isActive: row.is_active,
    canManageRoles: row.can_manage_roles === true,
  };
  if (Object.hasOwn(row, 'phone_number')) {
    identity.phone = row.phone_number || null;
    identity.phoneNumber = row.phone_number || null;
  }
  if (Object.hasOwn(row, 'avatar_url')) identity.avatarUrl = row.avatar_url || null;
  return identity;
}

export function studentRecord(row) {
  return {
    id: row.id,
    studentId: row.student_id || row.id,
    role: 'student',
    username: row.username,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    spiritualName: row.spiritual_name,
    birthYear: row.birth_year,
    phoneNumber: row.phone_number,
    mobileNumber: row.phone_number,
    email: row.email,
    gender: row.gender,
    yearLevel: row.year_level,
    registrationYearId: row.registration_year_id,
    registrationYear: row.registration_year,
    departmentId: row.department_id,
    department: row.department_id ? { id: row.department_id, name: row.department_name } : null,
    departmentName: row.department_name,
    batchSectionId: row.batch_section_id,
    batchSection: row.batch_section_name,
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function studentSchemaFeatures(database) {
  const result = await database.query(
    `SELECT
       EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = 'students' AND column_name = 'middle_name'
       ) AS has_middle_name,
       EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema = current_schema()
           AND table_name = 'students' AND column_name = 'email'
       ) AS has_email`,
  );
  return result.rows[0];
}

export async function findStudent(database, studentId) {
  const features = await studentSchemaFeatures(database);
  const middleNameColumn = features.has_middle_name ? 's.middle_name' : 'NULL::text';
  const emailColumn = features.has_email ? 's.email' : 'NULL::text';
  const result = await database.query(
    `SELECT s.id, s.username, s.first_name,
            ${middleNameColumn} AS middle_name, s.last_name,
            s.spiritual_name, s.birth_year,
            s.phone_number, ${emailColumn} AS email, s.is_active,
            s.gender, s.year_level, s.registration_year_id,
            y.year AS registration_year,
            s.batch_section_id, bs.name AS batch_section_name,
            s.department_id, d.name AS department_name,
            s.region_id, r.name AS region_name,
            s.zone_id, z.name AS zone_name,
            s.woreda_id, w.name AS woreda_name,
            s.registration_status, s.created_at, s.updated_at
     FROM students s
     LEFT JOIN departments d ON d.id = s.department_id
     LEFT JOIN years y ON y.id = s.registration_year_id
     LEFT JOIN batch_sections bs ON bs.id = s.batch_section_id
     JOIN regions r ON r.id = s.region_id
     JOIN zones z ON z.id = s.zone_id
     JOIN woredas w ON w.id = s.woreda_id
     WHERE s.id = $1`,
    [studentId],
  );
  return result.rows[0] ? studentRecord(result.rows[0]) : null;
}

export async function findAdmin(database, adminId) {
  const result = await database.query(
    `SELECT a.id, a.username, a.first_name, a.middle_name, a.last_name,
            a.spiritual_name, a.birth_year,
            a.phone_number, a.email, a.gender, a.is_active, a.created_at, a.updated_at,
            a.avatar_url, a.batch_section_id, bs.name AS batch_section_name,
            a.department_id, d.name AS department_name,
            a.year_level,
            a.region_id, r.name AS region_name,
            a.zone_id, z.name AS zone_name,
            a.woreda_id, w.name AS woreda_name
     FROM admins a
     LEFT JOIN departments d ON d.id = a.department_id
     LEFT JOIN batch_sections bs ON bs.id = a.batch_section_id
     LEFT JOIN regions r ON r.id = a.region_id
     LEFT JOIN zones z ON z.id = a.zone_id
     LEFT JOIN woredas w ON w.id = a.woreda_id
     WHERE a.id = $1`,
    [adminId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    firstName: row.first_name,
    middleName: row.middle_name,
    lastName: row.last_name,
    spiritualName: row.spiritual_name,
    birthYear: row.birth_year,
    phoneNumber: row.phone_number,
    email: row.email,
    gender: row.gender,
    yearLevel: row.year_level,
    departmentId: row.department_id,
    department: row.department_id ? { id: row.department_id, name: row.department_name } : null,
    departmentName: row.department_name,
    batchSectionId: row.batch_section_id,
    batchSection: row.batch_section_name,
    avatarUrl: row.avatar_url || null,
    regionId: row.region_id,
    region: row.region_id ? { id: row.region_id, name: row.region_name } : null,
    regionName: row.region_name,
    zoneId: row.zone_id,
    zone: row.zone_id ? { id: row.zone_id, name: row.zone_name } : null,
    zoneName: row.zone_name,
    woredaId: row.woreda_id,
    woreda: row.woreda_id ? { id: row.woreda_id, name: row.woreda_name } : null,
    woredaName: row.woreda_name,
    isActive: row.is_active,
    registrationDate: row.created_at,
    updatedAt: row.updated_at,
  };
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

export async function requireActiveReferences(database, departmentId, yearId) {
  const result = await database.query(
    `SELECT
       (SELECT id FROM departments WHERE id = $1 AND is_active = TRUE) AS department_id,
       (SELECT name FROM departments WHERE id = $1 AND is_active = TRUE) AS department_name,
       (SELECT id FROM years WHERE id = $2 AND is_active = TRUE) AS year_id,
       (SELECT year FROM years WHERE id = $2 AND is_active = TRUE) AS year`,
    [departmentId, yearId],
  );
  const references = result.rows[0];
  if (!references.department_id) {
    throw new HttpError(400, 'Choose an active department.', {
      fieldErrors: { departmentId: 'Choose an active department.' },
    });
  }
  if (!references.year_id) {
    throw new HttpError(400, 'Choose an active year.', {
      fieldErrors: { registrationYearId: 'Select an active year.' },
    });
  }
  return references;
}

export async function resolveLocationNames(database, { regionName, zoneName, woredaName }) {
  const result = await database.query(
    `WITH region AS (
       INSERT INTO regions (name)
       VALUES ($1)
       ON CONFLICT (lower(name)) DO UPDATE SET name = regions.name
       RETURNING id
     ), zone AS (
       INSERT INTO zones (name, region_id)
       SELECT $2, id FROM region
       ON CONFLICT (region_id, lower(name)) DO UPDATE SET name = zones.name
       RETURNING id
     ), woreda AS (
       INSERT INTO woredas (name, zone_id)
       SELECT $3, id FROM zone
       ON CONFLICT (zone_id, lower(name)) DO UPDATE SET name = woredas.name
       RETURNING id
     )
     SELECT
       (SELECT id FROM region) AS region_id,
       (SELECT id FROM zone) AS zone_id,
       (SELECT id FROM woreda) AS woreda_id`,
    [regionName, zoneName, woredaName],
  );
  return {
    regionId: result.rows[0].region_id,
    zoneId: result.rows[0].zone_id,
    woredaId: result.rows[0].woreda_id,
  };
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
