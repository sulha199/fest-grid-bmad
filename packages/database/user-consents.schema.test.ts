import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { CONSENT_KINDS } from '@festgrid/domain/consent';
import { userConsents } from './schema';
import { createSqlClient } from './seed';
import { loadDatabaseEnv } from './env';

// Story 17.1 (AD-76): the shape of `user_consents`, read from the real test database. Every case that writes runs in a transaction that is
// always rolled back (row-count ratchet); each rejected value runs in a nested transaction (savepoint) so the case can go on.

const sqlClient = createSqlClient(loadDatabaseEnv(__dirname).databaseUrl);
const db = drizzle(sqlClient);

afterAll(async () => {
  await sqlClient.end();
});

class Rollback extends Error {}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function inRolledBackTransaction(work: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await work(tx);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

async function seedUser(tx: Tx) {
  const userId = randomUUID();
  await tx.execute(sql`insert into users (id, email) values (${userId}, ${`consent-${userId}@example.test`})`);
  return userId;
}

async function rejected(tx: Tx, statement: ReturnType<typeof sql>, constraint: string) {
  await expect(tx.transaction(async (inner) => { await inner.execute(statement); })).rejects.toSatisfy((error: unknown) => {
    const cause = (error as { cause?: { constraint_name?: string; message?: string } }).cause;
    return (cause?.constraint_name ?? cause?.message ?? String(error)).includes(constraint);
  });
}

const migrationDir = join(__dirname, 'migrations');
const migrationTexts = readdirSync(migrationDir).filter((file) => file.endsWith('.sql')).map((file) => readFileSync(join(migrationDir, file), 'utf8'));
const migration = migrationTexts.find((text) => text.includes('CREATE TABLE IF NOT EXISTS "user_consents"')) ?? '';

test('user_consents has the columns, types and defaults of the story', async () => {
  const rows = (await db.execute(sql`
    select column_name, data_type, is_nullable, column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'user_consents' order by ordinal_position
  `)) as unknown as { column_name: string; data_type: string; is_nullable: string; column_default: string | null }[];
  const byName = Object.fromEntries(rows.map((row) => [row.column_name, row]));
  expect(Object.keys(byName)).toEqual(['id', 'user_id', 'kind', 'legal_version', 'accepted_at', 'withdrawn_at']);
  expect(byName.id).toMatchObject({ data_type: 'uuid', is_nullable: 'NO', column_default: 'gen_random_uuid()' });
  expect(byName.user_id).toMatchObject({ data_type: 'uuid', is_nullable: 'NO' });
  expect(byName.kind).toMatchObject({ data_type: 'text', is_nullable: 'NO' });
  expect(byName.legal_version).toMatchObject({ data_type: 'integer', is_nullable: 'NO' });
  expect(byName.accepted_at).toMatchObject({ data_type: 'timestamp with time zone', is_nullable: 'NO', column_default: 'now()' });
  expect(byName.withdrawn_at).toMatchObject({ data_type: 'timestamp with time zone', is_nullable: 'YES' });
});

test('each CHECK rejects its bad value, and the CHECK list is the CONSENT_KINDS list', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    for (const kind of CONSENT_KINDS) {
      await tx.execute(sql`insert into user_consents (user_id, kind, legal_version) values (${userId}, ${kind}, 1)`);
    }
    await rejected(tx, sql`insert into user_consents (user_id, kind, legal_version) values (${userId}, 'ANALYTICS', 1)`, 'user_consents_kind_check');
    await rejected(tx, sql`insert into user_consents (user_id, kind, legal_version) values (${userId}, 'TERMS', 0)`, 'user_consents_legal_version_check');
    await rejected(tx, sql`insert into user_consents (user_id, kind, legal_version) values (${userId}, 'TERMS', -1)`, 'user_consents_legal_version_check');
  });
  const [{ def }] = (await db.execute(sql`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'user_consents_kind_check'`)) as unknown as { def: string }[];
  const listed = [...def.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]);
  expect(listed.sort()).toEqual([...CONSENT_KINDS].sort());
});

test('the partial unique index allows one active row per user, kind and version, and a new one once the first is withdrawn', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    await tx.insert(userConsents).values({ userId, kind: 'TERMS', legalVersion: 1 });
    await rejected(tx, sql`insert into user_consents (user_id, kind, legal_version) values (${userId}, 'TERMS', 1)`, 'user_consents_user_kind_version_active_idx');
    // Another version and another kind are other rows.
    await tx.insert(userConsents).values({ userId, kind: 'TERMS', legalVersion: 2 });
    await tx.insert(userConsents).values({ userId, kind: 'PERSONALIZATION', legalVersion: 1 });
    // Withdrawing frees the slot; the withdrawn row stays.
    await tx.update(userConsents).set({ withdrawnAt: new Date('2026-12-27T00:00:00Z') }).where(eq(userConsents.userId, userId));
    await tx.insert(userConsents).values({ userId, kind: 'PERSONALIZATION', legalVersion: 1 });
    const rows = await tx.select().from(userConsents).where(eq(userConsents.userId, userId));
    expect(rows).toHaveLength(4);
    expect(rows.filter((row) => row.withdrawnAt === null)).toHaveLength(1);
  });
});

test('the unique index is partial and the user index exists', async () => {
  const rows = (await db.execute(sql`select indexname, indexdef from pg_indexes where tablename = 'user_consents'`)) as unknown as { indexname: string; indexdef: string }[];
  const byName = Object.fromEntries(rows.map((row) => [row.indexname, row.indexdef]));
  expect(byName.user_consents_user_kind_version_active_idx).toMatch(/UNIQUE.*\(user_id, kind, legal_version\) WHERE \(withdrawn_at IS NULL\)/);
  expect(byName.idx_user_consents_user_id).toMatch(/\(user_id\)/);
});

test('row level security is enabled and there is no policy (server-only table)', async () => {
  const [{ relrowsecurity }] = (await db.execute(sql`select relrowsecurity from pg_class where oid = 'public.user_consents'::regclass`)) as unknown as { relrowsecurity: boolean }[];
  expect(relrowsecurity).toBe(true);
  const policies = (await db.execute(sql`select policyname from pg_policies where tablename = 'user_consents'`)) as unknown as unknown[];
  expect(policies).toHaveLength(0);
  expect(migration).toContain('ALTER TABLE "user_consents" ENABLE ROW LEVEL SECURITY;');
  expect(migration).not.toMatch(/CREATE POLICY/i);
});

test('deleting the user removes its rows (the foreign key cascades), withdrawn ones included', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    await tx.insert(userConsents).values([
      { userId, kind: 'TERMS', legalVersion: 1 },
      { userId, kind: 'PERSONALIZATION', legalVersion: 1, withdrawnAt: new Date('2026-12-27T00:00:00Z') },
    ]);
    expect(getTableConfig(userConsents).foreignKeys.map((fk) => fk.onDelete)).toEqual(['cascade']);
    await tx.execute(sql`delete from users where id = ${userId}`);
    const rows = await tx.select().from(userConsents).where(eq(userConsents.userId, userId));
    expect(rows).toHaveLength(0);
  });
});
