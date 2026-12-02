import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { REGISTRATION_OPTION_SOURCES, REGISTRATION_OPTION_TYPES } from '@festgrid/shared-types';
import { eventMerges, registrationOptions, registrationOptionSourceEnum, registrationOptionTypeEnum } from './schema';

// Story 12.1 (AD-55 Rule 1): the shape of `registration_options`, and the lists that must line up in four places.

const migrationDir = join(__dirname, 'migrations');
const registrationMigration = readdirSync(migrationDir)
  .filter((file) => file.endsWith('.sql'))
  .map((file) => readFileSync(join(migrationDir, file), 'utf8'))
  .find((sql) => sql.includes('CREATE TABLE IF NOT EXISTS "registration_options"'));

function enumValuesInSql(sql: string, enumName: string): string[] {
  const match = sql.match(new RegExp(`CREATE TYPE "public"\\."${enumName}" AS ENUM\\(([^)]*)\\)`));
  return match ? Array.from(match[1].matchAll(/'([^']+)'/g)).map((m) => m[1]) : [];
}

test('the table has no price-like column and no deleted_at (hard delete only)', () => {
  const columns = getTableConfig(registrationOptions).columns.map((c) => c.name);
  expect(columns.sort()).toEqual(
    ['created_at', 'event_id', 'id', 'label', 'low_confidence', 'phone_e164', 'source', 'type', 'updated_at', 'url'].sort()
  );
  expect(columns.some((name) => /price|cost|fee|amount|deleted/i.test(name))).toBe(false);
});

test('the event foreign key cascades, and the unique index covers (event_id, type, url)', () => {
  const config = getTableConfig(registrationOptions);
  expect(config.foreignKeys).toHaveLength(1);
  expect(config.foreignKeys[0].onDelete).toBe('cascade');
  const unique = config.indexes.find((i) => i.config.name === 'registration_options_event_type_url_unq');
  expect(unique?.config.unique).toBe(true);
  expect(unique?.config.columns.map((c) => (c as { name: string }).name)).toEqual(['event_id', 'type', 'url']);
});

test('the Postgres enums, the shared constants and the migration SQL list the same values', () => {
  expect([...registrationOptionTypeEnum.enumValues]).toEqual([...REGISTRATION_OPTION_TYPES]);
  expect([...registrationOptionSourceEnum.enumValues]).toEqual([...REGISTRATION_OPTION_SOURCES]);
  expect(registrationMigration).toBeDefined();
  expect(enumValuesInSql(registrationMigration as string, 'registration_option_type')).toEqual([...REGISTRATION_OPTION_TYPES]);
  expect(enumValuesInSql(registrationMigration as string, 'registration_option_source')).toEqual([...REGISTRATION_OPTION_SOURCES]);
});

test('the migration enables row level security on the table and adds the merge journal column with an empty default', () => {
  expect(registrationMigration).toContain('ALTER TABLE "registration_options" ENABLE ROW LEVEL SECURITY;');
  expect(registrationMigration).toContain(
    'ALTER TABLE "event_merges" ADD COLUMN "repointed_registration_option_ids" jsonb DEFAULT \'[]\'::jsonb NOT NULL'
  );
  expect(getTableConfig(eventMerges).columns.map((c) => c.name)).toContain('repointed_registration_option_ids');
});
