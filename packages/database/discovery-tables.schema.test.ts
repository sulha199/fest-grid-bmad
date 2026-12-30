import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { DISCOVERY_BUCKET_BUILT_BY } from '@festgrid/shared-types';
import { discoveryBuckets, eventNotInterested, eventViews, userDiscoveryState, userSettings } from './schema';
import { createSqlClient } from './seed';
import { loadDatabaseEnv } from './env';

// Story 15.2 (AD-64, AD-66 rule 7, AD-67, AD-68): the shape of the four Personalized Discovery tables and the two `user_settings`
// columns, read from the real test database. Every case that writes runs in a transaction that is always rolled back (row-count
// ratchet), and each rejected value runs in a nested transaction (savepoint) so the case can go on after the error.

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
    if (!(error instanceof Rollback)) {
      throw error;
    }
  }
}

async function seedUserAndEvent(tx: Tx) {
  const userId = randomUUID();
  const eventId = randomUUID();
  await tx.execute(sql`insert into users (id, email) values (${userId}, ${`discovery-${userId}@example.test`})`);
  await tx.execute(sql`insert into events (id, slug, event_name, location) values (${eventId}, ${`discovery-${eventId}`}, 'Discovery test event', 'Jakarta')`);
  return { userId, eventId };
}

async function rejected(tx: Tx, statement: ReturnType<typeof sql>, constraint: string) {
  await expect(tx.transaction(async (inner) => { await inner.execute(statement); })).rejects.toSatisfy((error: unknown) => {
    const cause = (error as { cause?: { constraint_name?: string; message?: string } }).cause;
    return (cause?.constraint_name ?? cause?.message ?? String(error)).includes(constraint);
  });
}

const bucketDefaults = sql`for_day, generated_at, built_by, algo_version`;
const bucketValues = (builtBy = 'DAILY') => sql`'2026-12-24', now(), ${builtBy}, 1`;

const uuidList = (n: number) => sql.raw(`'{${Array.from({ length: n }, () => randomUUID()).join(',')}}'::uuid[]`);

const migrationDir = join(__dirname, 'migrations');
const migration = readdirSync(migrationDir)
  .filter((file) => file.endsWith('.sql'))
  .map((file) => readFileSync(join(migrationDir, file), 'utf8'))
  .find((text) => text.includes('CREATE TABLE IF NOT EXISTS "discovery_buckets"'));

let columnRows: { table_name: string; column_name: string; data_type: string; udt_name: string; is_nullable: string; column_default: string | null }[] = [];

beforeAll(async () => {
  columnRows = (await db.execute(sql`
    select table_name, column_name, data_type, udt_name, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('discovery_buckets', 'user_discovery_state', 'event_views', 'event_not_interested', 'user_settings')
  `)) as unknown as typeof columnRows;
});

const column = (table: string, name: string) => columnRows.find((c) => c.table_name === table && c.column_name === name);
const columnsOf = (table: string) => columnRows.filter((c) => c.table_name === table).map((c) => c.column_name);

test('no new table has a deleted_at column (AD-68 rule 6: deleted for real, outside AD-8)', () => {
  for (const table of ['discovery_buckets', 'user_discovery_state', 'event_views', 'event_not_interested']) {
    expect(columnsOf(table).length, `${table} exists`).toBeGreaterThan(0);
    expect(columnsOf(table)).not.toContain('deleted_at');
  }
});

