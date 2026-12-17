import { z } from 'zod';
import { HttpError } from './errors.js';

const name = z.string().trim().min(1).max(80);
const nameValidationError = 'Enter your name using letters only.';
const nameCharacters = /^[\p{L}\p{M} ]+$/u;
const registrationName = z.string({ error: nameValidationError }).trim()
  .min(1, nameValidationError)
  .max(80)
  .regex(nameCharacters, nameValidationError);
const locationName = z.string().trim().min(1).max(100);
const uuid = z.string().uuid();
const password = z.string()
  .refine((value) => Array.from(value).length >= 12, 'Password must be at least 12 characters.')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must use no more than 72 UTF-8 bytes.');
const providedPassword = z.string().min(1).max(256);
const phone = z.string().trim().min(7).max(30).regex(/^\+?[0-9().\-\s]+$/);
const phoneValidationError = 'Enter 10 digits starting with 09 or 07.';
const localMobilePhone = z.string({ error: phoneValidationError })
  .regex(/^0[79][0-9]{8}$/, phoneValidationError);
const yearLevel = z.enum(['Remedial', '12th Grade', '1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year']);
const gender = z.enum(['M', 'F']);
const adminUsername = z.string().trim()
  .min(4, 'Username must be 4 to 30 characters.')
  .max(30, 'Username must be 4 to 30 characters.')
  .regex(/^[A-Za-z0-9._]+$/, 'Use only letters, numbers, dots, and underscores in the username.');

export const adminLoginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: providedPassword,
}).strict();
export const adminInitialCreateSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password,
}).strict();
export const adminProfileUpdateSchema = z.object({
  firstName: name,
  username: z.string().trim().min(1).max(80).optional(),
  currentPassword: providedPassword.optional(),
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
  identifier: z.string().trim().min(1).max(80),
  password: providedPassword,
}).strict();

export const studentLoginSchema = z.object({
  identifier: name,
  password: providedPassword,
}).strict().transform(({ identifier, password: value }) => ({
  firstName: identifier,
  password: value,
}));

const studentCreateFields = {
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid.nullable(),
  gender,
  yearLevel,
  password,
};
function requireDepartmentForYearLevel(input, context) {
  if (!['Remedial', '12th Grade'].includes(input.yearLevel) && !input.departmentId) {
    context.addIssue({
      code: 'custom',
      path: ['departmentId'],
      message: 'Choose a department for this year level.',
    });
  }
}

const studentCreateWithIdsSchema = z.object({
  ...studentCreateFields,
  regionId: uuid,
  zoneId: uuid,
  woredaId: uuid,
}).strict().superRefine(requireDepartmentForYearLevel);
const studentCreateWithLocationNamesSchema = z.object({
  ...studentCreateFields,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
}).strict().superRefine(requireDepartmentForYearLevel);
export const studentCreateSchema = z.union([
  studentCreateWithIdsSchema,
  studentCreateWithLocationNamesSchema,
]);

export const publicStudentRegistrationSchema = z.object({
  ...studentCreateFields,
  firstName: registrationName,
  lastName: registrationName,
  phoneNumber: localMobilePhone,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
}).strict().superRefine(requireDepartmentForYearLevel);

const studentUpdateFields = {
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid.nullable(),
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

export const studentProfileUpdateSchema = z.object({
  phoneNumber: phone,
  gender,
  departmentId: uuid,
  regionName: locationName,
  zoneName: locationName,
  woredaName: locationName,
}).strict();

export const studentAccountUpdateSchema = z.object({
  username: name,
}).strict();

export const studentPasswordUpdateSchema = z.object({
  currentPassword: providedPassword,
  newPassword: password,
}).strict();

export const contactMessageSchema = z.object({
  fullName: z.string({ error: nameValidationError }).trim()
    .min(2, nameValidationError)
    .max(120, 'Full name must be 120 characters or fewer.')
    .regex(nameCharacters, nameValidationError),
  mobilePhone: localMobilePhone,
  email: z.string().trim()
    .min(1, 'Enter your email address.')
    .email('Enter a valid email address.')
    .max(254, 'Email address must be 254 characters or fewer.'),
  message: z.string().trim()
    .min(1, 'Enter a message.')
    .max(4000, 'Message must be 4000 characters or fewer.'),
  website: z.string().trim().max(200).optional(),
}).strict();
export const contactMessageListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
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
export const zoneCreateSchema = z.object({ name, regionId: uuid }).strict();
export const woredaCreateSchema = z.object({ name, zoneId: uuid }).strict();

export const studentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(8),
  search: z.string().trim().max(100).default(''),
  departmentId: uuid.optional(),
  yearLevel: yearLevel.optional(),
  gender: gender.optional(),
  sortBy: z.enum(['registrationDate', 'firstName', 'lastName', 'phoneNumber', 'gender', 'department', 'status']).default('registrationDate'),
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
  sortBy: z.enum(['id', 'firstName', 'lastName', 'username', 'phoneNumber', 'gender', 'department', 'role', 'status', 'registrationDate']).default('registrationDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const adminUserStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const adminUsernameUpdateSchema = z.object({ username: adminUsername }).strict();
export const adminUserPasswordResetSchema = z.object({ password }).strict();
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
