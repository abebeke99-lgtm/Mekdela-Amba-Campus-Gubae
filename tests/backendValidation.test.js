import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contactMessageSchema,
  adminInitialCreateSchema,
  adminPasswordUpdateSchema,
  adminProfileUpdateSchema,
  adminSystemStatusSchema,
  adminUsernameChangeSchema,
  adminUsernameUpdateSchema,
  normalizePhone,
  publicStudentRegistrationSchema,
  studentAccountUpdateSchema,
  studentCreateSchema,
  studentLoginSchema,
  studentListQuerySchema,
  studentProfileUpdateSchema,
  studentPasswordUpdateSchema,
  studentUpdateSchema,
  adminUserListQuerySchema,
  unifiedLoginSchema,
  validate,
} from '../server/validation.js';
import { databaseError, HttpError } from '../server/errors.js';

const validStudent = {
  firstName: 'Aster',
  lastName: 'Bekele',
  phoneNumber: '+251 91-234-5678',
  gender: 'M',
  departmentId: '4aee8dd5-11fa-4e16-a4dd-e682cfa79c40',
  regionId: '4b2d42cc-795e-4e5e-86a6-5891c17874e5',
  zoneId: '4ed99b20-1908-42be-aa35-7e27f5d49036',
  woredaId: '50a73f1b-7d6a-4f84-8979-2dc3c5a199d5',
  password: 'Campus-Student!2026',
};
const validAdminStudent = {
  ...validStudent,
  yearLevel: '1st Year',
};

test('student login accepts the existing identifier request contract', () => {
  assert.deepEqual(
    validate(studentLoginSchema, { identifier: 'Aster', password: 'pass' }),
    { firstName: 'Aster', password: 'pass' },
  );
});

test('new passwords require a long bcrypt-safe passphrase while current and login passwords remain compatible', () => {
  assert.equal(studentLoginSchema.safeParse({ identifier: 'Aster', password: 'pass' }).success, true);
  assert.equal(adminPasswordUpdateSchema.safeParse({
    currentPassword: 'old',
    newPassword: 'Campus-Student!2026',
  }).success, true);
  assert.equal(studentPasswordUpdateSchema.safeParse({
    currentPassword: 'old',
    newPassword: 'é'.repeat(37),
  }).success, false);
  assert.equal(adminInitialCreateSchema.safeParse({
    username: 'admin-one',
    password: 'short',
  }).success, false);
  assert.equal(adminInitialCreateSchema.safeParse({
    username: 'admin-one',
    password: 'Campus-Student!2026',
  }).success, true);
});

