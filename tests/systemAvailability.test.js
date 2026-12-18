import assert from 'node:assert/strict';
import test from 'node:test';
import { systemAvailabilityMiddleware } from '../server/systemAvailability.js';

function request(method, path, auth = null) {
  return { method, originalUrl: `/api${path}`, auth };
}

test('closed system blocks non-admin requests and returns the administrator message', async () => {
  let nextError;
  const middleware = systemAvailabilityMiddleware({
    async query() {
      return { rowCount: 1, rows: [{ isOpen: false, closedMessage: 'Scheduled maintenance.' }] };
    },
  });
  await middleware(request('GET', '/student/dashboard'), {}, (error) => { nextError = error; });
  assert.equal(nextError.status, 503);
  assert.equal(nextError.message, 'Student services are temporarily closed.');
  assert.equal(nextError.details.closedMessage, 'Scheduled maintenance.');
});

test('administrators can continue to access the API while the system is closed', async () => {
  let nextCalled = false;
  const middleware = systemAvailabilityMiddleware({
    async query() {
      throw new Error('Administrator access must not query availability.');
    },
  });
  await middleware(request('GET', '/admin/settings/system-status', { role: 'admin' }), {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('unified login checks system status before student authentication', async () => {
  const req = request('POST', '/auth/login');
  let nextCalled = false;
  const middleware = systemAvailabilityMiddleware({
    async query() {
      return { rowCount: 1, rows: [{ isOpen: false, closedMessage: null }] };
    },
  });
  await middleware(req, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(req.systemStatus.isOpen, false);
});

test('student requests reach their route role checks while the system is closed', async () => {
  let nextCalled = false;
  const middleware = systemAvailabilityMiddleware({
    async query() {
      throw new Error('Student requests must not be blocked before authorization.');
    },
  });
  await middleware(request('GET', '/students', { role: 'student' }), {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('missing system settings fail closed with an actionable service error', async () => {
  let nextError;
  const middleware = systemAvailabilityMiddleware({
    async query() {
      const error = new Error('missing table');
      error.code = '42P01';
      throw error;
    },
  });
  await middleware(request('GET', '/student/dashboard'), {}, (error) => { nextError = error; });
  assert.equal(nextError.status, 503);
  assert.equal(nextError.message, 'System availability settings are unavailable.');
});