test('the columns of the four tables are the ones of AD-64, AD-66, AD-67 and AD-68', () => {
  expect(columnsOf('discovery_buckets').sort()).toEqual(
    ['algo_version', 'anytime_ids', 'area_key', 'built_by', 'created_at', 'daily_run_at', 'day_added', 'for_day', 'generated_at', 'id', 'next7_ids', 'soon_ids', 'today_ids', 'updated_at', 'user_id'].sort(),
  );
  expect(columnsOf('user_discovery_state').sort()).toEqual(
    [
      'created_at', 'daily_run_failure_count', 'daily_run_failure_day', 'discovered_ids', 'inputs_changed_at', 'last_on_demand_build_at',
      'last_opened_at', 'on_demand_count', 'on_demand_day', 'open_days', 'reset_at', 'updated_at', 'user_id',
    ].sort(),
  );
  expect(columnsOf('event_views').sort()).toEqual(['created_at', 'event_id', 'id', 'last_viewed_at', 'read_level', 'updated_at', 'user_id'].sort());
  expect(columnsOf('event_not_interested').sort()).toEqual(['created_at', 'event_id', 'id', 'user_id']);
});

test('uuid[] and date[] columns are arrays that are never null; the anonymous bucket is the one nullable user_id', () => {
  for (const [table, name, udt] of [
    ['discovery_buckets', 'anytime_ids', '_uuid'],
    ['discovery_buckets', 'today_ids', '_uuid'],
    ['discovery_buckets', 'next7_ids', '_uuid'],
    ['discovery_buckets', 'soon_ids', '_uuid'],
    ['discovery_buckets', 'day_added', '_int4'],
    ['user_discovery_state', 'discovered_ids', '_uuid'],
    ['user_discovery_state', 'open_days', '_date'],
  ] as const) {
    expect(column(table, name)?.udt_name, `${table}.${name}`).toBe(udt);
    expect(column(table, name)?.is_nullable).toBe('NO');
  }
  expect(column('discovery_buckets', 'user_id')?.is_nullable).toBe('YES');
  expect(column('user_discovery_state', 'user_id')?.is_nullable).toBe('NO');
  expect(column('discovery_buckets', 'daily_run_at')?.is_nullable).toBe('YES');
});

test('user_settings has both flags as boolean NOT NULL; personalization defaults false since Story 17.1 (AD-68), the history switch true (AC 1, AC 5)', () => {
  expect(column('user_settings', 'personalization_enabled')).toMatchObject({ data_type: 'boolean', is_nullable: 'NO', column_default: 'false' });
  expect(column('user_settings', 'keep_view_history')).toMatchObject({ data_type: 'boolean', is_nullable: 'NO', column_default: 'true' });
});

