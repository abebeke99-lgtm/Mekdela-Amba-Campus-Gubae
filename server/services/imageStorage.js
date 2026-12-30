import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { HttpError } from '../errors.js';

export const uploadDirectory = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : fileURLToPath(new URL('../uploads/', import.meta.url));
const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_SIZE, files: 1, fields: 0, parts: 1 },
});

export function singleImageUpload(request, response, next) {
  upload.single('image')(request, response, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === 'LIMIT_FILE_SIZE';
      return next(new HttpError(tooLarge ? 413 : 400, tooLarge
        ? 'Image must be 2 MB or smaller.'
        : 'Upload one image file using the image field.'));
    }
    return next(new HttpError(400, 'The image upload request is invalid.'));
  });
}

export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { extension: 'jpg', mimeType: 'image/jpeg' };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { extension: 'png', mimeType: 'image/png' };
  }
  if (buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { extension: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

export async function saveImageFile(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new HttpError(400, 'Upload a JPG, PNG, or WEBP image.');
  if (buffer.length > MAX_IMAGE_SIZE) throw new HttpError(413, 'Image must be 2 MB or smaller.');
  const format = detectImageFormat(buffer);
  if (!format) throw new HttpError(400, 'Upload a valid JPG, PNG, or WEBP image.');
  await mkdir(uploadDirectory, { recursive: true });
  const filename = `${randomUUID()}.${format.extension}`;
  await writeFile(path.join(uploadDirectory, filename), buffer, { flag: 'wx', mode: 0o644 });
  return `/uploads/${filename}`;
}

export async function removeStoredImage(imageUrl) {
  const match = /^\/uploads\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp))$/i.exec(imageUrl || '');
  if (!match) return;
  try {
    await unlink(path.join(uploadDirectory, match[1]));
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}
