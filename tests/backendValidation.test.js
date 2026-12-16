import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contactMessageSchema,
  adminProfileUpdateSchema,
  normalizePhone,
  publicStudentRegistrationSchema,
  studentAccountUpdateSchema,
  studentCreateSchema,
  studentLoginSchema,
  studentProfileUpdateSchema,
  studentUpdateSchema,
  unifiedLoginSchema,
  validate,
} from '../server/validation.js';
import { databaseError, HttpError } from '../server/errors.js';

const validStudent = {
  firstName: 'Aster',
  lastName: 'Bekele',
  phoneNumber: '+251 91-234-5678',
  departmentId: '4aee8dd5-11fa-4e16-a4dd-e682cfa79c40',
  regionId: '4b2d42cc-795e-4e5e-86a6-5891c17874e5',
  zoneId: '4ed99b20-1908-42be-aa35-7e27f5d49036',
  woredaId: '50a73f1b-7d6a-4f84-8979-2dc3c5a199d5',
  password: 'a1!xY7?',
};

test('student login accepts the existing identifier request contract', () => {
  assert.deepEqual(
    validate(studentLoginSchema, { identifier: 'Aster', password: 'pass' }),
    { firstName: 'Aster', password: 'pass' },
  );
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

test('contact messages without a subject require valid bounded fields and normalize whitespace', () => {
  assert.deepEqual(
    contactMessageSchema.parse({
      fullName: '  Test Sender  ',
      email: '  sender@example.test ',
      message: '  Please respond.  ',
      website: '',
    }),
    {
      fullName: 'Test Sender',
      email: 'sender@example.test',
      message: 'Please respond.',
      website: '',
    },
  );
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    email: 'not-an-email',
    message: 'Hello',
  }).success, false);
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    email: 'sender@example.test',
    message: 'x'.repeat(4001),
  }).success, false);
  assert.equal(contactMessageSchema.safeParse({
    fullName: 'Sender',
    email: 'sender@example.test',
    subject: 'Question',
    message: 'Hello',
  }).success, false);
});

test('registration rejects malformed IDs and passwords outside the existing policy', () => {
  assert.throws(
    () => validate(studentCreateSchema, { ...validStudent, password: 'too-long-password' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
  assert.throws(
    () => validate(studentCreateSchema, { ...validStudent, zoneId: 'not-a-uuid' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('public registration accepts text location names but rejects IDs and role overrides', () => {
  const { departmentId, password, phoneNumber, firstName, lastName } = validStudent;
  const registration = {
    firstName,
    lastName,
    phoneNumber,
    departmentId,
    regionName: '  Region One ',
    zoneName: 'Zone One',
    woredaName: 'Woreda One',
    password,
  };
  assert.deepEqual(validate(publicStudentRegistrationSchema, registration), {
    ...registration,
    regionName: 'Region One',
  });
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, role: 'admin' }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, regionId: validStudent.regionId }).success, false);
});

test('registration status is restricted to values supported by the existing UI', () => {
  const { password: _password, ...update } = validStudent;
  assert.throws(
    () => validate(studentUpdateSchema, { ...update, registrationStatus: 'Unknown' }),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('student profile updates require editable fields and reject names and record IDs', () => {
  const profile = {
    phoneNumber: validStudent.phoneNumber,
    departmentId: validStudent.departmentId,
    regionName: 'Amhara',
    zoneName: 'North Shoa',
    woredaName: 'A Woreda',
  };
  const { regionName: _regionName, ...missingRegionName } = profile;
  assert.deepEqual(validate(studentProfileUpdateSchema, profile), profile);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, phoneNumber: '123' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, studentId: 'another-student' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse({ ...profile, firstName: 'Changed Name' }).success, false);
  assert.equal(studentProfileUpdateSchema.safeParse(missingRegionName).success, false);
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
