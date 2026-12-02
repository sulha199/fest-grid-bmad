import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { outboundLinkBlockKindEnum, outboundLinkBlocks } from './schema';

// Story 12.4 (AD-57 Rule 1): the shape of `outbound_link_blocks`, and the enum that must line up with the GraphQL enum
// `OutboundLinkBlockKind` (the backend alignment test pins that side).

const migrationDir = join(__dirname, 'migrations');
const migration = readdirSync(migrationDir)
  .filter((file) => file.endsWith('.sql'))
  .map((file) => readFileSync(join(migrationDir, file), 'utf8'))
  .find((sql) => sql.includes('CREATE TABLE IF NOT EXISTS "outbound_link_blocks"'));

test('the table is soft-delete and has the columns of the owner decision B1', () => {
  const columns = getTableConfig(outboundLinkBlocks).columns.map((c) => c.name);
  expect(columns.sort()).toEqual(
    ['created_at', 'created_by_user_id', 'deleted_at', 'host', 'id', 'kind', 'reason', 'target_id'].sort()
  );
});

test('host and target_id are nullable (exactly one is set per row) and reason is required', () => {
  const byName = new Map(getTableConfig(outboundLinkBlocks).columns.map((c) => [c.name, c]));
  expect(byName.get('host')?.notNull).toBe(false);
  expect(byName.get('target_id')?.notNull).toBe(false);
  expect(byName.get('reason')?.notNull).toBe(true);
  expect(byName.get('kind')?.notNull).toBe(true);
  expect(byName.get('created_by_user_id')?.notNull).toBe(true);
});

test('one unique index per column pair, never one over (kind, host, target_id) where NULLs would be distinct', () => {
  const unique = getTableConfig(outboundLinkBlocks)
    .indexes.filter((i) => i.config.unique)
    .map((i) => i.config.columns.map((c) => (c as { name: string }).name));
  expect(unique).toEqual([
    ['kind', 'host'],
    ['kind', 'target_id']
  ]);
});

test('the Postgres enum lists HOST and LINK and the migration SQL says the same', () => {
  expect([...outboundLinkBlockKindEnum.enumValues]).toEqual(['HOST', 'LINK']);
  expect(migration).toBeDefined();
  expect(migration).toContain(`CREATE TYPE "public"."outbound_link_block_kind" AS ENUM('HOST', 'LINK')`);
});

test('the migration enables row level security without a policy (server-only table)', () => {
  expect(migration).toContain('ALTER TABLE "outbound_link_blocks" ENABLE ROW LEVEL SECURITY;');
  expect(migration).not.toMatch(/CREATE POLICY/i);
});