test('unified login accepts a username or first name but never accepts a client-selected role', () => {
  assert.deepEqual(
    validate(unifiedLoginSchema, { identifier: 'Aster', password: 'pass' }),
    { identifier: 'Aster', password: 'pass' },
  );
  assert.throws(
    () => validate(unifiedLoginSchema, { identifier: 'Aster', password: 'pass', role: 'admin' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('student account updates require a trimmed non-empty username', () => {
  assert.deepEqual(
    validate(studentAccountUpdateSchema, { username: '  Aster B  ' }),
    { username: 'Aster B' },
  );
  assert.equal(studentAccountUpdateSchema.safeParse({ username: '   ' }).success, false);
  assert.equal(studentAccountUpdateSchema.safeParse({ email: 'aster@example.test' }).success, false);
  assert.equal(studentAccountUpdateSchema.safeParse({ username: 'x'.repeat(81) }).success, false);
});

test('administrator profile updates no longer require last name and allow a conditional current password', () => {
  assert.deepEqual(
    adminProfileUpdateSchema.parse({ firstName: '  Aster ', username: '  admin-one ' }),
    { firstName: 'Aster', username: 'admin-one' },
  );
  assert.deepEqual(
    adminProfileUpdateSchema.parse({
      firstName: 'Aster',
      username: 'admin-two',
      currentPassword: 'pass',
    }),
    { firstName: 'Aster', username: 'admin-two', currentPassword: 'pass' },
  );
  assert.equal(adminProfileUpdateSchema.safeParse({
    firstName: 'Aster',
    lastName: 'Bekele',
    username: 'admin-one',
  }).success, false);
  assert.equal(adminProfileUpdateSchema.safeParse({
    firstName: 'Aster',
    username: '   ',
  }).success, false);
});

test('administrator usernames enforce the allowed format and system status accepts a bounded message', () => {
  assert.deepEqual(
    adminUsernameChangeSchema.parse({ username: 'Admin.2025_x', currentPassword: 'pass' }),
    { username: 'Admin.2025_x', currentPassword: 'pass' },
  );
  for (const username of ['abc', 'a'.repeat(31), 'admin-name', 'admin name']) {
    assert.equal(adminUsernameUpdateSchema.safeParse({ username }).success, false);
  }
  assert.deepEqual(
    adminSystemStatusSchema.parse({ isOpen: false, closedMessage: '  Maintenance  ' }),
    { isOpen: false, closedMessage: 'Maintenance' },
  );
  assert.equal(adminSystemStatusSchema.safeParse({ isOpen: false, closedMessage: 'x'.repeat(501) }).success, false);
  assert.equal(adminSystemStatusSchema.safeParse({ isOpen: 'false' }).success, false);
});

test('contact messages without a subject require valid bounded fields and normalize whitespace', () => {
  assert.deepEqual(
    contactMessageSchema.parse({
      fullName: '  Test Sender  ',
      mobilePhone: '0912345678',
      email: '  sender@example.test ',
      message: '  Please respond.  ',
      website: '',
    }),
    {
      fullName: 'Test Sender',
      mobilePhone: '0912345678',
      email: 'sender@example.test',
      message: 'Please respond.',
      website: '',
    },
  );
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    mobilePhone: '0912345678',
    email: 'not-an-email',
    message: 'Hello',
  }).success, false);
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender2',
    mobilePhone: '0912345678',
    email: 'sender@example.test',
    message: 'Hello',
  }).success, false);
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    mobilePhone: '091234567',
    email: 'sender@example.test',
    message: 'Hello',
  }).success, false);
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    mobilePhone: '0912345678',
    email: 'sender@example.test',
    message: 'x'.repeat(4001),
  }).success, false);
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    mobilePhone: '0912345678',
    email: 'sender@example.test',
    subject: 'Question',
    message: 'Hello',
  }).success, false);
});

test('registration rejects malformed IDs and passwords outside the strong password policy', () => {
  assert.throws(
    () => validate(studentCreateSchema, { ...validAdminStudent, password: 'short' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, password: 'é'.repeat(37) }).success, false);
  assert.throws(
    () => validate(studentCreateSchema, { ...validAdminStudent, zoneId: 'not-a-uuid' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('admin student creation requires a standard gender code', () => {
  assert.deepEqual(validate(studentCreateSchema, validAdminStudent), validAdminStudent);
  for (const invalidGender of ['Male', 'female', 'X', undefined]) {
    assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, gender: invalidGender }).success, false);
  }
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, yearLevel: 'Graduate' }).success, false);
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, yearLevel: undefined }).success, false);
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, departmentId: null }).success, false);
  for (const yearLevel of ['Remedial', '12th Grade']) {
    assert.deepEqual(
      validate(studentCreateSchema, { ...validAdminStudent, yearLevel, departmentId: null }).departmentId,
      null,
    );
  }
});

test('public registration accepts text location names but rejects IDs and role overrides', () => {
  const { departmentId, password, firstName, lastName } = validStudent;
  const registration = {
    firstName,
    lastName,
    phoneNumber: '0912345678',
    departmentId,
    gender: 'F',
    yearLevel: '1st Year',
    regionName: '  Region One ',
    zoneName: '  Zone One ',
    woredaName: '  Woreda One ',
    password,
  };
  assert.deepEqual(validate(publicStudentRegistrationSchema, registration), {
    ...registration,
    yearLevel: '1st Year',
    regionName: 'Region One',
    zoneName: 'Zone One',
    woredaName: 'Woreda One',
  });
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, role: 'admin' }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, regionId: validStudent.regionId }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    regionName: 'R'.repeat(101),
  }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, age: 21 }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    firstName: 'Aster2',
  }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    firstName: 'አስቴር',
  }).success, true);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    phoneNumber: '091234567',
  }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    phoneNumber: '0812345678',
  }).success, false);
  for (const invalidGender of ['Male', 'female', 'X', undefined]) {
    assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, gender: invalidGender }).success, false);
  }
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, yearLevel: 'Graduate' }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, yearLevel: undefined }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, departmentId: null }).success, false);
  for (const yearLevel of ['Remedial', '12th Grade']) {
    assert.equal(publicStudentRegistrationSchema.safeParse({
      ...registration,
      departmentId: null,
      yearLevel,
    }).success, true);
  }
});

