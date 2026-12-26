import assert from 'node:assert/strict';
import test from 'node:test';
import viteConfig from '../vite.config.js';

test('production builds do not require VITE_API_URL', () => {
  const previous = process.env.VITE_API_URL;
  delete process.env.VITE_API_URL;
  try {
    assert.doesNotThrow(() => viteConfig({ command: 'build', mode: 'production' }));
  } finally {
    if (previous === undefined) delete process.env.VITE_API_URL;
    else process.env.VITE_API_URL = previous;
  }
});

test('React JSX uses the automatic runtime', () => {
  const config = viteConfig({ command: 'build', mode: 'production' });
  assert.ok(config.plugins.flat().some((plugin) => plugin.name === 'vite:react-babel'));
});

test('heavy dashboard export dependencies are optimized at startup', () => {
  const config = viteConfig({ command: 'serve', mode: 'development' });
  assert.deepEqual(config.optimizeDeps.include, ['react', 'react-dom', 'react/jsx-runtime', 'docx', 'fflate']);
});

test('the development API proxy uses VITE_API_BASE_URL', () => {
  const previous = process.env.VITE_API_BASE_URL;
  process.env.VITE_API_BASE_URL = 'http://127.0.0.1:5001/';
  try {
    const config = viteConfig({ command: 'serve', mode: 'development' });
    assert.equal(config.server.proxy['/api'].target, 'http://127.0.0.1:5001');
  } finally {
    if (previous === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previous;
  }
});

test('the development API proxy defaults to the API server port', () => {
  const previous = process.env.VITE_API_BASE_URL;
  const previousApiUrl = process.env.VITE_API_URL;
  process.env.VITE_API_BASE_URL = '';
  delete process.env.VITE_API_URL;
  try {
    const config = viteConfig({ command: 'serve', mode: 'development' });
    assert.equal(config.server.proxy['/api'].target, 'http://127.0.0.1:4000');
  } finally {
    if (previous === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previous;
    if (previousApiUrl === undefined) delete process.env.VITE_API_URL;
    else process.env.VITE_API_URL = previousApiUrl;
  }
});

test('the development API proxy returns JSON 502 and logs the upstream error', () => {
  const config = viteConfig({ command: 'serve', mode: 'development' });
  let onError;
  config.server.proxy['/api'].configure({
    on(event, handler) {
      assert.equal(event, 'error');
      onError = handler;
    },
  });

  const response = {
    headersSent: false,
    writeHead(status, headers) {
      this.status = status;
      this.headers = headers;
      this.headersSent = true;
    },
    end(body) {
      this.body = body;
    },
  };
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args);
  try {
    onError(
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:4000'), { code: 'ECONNREFUSED' }),
      { method: 'GET', url: '/api/system/status' },
      response,
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(response.status, 502);
  assert.equal(response.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.deepEqual(JSON.parse(response.body), {
    error: 'API backend unavailable',
    message: 'The API backend is unavailable. Start it and verify the configured proxy port.',
  });
  assert.equal(logs[0][1].code, 'ECONNREFUSED');
  assert.match(logs[0][1].message, /ECONNREFUSED/);
});
