import { createHmac, randomBytes } from 'node:crypto';
import { HttpError } from './errors.js';

const SESSION_TTL_SECONDS = 12 * 60 * 60;
const sessionSecret = process.env.SESSION_SECRET;
const cookieName = process.env.NODE_ENV === 'production' ? '__Host-mekdela-session' : 'mekdela-session';
const secureCookie = process.env.NODE_ENV === 'production';
const cookieSameSite = secureCookie ? 'None' : 'Lax';

if (sessionSecret && Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 bytes.');
}

function digest(token) {
  if (!sessionSecret) throw new HttpError(503, 'SESSION_SECRET is not configured.');
  return createHmac('sha256', sessionSecret).update(token).digest('hex');
}

function readCookie(request) {
  const header = request.headers.cookie;
  if (!header) return '';
  for (const part of header.split(';')) {
    const [key, ...valueParts] = part.trim().split('=');
    if (key === cookieName) return valueParts.join('=');
  }
  return '';
}

function setCookie(response, token) {
  const flags = [
    `${cookieName}=${token}`,
    'Path=/',
    'HttpOnly',
    `SameSite=${cookieSameSite}`,
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (secureCookie) flags.push('Secure');
  response.append('Set-Cookie', flags.join('; '));
}

export function clearSessionCookie(response) {
  const flags = [`${cookieName}=`, 'Path=/', 'HttpOnly', `SameSite=${cookieSameSite}`, 'Max-Age=0'];
  if (secureCookie) flags.push('Secure');
  response.append('Set-Cookie', flags.join('; '));
}

export async function createSession(database, response, role, userId) {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = digest(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await database.query('DELETE FROM app_sessions WHERE expires_at <= now()');
  await database.query(
    `INSERT INTO app_sessions (token_hash, admin_id, student_id, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [tokenHash, role === 'admin' ? userId : null, role === 'student' ? userId : null, expiresAt],
  );
  setCookie(response, token);
  return tokenHash;
}

export function sessionMiddleware(database) {
  return async function attachSession(request, response, next) {
    const token = readCookie(request);
    if (!token) return next();

    try {
      const tokenHash = digest(token);
      if (!database) {
        const error = new HttpError(503, 'The database is not configured.');
        return next(error);
      }

      const result = await database.query(
        `SELECT s.token_hash, s.admin_id, s.student_id,
                a.is_active AS admin_is_active, st.is_active AS student_is_active
         FROM app_sessions s
         LEFT JOIN admins a ON a.id = s.admin_id
         LEFT JOIN students st ON st.id = s.student_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [tokenHash],
      );
      if (!result.rowCount) {
        clearSessionCookie(response);
        return next();
      }
      const row = result.rows[0];
      const active = row.admin_id ? row.admin_is_active : row.student_is_active;
      if (!active) {
        await database.query('DELETE FROM app_sessions WHERE token_hash = $1', [tokenHash]);
        clearSessionCookie(response);
        return next();
      }
      request.auth = {
        role: row.admin_id ? 'admin' : 'student',
        userId: row.admin_id || row.student_id,
        tokenHash: row.token_hash,
      };
      await database.query(
        `UPDATE app_sessions SET last_seen_at = now()
         WHERE token_hash = $1 AND last_seen_at < now() - interval '5 minutes'`,
        [tokenHash],
      );
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requireRole(role) {
  return function authorizeRole(request, _response, next) {
    if (!request.auth) return next(new HttpError(401, 'Sign in is required.'));
    if (request.auth.role !== role) return next(new HttpError(403, 'You are not authorized to access this resource.'));
    return next();
  };
}

export function currentSessionTokenHash(request) {
  return request.auth?.tokenHash || '';
}

export async function deleteSession(database, tokenHash) {
  if (tokenHash) await database.query('DELETE FROM app_sessions WHERE token_hash = $1', [tokenHash]);
}
