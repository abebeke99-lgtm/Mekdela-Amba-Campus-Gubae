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
