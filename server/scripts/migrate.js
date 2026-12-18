import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createPool } from '../db.js';

const productionDatabase = 'student_registration';
const isTestDatabase = process.env.NODE_ENV === 'test';
const expectedDatabase = isTestDatabase
  ? process.env.TEST_DATABASE_NAME
  : productionDatabase;
const configuredDatabase = process.env.MIGRATION_DATABASE_NAME;
if (
  isTestDatabase
  && (
    !expectedDatabase
    || expectedDatabase === productionDatabase
    || !/^[a-z][a-z0-9_]*$/.test(expectedDatabase)
  )
) {
  throw new Error('In test mode, set TEST_DATABASE_NAME to a valid database name other than student_registration.');
}
if (configuredDatabase !== expectedDatabase) {
  throw new Error(`Set MIGRATION_DATABASE_NAME to the exact intended database name before applying migrations.`);
}
const migrationUrl = isTestDatabase ? process.env.TEST_DIRECT_URL : process.env.DIRECT_URL;
if (!migrationUrl) {
  throw new Error(`${isTestDatabase ? 'TEST_DIRECT_URL' : 'DIRECT_URL'} is required.`);
}
const pool = createPool(migrationUrl, 'direct');
const migrationsDirectory = fileURLToPath(new URL('../migrations/', import.meta.url));
const migrationPattern = /^\d{3}_[a-z0-9_]+\.sql$/;
let client;

try {
  client = await pool.connect();
  const identity = await client.query(
    `SELECT current_database() AS database_name,
            current_setting('transaction_read_only') AS read_only`,
  );
  if (identity.rows[0].database_name !== expectedDatabase) {
    throw new Error(`Refusing to migrate a database other than ${expectedDatabase}.`);
  }
  if (identity.rows[0].read_only === 'on') {
    throw new Error('Refusing to apply migrations to a read-only database.');
  }

  await client.query('SELECT pg_advisory_lock(hashtext($1))', ['mekdela-student-registration:migrations']);
  await client.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  );
  const applied = await client.query('SELECT version FROM schema_migrations');
  const appliedVersions = new Set(applied.rows.map((row) => row.version));
  const files = (await readdir(migrationsDirectory))
    .filter((file) => migrationPattern.test(file))
    .sort();

  for (const file of files) {
    if (appliedVersions.has(file)) continue;
    const sql = await readFile(path.join(migrationsDirectory, file), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`Applied migration ${file}.`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }

  console.log(`Migration check complete. ${files.length} migration file(s) found.`);
} finally {
  if (client) {
    try {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['mekdela-student-registration:migrations']);
    } catch {
      console.error('Could not release the migration lock cleanly.');
    }
    client.release();
  }
  await pool.end();
}
