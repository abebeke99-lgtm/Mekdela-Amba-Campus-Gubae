import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool, requirePool } from '../db.js';
import { adminInitialCreateSchema, validate } from '../validation.js';

if (!pool) throw new Error('DATABASE_URL must be configured before creating the initial administrator.');

const { username, password } = validate(adminInitialCreateSchema, {
  username: process.env.INITIAL_ADMIN_USERNAME,
  password: process.env.INITIAL_ADMIN_PASSWORD,
});

try {
  const database = requirePool();
  const passwordHash = await bcrypt.hash(password, 12);
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['mekdela-student-registration:initial-admin']);
    const existing = await client.query('SELECT count(*)::int AS count FROM admins');
    if (existing.rows[0].count > 0) {
      throw new Error('An administrator already exists; initial bootstrap is disabled.');
    }
    await client.query(
      'INSERT INTO admins (username, password_hash) VALUES ($1, $2)',
      [username, passwordHash],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  console.log('Initial administrator created. Remove the bootstrap credentials from the environment now.');
} finally {
  await pool.end();
}
