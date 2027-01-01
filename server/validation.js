import { z } from 'zod';
import { HttpError } from './errors.js';
import { YEAR_LEVELS } from '../shared/yearLevels.js';

const name = z.string().trim().min(1).max(80);
const nameValidationError = 'Enter your name using letters only.';
const nameCharacters = /^[\p{L}\p{M} ]+$/u;
const registrationName = z.string({ error: nameValidationError }).trim()
  .min(1, nameValidationError)
  .max(80)
  .regex(nameCharacters, nameValidationError);
const optionalRegistrationName = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  z.string({ error: nameValidationError }).trim().max(80)
    .regex(nameCharacters, nameValidationError)
    .nullable()
    .optional(),
);
const studentNameCharacters = /^[\p{L}\p{M} '\u2019-]+$/u;
const spiritualNameCharacters = /^[\p{Script=Ethiopic}\p{Script=Latin}\p{M} ]+$/u;
const spiritualNameRequiredError = 'Spiritual name is required.';
const spiritualNameCharactersError = 'Spiritual name must use Amharic (Ethiopic) or English letters.';
const spiritualName = z.string({ error: spiritualNameRequiredError }).trim()
  .min(2, 'Spiritual name must be at least 2 characters.')
  .max(100, 'Spiritual name must be 100 characters or fewer.')
  .regex(spiritualNameCharacters, spiritualNameCharactersError);
const birthYearRequiredError = 'Birth Year (E.C.) is required.';
const birthYear = z.number({ error: birthYearRequiredError }).int('Birth Year (E.C.) must be an integer.')
  .refine((value) => value >= 1000 && value <= 9999, 'Birth Year (E.C.) must be a 4-digit year.');
const optionalSpiritualName = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  spiritualName.nullable().optional(),
);
const optionalBirthYear = z.preprocess(
  (value) => value === '' || value === null ? null : value,
  birthYear.nullable().optional(),
);
const studentName = z.string().trim()
  .refine((value) => Array.from(value).length >= 2, 'Name must be at least 2 characters.')
  .refine((value) => Array.from(value).length <= 50, 'Name must be at most 50 characters.')
  .regex(studentNameCharacters, 'Use letters, spaces, apostrophes, or hyphens only.');
const optionalStudentName = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  studentName.nullable().optional(),
);
const locationName = z.string().trim().min(1).max(100);
const optionalLocationName = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  z.string().trim().max(100).nullable().optional(),
);
const uuid = z.string().uuid();
const password = z.string()
  .refine((value) => Array.from(value).length >= 8, 'Password must be at least 8 characters.')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must use no more than 72 UTF-8 bytes.');
const providedPassword = z.string().min(1).max(256);
const loginPassword = z.string({ error: 'Enter your password.' })
  .min(1, 'Enter your password.')
  .max(128, 'Password must be 128 characters or fewer.');
const phoneValidationError = 'Enter 10 digits starting with 09 or 07.';
const localMobilePhone = z.string({ error: phoneValidationError })
  .trim()
  .regex(/^0[79][0-9]{8}$/, phoneValidationError);
const email = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  z.string().trim().email('Enter a valid email address.')
    .max(254, 'Email address must be 254 characters or fewer.')
    .nullable()
    .optional(),
);
const requiredEmail = z.string({ error: 'Enter your email address.' })
  .trim()
  .min(1, 'Enter your email address.')
  .email('Enter a valid email address.')
  .max(254, 'Email address must be 254 characters or fewer.');
