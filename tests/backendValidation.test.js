import assert from 'node:assert/strict';
import test from 'node:test';
import {
  contactMessageSchema,
  adminInitialCreateSchema,
  adminPasswordUpdateSchema,
  adminProfileUpdateSchema,
  adminAccountProfileUpdateSchema,
  adminSystemStatusSchema,
  adminUsernameChangeSchema,
  adminUsernameUpdateSchema,
  yearCreateSchema,
  managedUserCreateSchema,
  normalizePhone,
  publicStudentRegistrationSchema,
  studentCreateSchema,
  studentListQuerySchema,
  studentNameUpdateSchema,
  studentPasswordUpdateSchema,
  studentSelfUpdateSchema,
  studentUpdateSchema,
  adminUserListQuerySchema,
  adminUserBulkSchema,
  YEAR_LEVELS,
  unifiedLoginSchema,
  validate,
} from '../server/validation.js';
import { databaseError, HttpError } from '../server/errors.js';
import { createStudentWithDuplicateCheck, findAdmin, findStudent } from '../server/services/apiHelpers.js';

const validStudent = {
  firstName: 'Aster',
  middleName: 'Middle',
  lastName: 'Bekele',
  spiritualName: 'ቅዱስ አስተር',
  birthYear: 2000,
  registrationYearId: '3b54c31e-4ee3-4a78-bfbe-cd7bbbc9e55d',
  phoneNumber: '0912345678',
  gender: 'M',
  departmentId: '4aee8dd5-11fa-4e16-a4dd-e682cfa79c40',
  yearLevel: '1st Year',
  regionId: '4b2d42cc-795e-4e5e-86a6-5891c17874e5',
  zoneId: '4ed99b20-1908-42be-aa35-7e27f5d49036',
  woredaId: '50a73f1b-7d6a-4f84-8979-2dc3c5a199d5',
  password: 'Campus-Student!2026',
};
const validAdminStudent = {
  ...validStudent,
};

test('unified login trims identifiers, accepts short existing passwords, and strips extra fields', () => {
  assert.deepEqual(
    validate(unifiedLoginSchema, {
      identifier: '  Aster  ',
      password: 'Abc12345',
      username: 'legacy-admin',
      role: 'admin',
    }),
    { identifier: 'Aster', password: 'Abc12345' },
  );
  assert.equal(unifiedLoginSchema.safeParse({ identifier: '', password: 'x' }).success, false);
  assert.equal(unifiedLoginSchema.safeParse({ identifier: 'Aster', password: '' }).success, false);
  assert.equal(unifiedLoginSchema.safeParse({ identifier: 'a'.repeat(101), password: 'x' }).success, false);
  assert.equal(unifiedLoginSchema.safeParse({ identifier: 'Aster', password: 'x'.repeat(129) }).success, false);
});

test('new passwords share the eight-character and bcrypt byte limits', () => {
  const publicRegistration = {
    firstName: validStudent.firstName,
    middleName: validStudent.middleName,
    lastName: validStudent.lastName,
    spiritualName: validStudent.spiritualName,
    birthYear: validStudent.birthYear,
    registrationYearId: validStudent.registrationYearId,
    email: 'student@example.test',
    phoneNumber: validStudent.phoneNumber,
    gender: validStudent.gender,
    yearLevel: validStudent.yearLevel,
    departmentId: validStudent.departmentId,
    regionName: 'Region',
    zoneName: 'Zone',
    woredaName: 'Woreda',
    password: 'Abc12345',
  };
  assert.equal(adminPasswordUpdateSchema.safeParse({
    currentPassword: 'old',
    newPassword: 'Abc12345',
  }).success, true);
  assert.equal(adminInitialCreateSchema.safeParse({
    username: 'admin-one',
    password: 'short',
  }).success, false);
  assert.equal(adminInitialCreateSchema.safeParse({
    username: 'admin-one',
    password: 'Abc12345',
  }).success, true);
  assert.equal(publicStudentRegistrationSchema.safeParse(publicRegistration).success, true);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...publicRegistration,
    spiritualName: '',
  }).success, true);
  const { spiritualName: _spiritualName, ...registrationWithoutSpiritualName } = publicRegistration;
  assert.equal(publicStudentRegistrationSchema.safeParse(registrationWithoutSpiritualName).success, true);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...publicRegistration,
    spiritualName: '1 invalid',
  }).success, false);
  assert.equal(studentCreateSchema.safeParse({
    ...validAdminStudent,
    password: 'Abc12345',
  }).success, true);
  assert.equal(adminPasswordUpdateSchema.safeParse({
    currentPassword: 'old',
    newPassword: 'é'.repeat(37),
  }).success, false);
});

