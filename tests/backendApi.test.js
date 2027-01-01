import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import request from 'supertest';
import { databaseError, errorHandler } from '../server/errors.js';

if (!process.env.SESSION_SECRET) {
  process.env.SESSION_SECRET = 'test-only-session-secret-at-least-32-bytes';
}
const [{ default: app }, { pool }, { healthCheck }] = await Promise.all([
  import('../server/app.js'),
  import('../server/db.js'),
  import('../server/routes/system.js'),
]);

test('health reports actual database availability', async () => {
  if (process.env.DATABASE_URL) {
    const response = await request(app).get('/api/health').expect(200);
    assert.equal(response.body.status, 'ok');
    assert.equal(response.body.database, 'connected');
    const renderHealth = await request(app).get('/health').expect(200);
    assert.deepEqual(renderHealth.body, response.body);
    return;
  }
  const response = await request(app).get('/api/health').expect(503);
  assert.equal(response.body.status, 'unavailable');
  assert.equal(response.body.database, 'unavailable');
  const renderHealth = await request(app).get('/health').expect(503);
  assert.deepEqual(renderHealth.body, response.body);
});

test('health checks log the underlying database failure without exposing it in the response', async () => {
  const previousQuery = pool?.query;
  const logs = [];
  const previousError = console.error;
  const response = {
    status(status) {
      this.statusCode = status;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  if (pool) {
    pool.query = async () => {
      throw Object.assign(new Error('simulated database connection failure'), { code: 'ETIMEDOUT' });
    };
  }
  console.error = (...args) => logs.push(args);
  try {
    await healthCheck({}, response);
  } finally {
    console.error = previousError;
    if (pool) pool.query = previousQuery;
  }

  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, { status: 'unavailable', database: 'unavailable' });
  assert.equal(logs.length, 1);
  assert.equal(logs[0][0], 'API health check failed.');
  assert.equal(logs[0][1].code, pool ? 'ETIMEDOUT' : 'HEALTH_CHECK_FAILED');
});

test('system status returns an API health payload and the configured system state', {
  skip: process.env.DATABASE_URL ? false : 'A database is required to read system availability.',
}, async () => {
  const response = await request(app).get('/api/system/status').expect(200);
  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.database, 'connected');
  assert.equal(typeof response.body.systemStatus.isOpen, 'boolean');
});

test('admin-only routes reject anonymous requests', async () => {
  await request(app).get('/api/admin/students').expect(401);
  await request(app).post('/api/admin/students').send({}).expect(401);
  await request(app).get('/api/admin/profile').expect(401);
  await request(app).post('/api/admin/users/bulk/activate').send({ users: [] }).expect(401);
  await request(app).post('/api/admin/users/bulk/deactivate').send({ users: [] }).expect(401);
  await request(app).post('/api/admin/users/bulk/delete').send({ users: [] }).expect(401);
  await request(app).put('/api/admin/profile').send({}).expect(401);
  await request(app).put('/api/admin/password').send({
    currentPassword: 'current-password',
    newPassword: 'new-password',
  }).expect(401);
  await request(app).post('/api/admin/avatar').attach('image', Buffer.from('not-an-image'), 'avatar.jpg').expect(401);
  await request(app).post('/api/admin/logo').attach('image', Buffer.from('not-an-image'), 'logo.jpg').expect(401);
  await request(app).delete('/api/admin/logo').expect(401);
  await request(app)
    .put('/api/admin/settings/username')
    .send({ username: 'newadmin', currentPassword: 'current-password' })
    .expect(401);
  await request(app).post('/api/auth/admin/register').send({}).expect(404);
});

test('current-user endpoint returns a JSON 401 when signed out without requiring the database', async () => {
  const response = await request(app).get('/api/auth/me').expect(401);
  assert.deepEqual(response.body, {
    error: 'Sign in is required.',
    message: 'Sign in is required.',
  });
});

