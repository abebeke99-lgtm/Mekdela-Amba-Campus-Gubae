import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveApiBaseUrl } from '../vite.config.js';

test('production API URL accepts an HTTPS origin or its /api base path', () => {
  assert.equal(resolveApiBaseUrl('https://api.example.test', true), 'https://api.example.test');
  assert.equal(resolveApiBaseUrl('https://api.example.test/api/', true), 'https://api.example.test');
});

test('production API URL is required and cannot point to a local or unsupported URL', () => {
  assert.throws(() => resolveApiBaseUrl('', true), /VITE_API_URL must be configured/);
  for (const value of [
    'http://api.example.test',
    'http://localhost:5000',
    'https://localhost:5000',
    'https://api.example.test/v1',
    'https://api.example.test/api?debug=true',
  ]) {
    assert.throws(() => resolveApiBaseUrl(value, true), /VITE_API_URL/);
  }
});

test('development builds may rely on the Vite API proxy without VITE_API_URL', () => {
  assert.equal(resolveApiBaseUrl('', false), '');
  assert.equal(resolveApiBaseUrl('http://127.0.0.1:5000/api', false), 'http://127.0.0.1:5000');
});
