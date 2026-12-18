export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

export function databaseError(error) {
  if (!error?.code) return error;

  if (error.code === '23505') {
    if (error.constraint === 'students_phone_number_uq') {
      return new HttpError(409, 'A student with this phone number already exists.', {
        fieldErrors: { phoneNumber: 'This phone number is already registered.' },
      });
    }
    if (error.constraint === 'admins_username_ci_uq') {
      return new HttpError(409, 'An administrator with this username already exists.');
    }
    if (error.constraint === 'admins_phone_number_uq') {
      return new HttpError(409, 'An administrator account already uses this phone number.', {
        fieldErrors: { phoneNumber: 'This phone number is already registered.' },
      });
    }
    if (error.constraint === 'admins_email_ci_uq') {
      return new HttpError(409, 'An administrator account already uses this email address.', {
        fieldErrors: { email: 'This email address is already registered.' },
      });
    }
    if (error.constraint === 'students_email_ci_uq') {
      return new HttpError(409, 'A student account already uses this email address.', {
        fieldErrors: { email: 'A student account already uses this email address.' },
      });
    }
    if (error.constraint === 'students_email_normalized_uq') {
      return new HttpError(409, 'A student account already uses this email address.', {
        fieldErrors: { email: 'A student with this email address is already registered.' },
      });
    }
    return new HttpError(409, 'The submitted information conflicts with an existing record.');
  }

  if (error.code === '23503') {
    return new HttpError(400, 'A selected department or location is invalid or no longer available.', {
      fieldErrors: {
        departmentId: 'Choose a valid department and a matching region, zone, and woreda.',
        regionId: 'Choose a valid department and a matching region, zone, and woreda.',
        zoneId: 'Choose a valid department and a matching region, zone, and woreda.',
        woredaId: 'Choose a valid department and a matching region, zone, and woreda.',
      },
    });
  }

  if (error.code === '23514') {
    return new HttpError(400, 'The submitted information does not meet the database constraints.');
  }

  if (
    error.code.startsWith('08')
    || error.code === '57P01'
    || error.code === '28P01'
    || error.code === '3D000'
    || ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT'].includes(error.code)
  ) {
    return new HttpError(503, 'The database is temporarily unavailable.');
  }

  return error;
}

export function errorHandler(error, _request, response, _next) {
  const mapped = databaseError(error);
  const status = Number.isInteger(mapped.status) ? mapped.status : 500;
  if (status >= 500) {
    console.error('Request failed.', {
      status,
      code: error?.code || mapped.code || 'INTERNAL_ERROR',
      name: error?.name || 'Error',
      message: error?.message || 'Unknown server error.',
      stack: error?.stack,
    });
  }

  response.status(status).json({
    error: status === 500 ? 'An unexpected server error occurred.' : mapped.message,
    message: status === 500 ? 'An unexpected server error occurred.' : mapped.message,
    ...(mapped.details?.errors ? { errors: mapped.details.errors } : {}),
    ...(mapped.details ? { details: mapped.details } : {}),
  });
}