test('birth year accepts any four-digit year', () => {
  const minimum = { ...validStudent, birthYear: 1000 };
  const maximum = { ...validStudent, birthYear: 9999 };
  const belowMinimum = { ...validStudent, birthYear: 999 };
  const aboveMaximum = { ...validStudent, birthYear: 10000 };
  const negative = { ...validStudent, birthYear: -123 };

  assert.equal(studentCreateSchema.safeParse(minimum).success, true);
  assert.equal(studentCreateSchema.safeParse(maximum).success, true);
  assert.equal(studentCreateSchema.safeParse(belowMinimum).success, false);
  assert.equal(studentCreateSchema.safeParse(aboveMaximum).success, false);
  assert.equal(studentCreateSchema.safeParse(negative).success, false);
});

test('year management accepts any four-digit year without a range', () => {
  for (const year of [0, 2018, 2019, 2020, 2030, 9999]) {
    assert.equal(yearCreateSchema.safeParse({ year: String(year).padStart(4, '0') }).success, true);
  }
  assert.equal(yearCreateSchema.safeParse({ year: 100 }).success, false);
  assert.equal(yearCreateSchema.safeParse({ year: 10000 }).success, false);
});

test('student name updates validate Unicode names and reject internal fields', () => {
  assert.deepEqual(
    studentNameUpdateSchema.parse({
      firstName: '  ሀብታሙ ',
      middleName: ' ',
      lastName: ' D\u2019Angelo-Smith ',
    }),
    {
      firstName: 'ሀብታሙ',
      middleName: null,
      lastName: 'D\u2019Angelo-Smith',
    },
  );
  for (const value of ['A', 'Name1', 'A'.repeat(51), 'Name@']) {
    assert.equal(studentNameUpdateSchema.safeParse({
      firstName: value,
      middleName: null,
      lastName: 'Bekele',
    }).success, false);
  }
  assert.equal(studentNameUpdateSchema.safeParse({
    firstName: 'Aster',
    middleName: null,
    lastName: 'Bekele',
    id: 'another-student',
  }).success, false);
});

test('student password updates enforce length, byte, difference, confirmation, and strict fields', () => {
  const valid = {
    currentPassword: 'Existing Pass',
    newPassword: 'NewPass8',
    confirmPassword: 'NewPass8',
  };
  assert.deepEqual(studentPasswordUpdateSchema.parse(valid), valid);
  assert.equal(studentPasswordUpdateSchema.safeParse({
    ...valid,
    newPassword: 'short7!',
    confirmPassword: 'short7!',
  }).success, false);
  assert.equal(studentPasswordUpdateSchema.safeParse({
    ...valid,
    newPassword: 'é'.repeat(37),
    confirmPassword: 'é'.repeat(37),
  }).success, false);
  assert.equal(studentPasswordUpdateSchema.safeParse({
    ...valid,
    newPassword: valid.currentPassword,
    confirmPassword: valid.currentPassword,
  }).success, false);
  assert.equal(studentPasswordUpdateSchema.safeParse({
    ...valid,
    confirmPassword: 'New Pass 123 ',
  }).success, false);
  assert.equal(studentPasswordUpdateSchema.safeParse({
    ...valid,
    role: 'admin',
  }).success, false);
});

