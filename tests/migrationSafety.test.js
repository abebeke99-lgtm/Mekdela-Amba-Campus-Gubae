import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const yearLevelMigration = await readFile(
  new URL('../server/migrations/020_year_level.sql', import.meta.url),
  'utf8',
);
const identityMigration = await readFile(
  new URL('../server/migrations/021_student_identity_uniqueness.sql', import.meta.url),
  'utf8',
);
const adminBrandingMigration = await readFile(
  new URL('../server/migrations/027_admin_avatar_and_brand_logo.sql', import.meta.url),
  'utf8',
);
const migrationRunner = await readFile(
  new URL('../server/scripts/migrate.js', import.meta.url),
  'utf8',
);

test('year-level migration preserves batch-section rows and relationships', () => {
  assert.doesNotMatch(yearLevelMigration, /\bDROP\s+(?:TABLE|COLUMN)\b/i);
  assert.doesNotMatch(yearLevelMigration, /\bDELETE\s+FROM\b/i);
  assert.match(yearLevelMigration, /batch_section_id/);
  assert.match(yearLevelMigration, /batch_sections bs/);
  assert.doesNotMatch(yearLevelMigration, /DROP CONSTRAINT[^;]*batch_section/i);
  assert.match(yearLevelMigration, /Migration 020 requires verified year-level values/);
  assert.doesNotMatch(yearLevelMigration, /ELSE\s+'Remedial'/i);
});

test('student identity migration only adds the intended unique indexes', () => {
  assert.match(identityMigration, /CREATE UNIQUE INDEX IF NOT EXISTS students_phone_number_uq/);
  assert.match(identityMigration, /CREATE UNIQUE INDEX IF NOT EXISTS students_email_normalized_uq/);
  assert.doesNotMatch(identityMigration, /\bDROP\s+(?:TABLE|COLUMN)\b/i);
  assert.doesNotMatch(identityMigration, /\bDELETE\s+FROM\b/i);
});

test('admin branding migration only adds nullable columns and preserves existing records', () => {
  assert.match(adminBrandingMigration, /ADD COLUMN IF NOT EXISTS avatar_url text/i);
  assert.match(adminBrandingMigration, /ADD COLUMN IF NOT EXISTS logo_url text/i);
  assert.doesNotMatch(adminBrandingMigration, /\bDROP\s+(?:TABLE|COLUMN)\b/i);
  assert.doesNotMatch(adminBrandingMigration, /\bDELETE\s+FROM\b/i);
  assert.doesNotMatch(adminBrandingMigration, /\bTRUNCATE\b/i);
});

test('test migrations require an explicit non-production database name', () => {
  assert.match(migrationRunner, /process\.env\.NODE_ENV === 'test'/);
  assert.match(migrationRunner, /process\.env\.TEST_DATABASE_NAME/);
  assert.match(migrationRunner, /process\.env\.TEST_DIRECT_URL/);
  assert.match(migrationRunner, /expectedDatabase === productionDatabase/);
  assert.match(migrationRunner, /configuredDatabase !== expectedDatabase/);
});