const optionalAdminEmail = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  z.string().trim().email('Enter a valid email address.')
    .max(254, 'Email address must be 254 characters or fewer.')
    .nullable(),
);
const optionalAdminPhone = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  z.string().trim()
    .regex(/^\+?[0-9]{7,15}$/, 'Enter a valid phone number.')
    .nullable(),
);
const adminPersonalName = z.string().trim().min(1).max(80)
  .regex(/^[\p{L}\p{M} '\u2019-]+$/u, 'Enter a valid name.');
const optionalAdminPersonalName = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? null : value,
  z.string().trim().max(80)
    .regex(/^[\p{L}\p{M} '\u2019-]+$/u, 'Enter a valid name.')
    .nullable(),
);
export { YEAR_LEVELS };
const yearLevel = z.enum(YEAR_LEVELS);
const gender = z.enum(['M', 'F']);
const adminUsername = z.string().trim()
  .min(3, 'Username must be 3 to 30 characters.')
  .max(30, 'Username must be 3 to 30 characters.')
  .regex(/^[A-Za-z0-9._]+$/, 'Use only letters, numbers, dots, and underscores in the username.');

export const adminInitialCreateSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password,
}).strict();
export const adminProfileUpdateSchema = z.object({
  firstName: name,
  username: z.string().trim().min(1).max(80).optional(),
  currentPassword: providedPassword.optional(),
}).strict();
export const adminAccountProfileUpdateSchema = z.object({
  firstName: adminPersonalName,
  middleName: optionalAdminPersonalName,
  lastName: adminPersonalName,
  email: optionalAdminEmail,
  phone: optionalAdminPhone,
}).strict();
export const adminUsernameChangeSchema = z.object({
  username: adminUsername,
  currentPassword: providedPassword,
}).strict();
export const adminSystemStatusSchema = z.object({
  isOpen: z.boolean(),
  closedMessage: z.string().trim().max(500).optional(),
}).strict();
export const adminPasswordUpdateSchema = z.object({
  currentPassword: providedPassword,
  newPassword: password,
}).strict();

export const unifiedLoginSchema = z.object({
  identifier: z.string({ error: 'Enter your username or first name.' })
    .trim()
    .min(1, 'Enter your username or first name.')
    .max(100, 'Username or first name must be 100 characters or fewer.'),
  password: loginPassword,
});

const studentCreateFields = {
  firstName: registrationName,
  middleName: registrationName,
  lastName: registrationName,
  spiritualName,
  birthYear,
  email,
  phoneNumber: localMobilePhone,
  departmentId: uuid,
  gender,
  yearLevel,
  password,
};

const studentCreateWithIdsSchema = z.object({
  ...studentCreateFields,
  registrationYearId: uuid,
  regionId: uuid,
  zoneId: uuid,
  woredaId: uuid,
}).strict();
const studentCreateWithLocationNamesSchema = z.object({
  ...studentCreateFields,
  registrationYearId: uuid,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
}).strict();
export const studentCreateSchema = z.union([
  studentCreateWithIdsSchema,
  studentCreateWithLocationNamesSchema,
]);
export const managedUserCreateSchema = z.object({
  ...studentCreateFields,
  spiritualName: optionalSpiritualName,
  birthYear: optionalBirthYear,
  registrationYearId: uuid.optional(),
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
  isActive: z.boolean().optional(),
  role: z.enum(['admin', 'student']).default('student'),
}).strict().superRefine((user, context) => {
  if (user.role !== 'student') return;
  if (!user.spiritualName) {
    context.addIssue({ code: 'custom', path: ['spiritualName'], message: spiritualNameRequiredError });
  }
  if (user.birthYear == null) {
    context.addIssue({ code: 'custom', path: ['birthYear'], message: birthYearRequiredError });
  }
});
export const managedAdminUpdateSchema = z.object({
  firstName: registrationName,
  middleName: registrationName,
  lastName: registrationName,
  spiritualName: optionalSpiritualName,
  birthYear: optionalBirthYear,
  email,
  phoneNumber: localMobilePhone,
  gender,
  departmentId: uuid,
  yearLevel,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
}).strict();

export const publicStudentRegistrationSchema = z.object({
  firstName: registrationName,
  middleName: registrationName,
  lastName: registrationName,
  spiritualName: optionalSpiritualName,
  birthYear,
  registrationYearId: uuid,
  email: requiredEmail,
  phoneNumber: localMobilePhone,
  departmentId: uuid,
  yearLevel,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
  gender,
  password,
}).strict();

const studentUpdateFields = {
  firstName: registrationName,
  middleName: registrationName,
  lastName: registrationName,
  spiritualName: optionalSpiritualName,
  birthYear: optionalBirthYear,
  email,
  phoneNumber: localMobilePhone,
  departmentId: uuid,
  yearLevel,
  registrationYearId: uuid.optional(),
  gender,
  registrationStatus: z.enum(['Active', 'Registered', 'Pending', 'Not Registered']),
};

const studentUpdateWithIdsSchema = z.object({
  ...studentUpdateFields,
  regionId: uuid,
  zoneId: uuid,
  woredaId: uuid,
}).strict();
const studentUpdateWithLocationNamesSchema = z.object({
  ...studentUpdateFields,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
}).strict();
export const studentUpdateSchema = z.union([
  studentUpdateWithIdsSchema,
  studentUpdateWithLocationNamesSchema,
]);

export const studentSelfUpdateSchema = z.object({
  firstName: registrationName,
  middleName: optionalRegistrationName,
  lastName: registrationName,
  spiritualName: optionalSpiritualName,
  birthYear: optionalBirthYear,
  email,
  mobileNumber: localMobilePhone,
  gender: z.preprocess(
    (value) => value === '' ? null : value,
    gender.nullable().optional(),
  ),
  departmentId: uuid,
  region: optionalLocationName,
  zone: optionalLocationName,
  woreda: optionalLocationName,
}).strict();

export const contactMessageSchema = z.object({
  fullName: z.string({ error: nameValidationError }).trim()
    .min(2, nameValidationError)
    .max(120, 'Full name must be 120 characters or fewer.')
    .regex(nameCharacters, nameValidationError),
  mobilePhone: z.string({ error: 'Enter 10 digits starting with 09 or 07.' })
    .trim()
    .regex(/^(09[0-9]{8}|\+2519[0-9]{8})$/, 'Enter 10 digits starting with 09 or 07.'),
  email: z.string().trim()
    .min(1, 'Enter your email address.')
    .email('Enter a valid email address.')
    .max(254, 'Email address must be 254 characters or fewer.'),
  message: z.string().trim()
    .min(1, 'Enter a message.')
    .max(4000, 'Message must be 4000 characters or fewer.'),
  website: z.string().trim().max(200).optional(),
  captchaToken: z.string().trim().min(1).optional(),
  phoneVerificationToken: z.string().trim().min(1).optional(),
  emailVerificationToken: z.string().trim().min(1).optional(),
}).strict();
export const contactMessageListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).default(''),
  status: z.enum(['New', 'Read', 'Replied', 'Archived']).optional(),
}).strict();