test('unified login strips a client-selected role', () => {
  assert.deepEqual(
    validate(unifiedLoginSchema, { identifier: 'Aster', password: 'pass', role: 'admin' }),
    { identifier: 'Aster', password: 'pass' },
  );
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

test('administrator account profile validates names and normalizes optional contact fields', () => {
  assert.deepEqual(adminAccountProfileUpdateSchema.parse({
    firstName: '  Aster ',
    middleName: '',
    lastName: '  Bekele ',
    email: '',
    phone: '',
  }), {
    firstName: 'Aster',
    middleName: null,
    lastName: 'Bekele',
    email: null,
    phone: null,
  });
  assert.equal(adminAccountProfileUpdateSchema.safeParse({
    firstName: 'Aster',
    middleName: '',
    lastName: 'Bekele',
    email: 'not-an-email',
    phone: '',
  }).success, false);
  assert.equal(adminAccountProfileUpdateSchema.safeParse({
    firstName: 'Aster',
    middleName: '',
    lastName: 'Bekele',
    email: '',
    phone: '12',
  }).success, false);
});

test('administrator usernames enforce the allowed format and system status accepts a bounded message', () => {
  assert.deepEqual(
    adminUsernameChangeSchema.parse({ username: 'Admin.2025_x', currentPassword: 'pass' }),
    { username: 'Admin.2025_x', currentPassword: 'pass' },
  );
  assert.deepEqual(
    adminUsernameChangeSchema.parse({ username: 'abc', currentPassword: 'pass' }),
    { username: 'abc', currentPassword: 'pass' },
  );
  for (const username of ['ab', 'a'.repeat(31), 'admin-name', 'admin name']) {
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

test('student creation requires all registration fields and a valid year level', () => {
  assert.deepEqual(validate(studentCreateSchema, validAdminStudent), validAdminStudent);
  for (const invalidGender of ['Male', 'female', 'X', undefined]) {
    assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, gender: invalidGender }).success, false);
  }
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, middleName: undefined }).success, false);
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, yearLevel: undefined }).success, false);
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, yearLevel: 'Graduate' }).success, false);
  assert.equal(studentCreateSchema.safeParse({ ...validAdminStudent, departmentId: null }).success, false);
});

test('managed user creation defaults to student and only accepts the supported roles', () => {
  const registration = {
    firstName: validAdminStudent.firstName,
    middleName: validAdminStudent.middleName,
    lastName: validAdminStudent.lastName,
    spiritualName: validAdminStudent.spiritualName,
    birthYear: validAdminStudent.birthYear,
    email: validAdminStudent.email,
    phoneNumber: validAdminStudent.phoneNumber,
    gender: validAdminStudent.gender,
    departmentId: validAdminStudent.departmentId,
    yearLevel: validAdminStudent.yearLevel,
    password: validAdminStudent.password,
    regionName: 'Region',
    zoneName: 'Zone',
    woredaName: 'Woreda',
  };
  assert.equal(managedUserCreateSchema.parse(registration).role, 'student');
  assert.equal(managedUserCreateSchema.parse({ ...registration, role: 'admin' }).role, 'admin');
  const { spiritualName: _spiritualName, birthYear: _birthYear, ...adminWithoutStudentFields } = registration;
  assert.equal(managedUserCreateSchema.safeParse({
    ...adminWithoutStudentFields,
    role: 'admin',
    isActive: false,
  }).success, true);
  assert.equal(managedUserCreateSchema.safeParse({
    ...adminWithoutStudentFields,
    role: 'student',
  }).success, false);
  assert.equal(managedUserCreateSchema.safeParse({ ...registration, role: 'owner' }).success, false);
  assert.equal(managedUserCreateSchema.safeParse({ ...registration, birthDate: '2000-01-01' }).success, false);
});

