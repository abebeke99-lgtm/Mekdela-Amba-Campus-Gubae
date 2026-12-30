import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { HttpError } from '../server/errors.js';
import {
  detectImageFormat,
  removeStoredImage,
  saveImageFile,
  uploadDirectory,
} from '../server/services/imageStorage.js';

test('image uploads are classified from their content signatures, not their names or MIME labels', () => {
  assert.deepEqual(
    detectImageFormat(Buffer.from('ffd8ff00', 'hex')),
    { extension: 'jpg', mimeType: 'image/jpeg' },
  );
  assert.deepEqual(
    detectImageFormat(Buffer.from('89504e470d0a1a0a', 'hex')),
    { extension: 'png', mimeType: 'image/png' },
  );
  assert.deepEqual(
    detectImageFormat(Buffer.from('524946460000000057454250', 'hex')),
    { extension: 'webp', mimeType: 'image/webp' },
  );
  assert.equal(detectImageFormat(Buffer.from('GIF89a')), null);
});

test('stored image files use random names and invalid content is rejected', async () => {
  await assert.rejects(
    () => saveImageFile(Buffer.from('not an image')),
    (error) => error instanceof HttpError && error.status === 400,
  );
  await assert.rejects(
    () => saveImageFile(Buffer.alloc((2 * 1024 * 1024) + 1)),
    (error) => error instanceof HttpError && error.status === 413,
  );

  const imagePath = await saveImageFile(Buffer.from('89504e470d0a1a0a0000', 'hex'));
  const filename = imagePath.slice('/uploads/'.length);
  assert.match(filename, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.png$/i);
  assert.deepEqual(await readFile(path.join(uploadDirectory, filename)), Buffer.from('89504e470d0a1a0a0000', 'hex'));
  await removeStoredImage(imagePath);
  await assert.rejects(() => access(path.join(uploadDirectory, filename)), { code: 'ENOENT' });
});