export const contactMessageStatusSchema = z.object({
  messageStatus: z.enum(['New', 'Read', 'Replied', 'Archived']),
}).strict();
export const referenceNameSchema = z.object({ name }).strict();
export const departmentCreateSchema = z.object({
  name,
  isActive: z.boolean().default(true),
}).strict();
export const departmentUpdateSchema = z.object({
  name,
  isActive: z.boolean().optional(),
}).strict();
export const departmentStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const yearCreateSchema = z.object({
  year: z.union([
    z.string().regex(/^\d{4}$/).transform(Number),
    z.number().int().refine((value) => String(value).length === 4, 'Year E.C. must be a 4-digit year.'),
  ]),
  isActive: z.boolean().default(true),
}).strict();
export const yearUpdateSchema = z.object({
  year: z.union([
    z.string().regex(/^\d{4}$/).transform(Number),
    z.number().int().refine((value) => String(value).length === 4, 'Year E.C. must be a 4-digit year.'),
  ]),
  isActive: z.boolean().optional(),
}).strict();
export const yearStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const zoneCreateSchema = z.object({ name, regionId: uuid }).strict();
export const woredaCreateSchema = z.object({ name, zoneId: uuid }).strict();

export const studentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().trim().max(100).default(''),
  departmentId: uuid.optional(),
  year: z.coerce.number().int().refine((value) => String(value).length === 4, 'Year E.C. must be a 4-digit year.').optional(),
  yearLevel: yearLevel.optional(),
  gender: gender.optional(),
  sortBy: z.enum(['registrationDate', 'firstName', 'middleName', 'lastName', 'spiritualName', 'birthYear', 'email', 'phoneNumber', 'gender', 'department', 'yearLevel', 'region', 'zone', 'woreda', 'status']).default('registrationDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).default(''),
  role: z.enum(['admin', 'student']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  departmentId: uuid.optional(),
  gender: gender.optional(),
  year: z.string().regex(/^\d{4}$/).optional(),
  sortBy: z.enum(['id', 'firstName', 'lastName', 'username', 'phoneNumber', 'gender', 'department', 'role', 'status', 'registrationDate']).default('registrationDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const adminUserStatusSchema = z.object({ isActive: z.boolean() }).strict();
const bulkUserId = uuid.transform((id) => id.toLowerCase());
export const adminUserBulkSchema = z.object({
  users: z.array(z.object({
    role: z.enum(['admin', 'student']),
    id: bulkUserId,
  }).strict()).min(1).max(100),
}).strict().refine(
  ({ users }) => new Set(users.map(({ role, id }) => `${role}:${id}`)).size === users.length,
  { message: 'A user may only appear once in a bulk action.', path: ['users'] },
);
export const adminUsernameUpdateSchema = z.object({ username: adminUsername }).strict();
export const adminUserPasswordResetSchema = z.object({ password }).strict();

export const studentNameUpdateSchema = z.object({
  firstName: studentName,
  middleName: optionalStudentName,
  lastName: studentName,
}).strict();

export const studentPasswordUpdateSchema = z.object({
  currentPassword: providedPassword,
  newPassword: password,
  confirmPassword: z.string(),
}).refine((data) => data.newPassword !== data.currentPassword, {
  message: 'New password must be different from current password.',
  path: ['newPassword'],
})
.refine((data) => data.newPassword === data.confirmPassword, {
  message: 'New password and confirmation do not match.',
  path: ['confirmPassword'],
}).strict();
export const locationIdQuerySchema = z.object({
  regionId: uuid.optional(),
  zoneId: uuid.optional(),
}).strict();

export function validate(schema, input) {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new HttpError(400, 'Please correct the submitted information.', {
    fieldErrors: result.error.flatten().fieldErrors,
  });
}

export function normalizePhone(value) {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    throw new HttpError(400, 'Enter a phone number containing 7 to 15 digits.', {
      fieldErrors: { phoneNumber: 'Enter a phone number containing 7 to 15 digits.' },
    });
  }
  return `${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}