test('public registration accepts text location names but rejects IDs and role overrides', () => {
  const { departmentId, password, firstName, lastName, spiritualName, birthYear } = validStudent;
  const registration = {
    firstName,
    middleName: 'Middle',
    lastName,
    spiritualName,
    birthYear,
    registrationYearId: validStudent.registrationYearId,
    phoneNumber: '0912345678',
    email: '  student@example.test ',
    departmentId,
    yearLevel: validStudent.yearLevel,
    gender: 'F',
    regionName: '  Region One ',
    zoneName: '  Zone One ',
    woredaName: '  Woreda One ',
    password,
  };
  assert.deepEqual(validate(publicStudentRegistrationSchema, registration), {
    ...registration,
    email: 'student@example.test',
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
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, dateOfBirth: '2000-01-01' }).success, false);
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
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    email: 'not-an-email',
  }).success, false);
  for (const invalidEmail of ['', null, undefined]) {
    assert.equal(publicStudentRegistrationSchema.safeParse({
      ...registration,
      email: invalidEmail,
    }).success, false);
  }
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, yearLevel: 'Graduate' }).success, false);
  for (const invalidGender of ['Male', 'female', 'X', undefined]) {
    assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, gender: invalidGender }).success, false);
  }
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, yearLevel: undefined }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, middleName: ' ' }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({ ...registration, departmentId: null }).success, false);
  assert.equal(publicStudentRegistrationSchema.safeParse({
    ...registration,
    yearLevel: 'not-a-year-level',
  }).success, false);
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
  assert.equal(studentUpdateSchema.safeParse({ ...locationUpdate, yearLevel: 'Graduate' }).success, false);
  assert.equal(studentUpdateSchema.safeParse({
    ...locationUpdate,
    woredaName: 'W'.repeat(101),
  }).success, false);
  assert.throws(
    () => validate(studentUpdateSchema, { ...locationUpdate, zoneName: '  ' }),
    (error) => error instanceof HttpError && Boolean(error.details?.fieldErrors?.zoneName),
  );
});

test('student self updates trim and validate only editable profile fields', () => {
  const profile = {
    firstName: ' Aster ',
    middleName: ' ',
    lastName: ' Bekele ',
    email: ' aster@example.test ',
    mobileNumber: ' 0912345678 ',
    gender: 'F',
    departmentId: validStudent.departmentId,
    yearLevel: '1st Year',
    region: ' Region ',
    zone: ' Zone ',
    woreda: ' Woreda ',
  };
  const { yearLevel: _yearLevel, ...editableProfile } = profile;
  assert.deepEqual(studentSelfUpdateSchema.parse(editableProfile), {
    ...editableProfile,
    firstName: 'Aster',
    middleName: null,
    lastName: 'Bekele',
    email: 'aster@example.test',
    mobileNumber: '0912345678',
    region: 'Region',
    zone: 'Zone',
    woreda: 'Woreda',
  });
  for (const forbidden of [
    { role: 'admin' },
    { id: '4aee8dd5-11fa-4e16-a4dd-e682cfa79c40' },
    { status: 'Approved' },
    { registrationDate: '2026-12-16' },
    { password: 'Never accept a password here' },
    { createdAt: '2026-12-16' },
    { yearLevel: '1st Year' },
  ]) {
    assert.equal(studentSelfUpdateSchema.safeParse({ ...editableProfile, ...forbidden }).success, false);
  }
  assert.equal(studentSelfUpdateSchema.safeParse({ ...editableProfile, email: 'not-an-email' }).success, false);
  assert.equal(studentSelfUpdateSchema.safeParse({ ...editableProfile, mobileNumber: '123' }).success, false);
  assert.equal(studentSelfUpdateSchema.safeParse({ ...editableProfile, yearLevel: 'Graduate' }).success, false);
  assert.equal(studentSelfUpdateSchema.safeParse({ ...editableProfile, gender: 'Female' }).success, false);
});

