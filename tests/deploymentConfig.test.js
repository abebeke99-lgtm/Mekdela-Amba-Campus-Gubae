import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'production';
process.env.DATABASE_URL = '';
process.env.CORS_ORIGINS = 'https://mekdela-amba-gubae.vercel.app';
process.env.SESSION_SECRET = 'test-only-session-secret-with-at-least-32-bytes';

const [{ default: app }, { createSession }] = await Promise.all([
  import('../server/app.js'),
  import('../server/sessions.js'),
]);

test('deployment config proxies API requests before the SPA fallback and checks Render health', () => {
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const rewrites = vercel.rewrites;
  assert.equal(rewrites[0].source, '/api/:path*');
  assert.equal(rewrites[0].destination, 'https://mekdela-student-registration-api.onrender.com/api/:path*');
  assert.equal(rewrites[1].source, '/uploads/:path*');
  assert.equal(rewrites[1].destination, 'https://mekdela-student-registration-api.onrender.com/uploads/:path*');
  assert.equal(rewrites[2].source, '/(.*)');

  const assetCache = vercel.headers.find(({ source }) => source === '/assets/(.*)');
  const imageCache = vercel.headers.find(({ source }) => source === '/images/(.*)');
  assert.equal(assetCache.headers.find(({ key }) => key === 'Cache-Control').value, 'public, max-age=31536000, immutable');
  assert.equal(imageCache.headers.find(({ key }) => key === 'Cache-Control').value, 'public, max-age=86400, stale-while-revalidate=604800');

  const render = readFileSync(new URL('../render.yaml', import.meta.url), 'utf8');
  assert.match(render, /healthCheckPath:\s*\/health/);
});

test('large JSON responses are gzip-compressed when requested', async () => {
  app.get('/__compression-test', (_request, response) => {
    response.json({ data: 'x'.repeat(2048) });
  });

  const result = await request(app)
    .get('/__compression-test')
    .set('Accept-Encoding', 'gzip')
    .expect(200);

  assert.equal(result.headers['content-encoding'], 'gzip');
});

test('production CORS allows the Vercel origin with credentials', async () => {
  const origin = 'https://mekdela-amba-gubae.vercel.app';
  const preflight = await request(app)
    .options('/api/auth/login')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'POST')
    .expect(204);

  assert.equal(preflight.headers['access-control-allow-origin'], origin);
  assert.equal(preflight.headers['access-control-allow-credentials'], 'true');

  await request(app)
    .post('/api/auth/login')
    .set('Origin', origin)
    .set('Sec-Fetch-Site', 'cross-site')
    .send({})
    .expect(503);
  await request(app)
    .post('/api/auth/login')
    .set('Origin', 'https://untrusted.example')
    .send({})
    .expect(403);
});

test('production session cookies use Secure and SameSite=None', async () => {
  const cookies = [];
  await createSession(
    { query: async () => ({ rows: [] }) },
    { append: (name, value) => cookies.push([name, value]) },
    'student',
    'test-student-id',
  );

  assert.equal(cookies.length, 1);
  assert.equal(cookies[0][0], 'Set-Cookie');
  assert.match(cookies[0][1], /^__Host-mekdela-session=/);
  assert.match(cookies[0][1], /; SameSite=None;/);
  assert.match(cookies[0][1], /; Secure$/);
});
