import { z } from 'zod';
import { HttpError } from './errors.js';

const name = z.string().trim().min(1).max(80);
const uuid = z.string().uuid();
const password = z.string().min(4).max(8);
const phone = z.string().trim().min(7).max(30).regex(/^\+?[0-9().\-\s]+$/);

export const adminLoginSchema = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
}).strict();
export const adminProfileUpdateSchema = z.object({
  firstName: name,
  lastName: name,
  username: name,
}).strict();
export const adminPasswordUpdateSchema = z.object({
  currentPassword: password,
  newPassword: password,
}).strict();

export const unifiedLoginSchema = z.object({
  identifier: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(256),
}).strict();

export const studentLoginSchema = z.object({
  identifier: name,
  password: z.string().min(1).max(256),
}).strict().transform(({ identifier, password: value }) => ({
  firstName: identifier,
  password: value,
}));

const studentCreateWithIdsSchema = z.object({
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid,
  regionId: uuid,
  zoneId: uuid,
  woredaId: uuid,
  password,
}).strict();
const studentCreateWithLocationNamesSchema = z.object({
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid,
  regionName: name,
  zoneName: name,
  woredaName: name,
  password,
}).strict();
export const studentCreateSchema = z.union([
  studentCreateWithIdsSchema,
  studentCreateWithLocationNamesSchema,
]);

export const publicStudentRegistrationSchema = z.object({
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid,
  regionName: name,
  zoneName: name,
  woredaName: name,
  password,
}).strict();

export const studentUpdateSchema = z.object({
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid,
  regionId: uuid,
  zoneId: uuid,
  woredaId: uuid,
  registrationStatus: z.enum(['Active', 'Registered', 'Pending', 'Not Registered']),
}).strict();

export const studentProfileUpdateSchema = z.object({
  firstName: name,
  lastName: name,
  phoneNumber: phone,
  departmentId: uuid,
  regionId: uuid,
  zoneId: uuid,
  woredaId: uuid,
}).strict();

export const studentAccountUpdateSchema = z.object({
  username: name,
}).strict();

export const studentPasswordUpdateSchema = z.object({
  currentPassword: password,
  newPassword: password,
}).strict();

export const contactMessageSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  subject: z.string().trim().min(1).max(160),
  message: z.string().trim().min(1).max(4000),
  website: z.string().trim().max(200).optional(),
}).strict();
export const contactMessagesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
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
  sortBy: z.enum(['registrationDate', 'firstName', 'lastName', 'phoneNumber', 'department', 'status']).default('registrationDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(10),
  search: z.string().trim().max(100).default(''),
  role: z.enum(['admin', 'student']).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  departmentId: uuid.optional(),
  sortBy: z.enum(['id', 'firstName', 'lastName', 'username', 'phoneNumber', 'department', 'role', 'status', 'registrationDate']).default('registrationDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
}).strict();
export const adminUserStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const adminUsernameUpdateSchema = z.object({ username: name }).strict();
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