test('each CHECK of the migration rejects its bad value, and the limit itself is stored', async () => {
  await inRolledBackTransaction(async (tx) => {
    const { userId, eventId } = await seedUserAndEvent(tx);

    // A user's list holds 600 ids, not 601; a shared list holds 2,000 ids, not 2,001.
    await tx.execute(sql`insert into discovery_buckets (user_id, anytime_ids, ${bucketDefaults}) values (${userId}, ${uuidList(600)}, ${bucketValues()})`);
    const capped = randomUUID();
    await tx.execute(sql`insert into users (id, email) values (${capped}, ${`discovery-${capped}@example.test`})`);
    await tx.execute(sql`delete from discovery_buckets where user_id is null`);
    await tx.execute(sql`insert into discovery_buckets (anytime_ids, soon_ids, ${bucketDefaults}) values (${uuidList(2000)}, ${uuidList(2000)}, ${bucketValues()})`);
    await tx.execute(sql`delete from discovery_buckets where user_id is null`);
    for (const name of ['anytime_ids', 'today_ids', 'next7_ids']) {
      await rejected(tx, sql`insert into discovery_buckets (user_id, ${sql.raw(name)}, ${bucketDefaults}) values (${capped}, ${uuidList(601)}, ${bucketValues()})`, `discovery_buckets_${name}_max_check`);
      await rejected(tx, sql`insert into discovery_buckets (${sql.raw(name)}, ${bucketDefaults}) values (${uuidList(2001)}, ${bucketValues()})`, `discovery_buckets_${name}_max_check`);
    }
    await rejected(tx, sql`insert into discovery_buckets (soon_ids, ${bucketDefaults}) values (${uuidList(2001)}, ${bucketValues()})`, 'discovery_buckets_soon_ids_max_check');
    await rejected(tx, sql`insert into discovery_buckets (day_added, ${bucketDefaults}) values ('{0,0}'::integer[], ${bucketValues()})`, 'discovery_buckets_day_added_check');
    await rejected(tx, sql`insert into discovery_buckets (${bucketDefaults}) values (${bucketValues('X')})`, 'discovery_buckets_built_by_check');

    // user_discovery_state: 7 open days and 2,000 discovered ids store, one more does not; counters never go negative.
    await tx.execute(sql`insert into user_discovery_state (user_id, open_days, discovered_ids) values (${userId}, '{2026-12-18,2026-12-19,2026-12-20,2026-12-21,2026-12-22,2026-12-23,2026-12-24}'::date[], ${uuidList(2000)})`);
    const other = randomUUID();
    await tx.execute(sql`insert into users (id, email) values (${other}, ${`discovery-${other}@example.test`})`);
    await rejected(tx, sql`insert into user_discovery_state (user_id, open_days) values (${other}, '{2026-12-17,2026-12-18,2026-12-19,2026-12-20,2026-12-21,2026-12-22,2026-12-23,2026-12-24}'::date[])`, 'user_discovery_state_open_days_max_check');
    await rejected(tx, sql`insert into user_discovery_state (user_id, discovered_ids) values (${other}, ${uuidList(2001)})`, 'user_discovery_state_discovered_ids_max_check');
    await rejected(tx, sql`insert into user_discovery_state (user_id, on_demand_count) values (${other}, -1)`, 'user_discovery_state_on_demand_count_check');
    await rejected(tx, sql`insert into user_discovery_state (user_id, daily_run_failure_count) values (${other}, -1)`, 'user_discovery_state_daily_run_failure_count_check');

    // read_level 0 to 2.
    for (const level of [0, 1, 2]) {
      const e = randomUUID();
      await tx.execute(sql`insert into events (id, slug, event_name, location) values (${e}, ${`discovery-${e}`}, 'E', 'Jakarta')`);
      await tx.execute(sql`insert into event_views (user_id, event_id, read_level) values (${userId}, ${e}, ${level})`);
    }
    await rejected(tx, sql`insert into event_views (user_id, event_id, read_level) values (${other}, ${eventId}, 3)`, 'event_views_read_level_check');
    await rejected(tx, sql`insert into event_views (user_id, event_id, read_level) values (${other}, ${eventId}, -1)`, 'event_views_read_level_check');
  });
});

test('at most one shared bucket row (the 0114 index, kept for the previous API) and one per area; at most one row per user', async () => {
  await inRolledBackTransaction(async (tx) => {
    const { userId } = await seedUserAndEvent(tx);
    // The test database may already hold an anonymous row only if a later story seeded it; this story does not.
    await tx.execute(sql`delete from discovery_buckets where user_id is null`);
    await tx.execute(sql`insert into discovery_buckets (${bucketDefaults}) values (${bucketValues()})`);
    // Both writers' conflict targets work: the previous API's `((1))` and the current `(area_key)`.
    await tx.execute(sql`insert into discovery_buckets (${bucketDefaults}) values (${bucketValues()}) on conflict ((1)) where user_id is null do update set updated_at = now()`);
    await tx.execute(sql`insert into discovery_buckets (area_key, ${bucketDefaults}) values ('all', ${bucketValues()}) on conflict (area_key) where user_id is null do update set updated_at = now()`);
    // While the 0114 index stays, a second area cannot be inserted.
    await rejected(tx, sql`insert into discovery_buckets (area_key, ${bucketDefaults}) values ('other-area', ${bucketValues()})`, 'discovery_buckets_one_anonymous_idx');
    // Once a later release drops it (rolled back with this transaction), there is one shared row per area.
    await tx.execute(sql`drop index discovery_buckets_one_anonymous_idx`);
    await tx.execute(sql`insert into discovery_buckets (area_key, ${bucketDefaults}) values ('other-area', ${bucketValues()})`);
    await rejected(tx, sql`insert into discovery_buckets (${bucketDefaults}) values (${bucketValues()})`, 'discovery_buckets_one_shared_per_area_idx');

    await tx.execute(sql`insert into discovery_buckets (user_id, ${bucketDefaults}) values (${userId}, ${bucketValues()})`);
    await rejected(tx, sql`insert into discovery_buckets (user_id, ${bucketDefaults}) values (${userId}, ${bucketValues('ON_DEMAND')})`, 'discovery_buckets_user_id_unique');
    await rejected(tx, sql`insert into user_discovery_state (user_id) select ${userId}::uuid union all select ${userId}::uuid`, 'user_discovery_state_pkey');
  });
});

