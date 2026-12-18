import assert from 'node:assert/strict';
import test from 'node:test';
import { retryImport } from '../src/utils/retryImport.js';

test('retryImport retries a failed dynamic import and returns the successful module', async () => {
  let attempts = 0;
  const result = await retryImport(async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('Temporary chunk failure.');
    return { default: 'loaded' };
  });

  assert.deepEqual(result, { default: 'loaded' });
  assert.equal(attempts, 2);
});

test('retryImport rejects the final import error after three total attempts', async () => {
  let attempts = 0;
  await assert.rejects(
    retryImport(async () => {
      attempts += 1;
      throw new Error('Chunk unavailable.');
    }),
    /Chunk unavailable\./,
  );
  assert.equal(attempts, 3);
});