test('student and user lists accept only standard gender filters and reject age fields', () => {
  assert.equal(studentListQuerySchema.parse({}).pageSize, 50);
  assert.equal(studentListQuerySchema.parse({ page: 2, pageSize: 50 }).pageSize, 50);
  assert.equal(studentListQuerySchema.parse({ pageSize: 200 }).pageSize, 200);
  assert.equal(studentListQuerySchema.safeParse({ gender: 'M', sortBy: 'gender' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ sortBy: 'firstName' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ sortBy: 'middleName' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ sortBy: 'lastName' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ yearLevel: '2nd Year' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ yearLevel: 'Graduate' }).success, false);
  assert.equal(studentListQuerySchema.safeParse({ year: '2019' }).success, true);
  assert.equal(studentListQuerySchema.safeParse({ year: '19' }).success, false);
  assert.equal(studentListQuerySchema.safeParse({ gender: 'Female' }).success, false);
  assert.equal(studentListQuerySchema.safeParse({ age: 21 }).success, false);
  assert.equal(adminUserListQuerySchema.safeParse({ gender: 'F', sortBy: 'gender' }).success, true);
  assert.equal(adminUserListQuerySchema.safeParse({ year: '2019' }).success, true);
  assert.equal(adminUserListQuerySchema.safeParse({ year: '19' }).success, false);
  assert.equal(adminUserListQuerySchema.safeParse({ gender: 'female' }).success, false);
  assert.equal(adminUserListQuerySchema.safeParse({ age: 21 }).success, false);
});

test('bulk user actions accept unique valid account identities and normalize UUID case', () => {
  const users = [
    { role: 'student', id: '4AEE8DD5-11FA-4E16-A4DD-E682CFA79C40' },
    { role: 'admin', id: '4b2d42cc-795e-4e5e-86a6-5891c17874e5' },
  ];
  assert.deepEqual(adminUserBulkSchema.parse({ users }), {
    users: [
      { ...users[0], id: users[0].id.toLowerCase() },
      users[1],
    ],
  });
  assert.equal(adminUserBulkSchema.safeParse({ users: [users[0], users[0]] }).success, false);
  assert.equal(adminUserBulkSchema.safeParse({ users: [{ ...users[0], role: 'owner' }] }).success, false);
  assert.equal(adminUserBulkSchema.safeParse({ users: [] }).success, false);
  assert.equal(adminUserBulkSchema.safeParse({ users: Array(101).fill(users[0]) }).success, false);
});

test('year-level options have the exact shared order and values', () => {
  assert.deepEqual(YEAR_LEVELS, [
    'Remedial',
    '12th Grade',
    '1st Year',
    '2nd Year',
    '3rd Year',
    '4th Year',
    '5th Year',
  ]);
  for (const yearLevel of YEAR_LEVELS) {
    assert.equal(studentListQuerySchema.safeParse({ yearLevel }).success, true);
  }
});

test('student registration rejects unexpected fields', () => {
  assert.equal(studentCreateSchema.safeParse(validStudent).success, true);
  assert.equal(studentCreateSchema.safeParse({ ...validStudent, title: 'unexpected' }).success, false);
});

