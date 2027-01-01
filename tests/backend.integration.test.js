import 'dotenv/config';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { YEAR_LEVELS } from '../shared/yearLevels.js';

const integrationConfigured = Boolean(
  process.env.TEST_DATABASE_URL
  && process.env.TEST_DATABASE_NAME
  && process.env.TEST_ADMIN_USERNAME
  && process.env.TEST_ADMIN_PASSWORD
  && process.env.TEST_SESSION_SECRET,
);
const applicationDatabaseUrl = process.env.DATABASE_URL;

function databaseTarget(value) {
  if (!value) return '';
  const url = new URL(value);
  return `${url.hostname.toLowerCase()}:${url.port || '5432'}${url.pathname}`;
}

if (integrationConfigured) {
  if (
    process.env.TEST_DATABASE_NAME === 'student_registration'
    || !/^[a-z][a-z0-9_]*$/.test(process.env.TEST_DATABASE_NAME)
  ) {
    throw new Error('Integration tests require TEST_DATABASE_NAME to be a valid name separate from student_registration.');
  }
  if (
    applicationDatabaseUrl
    && databaseTarget(applicationDatabaseUrl) === databaseTarget(process.env.TEST_DATABASE_URL)
  ) {
    throw new Error('Integration tests require a test database distinct from DATABASE_URL.');
  }
  if (
    applicationDatabaseUrl
    && new URL(applicationDatabaseUrl).username === new URL(process.env.TEST_DATABASE_URL).username
  ) {
    throw new Error('Integration tests require database credentials separate from DATABASE_URL.');
  }
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.SESSION_SECRET = process.env.TEST_SESSION_SECRET;
  for (const name of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM']) {
    delete process.env[name];
  }
}

const [{ default: app }, databaseModule] = await Promise.all([
  import('../server/app.js'),
  import('../server/db.js'),
]);
const database = databaseModule.pool;
const expectedDepartments = [
  'Animal Science',
  'Plant Science',
  'Natural Resource Management',
  'Agricultural Economics',
  'Horticulture',
  'Rural Development and Agricultural Extension',
  'Forestry',
  'Agribusiness',
  'Computer Science',
  'Information Technology (IT)',
  'Software Engineering',
  'Biology',
  'Chemistry',
  'Physics',
  'Mathematics',
  'Statistics',
  'Geology',
  'Sport Science',
];
const testYearLevels = YEAR_LEVELS;

