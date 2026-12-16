import pg from 'pg';

const { Pool } = pg;
const isProduction = process.env.NODE_ENV === 'production';

function connectionOptions(connectionString, kind) {
  if (!connectionString) {
    throw new Error(`${kind === 'direct' ? 'DIRECT_URL' : 'DATABASE_URL'} is required.`);
  }

  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error(`${kind === 'direct' ? 'DIRECT_URL' : 'DATABASE_URL'} is invalid.`);
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('Database URLs must use the PostgreSQL protocol.');
  }

  const isNeon = url.hostname.endsWith('.neon.tech');
  if (isProduction && !isNeon) {
    throw new Error('Production database connections must use Neon.');
  }
  if (isNeon && !['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode'))) {
    throw new Error('Neon database URLs must require TLS.');
  }
  if (kind === 'runtime' && isNeon && !url.hostname.includes('-pooler.')) {
    throw new Error('DATABASE_URL must use the Neon pooled endpoint.');
  }
  if (kind === 'direct' && url.hostname.includes('-pooler.')) {
    throw new Error('DIRECT_URL must use the Neon direct endpoint.');
  }

  url.searchParams.delete('sslmode');
  return {
    connectionString: url.toString(),
    ssl: isNeon ? { rejectUnauthorized: true } : undefined,
    max: kind === 'runtime' ? 10 : 1,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'mekdela-student-registration',
  };
}

export function createPool(connectionString, kind = 'runtime') {
  return new Pool(connectionOptions(connectionString, kind));
}

if (process.env.DB_DIALECT && process.env.DB_DIALECT !== 'postgres') {
  throw new Error('DB_DIALECT must be postgres.');
}

export const pool = process.env.DATABASE_URL
  ? createPool(process.env.DATABASE_URL, 'runtime')
  : null;

if (pool) {
  pool.on('error', () => {
    console.error('An idle PostgreSQL connection failed.');
  });
}

export function requirePool() {
  if (!pool) {
    const error = new Error('DATABASE_URL is not configured.');
    error.status = 503;
    throw error;
  }
  return pool;
}