test('student detail maps year level without exposing removed lookup fields', async () => {
  const queries = [];
  const database = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes('information_schema.columns')) {
        return {
          rows: [{
            has_middle_name: true,
            has_email: true,
          }],
        };
      }
      return {
        rows: [{
          id: 'student-id',
          username: 'student-user',
          is_active: false,
          first_name: 'Aster',
          middle_name: 'Abebe',
          last_name: 'Bekele',
          phone_number: '0912345678',
          email: 'aster@example.test',
          gender: 'F',
          year_level: '1st Year',
          batch_section_id: 'section-id',
          batch_section_name: 'First Year',
          department_id: 'department-id',
          department_name: 'Computer Science',
          region_id: 'region-id',
          region_name: 'Amhara',
          zone_id: 'zone-id',
          zone_name: 'North Shoa',
          woreda_id: 'woreda-id',
          woreda_name: 'Example Woreda',
          registration_status: 'Registered',
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          updated_at: new Date('2026-01-02T00:00:00.000Z'),
        }],
      };
    },
  };

  const student = await findStudent(database, 'student-id');

  assert.equal(student.yearLevel, '1st Year');
  assert.equal(student.studentId, 'student-id');
  assert.equal(student.role, 'student');
  assert.equal(student.departmentName, 'Computer Science');
  assert.equal(student.email, 'aster@example.test');
  assert.equal(student.mobileNumber, '0912345678');
  assert.equal(student.firstName, 'Aster');
  assert.equal(student.middleName, 'Abebe');
  assert.equal(student.lastName, 'Bekele');
  assert.equal(student.username, 'student-user');
  assert.equal(student.isActive, false);
  assert.equal(student.batchSectionId, 'section-id');
  assert.equal(student.batchSection, 'First Year');
  assert.equal(student.registrationStatus, 'Registered');
  assert.ok(student.registrationDate instanceof Date);
  assert.ok(student.createdAt instanceof Date);
  assert.ok(student.updatedAt instanceof Date);
  assert.equal(Object.hasOwn(student, 'password_hash'), false);
  assert.deepEqual(Object.keys(student).filter((key) => /password/i.test(key)), []);
  assert.match(queries[1], /s\.username[\s\S]*s\.is_active[\s\S]*s\.registration_status[\s\S]*s\.created_at/);
  assert.match(queries[1], /s\.year_level/);
  assert.match(queries[1], /LEFT JOIN batch_sections bs ON bs\.id = s\.batch_section_id/);
});

test('administrator details include profile image and batch section without credential fields', async () => {
  let queryText = '';
  const admin = await findAdmin({
    async query(sql, values) {
      queryText = sql;
      assert.deepEqual(values, ['admin-id']);
      return {
        rows: [{
          id: 'admin-id',
          username: 'admin-user',
          first_name: 'Aster',
          middle_name: null,
          last_name: 'Bekele',
          avatar_url: '/uploads/admin-avatar.webp',
          batch_section_id: 'section-id',
          batch_section_name: 'First Year',
          department_id: null,
          department_name: null,
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          updated_at: new Date('2026-01-02T00:00:00.000Z'),
        }],
      };
    },
  }, 'admin-id');

  assert.equal(admin.avatarUrl, '/uploads/admin-avatar.webp');
  assert.equal(admin.batchSectionId, 'section-id');
  assert.equal(admin.batchSection, 'First Year');
  assert.equal(admin.updatedAt.toISOString(), '2026-01-02T00:00:00.000Z');
  assert.match(queryText, /a\.avatar_url/);
  assert.match(queryText, /LEFT JOIN batch_sections bs ON bs\.id = a\.batch_section_id/);
  assert.deepEqual(Object.keys(admin).filter((key) => /password/i.test(key)), []);
});

test('student detail does not join any year-level lookup table', async () => {
  const queries = [];
  const database = {
    async query(sql) {
      queries.push(sql);
      if (sql.includes('information_schema.columns')) {
        return {
          rows: [{
            has_middle_name: true,
            has_email: true,
          }],
        };
      }
      return {
        rows: [{
          id: 'student-id',
          username: 'student-user',
          is_active: true,
          first_name: 'Aster',
          middle_name: 'Abebe',
          last_name: 'Bekele',
          phone_number: '0912345678',
          email: 'aster@example.test',
          gender: 'F',
          year_level: '1st Year',
          department_id: 'department-id',
          department_name: 'Computer Science',
          region_id: 'region-id',
          region_name: 'Amhara',
          zone_id: 'zone-id',
          zone_name: 'North Shoa',
          woreda_id: 'woreda-id',
          woreda_name: 'Example Woreda',
          registration_status: 'Registered',
          created_at: new Date('2026-01-01T00:00:00.000Z'),
          updated_at: new Date('2026-01-02T00:00:00.000Z'),
        }],
      };
    },
  };

  const student = await findStudent(database, 'student-id');

  assert.equal(student.yearLevel, '1st Year');
  assert.equal(student.isActive, true);
  assert.equal(student.registrationStatus, 'Registered');
  assert.match(queries[1], /s\.year_level/);
});