test('real PostgreSQL migration, CRUD, auth, and authorization workflow', {
  skip: integrationConfigured ? false : 'Set TEST_DATABASE_URL, TEST_DATABASE_NAME, TEST_ADMIN_USERNAME/PASSWORD, and TEST_SESSION_SECRET to run against the dedicated test database.',
}, async () => {
  const databaseName = process.env.TEST_DATABASE_NAME;
  const identity = await database.query('SELECT current_database() AS name');
  assert.equal(identity.rows[0].name, databaseName, 'integration tests must use the dedicated student_registration database');

  const migrationResult = await database.query(
    'SELECT version FROM schema_migrations ORDER BY version',
  );
  assert.ok(migrationResult.rows.some((row) => row.version === '001_initial_schema.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '002_department_management.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '003_contact_messages.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '004_user_management.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '005_admin_profile.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '006_student_usernames.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '007_remove_contact_subject.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '008_student_age_year_level.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '009_system_settings.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '010_contact_legacy_subject_nullable.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '011_student_age_gender_standardization.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '012_remove_student_age.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '013_contact_mobile_phone.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '014_student_registration_fields.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '016_admin_registration_fields.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '017_standard_year_levels.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '018_student_title_options.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '019_remove_student_titles.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '020_year_level.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '021_student_identity_uniqueness.sql'));
  assert.ok(migrationResult.rows.some((row) => row.version === '027_admin_avatar_and_brand_logo.sql'));

  const expectedColumns = {
    admins: ['id', 'username', 'password_hash', 'created_at', 'updated_at', 'is_active', 'first_name', 'middle_name', 'last_name', 'email', 'phone_number', 'avatar_url', 'gender', 'department_id', 'batch_section_id', 'year_level', 'region_id', 'zone_id', 'woreda_id'],
    students: ['id', 'first_name', 'middle_name', 'last_name', 'phone_number', 'email', 'department_id', 'batch_section_id', 'region_id', 'zone_id', 'woreda_id', 'password_hash', 'registration_status', 'created_at', 'updated_at', 'is_active', 'username', 'gender', 'age', 'year_level'],
    batch_sections: ['id', 'department_id', 'name', 'is_active', 'created_at', 'updated_at'],
    departments: ['id', 'name', 'created_at', 'updated_at', 'is_active'],
    regions: ['id', 'name', 'created_at', 'updated_at'],
    zones: ['id', 'region_id', 'name', 'created_at', 'updated_at'],
    woredas: ['id', 'zone_id', 'name', 'created_at', 'updated_at'],
    contact_messages: ['id', 'full_name', 'mobile_phone', 'email', 'legacy_subject', 'message', 'submitted_at'],
    app_sessions: ['token_hash', 'admin_id', 'student_id', 'created_at', 'expires_at', 'last_seen_at'],
    audit_logs: ['id', 'actor_admin_id', 'actor_student_id', 'action', 'entity_type', 'entity_id', 'metadata', 'created_at'],
    system_settings: ['id', 'is_open', 'closed_message', 'logo_url', 'updated_at', 'updated_by'],
    schema_migrations: ['version', 'applied_at'],
  };
  const columns = await database.query(
    `SELECT table_name, column_name
     FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = ANY($1::text[])`,
    [Object.keys(expectedColumns)],
  );
  const existingColumns = new Map();
  for (const { table_name: tableName, column_name: columnName } of columns.rows) {
    if (!existingColumns.has(tableName)) existingColumns.set(tableName, new Set());
    existingColumns.get(tableName).add(columnName);
  }
  for (const [tableName, tableColumns] of Object.entries(expectedColumns)) {
    assert.ok(existingColumns.has(tableName), `missing database table ${tableName}`);
    for (const columnName of tableColumns) {
      assert.ok(existingColumns.get(tableName).has(columnName), `missing ${tableName}.${columnName}`);
    }
    const phoneColumnTypes = await database.query(
      `SELECT table_name, column_name, data_type
       FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND (table_name, column_name) IN (
           ('students', 'phone_number'),
           ('contact_messages', 'mobile_phone')
         )`,
    );
    assert.deepEqual(
      phoneColumnTypes.rows.map((row) => [row.table_name, row.column_name, row.data_type]).sort(),
      [
        ['contact_messages', 'mobile_phone', 'text'],
        ['students', 'phone_number', 'text'],
      ],
    );
  }
  assert.equal(existingColumns.get('students').has('age'), true);
  assert.equal(existingColumns.get('students').has('title'), false);
  assert.equal(existingColumns.get('admins').has('title'), false);
  const sectionCount = await database.query('SELECT count(*)::int AS count FROM batch_sections');
  assert.ok(sectionCount.rows[0].count >= expectedDepartments.length * YEAR_LEVELS.length);

  const requiredIndexes = [
    'departments_name_ci_uq',
    'regions_name_ci_uq',
    'zones_region_name_ci_uq',
    'zones_region_id_idx',
    'woredas_zone_name_ci_uq',
    'woredas_zone_id_idx',
    'admins_username_ci_uq',
    'admins_email_ci_uq',
    'admins_phone_number_uq',
    'admins_department_id_idx',
    'admins_year_level_idx',
    'students_phone_number_uq',
    'students_email_ci_uq',
    'students_email_normalized_uq',
    'students_first_name_ci_idx',
    'students_username_ci_uq',
    'students_department_id_idx',
    'students_batch_section_id_idx',
    'students_region_zone_woreda_idx',
    'students_registration_status_idx',
    'students_year_level_idx',
    'app_sessions_admin_id_idx',
    'app_sessions_student_id_idx',
    'app_sessions_expires_at_idx',
    'audit_logs_created_at_idx',
    'audit_logs_entity_idx',
    'audit_logs_actor_admin_idx',
    'audit_logs_actor_student_idx',
    'contact_messages_submitted_at_idx',
  ];
  const indexes = await database.query(
    `SELECT indexname
     FROM pg_indexes
     WHERE schemaname = current_schema()
       AND indexname = ANY($1::text[])`,
    [requiredIndexes],
  );
  assert.deepEqual(indexes.rows.map((row) => row.indexname).sort(), [...requiredIndexes].sort());

  const requiredConstraints = [
    'students_phone_format_ck',
    'admins_gender_ck',
    'admins_phone_format_ck',
    'admins_year_level_ck',
    'admins_zone_region_fk',
    'admins_woreda_zone_fk',
    'students_year_level_ck',
    'students_year_level_department_ck',
    'students_batch_section_department_fk',
    'admins_batch_section_department_fk',
    'zones_region_id_fkey',
    'woredas_zone_id_fkey',
    'students_department_id_fkey',
    'students_region_id_fkey',
    'students_zone_region_fk',
    'students_woreda_zone_fk',
    'app_sessions_admin_id_fkey',
    'app_sessions_student_id_fkey',
    'app_sessions_one_owner_ck',
    'audit_logs_actor_admin_id_fkey',
    'audit_logs_actor_student_id_fkey',
    'system_settings_updated_by_fkey',
  ];
  const constraints = await database.query(
    `SELECT conname
     FROM pg_constraint
     WHERE connamespace = current_schema()::regnamespace
       AND conname = ANY($1::text[])`,
    [requiredConstraints],
  );
  assert.deepEqual(constraints.rows.map((row) => row.conname).sort(), [...requiredConstraints].sort());

  const publicDepartments = await request(app).get('/api/departments').expect(200);
  const departmentNames = publicDepartments.body.items.map((department) => department.name);
  assert.ok(departmentNames.length >= expectedDepartments.length);
  assert.equal(
    new Set(departmentNames.map((name) => name.toLocaleLowerCase())).size,
    departmentNames.length,
  );
  for (const departmentName of expectedDepartments) {
    assert.ok(departmentNames.includes(departmentName), `missing seeded department ${departmentName}`);
  }
  assert.ok(publicDepartments.body.items.every((department) => department.isActive));

  const prefix = randomBytes(5).toString('hex');
  const nameSuffix = prefix.replace(/[0-9]/g, 'X');
  const firstName = `Test${nameSuffix}`;
  const phoneNumber = `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`;
  const password = 'Student-Test!2026';
  const newStudentPassword = 'Student-Updated!2026';
  const changedAdminPassword = 'Admin-Changed!2026';
  const admin = request.agent(app);
  const student = request.agent(app);
  let departmentId;
  let inactiveDepartmentId;
  let deletableDepartmentId;
  let contactMessageId;
  let regionId;
  let mismatchedRegionId;
  let zoneId;
  let woredaId;
  let studentId;
  let managedAdminId;
  let managedStudentId;
  let duplicateNameStudentId;
  const yearLevelStudentIds = [];
  const publicYearLevelStudentIds = [];
  let publicStudentId;
  let newLocationStudentId;
  let newRegionId;
  let newZoneId;
  let newWoredaId;
  let originalAdminProfile;
  const unifiedAdmin = request.agent(app);
  const publicStudent = request.agent(app);

  try {
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: 'wrong-password' })
      .expect(401);

    await admin
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
    assert.equal((await admin.get('/api/auth/me').expect(200)).body.user.canManageRoles, true);
    const invalidAdminLogin = await request(app)
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: 'wrong-password' })
      .expect(401);
    assert.equal(invalidAdminLogin.body.message, 'Invalid username/first name or password');
    const unifiedAdminLogin = await unifiedAdmin
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
    assert.equal(unifiedAdminLogin.body.user.role, 'admin');
    assert.equal(unifiedAdminLogin.body.redirectTo, '/admin/dashboard');
    assert.equal((await unifiedAdmin.get('/api/auth/me').expect(200)).body.user.role, 'admin');
    await unifiedAdmin.get('/api/student/dashboard').expect(403);
    await unifiedAdmin.post('/api/auth/logout').expect(204);
    await unifiedAdmin.get('/api/auth/me').expect(401);

    const contactSubmission = await request(app)
      .post('/api/contact/messages')
      .send({
        fullName: `Contact ${firstName}`,
        mobilePhone: '0912345678',
        email: `${prefix}@example.test`,
        message: 'This temporary test message must be removed after the test.',
      })
      .expect(201);
    contactMessageId = contactSubmission.body.item.id;
    assert.equal(contactSubmission.body.emailSent, false);
    assert.match(contactSubmission.body.message, /saved/i);
    const storedContactMessage = await database.query(
      'SELECT full_name AS "fullName", mobile_phone AS "mobilePhone", message FROM contact_messages WHERE id = $1',
      [contactMessageId],
    );
    assert.equal(storedContactMessage.rowCount, 1);
    assert.equal(storedContactMessage.rows[0].fullName, `Contact ${firstName}`);
    assert.equal(storedContactMessage.rows[0].mobilePhone, '0912345678');
    assert.equal(storedContactMessage.rows[0].message, 'This temporary test message must be removed after the test.');
    await request(app).get('/api/admin/contact-messages').expect(401);
    const adminContactMessages = await admin.get('/api/admin/contact-messages?search=ignored').expect(400);
    assert.ok(adminContactMessages.body.message);
    const savedContactMessages = await admin.get('/api/admin/contact-messages').expect(200);
    assert.ok(savedContactMessages.body.items.some((item) => item.id === contactMessageId));
    const savedContactMessage = savedContactMessages.body.items.find((item) => item.id === contactMessageId);
    assert.equal(savedContactMessage.fullName, `Contact ${firstName}`);
    assert.equal(savedContactMessage.email, `${prefix}@example.test`);
    assert.equal(savedContactMessage.mobilePhone, '0912345678');
    assert.equal(savedContactMessage.message, 'This temporary test message must be removed after the test.');

    await request(app).get('/api/admin/students').expect(401);
    await request(app).get('/api/student/information').expect(401);
    await request(app).get('/api/students/me').expect(401);
    await request(app).get('/api/admin/users').expect(401);
    await request(app).get('/api/admin/users/summary').expect(401);
    await request(app).get('/api/admin/settings/profile').expect(401);
    await request(app).put('/api/admin/settings/profile').send({
      firstName: 'Unauthorized',
      lastName: 'Update',
      username: 'unauthorized',
    }).expect(401);
    await request(app).put('/api/auth/admin/password').send({
      currentPassword: 'wrongpass',
      newPassword: 'Admin-Changed!2026',
    }).expect(401);
    await request(app).put('/api/admin/password').send({
      currentPassword: 'wrongpass',
      newPassword: 'Admin-Changed!2026',
    }).expect(401);
    await request(app).get('/api/admin/departments').expect(401);
    await admin.get('/api/student/information').expect(403);
    await admin.get('/api/students/me').expect(403);
    await request(app)
      .post('/api/contact/messages')
      .send({ fullName: 'Test Sender', email: 'invalid', message: 'Hello' })
      .expect(400);
    await request(app)
      .post('/api/contact/messages')
      .send({ fullName: 'Test Sender', email: 'sender@example.test', message: 'Hello', website: 'bot' })
      .expect(400);
    await request(app)
      .post('/api/admin/departments')
      .send({ name: 'Unauthorized Test Department' })
      .expect(401);
    await request(app)
      .post('/api/admin/departments')
      .send({ name: '' })
      .expect(401);

    const adminProfileResult = await admin.get('/api/admin/settings/profile').expect(200);
    originalAdminProfile = adminProfileResult.body.profile;
    assert.equal(adminProfileResult.body.profile.role, 'admin');
    assert.equal(JSON.stringify(adminProfileResult.body).includes('password_hash'), false);
    const accountProfile = await admin.get('/api/admin/profile').expect(200);
    assert.equal(accountProfile.body.profile.role, 'admin');
    assert.equal(JSON.stringify(accountProfile.body).includes('password_hash'), false);
    const publicLogo = await request(app).get('/api/settings/logo').expect(200);
    assert.ok(publicLogo.body.logoUrl === null || typeof publicLogo.body.logoUrl === 'string');
    await admin.put('/api/admin/profile').send({ unexpected: true }).expect(400);
    const savedAdminProfile = await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
      lastName: 'Integration',
      username: originalAdminProfile.username,
      role: 'student',
    }).expect(400);
    assert.ok(savedAdminProfile.body.message);
    const updatedAdminProfile = await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
      username: originalAdminProfile.username,
    }).expect(200);
    assert.equal(updatedAdminProfile.body.profile.firstName, `Admin${prefix}`);
    assert.equal(updatedAdminProfile.body.profile.lastName, originalAdminProfile.lastName);

    const newAdminUsername = `Admin${prefix}`;
    const staleUsernameSession = request.agent(app);
    await staleUsernameSession.post('/api/auth/login').send({
      identifier: originalAdminProfile.username,
      password: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    const missingUsernamePassword = await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
      username: newAdminUsername,
    }).expect(400);
    assert.equal(missingUsernamePassword.body.details.fieldErrors.currentPassword, 'Enter your current password.');
    await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
      username: newAdminUsername,
      currentPassword: 'wrong-password',
    }).expect(401);
    const invalidAdminUsername = await admin.put('/api/admin/settings/username').send({
      username: 'ab',
      currentPassword: process.env.TEST_ADMIN_PASSWORD,
    }).expect(400);
    assert.ok(invalidAdminUsername.body.details.fieldErrors.username);
    await admin.put('/api/admin/settings/username').send({
      username: newAdminUsername,
      currentPassword: 'wrong-password',
    }).expect(401);
    const changedAdminUsername = await admin.put('/api/admin/settings/username').send({
      username: newAdminUsername,
      currentPassword: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    assert.equal(changedAdminUsername.body.profile.username, newAdminUsername);
    assert.equal(changedAdminUsername.body.profile.lastName, originalAdminProfile.lastName);
    assert.equal((await admin.get('/api/admin/settings/profile').expect(200)).body.profile.username, newAdminUsername);
    await staleUsernameSession.get('/api/auth/me').expect(401);
    const newUsernameSession = request.agent(app);
    await newUsernameSession.post('/api/auth/login').send({
      identifier: newAdminUsername,
      password: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    await newUsernameSession.post('/api/auth/logout').expect(204);
    await admin.put('/api/admin/settings/username').send({
      username: originalAdminProfile.username,
      currentPassword: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    assert.equal((await admin.get('/api/admin/settings/profile').expect(200)).body.profile.username, originalAdminProfile.username);
    await admin
      .post('/api/admin/departments')
      .send({ name: `Integration Department ${prefix}`, isActive: true })
      .expect(201)
      .then((response) => { departmentId = response.body.item.id; });
    assert.ok((await request(app).get('/api/departments').expect(200)).body.items
      .some((department) => department.id === departmentId));
    const listedDepartments = await admin.get('/api/admin/departments').expect(200);
    assert.ok(listedDepartments.body.items.some((department) => (
      department.id === departmentId && department.createdAt && department.updatedAt
    )));
    await admin
      .post('/api/admin/departments')
      .send({ name: '' })
      .expect(400);
    await admin
      .post('/api/admin/departments')
      .send({ name: `integration department ${prefix}` })
      .expect(409);
    const renamedDepartment = await admin
      .put(`/api/admin/departments/${departmentId}`)
      .send({ name: `Renamed Integration Department ${prefix}` })
      .expect(200);
    assert.equal(renamedDepartment.body.item.name, `Renamed Integration Department ${prefix}`);
    assert.ok((await request(app).get('/api/departments').expect(200)).body.items
      .some((department) => department.name === `Renamed Integration Department ${prefix}`));
    await admin
      .put(`/api/admin/departments/${departmentId}`)
      .send({ name: 'animal science' })
      .expect(409);
    await admin
      .post('/api/admin/departments')
      .send({ name: `Delete Candidate ${prefix}` })
      .expect(201)
      .then((response) => { deletableDepartmentId = response.body.item.id; });
    await request(app).delete(`/api/admin/departments/${deletableDepartmentId}`).expect(401);
    await admin.delete(`/api/admin/departments/${deletableDepartmentId}`).expect(204);
    deletableDepartmentId = null;
    await admin.delete('/api/admin/departments/not-a-uuid').expect(400);
    const inactiveDepartment = await admin
      .post('/api/admin/departments')
      .send({ name: `Inactive Integration Department ${prefix}` })
      .expect(201);
    inactiveDepartmentId = inactiveDepartment.body.item.id;
    await admin
      .patch(`/api/admin/departments/${inactiveDepartmentId}/status`)
      .send({ isActive: false })
      .expect(200)
      .then((response) => assert.equal(response.body.item.isActive, false));
    const activeDepartments = await request(app).get('/api/departments').expect(200);
    assert.equal(activeDepartments.body.items.some((department) => department.id === inactiveDepartmentId), false);
    await admin
      .patch(`/api/admin/departments/${inactiveDepartmentId}/status`)
      .send({ isActive: true })
      .expect(200)
      .then((response) => assert.equal(response.body.item.isActive, true));
    const reactivatedDepartments = await request(app).get('/api/departments').expect(200);
    assert.ok(reactivatedDepartments.body.items.some((department) => department.id === inactiveDepartmentId));
    await admin
      .patch(`/api/admin/departments/${inactiveDepartmentId}/status`)
      .send({ isActive: false })
      .expect(200);

    await admin
      .post('/api/admin/locations/regions')
      .send({ name: `Integration Region ${prefix}` })
      .expect(201)
      .then((response) => { regionId = response.body.item.id; });
    await admin
      .post('/api/admin/locations/regions')
      .send({ name: `Mismatched Region ${prefix}` })
      .expect(201)
      .then((response) => { mismatchedRegionId = response.body.item.id; });
    await admin
      .post('/api/admin/locations/zones')
      .send({ name: `Integration Zone ${prefix}`, regionId })
      .expect(201)
      .then((response) => { zoneId = response.body.item.id; });
    await admin
      .post('/api/admin/locations/woredas')
      .send({ name: `Integration Woreda ${prefix}`, zoneId })
      .expect(201)
      .then((response) => { woredaId = response.body.item.id; });

    const publicRegions = await request(app).get('/api/locations/regions').expect(200);
    assert.ok(publicRegions.body.items.some((region) => region.id === regionId));
    const publicZones = await request(app).get('/api/locations/zones').query({ regionId }).expect(200);
    assert.ok(publicZones.body.items.some((zone) => zone.id === zoneId));
    const publicWoredas = await request(app).get('/api/locations/woredas').query({ zoneId }).expect(200);
    assert.ok(publicWoredas.body.items.some((woreda) => woreda.id === woredaId));

    const registration = {
      firstName,
      middleName: `Middle${nameSuffix}`,
      lastName: 'Test Student',
      phoneNumber,
      email: null,
      departmentId,
      yearLevel: '1st Year',
      gender: 'M',
      regionId,
      zoneId,
      woredaId,
      password,
    };
    const publicRegistration = {
      firstName: `Public${nameSuffix}`,
      middleName: `Middle${nameSuffix}`,
      lastName: registration.lastName,
      email: `public-${prefix}@example.test`,
      phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
      departmentId,
      yearLevel: '1st Year',
      gender: 'F',
      regionName: `  integration region ${prefix}  `,
      zoneName: `  integration zone ${prefix}  `,
      woredaName: `  integration woreda ${prefix}  `,
      password,
    };
    const newLocationRegistration = await request(app)
      .post('/api/auth/register')
      .send({
        ...publicRegistration,
        firstName: `NewLocation${nameSuffix}`,
        email: `${prefix}-new-location@example.test`,
        phoneNumber: `07${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
        regionName: `New Region ${prefix}`,
        zoneName: `New Zone ${prefix}`,
        woredaName: `New Woreda ${prefix}`,
      })
      .expect(201);
    newLocationStudentId = newLocationRegistration.body.student.id;
    newRegionId = newLocationRegistration.body.student.regionId;
    newZoneId = newLocationRegistration.body.student.zoneId;
    newWoredaId = newLocationRegistration.body.student.woredaId;
    assert.ok(newRegionId && newZoneId && newWoredaId);
    assert.equal(
      Number((await database.query(
        'SELECT count(*)::int AS count FROM regions WHERE lower(name) = lower($1)',
        [`New Region ${prefix}`],
      )).rows[0].count),
      1,
    );
    await request(app)
      .post('/api/auth/register')
      .send({ ...publicRegistration, role: 'admin' })
      .expect(400);
    const publicCreated = await request(app)
      .post('/api/auth/register')
      .send(publicRegistration)
      .expect(201);
    publicStudentId = publicCreated.body.student.id;
    assert.ok(publicCreated.body.student.username);
    assert.equal(Object.hasOwn(publicCreated.body.student, 'title'), false);
    assert.equal(publicCreated.body.student.middleName, publicRegistration.middleName);
    assert.equal(publicCreated.body.student.email, publicRegistration.email);
    assert.equal(Object.hasOwn(publicCreated.body.student, 'age'), false);
    assert.equal(publicCreated.body.student.gender, 'F');
    assert.equal(publicCreated.body.student.yearLevel, '1st Year');
    const storedPublicDemographics = await database.query(
      'SELECT first_name, middle_name, last_name, email, gender, year_level, password_hash FROM students WHERE id = $1',
      [publicStudentId],
    );
    assert.equal(storedPublicDemographics.rows[0].first_name, publicRegistration.firstName);
    assert.equal(storedPublicDemographics.rows[0].middle_name, publicRegistration.middleName);
    assert.equal(storedPublicDemographics.rows[0].last_name, publicRegistration.lastName);
    assert.equal(storedPublicDemographics.rows[0].email, publicRegistration.email);
    assert.equal(storedPublicDemographics.rows[0].gender, 'F');
    assert.equal(storedPublicDemographics.rows[0].year_level, '1st Year');
    assert.notEqual(storedPublicDemographics.rows[0].password_hash, password);
    assert.equal(await bcrypt.compare(password, storedPublicDemographics.rows[0].password_hash), true);
    assert.equal(publicCreated.body.student.regionName, `Integration Region ${prefix}`);
    assert.equal(publicCreated.body.student.zoneName, `Integration Zone ${prefix}`);
    assert.equal(publicCreated.body.student.woredaName, `Integration Woreda ${prefix}`);
    const duplicateStudentUsername = await admin.put('/api/admin/settings/username').send({
      username: publicCreated.body.student.username,
      currentPassword: process.env.TEST_ADMIN_PASSWORD,
    }).expect(409);
    assert.equal(
      duplicateStudentUsername.body.details.fieldErrors.username,
      'That username is already in use.',
    );
    assert.equal(publicCreated.body.student.regionId, regionId);
    assert.equal(publicCreated.body.student.zoneId, zoneId);
    assert.equal(publicCreated.body.student.woredaId, woredaId);
    assert.equal(publicCreated.headers['set-cookie'], undefined);
    assert.equal(JSON.stringify(publicCreated.body).includes('password_hash'), false);
    assert.equal(JSON.stringify(publicCreated.body).includes(password), false);
    const duplicateRegistration = await request(app)
      .post('/api/auth/register')
      .send(publicRegistration)
      .expect(409);
    assert.equal(duplicateRegistration.body.message, 'Student already registered.');
    assert.equal(duplicateRegistration.body.details.existingStudentId, publicStudentId);
    assert.equal(duplicateRegistration.body.details.duplicateField, 'phoneNumber');

    const duplicateByNormalizedEmail = await request(app)
      .post('/api/auth/register')
      .send({
        ...publicRegistration,
        email: `  ${publicRegistration.email.toUpperCase()}  `,
        phoneNumber: `07${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
      })
      .expect(409);
    assert.equal(duplicateByNormalizedEmail.body.details.existingStudentId, publicStudentId);
    assert.equal(duplicateByNormalizedEmail.body.details.duplicateField, 'email');

    const duplicateByTrimmedPhone = await request(app)
      .post('/api/auth/register')
      .send({
        ...publicRegistration,
        email: `${prefix}-duplicate-phone@example.test`,
        phoneNumber: `  ${publicRegistration.phoneNumber}  `,
      })
      .expect(409);
    assert.equal(duplicateByTrimmedPhone.body.details.existingStudentId, publicStudentId);
    assert.equal(duplicateByTrimmedPhone.body.details.duplicateField, 'phoneNumber');

    for (const [path, body] of [
      ['/api/admin/students', publicRegistration],
      ['/api/admin/users', { ...publicRegistration, role: 'student' }],
    ]) {
      const duplicateAdminCreation = await admin.post(path).send(body).expect(409);
      assert.equal(duplicateAdminCreation.body.details.existingStudentId, publicStudentId);
    }

    await request(app)
      .post('/api/auth/register')
      .send({ ...publicRegistration, age: 21 })
      .expect(400);
    await request(app)
      .post('/api/auth/register')
      .send({ ...publicRegistration, dateOfBirth: '2000-01-01' })
      .expect(400);
    const { email: _missingEmail, ...missingPublicEmail } = publicRegistration;
    await request(app)
      .post('/api/auth/register')
      .send(missingPublicEmail)
      .expect(400);
    await request(app)
      .post('/api/auth/register')
      .send({ ...publicRegistration, gender: 'Female' })
      .expect(400);
    const { gender: _missingGender, ...missingPublicGender } = publicRegistration;
    await request(app)
      .post('/api/auth/register')
      .send(missingPublicGender)
      .expect(400);
    await request(app)
      .post('/api/auth/register')
      .send({ ...publicRegistration, departmentId: null })
      .expect(400);

    for (const [index, yearLevel] of testYearLevels.entries()) {
      const publicYearLevelStudent = await request(app).post('/api/auth/register').send({
        ...publicRegistration,
        firstName: `PublicLevel${String.fromCharCode(65 + index)}${nameSuffix}`,
        email: `${prefix}-year-${index}@example.test`,
        phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
        yearLevel,
        departmentId,
      }).expect(201);
      publicYearLevelStudentIds.push(publicYearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(publicYearLevelStudent.body.student, 'age'), false);
      assert.equal(publicYearLevelStudent.body.student.gender, 'F');
      assert.equal(publicYearLevelStudent.body.student.yearLevel, yearLevel);
      assert.equal(publicYearLevelStudent.body.student.departmentId, departmentId);
      assert.equal(JSON.stringify(publicYearLevelStudent.body).includes('password_hash'), false);
      assert.equal(JSON.stringify(publicYearLevelStudent.body).includes(password), false);
      const yearLevelList = await admin.get('/api/admin/students')
        .query({ yearLevel, pageSize: 200 })
        .expect(200);
      assert.ok(yearLevelList.body.items.some((item) => item.id === publicYearLevelStudent.body.student.id));
      const adminStudentView = await admin.get(`/api/admin/students/${publicYearLevelStudent.body.student.id}`).expect(200);
      assert.equal(Object.hasOwn(adminStudentView.body.student, 'age'), false);
      assert.equal(adminStudentView.body.student.gender, 'F');
      assert.equal(adminStudentView.body.student.yearLevel, yearLevel);
      const studentView = request.agent(app);
      await studentView.post('/api/auth/login').send({
        identifier: publicYearLevelStudent.body.student.firstName,
        password,
      }).expect(200);
      const ownStudentRecord = await studentView.get('/api/students/me').expect(200);
      assert.equal(ownStudentRecord.body.student.id, publicYearLevelStudent.body.student.id);
      assert.equal(ownStudentRecord.body.student.middleName, publicYearLevelStudent.body.student.middleName);
      assert.equal(Object.hasOwn(ownStudentRecord.body.student, 'password_hash'), false);
      await studentView.get('/api/student/profile').expect(403);
      const readOnlyInformation = await studentView.get('/api/students/me')
        .query({ studentId })
        .expect(200);
      assert.equal(readOnlyInformation.body.student.id, publicYearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(readOnlyInformation.body.student, 'age'), false);
      assert.equal(readOnlyInformation.body.student.gender, 'F');
      assert.equal(readOnlyInformation.body.student.yearLevel, yearLevel);
      assert.equal(JSON.stringify(readOnlyInformation.body).includes('password_hash'), false);
      await studentView.get(`/api/student/information/${studentId}`).expect(403);

      const currentStudent = ownStudentRecord.body.student;
      const renamedFirstName = `${currentStudent.firstName}Updated`;
      const updatedEmail = `${currentStudent.id}@example.test`;
      const profileUpdate = {
        firstName: renamedFirstName,
        middleName: currentStudent.middleName,
        lastName: currentStudent.lastName,
        email: updatedEmail,
        mobileNumber: currentStudent.mobileNumber,
        gender: currentStudent.gender,
        departmentId: currentStudent.departmentId,
        region: currentStudent.regionName,
        zone: currentStudent.zoneName,
        woreda: currentStudent.woredaName,
      };
      if (index === 0) {
        const selfServiceName = `${currentStudent.firstName}Self`;
        const changedName = await studentView.patch('/api/students/me/name')
          .send({
            firstName: selfServiceName,
            middleName: currentStudent.middleName,
            lastName: currentStudent.lastName,
          })
          .expect(200);
        assert.equal(changedName.body.student.firstName, selfServiceName);
        assert.equal(Object.hasOwn(changedName.body.student, 'password_hash'), false);
        const adminNameView = await admin.get(`/api/admin/students/${currentStudent.id}`).expect(200);
        assert.equal(adminNameView.body.student.firstName, selfServiceName);
        await studentView.patch('/api/students/me/name')
          .send({
            firstName: selfServiceName,
            middleName: currentStudent.middleName,
            lastName: currentStudent.lastName,
            id: 'another-student',
          })
          .expect(400);
      }
      if (index === 0) {
        await studentView.patch('/api/students/me')
          .send({ ...profileUpdate, yearLevel: '2nd Year' })
          .expect(400);
      }
      const updatedProfile = await studentView.patch('/api/students/me')
        .send(profileUpdate)
        .expect(200);
      assert.equal(updatedProfile.body.student.firstName, renamedFirstName);
      assert.equal(updatedProfile.body.student.email, updatedEmail);
      assert.equal(updatedProfile.body.student.yearLevel, yearLevel);
      assert.equal(Object.hasOwn(updatedProfile.body.student, 'password_hash'), false);
      await studentView.put('/api/students/me')
        .send(profileUpdate)
        .expect(200);
      await studentView.patch(`/api/students/${studentId}`)
        .send(profileUpdate)
        .expect(403);
      await studentView.patch('/api/students/me')
        .send({ ...profileUpdate, id: studentId, role: 'admin' })
        .expect(400);
      const updatedAdminView = await admin.get(`/api/admin/students/${currentStudent.id}`).expect(200);
      assert.equal(updatedAdminView.body.student.firstName, renamedFirstName);
      assert.equal(updatedAdminView.body.student.email, updatedEmail);

      if (index === 0) {
        const otherStudentSession = request.agent(app);
        await otherStudentSession.post('/api/auth/login')
          .send({ identifier: renamedFirstName, password })
          .expect(200);
        const wrongCurrentPassword = await studentView.patch('/api/students/me/password')
          .send({
            currentPassword: 'incorrect-current-password',
            newPassword: 'Changed Student Password 2026',
            confirmPassword: 'Changed Student Password 2026',
          })
          .expect(400);
        assert.equal(wrongCurrentPassword.body.message, 'Current password is incorrect.');
        assert.equal((await studentView.get('/api/students/me').expect(200)).body.student.id, currentStudent.id);

        const mismatchedPassword = await studentView.patch('/api/students/me/password')
          .send({
            currentPassword: password,
            newPassword: 'Changed Student Password 2026',
            confirmPassword: 'Different Student Password 2026',
          })
          .expect(400);
        assert.equal(mismatchedPassword.body.details.fieldErrors.confirmPassword[0], 'New password and confirmation do not match.');

        const changedStudentPassword = 'Changed Student Password 2026';
        const passwordChange = await studentView.patch('/api/students/me/password')
          .send({
            currentPassword: password,
            newPassword: changedStudentPassword,
            confirmPassword: changedStudentPassword,
          })
          .expect(200);
        assert.equal(passwordChange.body.message, 'Password changed.');
        assert.equal(JSON.stringify(passwordChange.body).includes(changedStudentPassword), false);
        assert.equal(JSON.stringify(passwordChange.body).includes('password_hash'), false);
        await studentView.get('/api/students/me').expect(200);
        await otherStudentSession.get('/api/students/me').expect(401);
        await request(app).post('/api/auth/login')
          .send({ identifier: renamedFirstName, password })
          .expect(401);
        const changedPasswordLogin = request.agent(app);
        await changedPasswordLogin.post('/api/auth/login')
          .send({ identifier: renamedFirstName, password: changedStudentPassword })
          .expect(200);
        await changedPasswordLogin.post('/api/auth/logout').expect(204);

        await studentView.patch('/api/students/me/password')
          .send({
            currentPassword: changedStudentPassword,
            newPassword: password,
            confirmPassword: password,
          })
          .expect(200);
        await request(app).post('/api/auth/login')
          .send({ identifier: renamedFirstName, password: changedStudentPassword })
          .expect(401);
      }

      await studentView.post('/api/auth/logout').expect(204);

      const renamedLogin = request.agent(app);
      await renamedLogin.post('/api/auth/login')
        .send({ identifier: renamedFirstName, password })
        .expect(200);
      assert.equal((await renamedLogin.get('/api/students/me').expect(200)).body.student.firstName, renamedFirstName);
      await renamedLogin.post('/api/auth/logout').expect(204);
    }

    try {
      await admin.put('/api/admin/settings/system-status').send({
        isOpen: false,
        closedMessage: 'Registration pause test.',
      }).expect(200);
      const closedLogin = await request(app).post('/api/auth/login').send({
        identifier: publicRegistration.firstName,
        password,
      }).expect(503);
      assert.equal(closedLogin.body.details.closedMessage, 'Registration pause test.');
      const closedRegistration = await request(app).post('/api/auth/register')
        .send({
          ...publicRegistration,
          firstName: `Closed${prefix}`,
          phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
        })
        .expect(503);
      assert.equal(closedRegistration.body.details.closedMessage, 'Registration pause test.');
      await admin.get('/api/admin/settings/system-status').expect(200);
    } finally {
      await admin.put('/api/admin/settings/system-status').send({
        isOpen: true,
        closedMessage: '',
      }).expect(200);
    }

    const userSummary = await admin.get('/api/admin/users/summary').expect(200);
    assert.ok(userSummary.body.summary.totalUsers >= 2);
    assert.ok(userSummary.body.summary.totalStudents >= 1);
    assert.ok(userSummary.body.summary.activeUsers >= 1);
    const userList = await admin.get('/api/admin/users').query({
      page: 1,
      pageSize: 1,
      search: publicRegistration.firstName,
      role: 'student',
      status: 'active',
      departmentId,
      gender: 'F',
      sortBy: 'firstName',
      sortOrder: 'asc',
    }).expect(200);
    assert.equal(userList.body.total, 1);
    assert.equal(userList.body.items[0].username, publicCreated.body.student.username);
    assert.equal(userList.body.items[0].role, 'student');
    assert.equal(userList.body.items[0].isActive, true);
    assert.equal(userList.body.items[0].gender, 'F');
    assert.equal(Object.hasOwn(userList.body.items[0], 'age'), false);
    assert.equal(JSON.stringify(userList.body).includes('password_hash'), false);
    const userDetails = await admin.get(`/api/admin/users/student/${publicStudentId}`).expect(200);
    assert.equal(userDetails.body.user.region.name, `Integration Region ${prefix}`);
    assert.equal(userDetails.body.user.isActive, true);
    assert.equal(userDetails.body.user.gender, 'F');
    assert.equal(Object.hasOwn(userDetails.body.user, 'age'), false);
    assert.equal(JSON.stringify(userDetails.body).includes('password_hash'), false);
    const studentInformation = await admin.get(`/api/admin/students/${publicStudentId}`).expect(200);
    const detailedStudent = studentInformation.body.student;
    for (const field of ['firstName', 'middleName', 'lastName', 'gender', 'email', 'phoneNumber', 'departmentName', 'yearLevel', 'regionName', 'zoneName', 'woredaName']) {
      assert.equal(detailedStudent[field], publicCreated.body.student[field], `missing or incorrect ${field} in student details`);
    }
    assert.equal(Object.hasOwn(detailedStudent, 'title'), false);
    assert.equal(detailedStudent.role, 'student');
    assert.equal(detailedStudent.username, publicCreated.body.student.username);
    assert.equal(detailedStudent.isActive, publicCreated.body.student.isActive);
    assert.equal(detailedStudent.registrationStatus, publicCreated.body.student.registrationStatus);
    assert.ok(detailedStudent.id);
    assert.ok(detailedStudent.registrationDate);
    assert.equal(Object.hasOwn(detailedStudent, 'birthDate'), false);
    assert.equal(JSON.stringify(studentInformation.body).includes('password_hash'), false);
    assert.equal(JSON.stringify(studentInformation.body).includes(password), false);
    const listedStudentRecords = await admin.get('/api/admin/students').query({
      search: publicRegistration.email,
      pageSize: 200,
    }).expect(200);
    const listedStudent = listedStudentRecords.body.items.find((item) => item.id === publicStudentId);
    assert.ok(listedStudent);
    for (const field of ['firstName', 'middleName', 'lastName', 'gender', 'email', 'phoneNumber', 'departmentName', 'yearLevel', 'regionName', 'zoneName', 'woredaName']) {
      assert.equal(listedStudent[field], publicCreated.body.student[field], `missing or incorrect ${field} in student list`);
    }
    assert.ok(listedStudent.registrationDate);
    assert.equal(JSON.stringify(listedStudentRecords.body).includes('password_hash'), false);
    assert.equal(JSON.stringify(listedStudentRecords.body).includes(password), false);

    const managedRegistration = {
      firstName: `Managed${nameSuffix}`,
      middleName: `Middle${nameSuffix}`,
      lastName: 'Account',
      email: `managed-admin-${prefix}@example.test`,
      phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
      gender: 'M',
      departmentId,
      yearLevel: '1st Year',
      regionName: `Managed Region ${prefix}`,
      zoneName: `Managed Zone ${prefix}`,
      woredaName: `Managed Woreda ${prefix}`,
      password: 'Managed-Admin!2026',
    };
    const { password: managedAdminPassword, ...managedProfile } = managedRegistration;
    const createdAdminAccount = await admin.post('/api/admin/users')
      .send({ ...managedRegistration, role: 'admin' })
      .expect(201);
    managedAdminId = createdAdminAccount.body.user.id;
    assert.equal(createdAdminAccount.body.user.role, 'admin');
    assert.equal(createdAdminAccount.body.user.canManageRoles, undefined);
    const persistedManagedAdmin = await database.query(
      'SELECT password_hash, first_name, middle_name, last_name, gender, department_id, year_level FROM admins WHERE id = $1',
      [managedAdminId],
    );
    assert.equal(persistedManagedAdmin.rowCount, 1);
    assert.equal(await bcrypt.compare(managedAdminPassword, persistedManagedAdmin.rows[0].password_hash), true);
    assert.equal(persistedManagedAdmin.rows[0].department_id, departmentId);
    assert.equal(persistedManagedAdmin.rows[0].year_level, managedRegistration.yearLevel);
    const managedAdminDetails = await admin.get(`/api/admin/users/admin/${managedAdminId}`).expect(200);
    assert.equal(managedAdminDetails.body.user.middleName, managedRegistration.middleName);
    assert.equal(managedAdminDetails.body.user.yearLevel, managedRegistration.yearLevel);
    const updatedManagedAdmin = await admin.put(`/api/admin/users/admin/${managedAdminId}`)
      .send({ ...managedProfile, lastName: `Updated${nameSuffix}` })
      .expect(200);
    assert.equal(updatedManagedAdmin.body.user.lastName, `Updated${nameSuffix}`);

    const createdManagedStudent = await admin.post('/api/admin/users')
      .send({
        ...managedRegistration,
        firstName: `ManagedStudent${nameSuffix}`,
        email: `managed-student-${prefix}@example.test`,
        phoneNumber: `07${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
        password: 'Managed-Student!2026',
      })
      .expect(201);
    managedStudentId = createdManagedStudent.body.user.id;
    assert.equal(createdManagedStudent.body.user.role, 'student');
    const persistedManagedStudent = await database.query(
      'SELECT password_hash FROM students WHERE id = $1',
      [managedStudentId],
    );
    assert.equal(await bcrypt.compare('Managed-Student!2026', persistedManagedStudent.rows[0].password_hash), true);

    await admin.post('/api/admin/users/bulk/deactivate').send({
      users: [
        { role: 'admin', id: managedAdminId },
        { role: 'student', id: managedStudentId },
      ],
    }).expect(200).then((response) => assert.equal(response.body.count, 2));
    const bulkDeactivated = await database.query(
      `SELECT
         (SELECT is_active FROM admins WHERE id = $1) AS admin_active,
         (SELECT is_active FROM students WHERE id = $2) AS student_active`,
      [managedAdminId, managedStudentId],
    );
    assert.deepEqual(bulkDeactivated.rows[0], { admin_active: false, student_active: false });
    await admin.post('/api/admin/users/bulk/activate').send({
      users: [
        { role: 'student', id: managedStudentId },
        { role: 'admin', id: managedAdminId },
      ],
    }).expect(200).then((response) => assert.equal(response.body.count, 2));
    await admin.post('/api/admin/users/bulk/deactivate').send({
      users: [
        { role: 'admin', id: initialAdminId },
        { role: 'student', id: managedStudentId },
      ],
    }).expect(409);
    const protectedBulkState = await database.query(
      'SELECT is_active FROM students WHERE id = $1',
      [managedStudentId],
    );
    assert.equal(protectedBulkState.rows[0].is_active, true);

    const addedAdmin = request.agent(app);
    const addedAdminLogin = await addedAdmin.post('/api/auth/login')
      .send({ identifier: createdAdminAccount.body.user.username, password: managedRegistration.password })
      .expect(200);
    assert.equal(addedAdminLogin.body.user.role, 'admin');
    assert.equal(addedAdminLogin.body.user.canManageRoles, false);
    await addedAdmin.get('/api/admin/users/summary').expect(200);
    await addedAdmin.post('/api/admin/users')
      .send({
        ...managedRegistration,
        firstName: `Denied${nameSuffix}`,
        email: `denied-admin-${prefix}@example.test`,
        phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
        role: 'admin',
      })
      .expect(403);
    await admin.delete(`/api/admin/users/admin/${managedAdminId}`).expect(204);
    managedAdminId = null;
    await addedAdmin.get('/api/admin/users/summary').expect(401);

    await request(app)
      .post('/api/auth/register')
      .send(publicRegistration)
      .expect(409);
    await request(app).get('/api/auth/me').expect(401);
    await publicStudent
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password: 'wrong-password' })
      .expect(401);
    const firstNameStudentLogin = await publicStudent
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password })
      .expect(200);
    await publicStudent.get('/api/admin/users').expect(403);
    await publicStudent.get('/api/admin/settings/profile').expect(403);
    await publicStudent.get('/api/admin/departments').expect(403);
    await publicStudent.post('/api/admin/departments').send({
      name: `Unauthorized Department ${prefix}`,
    }).expect(403);
    await publicStudent.delete(`/api/admin/departments/${departmentId}`).expect(403);
    assert.equal(firstNameStudentLogin.body.user.role, 'student');
    assert.equal(firstNameStudentLogin.body.redirectTo, '/student/dashboard');
    assert.equal(firstNameStudentLogin.body.user.username, publicCreated.body.student.username);
    assert.equal((await publicStudent.get('/api/auth/me').expect(200)).body.user.role, 'student');
    await publicStudent.get('/api/student/profile').expect(403);
    const ownDetails = await publicStudent.get('/api/students/me').expect(200);
    assert.equal(ownDetails.body.student.id, publicStudentId);
    assert.equal(ownDetails.body.student.middleName, publicRegistration.middleName);
    assert.equal(ownDetails.body.student.email, publicRegistration.email);
    assert.equal(ownDetails.body.student.mobileNumber, publicRegistration.phoneNumber);
    assert.equal(JSON.stringify(ownDetails.body).includes('password_hash'), false);
    await publicStudent.get('/api/students').expect(403);
    await publicStudent.get(`/api/students/${studentId}`).expect(403);
    await publicStudent.get('/api/students/export').expect(403);
    await publicStudent.put(`/api/students/${studentId}`).send({}).expect(403);
    await publicStudent.delete(`/api/students/${studentId}`).expect(403);
    await publicStudent.put('/api/student/profile').send({}).expect(403);
    await publicStudent.get(`/api/student/profile/${studentId}`).expect(403);
    await publicStudent.get('/api/student/locations/regions').expect(403);
    await publicStudent.get('/api/admin/students').expect(403);
    await publicStudent.get('/api/student/dashboard').expect(403);
    await publicStudent.post('/api/auth/logout').expect(204);
    await publicStudent.get('/api/auth/me').expect(401);

    await admin.post('/api/admin/students').send({
      ...registration,
      departmentId: inactiveDepartmentId,
    }).expect(400);

    await admin.post('/api/admin/students').send({
      ...registration,
      age: 21,
    }).expect(400);
    await admin.post('/api/admin/students').send({
      ...registration,
      gender: 'Female',
    }).expect(400);
    const { gender: _gender, ...registrationWithoutGender } = registration;
    await admin.post('/api/admin/students').send(registrationWithoutGender).expect(400);
    const { yearLevel: _yearLevel, ...registrationWithoutYearLevel } = registration;
    await admin.post('/api/admin/students').send(registrationWithoutYearLevel).expect(400);
    await admin.post('/api/admin/students').send({
      ...registration,
      departmentId: null,
    }).expect(400);

    const created = await admin.post('/api/admin/students').send(registration).expect(201);
    studentId = created.body.student.id;
    assert.equal(created.body.student.phoneNumber, phoneNumber);
    assert.equal(Object.hasOwn(created.body.student, 'age'), false);
    assert.equal(created.body.student.gender, 'M');
    assert.equal(created.body.student.yearLevel, '1st Year');
    assert.equal(created.body.student.departmentName, `Renamed Integration Department ${prefix}`);
    const departmentRename = await admin.put(`/api/admin/departments/${departmentId}`).send({
      name: `Final Department Name ${prefix}`,
      isActive: true,
    }).expect(200);
    assert.equal(departmentRename.body.item.isActive, true);
    const linkedStudent = await admin.get(`/api/admin/students/${studentId}`).expect(200);
    assert.equal(linkedStudent.body.student.departmentId, departmentId);
    assert.equal(Object.hasOwn(linkedStudent.body.student, 'age'), false);
    assert.equal(linkedStudent.body.student.gender, 'M');
    assert.equal(linkedStudent.body.student.yearLevel, '1st Year');
    assert.equal(linkedStudent.body.student.departmentName, `Final Department Name ${prefix}`);
    assert.ok((await request(app).get('/api/departments').expect(200)).body.items
      .some((department) => department.name === `Final Department Name ${prefix}`));
    assert.equal(JSON.stringify(created.body).includes('password_hash'), false);
    assert.equal(JSON.stringify(created.body).includes(password), false);

    for (const [index, yearLevel] of testYearLevels.entries()) {
      const yearLevelStudent = await admin.post('/api/admin/students').send({
        ...registration,
        firstName: `${firstName}Level${index}`,
        phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
        yearLevel,
      }).expect(201);
      yearLevelStudentIds.push(yearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(yearLevelStudent.body.student, 'age'), false);
      assert.equal(yearLevelStudent.body.student.gender, 'M');
      assert.equal(yearLevelStudent.body.student.yearLevel, yearLevel);
      assert.equal(yearLevelStudent.body.student.departmentId, departmentId);
      assert.equal(JSON.stringify(yearLevelStudent.body).includes('password_hash'), false);
      assert.equal(JSON.stringify(yearLevelStudent.body).includes(password), false);

      const filteredYearLevel = await admin.get('/api/admin/students')
        .query({ yearLevel, pageSize: 200 })
        .expect(200);
      assert.ok(filteredYearLevel.body.items.some((item) => item.id === yearLevelStudent.body.student.id));
      const yearLevelDetails = await admin.get(`/api/admin/students/${yearLevelStudent.body.student.id}`).expect(200);
      assert.equal(Object.hasOwn(yearLevelDetails.body.student, 'age'), false);
      assert.equal(yearLevelDetails.body.student.yearLevel, yearLevel);
      assert.equal(yearLevelDetails.body.student.departmentId, departmentId);
      assert.equal(JSON.stringify(yearLevelDetails.body).includes('password_hash'), false);
      assert.equal(JSON.stringify(yearLevelDetails.body).includes(password), false);
    }

    await admin.post('/api/admin/students').send({
      ...registration,
      firstName: `${firstName}Other`,
    }).expect(409);

    await admin.post('/api/admin/students').send({
      ...registration,
      phoneNumber: `09${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`,
      regionId: mismatchedRegionId,
    }).expect(400);

    const invalidStudentLogin = await request(app)
      .post('/api/auth/login')
      .send({ identifier: firstName, password: 'wrong-password' })
      .expect(401);
    assert.equal(invalidStudentLogin.body.message, 'Invalid username/first name or password');

    await student
      .post('/api/auth/login')
      .send({ identifier: firstName, password })
      .expect(200);
    const studentAccount = await student.get('/api/students/me').expect(200);
    assert.equal(studentAccount.body.student.id, studentId);
    assert.equal(JSON.stringify(studentAccount.body).includes('password_hash'), false);
    await student.put('/api/auth/student/account').send({ username: `User${prefix}` }).expect(403);
    await student.put('/api/auth/student/password')
      .send({ currentPassword: password, newPassword: 'Changed-Student!2026' })
      .expect(403);
    const usernameLogin = request.agent(app);
    await usernameLogin.post('/api/auth/login')
      .send({ identifier: studentAccount.body.student.username, password })
      .expect(401);
    const secondPhone = `07${randomBytes(4).readUInt32BE(0).toString().slice(-8).padStart(8, '0')}`;
    const secondStudentPassword = 'Second-Student!2026';
    const secondStudent = await admin.post('/api/admin/students').send({
      ...registration,
      password: secondStudentPassword,
      phoneNumber: secondPhone,
    }).expect(201);
    duplicateNameStudentId = secondStudent.body.student.id;
    const duplicateStudent = request.agent(app);
    await duplicateStudent.post('/api/auth/login')
      .send({ identifier: `  ${firstName.toUpperCase()}  `, password: secondStudentPassword })
      .expect(200);
    assert.equal((await duplicateStudent.get('/api/students/me').expect(200)).body.student.id, duplicateNameStudentId);
    await duplicateStudent.put('/api/auth/student/account')
      .send({ username: studentAccount.body.student.username.toUpperCase() })
      .expect(403);
    await duplicateStudent.post('/api/auth/logout').expect(204);
    const firstMatchingName = request.agent(app);
    await firstMatchingName.post('/api/auth/login')
      .send({ identifier: firstName, password })
      .expect(200);
    assert.equal((await firstMatchingName.get('/api/students/me').expect(200)).body.student.id, studentId);
    await firstMatchingName.post('/api/auth/logout').expect(204);

    const filtered = await admin
      .get('/api/admin/students')
      .query({
        page: 1,
        pageSize: 10,
        search: firstName,
        departmentId,
        sortBy: 'firstName',
        sortOrder: 'asc',
      })
      .expect(200);
    await admin.get('/api/admin/students').query({ age: 21 }).expect(400);
    assert.equal(filtered.body.total, 2);
    assert.equal(filtered.body.items.length, 2);
    assert.ok(filtered.body.items[0].registrationDate);
    assert.ok(filtered.body.items[0].studentId);
    assert.equal(filtered.body.items[0].role, 'student');
    assert.ok(filtered.body.items[0].createdAt);
    assert.ok(filtered.body.items[0].updatedAt);
    assert.equal(filtered.body.items[0].departmentId, departmentId);
    assert.equal(filtered.body.items[0].region.name, `Integration Region ${prefix}`);
    assert.equal(filtered.body.items[0].zone.name, `Integration Zone ${prefix}`);
    assert.equal(filtered.body.items[0].woreda.name, `Integration Woreda ${prefix}`);
    const firstStudentPage = await admin.get('/api/admin/students').query({
      page: 1,
      pageSize: 1,
      search: firstName,
      departmentId,
      sortBy: 'firstName',
      sortOrder: 'asc',
    }).expect(200);
    const secondStudentPage = await admin.get('/api/admin/students').query({
      page: 2,
      pageSize: 1,
      search: firstName,
      departmentId,
      sortBy: 'firstName',
      sortOrder: 'asc',
    }).expect(200);
    assert.equal(firstStudentPage.body.total, 2);
    assert.equal(firstStudentPage.body.items.length, 1);
    assert.equal(secondStudentPage.body.items.length, 1);
    assert.notEqual(firstStudentPage.body.items[0].id, secondStudentPage.body.items[0].id);
    assert.equal((await admin.get('/api/admin/students').query({
      search: phoneNumber,
      departmentId,
    }).expect(200)).body.total, 1);

    const detail = await admin.get(`/api/admin/students/${studentId}`).expect(200);
    assert.equal(detail.body.student.id, studentId);
    assert.equal(detail.body.student.studentId, studentId);
    assert.equal(detail.body.student.role, 'student');
    assert.equal(Object.hasOwn(detail.body.student, 'title'), false);
    assert.equal(detail.body.student.firstName, firstName);
    assert.equal(detail.body.student.middleName, registration.middleName);
    assert.equal(detail.body.student.lastName, registration.lastName);
    assert.equal(detail.body.student.email, null);
    assert.equal(detail.body.student.phoneNumber, phoneNumber);
    assert.equal(detail.body.student.gender, registration.gender);
    assert.equal(detail.body.student.departmentId, departmentId);
    assert.equal(detail.body.student.departmentName, `Final Department Name ${prefix}`);
    assert.equal(detail.body.student.yearLevel, registration.yearLevel);
    assert.equal(detail.body.student.region.name, `Integration Region ${prefix}`);
    assert.equal(detail.body.student.zone.name, `Integration Zone ${prefix}`);
    assert.equal(detail.body.student.woreda.name, `Integration Woreda ${prefix}`);
    assert.ok(detail.body.student.registrationDate);
    assert.ok(detail.body.student.createdAt);
    assert.ok(detail.body.student.updatedAt);
    assert.equal(Object.hasOwn(detail.body.student, 'birthDate'), false);
    assert.equal(detail.body.student.registrationStatus, 'Registered');
    assert.equal(JSON.stringify(detail.body).includes('password_hash'), false);
    assert.equal(JSON.stringify(detail.body).includes(password), false);

    const filteredYearLevel = await admin.get('/api/admin/students')
      .query({ yearLevel: registration.yearLevel, pageSize: 200 })
      .expect(200);
    assert.ok(filteredYearLevel.body.items.some((item) => item.id === studentId));

    const updatedStudent = await admin.put(`/api/admin/students/${studentId}`).send({
      firstName,
      middleName: registration.middleName,
      lastName: registration.lastName,
      email: registration.email,
      phoneNumber,
      departmentId,
      yearLevel: '2nd Year',
      regionName: `  Edited Region ${prefix}  `,
      zoneName: `  Edited Zone ${prefix}  `,
      woredaName: `  Edited Woreda ${prefix}  `,
      registrationStatus: 'Registered',
      gender: 'F',
    }).expect(200);
    assert.equal(updatedStudent.body.student.registrationStatus, 'Registered');
    assert.equal(Object.hasOwn(updatedStudent.body.student, 'age'), false);
    assert.equal(updatedStudent.body.student.gender, 'F');
    assert.equal(updatedStudent.body.student.regionName, `Edited Region ${prefix}`);
    assert.equal(updatedStudent.body.student.zoneName, `Edited Zone ${prefix}`);
    assert.equal(updatedStudent.body.student.woredaName, `Edited Woreda ${prefix}`);
    assert.equal(updatedStudent.body.student.firstName, firstName);
    assert.equal(updatedStudent.body.student.middleName, registration.middleName);
    assert.equal(updatedStudent.body.student.lastName, registration.lastName);
    assert.equal(updatedStudent.body.student.email, registration.email);
    assert.equal(updatedStudent.body.student.phoneNumber, phoneNumber);
    assert.equal(updatedStudent.body.student.yearLevel, '2nd Year');
    assert.equal(updatedStudent.body.student.departmentName, `Final Department Name ${prefix}`);
    const academicUpdateAudit = await database.query(
      `SELECT metadata->>'yearLevel' AS "yearLevel"
       FROM audit_logs
       WHERE action = 'student.updated' AND entity_type = 'student' AND entity_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [studentId],
    );
    assert.equal(academicUpdateAudit.rows[0]?.yearLevel, '2nd Year');
    const reportSource = await admin.get('/api/admin/students').query({
      page: 1,
      pageSize: 200,
      search: firstName,
      departmentId,
      sortBy: 'firstName',
      sortOrder: 'asc',
    }).expect(200);
    const exportedStudent = reportSource.body.items.find((item) => item.id === studentId);
    assert.ok(exportedStudent);
    assert.equal(exportedStudent.region.name, `Edited Region ${prefix}`);
    assert.equal(exportedStudent.zone.name, `Edited Zone ${prefix}`);
    assert.equal(exportedStudent.woreda.name, `Edited Woreda ${prefix}`);
    assert.equal(Object.hasOwn(exportedStudent, 'age'), false);
    assert.equal(exportedStudent.gender, 'F');
    assert.equal(exportedStudent.firstName, firstName);
    assert.equal(exportedStudent.middleName, registration.middleName);
    assert.equal(exportedStudent.lastName, registration.lastName);
    assert.equal(exportedStudent.email, registration.email);
    assert.equal(exportedStudent.phoneNumber, phoneNumber);
    assert.equal(exportedStudent.yearLevel, '2nd Year');
    assert.equal(exportedStudent.departmentName, `Final Department Name ${prefix}`);
    const filteredFemaleStudents = await admin.get('/api/admin/students')
      .query({ gender: 'F', search: 'Female' })
      .expect(200);
    assert.ok(filteredFemaleStudents.body.items.some((item) => item.id === studentId));
    const filteredFemaleUsers = await admin.get('/api/admin/users')
      .query({ role: 'student', gender: 'F' })
      .expect(200);
    assert.ok(filteredFemaleUsers.body.items.some((item) => item.id === studentId && item.gender === 'F'));

    const dashboard = await admin.get('/api/admin/dashboard/analytics').expect(200);
    const analytics = dashboard.body.analytics;
    assert.ok(analytics.departmentStatistics.find((item) => item.id === departmentId)?.studentCount >= 2);
    assert.ok(analytics.departmentStatistics.find((item) => item.name === 'Animal Science' && item.studentCount === 0));
    assert.equal(analytics.departmentStatistics.length, 20);
    const departmentTotals = await admin.get('/api/admin/dashboard/statistics').expect(200);
    assert.equal(departmentTotals.body.statistics.totalDepartments, 20);
    assert.equal(departmentTotals.body.statistics.activeDepartments, 19);
    assert.equal(departmentTotals.body.statistics.inactiveDepartments, 1);
    assert.ok(analytics.regionStatistics.find((item) => item.id === regionId)?.studentCount >= 2);
    const genderCounts = await database.query(
      'SELECT gender, count(*)::int AS "studentCount" FROM students GROUP BY gender ORDER BY gender NULLS LAST',
    );
    assert.deepEqual(analytics.genderStatistics, genderCounts.rows);
    const recentStudent = analytics.recentRegistrations.find((item) => item.id === studentId);
    assert.ok(recentStudent);
    assert.equal(Object.hasOwn(recentStudent, 'age'), false);
    assert.equal(recentStudent.gender, 'F');
    assert.ok(analytics.recentRegistrations.some((item) => item.id === duplicateNameStudentId));
    assert.equal(analytics.registrationTrends.length, 12);
    assert.ok(analytics.registrationTrends.reduce((sum, item) => sum + item.registrations, 0) >= 2);

    const profile = await student.get('/api/students/me').expect(200);
    assert.equal(profile.body.student.id, studentId);
    assert.equal(Object.hasOwn(profile.body.student, 'age'), false);
    assert.equal(profile.body.student.gender, 'F');
    assert.equal(profile.body.student.yearLevel, '1st Year');
    assert.equal(profile.body.student.departmentId, departmentId);
    await student.get('/api/student/profile').expect(403);
    await student.get('/api/admin/students').expect(403);
    await student.get('/api/admin/contact-messages').expect(403);

    await student
      .put('/api/auth/student/password')
      .send({ currentPassword: password, newPassword: newStudentPassword })
      .expect(403);
    await student.post('/api/auth/logout').expect(204);
    await student.get('/api/auth/me').expect(401);
    await student
      .post('/api/auth/login')
      .send({ identifier: firstName, password })
      .expect(200);
    const persistedProfile = await student.get('/api/students/me').expect(200);
    assert.equal(persistedProfile.body.student.id, studentId);
    await database.query(
      `UPDATE app_sessions SET expires_at = now() - interval '1 second' WHERE student_id = $1`,
      [studentId],
    );
    await student.get('/api/students/me').expect(401);

    const initialAdmin = await database.query(
      'SELECT id FROM admins ORDER BY created_at, id LIMIT 1',
    );
    assert.equal(initialAdmin.rowCount, 1);
    const deleteReferencedDepartment = await admin.delete(`/api/admin/departments/${departmentId}`).expect(409);
    assert.match(deleteReferencedDepartment.body.message, /deactivate/i);
    const remainingDepartmentStudents = await database.query(
      'SELECT count(*)::int AS total FROM students WHERE department_id = $1',
      [departmentId],
    );
    assert.ok(remainingDepartmentStudents.rows[0].total >= 1);
    const initialAdminId = initialAdmin.rows[0].id;
    const protectedAdmin = await admin.get(`/api/admin/users/admin/${initialAdminId}`).expect(200);
    assert.equal(protectedAdmin.body.user.isProtected, true);
    await admin.patch(`/api/admin/users/admin/${initialAdminId}/status`)
      .send({ isActive: false })
      .expect(409);
    await admin.delete(`/api/admin/users/admin/${initialAdminId}`).expect(409);

    const resetPassword = 'Student-Reset!2026';
    const passwordReset = await admin
      .post(`/api/admin/users/student/${publicStudentId}/password-reset`)
      .send({ password: resetPassword })
      .expect(200);
    assert.equal(JSON.stringify(passwordReset.body).includes(resetPassword), false);
    assert.equal(JSON.stringify(passwordReset.body).includes('password_hash'), false);
    const wrongResetLogin = await request(app)
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password })
      .expect(401);
    assert.equal(wrongResetLogin.body.message, 'Invalid username/first name or password');
    const activeStudent = request.agent(app);
    const resetLogin = await activeStudent
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password: resetPassword })
      .expect(200);
    assert.equal(resetLogin.body.user.role, 'student');

    await admin.patch(`/api/admin/users/student/${publicStudentId}/status`)
      .send({ isActive: false })
      .expect(200);
    await activeStudent.get('/api/students/me').expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password: resetPassword })
      .expect(401);
    await admin.patch(`/api/admin/users/student/${publicStudentId}/status`)
      .send({ isActive: true })
      .expect(200);
    await activeStudent
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password: resetPassword })
      .expect(200);

    await admin.delete(`/api/admin/users/student/${duplicateNameStudentId}`).expect(204);
    duplicateNameStudentId = null;

    const staleAdminSession = request.agent(app);
    await staleAdminSession.post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
    await admin.put('/api/admin/password').send({
      currentPassword: process.env.TEST_ADMIN_PASSWORD,
      newPassword: changedAdminPassword,
    }).expect(200);
    await staleAdminSession.get('/api/admin/users/summary').expect(401);
    await request(app).post('/api/auth/login').send({
      identifier: process.env.TEST_ADMIN_USERNAME,
      password: process.env.TEST_ADMIN_PASSWORD,
    }).expect(401);
    const changedAdminSession = request.agent(app);
    await changedAdminSession.post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: changedAdminPassword })
      .expect(200);
    await changedAdminSession.post('/api/auth/logout').expect(204);
    await admin.put('/api/auth/admin/password').send({
      currentPassword: changedAdminPassword,
      newPassword: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    await admin.get('/api/admin/users/summary').expect(200);

    await admin.post('/api/auth/logout').expect(204);
    await admin.get('/api/auth/me').expect(401);
    await admin
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
  } finally {
    if (contactMessageId) await database.query('DELETE FROM contact_messages WHERE id = $1', [contactMessageId]);
    if (deletableDepartmentId) await database.query('DELETE FROM departments WHERE id = $1', [deletableDepartmentId]);
    if (managedAdminId) await database.query('DELETE FROM admins WHERE id = $1', [managedAdminId]);
    for (const id of [managedStudentId, publicStudentId, newLocationStudentId, duplicateNameStudentId, studentId, ...yearLevelStudentIds, ...publicYearLevelStudentIds]) {
      if (id) await database.query('DELETE FROM students WHERE id = $1', [id]);
    }
    if (newWoredaId) await database.query('DELETE FROM woredas WHERE id = $1', [newWoredaId]);
    if (newZoneId) await database.query('DELETE FROM zones WHERE id = $1', [newZoneId]);
    if (newRegionId) await database.query('DELETE FROM regions WHERE id = $1', [newRegionId]);
    if (woredaId) await database.query('DELETE FROM woredas WHERE id = $1', [woredaId]);
    if (zoneId) await database.query('DELETE FROM zones WHERE id = $1', [zoneId]);
    if (mismatchedRegionId) await database.query('DELETE FROM regions WHERE id = $1', [mismatchedRegionId]);
    if (regionId) await database.query('DELETE FROM regions WHERE id = $1', [regionId]);
    if (inactiveDepartmentId) await database.query('DELETE FROM departments WHERE id = $1', [inactiveDepartmentId]);
    if (departmentId) {
      await database.query('DELETE FROM departments WHERE id = $1', [departmentId]);
    }
    if (originalAdminProfile) {
      const restoredPasswordHash = await bcrypt.hash(process.env.TEST_ADMIN_PASSWORD, 12);
      await database.query(
        `UPDATE admins
         SET first_name = $1, last_name = $2, username = $3, password_hash = $4
         WHERE id = $5`,
        [
          originalAdminProfile.firstName,
          originalAdminProfile.lastName,
          originalAdminProfile.username,
          restoredPasswordHash,
          originalAdminProfile.id,
        ],
      );
      await database.query('DELETE FROM app_sessions WHERE admin_id = $1', [originalAdminProfile.id]);
    }
    await admin.post('/api/auth/logout');
  }
});