test('(user_id, event_id) is unique in event_views and in event_not_interested', async () => {
  await inRolledBackTransaction(async (tx) => {
    const { userId, eventId } = await seedUserAndEvent(tx);
    await tx.execute(sql`insert into event_views (user_id, event_id) values (${userId}, ${eventId})`);
    await rejected(tx, sql`insert into event_views (user_id, event_id) values (${userId}, ${eventId})`, 'event_views_user_id_event_id_unique');
    await tx.execute(sql`insert into event_not_interested (user_id, event_id) values (${userId}, ${eventId})`);
    await rejected(tx, sql`insert into event_not_interested (user_id, event_id) values (${userId}, ${eventId})`, 'event_not_interested_user_id_event_id_unique');
  });
});

test('deleting the user removes its rows in all four tables; deleting the event removes its two history rows', async () => {
  await inRolledBackTransaction(async (tx) => {
    const { userId, eventId } = await seedUserAndEvent(tx);
    const survivor = randomUUID();
    await tx.execute(sql`insert into users (id, email) values (${survivor}, ${`discovery-${survivor}@example.test`})`);

    const fill = async (user: string) => {
      await tx.execute(sql`insert into discovery_buckets (user_id, ${bucketDefaults}) values (${user}, ${bucketValues()})`);
      await tx.execute(sql`insert into user_discovery_state (user_id) values (${user})`);
      await tx.execute(sql`insert into event_views (user_id, event_id) values (${user}, ${eventId})`);
      await tx.execute(sql`insert into event_not_interested (user_id, event_id) values (${user}, ${eventId})`);
    };
    const counts = async (user: string) => {
      const rows = (await tx.execute(sql`
        select (select count(*) from discovery_buckets where user_id = ${user})::int as buckets,
               (select count(*) from user_discovery_state where user_id = ${user})::int as state,
               (select count(*) from event_views where user_id = ${user})::int as views,
               (select count(*) from event_not_interested where user_id = ${user})::int as marks
      `)) as unknown as Record<string, number>[];
      return { ...rows[0] };
    };
    await fill(userId);
    await fill(survivor);
    expect(await counts(userId)).toEqual({ buckets: 1, state: 1, views: 1, marks: 1 });

    await tx.execute(sql`delete from users where id = ${userId}`);
    expect(await counts(userId)).toEqual({ buckets: 0, state: 0, views: 0, marks: 0 });
    expect(await counts(survivor)).toEqual({ buckets: 1, state: 1, views: 1, marks: 1 });

    await tx.execute(sql`delete from events where id = ${eventId}`);
    expect(await counts(survivor)).toEqual({ buckets: 1, state: 1, views: 0, marks: 0 });
  });
});

