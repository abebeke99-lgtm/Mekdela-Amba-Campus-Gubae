import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  plugins: [react()],
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { api } = await vite.ssrLoadModule('/src/services/api.js');
test.after(() => vite.close());

function jsonResponse(status, payload) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => 'application/json' },
    async json() {
      return payload;
    },
  };
}

test('currentUser treats an authentication 401 as a signed-out session', async () => {
  const previousFetch = globalThis.fetch;
  let requests = 0;
  let requestUrl;
  globalThis.fetch = async (url) => {
    requestUrl = String(url);
    requests += 1;
    return jsonResponse(401, { message: 'Sign in is required.' });
  };

  try {
    assert.deepEqual(await api.currentUser(), { user: null });
    assert.equal(requestUrl, '/api/auth/me');
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('user filters send academic year and bulk actions use the protected admin API', async () => {
  const previousFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return jsonResponse(200, calls.length === 1 ? { items: [], total: 0 } : { count: 1 });
  };
  const account = { role: 'student', id: '4aee8dd5-11fa-4e16-a4dd-e682cfa79c40' };

  try {
    await api.users({ year: '2019' });
    await api.bulkUserAction('deactivate', [account]);
    assert.match(calls[0].url, /year=2019/);
    assert.equal(calls[1].url, '/api/admin/users/bulk/deactivate');
    assert.equal(calls[1].options.method, 'POST');
    assert.deepEqual(JSON.parse(calls[1].options.body), { users: [account] });
    assert.equal(calls[1].options.credentials, 'include');
    await assert.rejects(api.bulkUserAction('restore', [account]), TypeError);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('startup retries preserve backend errors and stop after five attempts', async () => {
  const previousFetch = globalThis.fetch;
  const previousSetTimeout = globalThis.setTimeout;
  const retryDelays = [];
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return jsonResponse(502, {
      message: 'The API backend is unavailable. Start it and verify the configured proxy port.',
    });
  };
  globalThis.setTimeout = (callback, delay, ...args) => {
    if ([2_000, 4_000, 8_000].includes(delay)) {
      retryDelays.push(delay);
      return previousSetTimeout(callback, 0, ...args);
    }
    return previousSetTimeout(callback, delay, ...args);
  };

  try {
    await assert.rejects(api.systemStatus(), (error) => {
      assert.equal(error.status, 502);
      assert.equal(error.message, 'The API backend is unavailable. Start it and verify the configured proxy port.');
      return true;
    });
    assert.equal(requests, 5);
    assert.deepEqual(retryDelays, [2_000, 4_000, 8_000, 8_000]);
  } finally {
    globalThis.fetch = previousFetch;
    globalThis.setTimeout = previousSetTimeout;
  }
});

test('system status does not show the startup message for client errors', async () => {
  const previousFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return jsonResponse(403, { message: 'Forbidden' });
  };

  try {
    await assert.rejects(api.systemStatus(), (error) => {
      assert.equal(error.status, 403);
      assert.equal(error.message, 'Forbidden');
      return true;
    });
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