test('invalid session cookies are rejected and cleared', async () => {
  const cookieName = process.env.NODE_ENV === 'production'
    ? '__Host-mekdela-session'
    : 'mekdela-session';
  const response = await request(app)
    .get('/api/auth/me')
    .set('Cookie', `${cookieName}=invalid-session-token`)
    .expect(401);

  assert.ok(response.headers['set-cookie']?.some((cookie) => (
    cookie.startsWith(`${cookieName}=;`) && cookie.includes('Max-Age=0')
  )));
});

test('student profile mutations require an authenticated student session', async () => {
  await request(app)
    .patch('/api/students/me')
    .send({ firstName: 'Aster' })
    .expect(401);
  await request(app)
    .patch('/api/students/me/name')
    .send({ firstName: 'Aster', middleName: null, lastName: 'Bekele' })
    .expect(401);
  await request(app)
    .patch('/api/students/me/password')
    .send({ currentPassword: 'current', newPassword: 'new-password', confirmPassword: 'new-password' })
    .expect(401);
  await request(app)
    .put('/api/students/me')
    .send({ role: 'admin' })
    .expect(401);
});

test('anonymous sessions cannot access administrator endpoints', async () => {
  await request(app)
    .get('/api/admin/dashboard/statistics')
    .expect(401);
  await request(app)
    .get('/api/admin/dashboard/analytics')
    .expect(401);
  await request(app)
    .get('/api/admin/students/9f77b510-45db-4e98-b4c7-e536b029df17')
    .expect(401);
});

test('mutating API requests reject an untrusted browser origin', async () => {
  await request(app)
    .post('/api/auth/login')
    .set('Origin', 'https://untrusted.example')
    .send({ identifier: 'Aster', password: 'pass' })
    .expect(403);
});

test('development CORS accepts the active Vite loopback port', async () => {
  const response = await request(app)
    .post('/api/auth/login')
    .set('Origin', 'http://127.0.0.1:5174')
    .send({});
  assert.equal(response.status, 400);
  assert.equal(response.headers['access-control-allow-origin'], 'http://127.0.0.1:5174');
});

test('login returns field errors for empty input and treats an eight-character password as credentials', {
  skip: process.env.DATABASE_URL ? false : 'A database is required to exercise the login route.',
}, async () => {
  const emptyCredentials = await request(app)
    .post('/api/auth/login')
    .send({ identifier: '', password: '' })
    .expect(400);
  assert.deepEqual(emptyCredentials.body.errors, {
    identifier: 'Enter your username or first name.',
    password: 'Enter your password.',
  });
  assert.equal(emptyCredentials.body.message, 'Please correct the submitted information.');

  const invalidCredentials = await request(app)
    .post('/api/auth/login')
    .send({
      identifier: `__missing_${randomUUID()}`,
      password: 'T7!a9C2x',
      username: 'legacy-field',
      role: 'admin',
    })
    .expect(401);
  assert.equal(invalidCredentials.body.message, 'Invalid username/first name or password');
});

test('database connectivity failures become safe service-unavailable errors', () => {
  const mapped = databaseError({ code: 'ETIMEDOUT', message: 'connection details are private' });
  assert.equal(mapped.status, 503);
  assert.equal(mapped.message, 'The database is temporarily unavailable.');
  assert.equal(mapped.message.includes('connection details'), false);
});

test('unexpected API errors are logged for diagnosis but returned as generic JSON', () => {
  const logs = [];
  const originalError = console.error;
  const response = {
    status(status) {
      this.statusCode = status;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const error = new Error('database connection diagnostics');
  console.error = (...args) => logs.push(args);
  try {
    errorHandler(error, {}, response, () => {});
  } finally {
    console.error = originalError;
  }

  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.body, {
    error: 'An unexpected server error occurred.',
    message: 'An unexpected server error occurred.',
  });
  assert.equal(logs[0][1].message, error.message);
  assert.equal(logs[0][1].stack, error.stack);
});