test('a uuid[] and a date[] round trip through Drizzle', async () => {
  await inRolledBackTransaction(async (tx) => {
    const { userId } = await seedUserAndEvent(tx);
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const days = ['2026-12-22', '2026-12-23', '2026-12-24'];

    await tx.insert(discoveryBuckets).values({
      userId, anytimeIds: ids, forDay: '2026-12-24', generatedAt: new Date('2026-12-24T01:00:00Z'), builtBy: 'INLINE', algoVersion: 1,
    });
    await tx.insert(userDiscoveryState).values({ userId, openDays: days, discoveredIds: ids });

    const [bucket] = await tx.select().from(discoveryBuckets).where(eq(discoveryBuckets.userId, userId));
    expect(bucket.anytimeIds).toEqual(ids);
    expect(bucket.todayIds).toEqual([]);
    expect(bucket.next7Ids).toEqual([]);
    expect(bucket.forDay).toBe('2026-12-24');
    expect(bucket.dailyRunAt).toBeNull();
    const [state] = await tx.select().from(userDiscoveryState).where(eq(userDiscoveryState.userId, userId));
    expect(state.openDays).toEqual(days);
    expect(state.discoveredIds).toEqual(ids);
    expect(state.onDemandCount).toBe(0);
    expect(state.dailyRunFailureCount).toBe(0);
  });
});

test('a new user_settings row reads false for personalization (Story 17.1) and true for the history switch', async () => {
  await inRolledBackTransaction(async (tx) => {
    const { userId } = await seedUserAndEvent(tx);
    await tx.insert(userSettings).values({ userId });
    const [row] = await tx.select().from(userSettings).where(eq(userSettings.userId, userId));
    expect(row.personalizationEnabled).toBe(false);
    expect(row.keepViewHistory).toBe(true);
  });
});

test('the indexes of the History page, the 90-day delete and the "3 marks in 7 days" rule exist, and the DESC order is kept', async () => {
  const rows = (await db.execute(sql`
    select indexname, indexdef from pg_indexes
    where schemaname = 'public' and tablename in ('event_views', 'event_not_interested', 'discovery_buckets')
  `)) as unknown as { indexname: string; indexdef: string }[];
  const def = (name: string) => rows.find((r) => r.indexname === name)?.indexdef ?? '';
  expect(def('idx_event_views_user_history')).toContain('(user_id, last_viewed_at DESC, event_id)');
  expect(def('idx_event_views_last_viewed_at')).toContain('(last_viewed_at)');
  expect(def('idx_event_not_interested_user_created')).toContain('(user_id, created_at)');
  expect(def('idx_event_views_event_id')).toContain('(event_id)');
  expect(def('idx_event_not_interested_event_id')).toContain('(event_id)');
  expect(def('discovery_buckets_one_anonymous_idx')).toMatch(/UNIQUE INDEX.*WHERE \(user_id IS NULL\)/);
  expect(def('discovery_buckets_one_shared_per_area_idx')).toMatch(/UNIQUE INDEX.*\(area_key\) WHERE \(user_id IS NULL\)/);
});

test('the three built_by words of the CHECK are DISCOVERY_BUCKET_BUILT_BY, in that order', async () => {
  expect(migration).toBeDefined();
  const fromSql = migration?.match(/"built_by" IN \(([^)]*)\)/)?.[1] ?? '';
  expect(Array.from(fromSql.matchAll(/'([^']+)'/g)).map((m) => m[1])).toEqual([...DISCOVERY_BUCKET_BUILT_BY]);
  const live = (await db.execute(sql`
    select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'discovery_buckets_built_by_check'
  `)) as unknown as { def: string }[];
  for (const word of DISCOVERY_BUCKET_BUILT_BY) {
    expect(live[0].def).toContain(`'${word}'`);
  }
});

test('the migration enables row level security on the four tables and writes no policy; the foreign keys cascade', async () => {
  expect(migration).toBeDefined();
  for (const table of ['discovery_buckets', 'user_discovery_state', 'event_views', 'event_not_interested']) {
    expect(migration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
  }
  expect(migration).not.toMatch(/CREATE POLICY/i);

  for (const table of [discoveryBuckets, userDiscoveryState, eventViews, eventNotInterested]) {
    const fks = getTableConfig(table).foreignKeys.map((fk) => fk.reference());
    expect(fks.length).toBeGreaterThan(0);
    for (const fk of getTableConfig(table).foreignKeys) {
      expect(fk.onDelete).toBe('cascade');
    }
  }
});