test('registration status is restricted to values supported by the existing UI', () => {
  const { password: _password, ...update } = validStudent;
  assert.throws(
    () => validate(studentUpdateSchema, { ...update, registrationStatus: 'Unknown' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('administrator student updates accept trimmed free-text locations while preserving ID requests', () => {
  const { password: _password, regionId, zoneId, woredaId, ...student } = validStudent;
  const locationUpdate = {
    ...student,
    regionName: '  Region Two ',
    zoneName: '  Zone Two ',
    woredaName: '  Woreda Two ',
    registrationStatus: 'Registered',
  };
  assert.deepEqual(validate(studentUpdateSchema, locationUpdate), {
    ...locationUpdate,
    regionName: 'Region Two',
    zoneName: 'Zone Two',
    woredaName: 'Woreda Two',
  });
  assert.deepEqual(validate(studentUpdateSchema, {
    ...student,
    regionId,
    zoneId,
    woredaId,
    registrationStatus: 'Registered',
  }).regionId, regionId);
  assert.equal(studentUpdateSchema.safeParse({
    ...locationUpdate,
    zoneName: ' '.repeat(2),
  }).success, false);
  assert.equal(studentUpdateSchema.safeParse({ ...locationUpdate, age: 21 }).success, false);
  assert.equal(studentUpdateSchema.safeParse({ ...locationUpdate, gender: 'Female' }).success, false);
  assert.equal(studentUpdateSchema.safeParse({
    ...locationUpdate,
    woredaName: 'W'.repeat(101),
  }).success, false);
  assert.throws(
    () => validate(studentUpdateSchema, { ...locationUpdate, zoneName: '  ' }),
    (error) => error instanceof HttpError && Boolean(error.details?.fieldErrors?.zoneName),
  );
});

test('student profile updates require editable fields and reject names and record IDs', () => {
  const profile = {
    phoneNumber: validStudent.phoneNumber,
    gender: 'F',
    departmentId: validStudent.departmentId,
    regionName: 'Amhara',
    zoneName: 'North Shoa',
    woredaName: 'A Woreda',
  };
  const { regionName: _regionName, ...missingRegionName } = profile;
  assert.deepEqual(validate(studentProfileUpdateSchema, {
    ...profile,
    regionName: ' Amhara ',
    zoneName: ' North Shoa ',
    woredaName: ' A Woreda ',
  }), profile);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, phoneNumber: '123' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, studentId: 'another-student' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, firstName: 'Changed Name' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse(missingRegionName).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, gender: 'Female' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, age: 21 }).success, false);
});

test('student and user lists accept only standard gender filters and reject age fields', () => {
  assert.equal(studentListQuerySchema.safeParse({ gender: 'M', sortBy: 'gender' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ gender: 'Female' }).success, false);
  assert.equal(studentListQuerySchema.safeParse({ age: 21 }).success, false);
  assert.equal(adminUserListQuerySchema.safeParse({ gender: 'F', sortBy: 'gender' }).success, true);
  assert.equal(adminUserListQuerySchema.safeParse({ gender: 'female' }).success, false);
  assert.equal(adminUserListQuerySchema.safeParse({ age: 21 }).success, false);
});

test('phone numbers are stored as unique comparable digits with an optional leading plus', () => {
  assert.equal(normalizePhone('+251 (91) 234-5678'), '+251912345678');
  assert.equal(normalizePhone('091 234 5678'), '0912345678');
  assert.throws(
    () => normalizePhone('123'),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('duplicate student phone numbers are reported as a field-level conflict', () => {
  const mapped = databaseError({ code: '23505', constraint: 'students_phone_number_uq' });
  assert.equal(mapped.status, 409);
  assert.equal(mapped.details.fieldErrors.phoneNumber, 'This phone number is already registered.');
});