test('phone numbers are stored as unique comparable digits with an optional leading plus', () => {
  assert.equal(normalizePhone('+251 (91) 234-5678'), '+251912345678');
  assert.equal(normalizePhone('091 234 5678'), '0912345678');
  assert.throws(
    () => normalizePhone('123'),
    (error) => error instanceof HttpError && error.status === 400,
  );
});

test('student identity checks normalize email and phone before insertion', async () => {
  let insertedIdentity;
  const database = {
    async query(_sql, values) {
      assert.deepEqual(values, ['0912345678', 'aster@example.test']);
      return { rows: [] };
    },
  };
  const created = await createStudentWithDuplicateCheck(
    database,
    { phoneNumber: ' 091 234 5678 ', email: '  ASTER@EXAMPLE.TEST  ' },
    async (identity) => {
      insertedIdentity = identity;
      return { id: 'new-student-id' };
    },
  );

  assert.deepEqual(insertedIdentity, {
    phoneNumber: '0912345678',
    email: 'aster@example.test',
  });
  assert.equal(created.id, 'new-student-id');
});

test('student identity checks return the existing student without inserting a duplicate', async () => {
  let createCalled = false;
  const database = {
    async query(_sql, values) {
      assert.deepEqual(values, ['0912345678', 'aster@example.test']);
      return { rows: [{ id: 'existing-student-id', duplicate_field: 'email' }] };
    },
  };

  await assert.rejects(
    createStudentWithDuplicateCheck(
      database,
      { phoneNumber: '0912345678', email: 'Aster@Example.Test' },
      async () => {
        createCalled = true;
      },
    ),
    (error) => {
      assert.equal(error.status, 409);
      assert.equal(error.message, 'Student already registered.');
      assert.equal(error.details.existingStudentId, 'existing-student-id');
      assert.equal(error.details.duplicateField, 'email');
      return true;
    },
  );
  assert.equal(createCalled, false);
});

test('student identity checks resolve unique-index race conflicts to the existing student', async () => {
  let lookupCount = 0;
  const database = {
    async query() {
      lookupCount += 1;
      return {
        rows: lookupCount === 1
          ? []
          : [{ id: 'racing-student-id', duplicate_field: 'phoneNumber' }],
      };
    },
  };
  const uniqueViolation = Object.assign(new Error('duplicate key'), {
    code: '23505',
    constraint: 'students_phone_number_uq',
  });

  await assert.rejects(
    createStudentWithDuplicateCheck(
      database,
      { phoneNumber: '0912345678', email: null },
      async () => {
        throw uniqueViolation;
      },
    ),
    (error) => error.status === 409
      && error.details.existingStudentId === 'racing-student-id',
  );
  assert.equal(lookupCount, 2);
});

test('duplicate student phone numbers are reported as a field-level conflict', () => {
  const mapped = databaseError({ code: '23505', constraint: 'students_phone_number_uq' });
  assert.equal(mapped.status, 409);
  assert.equal(mapped.details.fieldErrors.phoneNumber, 'This phone number is already registered.');
});

test('duplicate student email addresses are reported on the email field', () => {
  const mapped = databaseError({ code: '23505', constraint: 'students_email_ci_uq' });
  assert.equal(mapped.status, 409);
  assert.equal(mapped.details.fieldErrors.email, 'A student account already uses this email address.');
});
