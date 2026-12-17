import 'dotenv/config';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import request from 'supertest';

const integrationConfigured = Boolean(
  process.env.TEST_DATABASE_URL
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
    applicationDatabaseUrl
    && databaseTarget(applicationDatabaseUrl) === databaseTarget(process.env.TEST_DATABASE_URL)
  ) {
    throw new Error('Integration tests require a test database distinct from DATABASE_URL.');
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

test('real PostgreSQL migration, CRUD, auth, and authorization workflow', {
  skip: integrationConfigured ? false : 'Set TEST_DATABASE_URL, TEST_ADMIN_USERNAME/PASSWORD, and TEST_SESSION_SECRET to run against the dedicated test database.',
}, async () => {
  const databaseName = process.env.TEST_DATABASE_NAME || 'student_registration';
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

  const expectedColumns = {
    admins: ['id', 'username', 'password_hash', 'created_at', 'updated_at', 'is_active', 'first_name', 'last_name'],
    students: ['id', 'first_name', 'last_name', 'phone_number', 'email', 'department_id', 'region_id', 'zone_id', 'woreda_id', 'password_hash', 'registration_status', 'created_at', 'updated_at', 'is_active', 'username', 'gender', 'age', 'year_level'],
    departments: ['id', 'name', 'created_at', 'updated_at', 'is_active'],
    regions: ['id', 'name', 'created_at', 'updated_at'],
    zones: ['id', 'region_id', 'name', 'created_at', 'updated_at'],
    woredas: ['id', 'zone_id', 'name', 'created_at', 'updated_at'],
    contact_messages: ['id', 'full_name', 'mobile_phone', 'email', 'legacy_subject', 'message', 'submitted_at'],
    app_sessions: ['token_hash', 'admin_id', 'student_id', 'created_at', 'expires_at', 'last_seen_at'],
    audit_logs: ['id', 'actor_admin_id', 'actor_student_id', 'action', 'entity_type', 'entity_id', 'metadata', 'created_at'],
    system_settings: ['id', 'is_open', 'closed_message', 'updated_at', 'updated_by'],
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

  const requiredIndexes = [
    'departments_name_ci_uq',
    'regions_name_ci_uq',
    'zones_region_name_ci_uq',
    'zones_region_id_idx',
    'woredas_zone_name_ci_uq',
    'woredas_zone_id_idx',
    'admins_username_ci_uq',
    'students_phone_number_uq',
    'students_email_ci_uq',
    'students_first_name_ci_idx',
    'students_username_ci_uq',
    'students_department_id_idx',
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
    'students_year_level_department_ck',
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
  assert.equal(departmentNames.length, 18);
  assert.equal(new Set(departmentNames.map((name) => name.toLocaleLowerCase())).size, 18);
  assert.deepEqual([...departmentNames].sort(), [...expectedDepartments].sort());
  assert.ok(publicDepartments.body.items.every((department) => department.isActive));

  const prefix = randomBytes(5).toString('hex');
  const firstName = `Test${prefix}`;
  const phoneNumber = `+1555${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`;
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
      .post('/api/auth/admin/login')
      .send({ username: process.env.TEST_ADMIN_USERNAME, password: 'wrong-password' })
      .expect(401);

    await admin
      .post('/api/auth/admin/login')
      .send({ username: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: 'wrong-password' })
      .expect(401);
    const unifiedAdminLogin = await unifiedAdmin
      .post('/api/auth/login')
      .send({ identifier: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
    assert.equal(unifiedAdminLogin.body.user.role, 'admin');
    assert.equal((await unifiedAdmin.get('/api/auth/me').expect(200)).body.user.role, 'admin');
    await unifiedAdmin.get('/api/student/dashboard').expect(403);
    await unifiedAdmin.post('/api/auth/logout').expect(204);
    assert.equal((await unifiedAdmin.get('/api/auth/me').expect(200)).body.user, null);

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
    await request(app).get('/api/admin/departments').expect(401);
    await admin.get('/api/student/information').expect(403);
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
    const changedAdminUsername = await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
      username: newAdminUsername,
      currentPassword: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    assert.equal(changedAdminUsername.body.profile.username, newAdminUsername);
    assert.equal(changedAdminUsername.body.profile.lastName, originalAdminProfile.lastName);
    await staleUsernameSession.get('/api/auth/admin/me').expect(401);
    const newUsernameSession = request.agent(app);
    await newUsernameSession.post('/api/auth/login').send({
      identifier: newAdminUsername,
      password: process.env.TEST_ADMIN_PASSWORD,
    }).expect(200);
    await newUsernameSession.post('/api/auth/logout').expect(204);
    await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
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
      lastName: 'Test Student',
      phoneNumber,
      departmentId,
      gender: 'M',
      yearLevel: '1st Year',
      regionId,
      zoneId,
      woredaId,
      password,
    };
    const publicRegistration = {
      firstName: `Public${prefix}`,
      lastName: registration.lastName,
      phoneNumber: `+1444${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`,
      departmentId,
      gender: 'F',
      yearLevel: '1st Year',
      regionName: `  integration region ${prefix}  `,
      zoneName: `  integration zone ${prefix}  `,
      woredaName: `  integration woreda ${prefix}  `,
      password,
    };
    const newLocationRegistration = await request(app)
      .post('/api/auth/register')
      .send({
        ...publicRegistration,
        firstName: `NewLocation${prefix}`,
        phoneNumber: `+1333${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`,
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
    assert.equal(Object.hasOwn(publicCreated.body.student, 'age'), false);
    assert.equal(publicCreated.body.student.gender, 'F');
    assert.equal(publicCreated.body.student.yearLevel, publicRegistration.yearLevel);
    const storedPublicDemographics = await database.query(
      'SELECT gender FROM students WHERE id = $1',
      [publicStudentId],
    );
    assert.equal(storedPublicDemographics.rows[0].gender, 'F');
    assert.equal(publicCreated.body.student.regionName, `Integration Region ${prefix}`);
    assert.equal(publicCreated.body.student.zoneName, `Integration Zone ${prefix}`);
    assert.equal(publicCreated.body.student.woredaName, `Integration Woreda ${prefix}`);
    const duplicateStudentUsername = await admin.put('/api/admin/settings/profile').send({
      firstName: `Admin${prefix}`,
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

    await request(app)
      .post('/api/auth/register')
      .send({ ...publicRegistration, age: 21 })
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

    for (const [index, yearLevel] of [
      'Remedial',
      '12th Grade',
      '1st Year',
      '2nd Year',
      '3rd Year',
      '4th Year',
      '5th Year',
    ].entries()) {
      const publicYearLevelStudent = await request(app).post('/api/auth/register').send({
        ...publicRegistration,
        firstName: `PublicLevel${index}${prefix}`,
        phoneNumber: `+1666${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`,
        yearLevel,
        departmentId: ['Remedial', '12th Grade'].includes(yearLevel) ? null : departmentId,
      }).expect(201);
      publicYearLevelStudentIds.push(publicYearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(publicYearLevelStudent.body.student, 'age'), false);
      assert.equal(publicYearLevelStudent.body.student.gender, 'F');
      assert.equal(publicYearLevelStudent.body.student.yearLevel, yearLevel);
      assert.equal(publicYearLevelStudent.body.student.departmentId, ['Remedial', '12th Grade'].includes(yearLevel) ? null : departmentId);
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
        identifier: publicYearLevelStudent.body.student.username,
        password,
      }).expect(200);
      const myInformation = await studentView.get('/api/student/profile').expect(200);
      assert.equal(myInformation.body.profile.id, publicYearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(myInformation.body.profile, 'age'), false);
      assert.equal(myInformation.body.profile.gender, 'F');
      assert.equal(myInformation.body.profile.yearLevel, yearLevel);
      const readOnlyInformation = await studentView.get('/api/student/information')
        .query({ studentId })
        .expect(200);
      assert.equal(readOnlyInformation.body.student.id, publicYearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(readOnlyInformation.body.student, 'age'), false);
      assert.equal(readOnlyInformation.body.student.gender, 'F');
      assert.equal(readOnlyInformation.body.student.yearLevel, yearLevel);
      assert.equal(JSON.stringify(readOnlyInformation.body).includes('password_hash'), false);
      await studentView.get(`/api/student/information/${studentId}`).expect(404);
      await studentView.post('/api/auth/logout').expect(204);
    }

    try {
      await admin.put('/api/admin/settings/system-status').send({
        isOpen: false,
        closedMessage: 'Registration pause test.',
      }).expect(200);
      const closedLogin = await request(app).post('/api/auth/student/login').send({
        identifier: publicRegistration.firstName,
        password,
      }).expect(503);
      assert.equal(closedLogin.body.details.closedMessage, 'Registration pause test.');
      const closedRegistration = await request(app).post('/api/auth/register')
        .send({
          ...publicRegistration,
          firstName: `Closed${prefix}`,
          phoneNumber: `+1888${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`,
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

    await request(app)
      .post('/api/auth/register')
      .send(publicRegistration)
      .expect(409);
    assert.equal((await request(app).get('/api/auth/me').expect(200)).body.user, null);
    await publicStudent
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password: 'wrong-password' })
      .expect(401);
    const unifiedStudentLogin = await publicStudent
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
    assert.equal(unifiedStudentLogin.body.user.role, 'student');
    assert.equal(unifiedStudentLogin.body.user.username, publicCreated.body.student.username);
    assert.equal((await publicStudent.get('/api/auth/me').expect(200)).body.user.role, 'student');
    const publicOwnInformation = await publicStudent.get('/api/student/profile').expect(200);
    assert.equal(publicOwnInformation.body.profile.id, publicStudentId);
    assert.equal(
      (await publicStudent.get('/api/student/profile').query({ studentId })).body.profile.id,
      publicStudentId,
    );
    await publicStudent.get(`/api/student/profile/${studentId}`).expect(404);
    await publicStudent.get('/api/admin/students').expect(403);
    await publicStudent.get('/api/student/dashboard').expect(200);
    await publicStudent.post('/api/auth/logout').expect(204);
    assert.equal((await publicStudent.get('/api/auth/me').expect(200)).body.user, null);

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
    await admin.post('/api/admin/students').send({
      ...registration,
      yearLevel: 'Graduate',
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
    assert.equal(created.body.student.yearLevel, registration.yearLevel);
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
    assert.equal(linkedStudent.body.student.yearLevel, registration.yearLevel);
    assert.equal(linkedStudent.body.student.departmentName, `Final Department Name ${prefix}`);
    assert.ok((await request(app).get('/api/departments').expect(200)).body.items
      .some((department) => department.name === `Final Department Name ${prefix}`));
    assert.equal(JSON.stringify(created.body).includes('password_hash'), false);
    assert.equal(JSON.stringify(created.body).includes(password), false);

    const yearLevels = ['Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];
    for (const [index, yearLevel] of yearLevels.entries()) {
      const yearLevelStudent = await admin.post('/api/admin/students').send({
        ...registration,
        firstName: `${firstName}Level${index}`,
        phoneNumber: `+1777${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`,
        yearLevel,
        departmentId: ['Remedial', '12th Grade'].includes(yearLevel) ? null : departmentId,
      }).expect(201);
      yearLevelStudentIds.push(yearLevelStudent.body.student.id);
      assert.equal(Object.hasOwn(yearLevelStudent.body.student, 'age'), false);
      assert.equal(yearLevelStudent.body.student.gender, 'M');
      assert.equal(yearLevelStudent.body.student.yearLevel, yearLevel);
      assert.equal(yearLevelStudent.body.student.departmentId, ['Remedial', '12th Grade'].includes(yearLevel) ? null : departmentId);
      assert.equal(JSON.stringify(yearLevelStudent.body).includes('password_hash'), false);
      assert.equal(JSON.stringify(yearLevelStudent.body).includes(password), false);

      const filteredYearLevel = await admin.get('/api/admin/students')
        .query({ yearLevel, pageSize: 200 })
        .expect(200);
      assert.ok(filteredYearLevel.body.items.some((item) => item.id === yearLevelStudent.body.student.id));
      const yearLevelDetails = await admin.get(`/api/admin/students/${yearLevelStudent.body.student.id}`).expect(200);
      assert.equal(Object.hasOwn(yearLevelDetails.body.student, 'age'), false);
      assert.equal(yearLevelDetails.body.student.yearLevel, yearLevel);
      assert.equal(yearLevelDetails.body.student.departmentId, ['Remedial', '12th Grade'].includes(yearLevel) ? null : departmentId);
      assert.equal(JSON.stringify(yearLevelDetails.body).includes('password_hash'), false);
      assert.equal(JSON.stringify(yearLevelDetails.body).includes(password), false);
    }

    await admin.post('/api/admin/students').send({
      ...registration,
      firstName: `${firstName}Other`,
    }).expect(409);

    await admin.post('/api/admin/students').send({
      ...registration,
      phoneNumber: `+1777${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`,
      regionId: mismatchedRegionId,
    }).expect(400);

    await request(app)
      .post('/api/auth/student/login')
      .send({ identifier: firstName, password: 'wrong-password' })
      .expect(401);

    await student
      .post('/api/auth/student/login')
      .send({ identifier: firstName, password })
      .expect(200);
    const studentAccount = await student.get('/api/auth/student/me').expect(200);
    const originalUsername = studentAccount.body.student.username;
    const updatedUsername = `User${prefix}`;
    const updatedAccount = await student.put('/api/auth/student/account')
      .send({ username: ` ${updatedUsername} ` })
      .expect(200);
    assert.equal(updatedAccount.body.student.username, updatedUsername);
    assert.equal((await student.get('/api/auth/student/me').expect(200)).body.student.username, updatedUsername);
    const usernameLogin = request.agent(app);
    await usernameLogin.post('/api/auth/student/login')
      .send({ identifier: updatedUsername, password })
      .expect(200);
    const usernameProfile = await usernameLogin.get('/api/student/profile').expect(200);
    assert.equal(usernameProfile.body.profile.username, updatedUsername);
    await usernameLogin.post('/api/auth/student/logout').expect(204);
    const unifiedUsernameLogin = request.agent(app);
    const unifiedUsername = await unifiedUsernameLogin.post('/api/auth/login')
      .send({ identifier: updatedUsername, password })
      .expect(200);
    assert.equal(unifiedUsername.body.user.username, updatedUsername);
    await unifiedUsernameLogin.post('/api/auth/logout').expect(204);
    const secondPhone = `+1666${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`;
    const secondStudent = await admin.post('/api/admin/students').send({
      ...registration,
      phoneNumber: secondPhone,
    }).expect(201);
    duplicateNameStudentId = secondStudent.body.student.id;
    const duplicateStudent = request.agent(app);
    await duplicateStudent.post('/api/auth/student/login')
      .send({ identifier: secondStudent.body.student.username, password })
      .expect(200);
    await duplicateStudent.put('/api/auth/student/account')
      .send({ username: originalUsername.toUpperCase() })
      .expect(409);
    await duplicateStudent.post('/api/auth/student/logout').expect(204);
    await request(app)
      .post('/api/auth/student/login')
      .send({ identifier: firstName, password })
      .expect(409);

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
    assert.equal(detail.body.student.departmentId, departmentId);
    assert.equal(detail.body.student.region.name, `Integration Region ${prefix}`);
    assert.equal(detail.body.student.zone.name, `Integration Zone ${prefix}`);
    assert.equal(detail.body.student.woreda.name, `Integration Woreda ${prefix}`);
    assert.ok(detail.body.student.registrationDate);
    assert.equal(detail.body.student.registrationStatus, 'Registered');
    assert.equal(JSON.stringify(detail.body).includes('password_hash'), false);

    const updatedStudent = await admin.put(`/api/admin/students/${studentId}`).send({
      firstName,
      lastName: registration.lastName,
      phoneNumber,
      departmentId,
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

    const profile = await student.get('/api/student/profile').expect(200);
    assert.equal(profile.body.profile.id, studentId);
    assert.equal(Object.hasOwn(profile.body.profile, 'age'), false);
    assert.equal(profile.body.profile.gender, 'F');
    assert.equal(profile.body.profile.yearLevel, registration.yearLevel);
    assert.equal(profile.body.profile.departmentId, departmentId);
    const studentDepartments = await student.get('/api/student/departments').expect(200);
    assert.ok(studentDepartments.body.items.some((department) => department.id === departmentId));
    assert.equal(studentDepartments.body.items.some((department) => department.id === inactiveDepartmentId), false);
    await student.get('/api/admin/students').expect(403);
    await student.get('/api/admin/contact-messages').expect(403);

    const updatedFirstName = `${firstName}Edited`;
    const updatedPhone = `+1777${randomBytes(4).readUInt32BE(0).toString().slice(0, 7).padStart(7, '0')}`;
    const updatedDepartment = publicDepartments.body.items.find((department) => department.id !== departmentId);
    assert.ok(updatedDepartment);
    const profileChanges = {
      phoneNumber: updatedPhone,
      gender: 'M',
      departmentId: updatedDepartment.id,
      regionName: `New Region ${prefix}`,
      zoneName: `New Zone ${prefix}`,
      woredaName: `New Woreda ${prefix}`,
    };
    await student.put('/api/student/profile')
      .send({ ...profileChanges, age: 25 })
      .expect(400);
    await student.put('/api/student/profile')
      .send({ ...profileChanges, gender: 'Female' })
      .expect(400);
    await student.put('/api/student/profile')
      .send({ ...profileChanges, phoneNumber: secondPhone })
      .expect(409);
    const rolledBackRegion = await database.query(
      'SELECT count(*)::int AS total FROM regions WHERE lower(name) = lower($1)',
      [profileChanges.regionName],
    );
    const rolledBackZone = await database.query(
      'SELECT count(*)::int AS total FROM zones WHERE lower(name) = lower($1)',
      [profileChanges.zoneName],
    );
    const rolledBackWoreda = await database.query(
      'SELECT count(*)::int AS total FROM woredas WHERE lower(name) = lower($1)',
      [profileChanges.woredaName],
    );
    assert.equal(rolledBackRegion.rows[0].total, 0);
    assert.equal(rolledBackZone.rows[0].total, 0);
    assert.equal(rolledBackWoreda.rows[0].total, 0);
    await student.put('/api/student/profile')
      .send({ ...profileChanges, studentId: duplicateNameStudentId })
      .expect(400);
    const duplicateStudentProfile = await admin.get(`/api/admin/students/${duplicateNameStudentId}`).expect(200);
    assert.equal(duplicateStudentProfile.body.student.phoneNumber, secondPhone);
    const savedProfile = await student.put('/api/student/profile').send(profileChanges).expect(200);
    assert.deepEqual(
      Object.fromEntries(Object.keys(profileChanges).map((field) => [field, savedProfile.body.profile[field]])),
      profileChanges,
    );
    const reloadedProfile = await student.get('/api/student/profile').expect(200);
    assert.deepEqual(
      Object.fromEntries(Object.keys(profileChanges).map((field) => [field, reloadedProfile.body.profile[field]])),
      profileChanges,
    );

    await student
      .put('/api/auth/student/password')
      .send({ currentPassword: password, newPassword: newStudentPassword })
      .expect(200);
    await student.post('/api/auth/student/logout').expect(204);
    await student.get('/api/auth/student/me').expect(401);
    await student
      .post('/api/auth/student/login')
      .send({ identifier: updatedFirstName, password: newStudentPassword })
      .expect(200);
    const persistedProfile = await student.get('/api/student/profile').expect(200);
    assert.equal(persistedProfile.body.profile.phoneNumber, updatedPhone);
    assert.equal(persistedProfile.body.profile.departmentId, updatedDepartment.id);
    assert.equal(persistedProfile.body.profile.regionName, `New Region ${prefix}`);
    assert.equal(persistedProfile.body.profile.zoneName, `New Zone ${prefix}`);
    assert.equal(persistedProfile.body.profile.woredaName, `New Woreda ${prefix}`);
    await database.query(
      `UPDATE app_sessions SET expires_at = now() - interval '1 second' WHERE student_id = $1`,
      [studentId],
    );
    await student.get('/api/student/profile').expect(401);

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
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password })
      .expect(401);
    const activeStudent = request.agent(app);
    const resetLogin = await activeStudent
      .post('/api/auth/login')
      .send({ identifier: publicRegistration.firstName, password: resetPassword })
      .expect(200);
    assert.equal(resetLogin.body.user.role, 'student');

    await admin.patch(`/api/admin/users/student/${publicStudentId}/status`)
      .send({ isActive: false })
      .expect(200);
    await activeStudent.get('/api/student/dashboard').expect(401);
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
    await admin.put('/api/auth/admin/password').send({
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

    await admin.post('/api/auth/admin/logout').expect(204);
    await admin.get('/api/auth/admin/me').expect(401);
    await admin
      .post('/api/auth/admin/login')
      .send({ username: process.env.TEST_ADMIN_USERNAME, password: process.env.TEST_ADMIN_PASSWORD })
      .expect(200);
  } finally {
    if (contactMessageId) await database.query('DELETE FROM contact_messages WHERE id = $1', [contactMessageId]);
    if (deletableDepartmentId) await database.query('DELETE FROM departments WHERE id = $1', [deletableDepartmentId]);
    for (const id of [publicStudentId, newLocationStudentId, duplicateNameStudentId, studentId, ...yearLevelStudentIds, ...publicYearLevelStudentIds]) {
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
    if (departmentId) await database.query('DELETE FROM departments WHERE id = $1', [departmentId]);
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
    await admin.post('/api/auth/admin/logout');
  }
});
