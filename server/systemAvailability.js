import { HttpError } from './errors.js';
import { readSystemStatus, systemClosedError } from './services/systemStatus.js';

const routesAvailableWhenClosed = new Set([
  'GET /health',
  'GET /system/status',
  'POST /auth/admin/login',
  'POST /auth/admin/logout',
  'POST /auth/login',
  'POST /auth/register',
  'POST /auth/student/login',
  'POST /auth/logout',
  'POST /auth/student/logout',
]);

export function systemAvailabilityMiddleware(database) {
  return async function enforceSystemAvailability(request, _response, next) {
    const path = request.originalUrl.replace(/^\/api/, '').split('?')[0];
    const route = `${request.method} ${path}`;

    if (!request.auth && path.startsWith('/admin/')) return next();

    if (request.auth?.role === 'admin' || routesAvailableWhenClosed.has(route)) {
      if (route === 'POST /auth/login') {
        if (!database) return next(new HttpError(503, 'System availability cannot be checked right now.'));
        try {
          request.systemStatus = await readSystemStatus(database);
        } catch (error) {
          return next(error);
        }
      }
      return next();
    }

    if (!database) return next(new HttpError(503, 'System availability cannot be checked right now.'));

    try {
      const status = await readSystemStatus(database);
      if (!status.isOpen) return next(systemClosedError(status));
      request.systemStatus = status;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
