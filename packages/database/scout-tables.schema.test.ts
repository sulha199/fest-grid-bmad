import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import {
  COMING_SOON_FEATURES, COMING_SOON_INTEREST_SCORES, COMING_SOON_SURFACES, FEATURE_INTEREST_CHANGES, SCOUT_LOCATION_KINDS, SCOUT_TIME_WINDOWS,
  EventCategory, EventType, isComingSoonFeatureId,
} from '@festgrid/shared-types';
import { featureInterests, scoutFilters } from './schema';
import { createSqlClient } from './seed';
import { loadDatabaseEnv } from './env';

// Story 16.1 (Epic 16 Scout, scout-shared-contracts.md 3.1, 3.2 and 4): the shape of `scout_filters` and `feature_interests`, read from
// the real test database. Every case that writes runs in a transaction that is always rolled back (row-count ratchet), and each
// rejected value runs in a nested transaction (savepoint) so the case can go on after the error.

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

async function seedUser(tx: Tx) {
  const userId = randomUUID();
  await tx.execute(sql`insert into users (id, email) values (${userId}, ${`scout-${userId}@example.test`})`);
  return userId;
}

async function seedSavedLocation(tx: Tx, userId: string) {
  const id = randomUUID();
  await tx.execute(sql`insert into user_locations (id, user_id, name, latitude, longitude, radius, location_details) values (${id}, ${userId}, 'Home', -6.2, 106.8, 5000, '{}'::jsonb)`);
  return id;
}

async function rejected(tx: Tx, statement: ReturnType<typeof sql>, constraint: string) {
  await expect(tx.transaction(async (inner) => { await inner.execute(statement); })).rejects.toSatisfy((error: unknown) => {
    const cause = (error as { cause?: { constraint_name?: string; message?: string } }).cause;
    return (cause?.constraint_name ?? cause?.message ?? String(error)).includes(constraint);
  });
}

const migrationDir = join(__dirname, 'migrations');
const migration = readdirSync(migrationDir)
  .filter((file) => file.endsWith('.sql'))
  .map((file) => readFileSync(join(migrationDir, file), 'utf8'))
  .find((text) => text.includes('CREATE TABLE IF NOT EXISTS "scout_filters"'));

let columnRows: { table_name: string; column_name: string; data_type: string; udt_name: string; is_nullable: string; column_default: string | null }[] = [];

beforeAll(async () => {
  columnRows = (await db.execute(sql`
    select table_name, column_name, data_type, udt_name, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public' and table_name in ('scout_filters', 'feature_interests')
  `)) as unknown as typeof columnRows;
});

const column = (table: string, name: string) => columnRows.find((c) => c.table_name === table && c.column_name === name);
const columnsOf = (table: string) => columnRows.filter((c) => c.table_name === table).map((c) => c.column_name);

test('the columns of the two tables are the ones of contracts 3.1 and 3.2; only scout_filters has deleted_at and updated_at', () => {
  expect(columnsOf('scout_filters').sort()).toEqual(
    [
      'categories', 'created_at', 'deleted_at', 'id', 'keyword', 'latitude', 'location_kind', 'longitude', 'notification_requested',
      'place_label', 'position', 'radius_meters', 'saved_location_id', 'time_window', 'types', 'updated_at', 'user_id',
    ].sort(),
  );
  expect(columnsOf('feature_interests').sort()).toEqual(['created_at', 'feature_id', 'user_id']);
  expect(columnsOf('feature_interests')).not.toContain('deleted_at');
  expect(columnsOf('feature_interests')).not.toContain('updated_at');
});

test('types, nullability and defaults of scout_filters and feature_interests', () => {
  const expected: [string, string, string, string, string | null][] = [
    // table, column, udt, nullable, default
    ['scout_filters', 'id', 'uuid', 'NO', 'gen_random_uuid()'],
    ['scout_filters', 'user_id', 'uuid', 'NO', null],
    ['scout_filters', 'position', 'int4', 'NO', null],
    ['scout_filters', 'types', '_text', 'NO', "'{}'::text[]"],
    ['scout_filters', 'categories', '_text', 'NO', "'{}'::text[]"],
    ['scout_filters', 'keyword', 'text', 'YES', null],
    ['scout_filters', 'time_window', 'text', 'YES', null],
    ['scout_filters', 'location_kind', 'text', 'YES', null],
    ['scout_filters', 'saved_location_id', 'uuid', 'YES', null],
    ['scout_filters', 'place_label', 'text', 'YES', null],
    ['scout_filters', 'latitude', 'float8', 'YES', null],
    ['scout_filters', 'longitude', 'float8', 'YES', null],
    ['scout_filters', 'radius_meters', 'int4', 'YES', null],
    ['scout_filters', 'notification_requested', 'bool', 'NO', 'false'],
    ['scout_filters', 'deleted_at', 'timestamptz', 'YES', null],
    ['scout_filters', 'created_at', 'timestamptz', 'NO', 'now()'],
    ['scout_filters', 'updated_at', 'timestamptz', 'NO', 'now()'],
    ['feature_interests', 'user_id', 'uuid', 'NO', null],
    ['feature_interests', 'feature_id', 'text', 'NO', null],
    ['feature_interests', 'created_at', 'timestamptz', 'NO', 'now()'],
  ];
  for (const [table, name, udt, nullable, def] of expected) {
    expect(column(table, name), `${table}.${name}`).toMatchObject({ udt_name: udt, is_nullable: nullable, column_default: def });
  }
});

test('each simple CHECK rejects its bad value, and the limit itself is stored', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);

    // position: 1 stores, 0 does not.
    await tx.execute(sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 1, 'a')`);
    await rejected(tx, sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 0, 'a')`, 'scout_filters_position_check');

    // keyword: 1 and 100 characters store; 0 and 101 do not.
    await tx.execute(sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 2, ${'k'.repeat(100)})`);
    await rejected(tx, sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 3, '')`, 'scout_filters_keyword_check');
    await rejected(tx, sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 3, ${'k'.repeat(101)})`, 'scout_filters_keyword_check');

    // time window: every word of the list stores; an unknown word does not.
    for (const [i, word] of SCOUT_TIME_WINDOWS.entries()) {
      await tx.execute(sql`insert into scout_filters (user_id, position, time_window) values (${userId}, ${10 + i}, ${word})`);
    }
    await rejected(tx, sql`insert into scout_filters (user_id, position, time_window) values (${userId}, 20, 'TOMORROW')`, 'scout_filters_time_window_check');

    // radius: 1,000 and 50,000 m store; 999 and 50,001 do not.
    for (const [i, radius] of [1000, 50000].entries()) {
      await tx.execute(sql`insert into scout_filters (user_id, position, location_kind, radius_meters) values (${userId}, ${30 + i}, 'CURRENT_POSITION', ${radius})`);
    }
    for (const radius of [999, 50001]) {
      await rejected(tx, sql`insert into scout_filters (user_id, position, location_kind, radius_meters) values (${userId}, 40, 'CURRENT_POSITION', ${radius})`, 'scout_filters_radius_check');
    }
  });
});

test('scout_filters_place_check: label length and the coordinate ranges', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    const picked = (label: string, lat: number, lng: number, at: number) =>
      sql`insert into scout_filters (user_id, position, location_kind, place_label, latitude, longitude, radius_meters) values (${userId}, ${at}, 'PICKED_PLACE', ${label}, ${lat}, ${lng}, 5000)`;

    // Limit values store: 1 and 200 characters, the four corners of the map.
    await tx.execute(picked('a', 0, 0, 1));
    await tx.execute(picked('l'.repeat(200), 90, 180, 2));
    await tx.execute(picked('x', -90, -180, 3));

    await rejected(tx, picked('', 0, 0, 4), 'scout_filters_place_check');
    await rejected(tx, picked('l'.repeat(201), 0, 0, 4), 'scout_filters_place_check');
    await rejected(tx, picked('x', 90.1, 0, 4), 'scout_filters_place_check');
    await rejected(tx, picked('x', -90.1, 0, 4), 'scout_filters_place_check');
    await rejected(tx, picked('x', 0, 180.1, 4), 'scout_filters_place_check');
    await rejected(tx, picked('x', 0, -180.1, 4), 'scout_filters_place_check');
  });
});

test('scout_filters_not_empty_check: an empty filter is refused, each one part is enough', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    await rejected(tx, sql`insert into scout_filters (user_id, position) values (${userId}, 1)`, 'scout_filters_not_empty_check');
    // A flag alone is not a part.
    await rejected(tx, sql`insert into scout_filters (user_id, position, notification_requested) values (${userId}, 1, true)`, 'scout_filters_not_empty_check');

    await tx.execute(sql`insert into scout_filters (user_id, position, types) values (${userId}, 1, '{FESTIVAL}')`);
    await tx.execute(sql`insert into scout_filters (user_id, position, categories) values (${userId}, 2, '{MUSIC}')`);
    await tx.execute(sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 3, 'run')`);
    await tx.execute(sql`insert into scout_filters (user_id, position, time_window) values (${userId}, 4, 'TODAY')`);
    await tx.execute(sql`insert into scout_filters (user_id, position, location_kind, radius_meters) values (${userId}, 5, 'CURRENT_POSITION', 5000)`);
  });
});

test('scout_filters_location_check: each kind needs its fields and refuses the others, and an unknown kind is refused', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    const saved = await seedSavedLocation(tx, userId);
    let at = 0;
    const ins = (columns: string, ...values: unknown[]) => {
      at += 1;
      const list = values.length ? sql`, ${sql.join(values.map((v) => sql`${v}`), sql`, `)}` : sql``;
      return sql`insert into scout_filters (user_id, position, keyword, ${sql.raw(columns)}) values (${userId}, ${at}, 'run'${list})`;
    };
    const CHECK = 'scout_filters_location_check';

    // Everywhere (null kind): stores with no location column; any location column alone is refused (it needs a kind).
    await tx.execute(sql`insert into scout_filters (user_id, position, keyword) values (${userId}, 100, 'run')`);
    await rejected(tx, ins('radius_meters', 5000), CHECK);
    await rejected(tx, ins('place_label', 'Somewhere'), CHECK);
    await rejected(tx, ins('latitude', -6.2), CHECK);
    await rejected(tx, ins('saved_location_id', saved), CHECK);

    // CURRENT_POSITION: a radius and nothing else.
    await tx.execute(ins('location_kind, radius_meters', 'CURRENT_POSITION', 5000));
    await rejected(tx, ins('location_kind', 'CURRENT_POSITION'), CHECK); // missing radius
    await rejected(tx, ins('location_kind, radius_meters, saved_location_id', 'CURRENT_POSITION', 5000, saved), CHECK);
    await rejected(tx, ins('location_kind, radius_meters, place_label', 'CURRENT_POSITION', 5000, 'Here'), CHECK);
    await rejected(tx, ins('location_kind, radius_meters, latitude', 'CURRENT_POSITION', 5000, -6.2), CHECK);
    await rejected(tx, ins('location_kind, radius_meters, longitude', 'CURRENT_POSITION', 5000, 106.8), CHECK);

    // SAVED_LOCATION: a radius, an id that may be null (the row can be gone), no label or coordinates.
    await tx.execute(ins('location_kind, radius_meters, saved_location_id', 'SAVED_LOCATION', 5000, saved));
    await tx.execute(ins('location_kind, radius_meters', 'SAVED_LOCATION', 5000));
    await rejected(tx, ins('location_kind, saved_location_id', 'SAVED_LOCATION', saved), CHECK); // missing radius
    await rejected(tx, ins('location_kind, radius_meters, place_label', 'SAVED_LOCATION', 5000, 'Here'), CHECK);
    await rejected(tx, ins('location_kind, radius_meters, latitude', 'SAVED_LOCATION', 5000, -6.2), CHECK);
    await rejected(tx, ins('location_kind, radius_meters, longitude', 'SAVED_LOCATION', 5000, 106.8), CHECK);

    // PICKED_PLACE: label, both coordinates and a radius, and no saved id.
    await tx.execute(ins('location_kind, place_label, latitude, longitude, radius_meters', 'PICKED_PLACE', 'Monas', -6.17, 106.82, 5000));
    await rejected(tx, ins('location_kind, latitude, longitude, radius_meters', 'PICKED_PLACE', -6.17, 106.82, 5000), CHECK); // no label
    await rejected(tx, ins('location_kind, place_label, longitude, radius_meters', 'PICKED_PLACE', 'Monas', 106.82, 5000), CHECK); // no latitude
    await rejected(tx, ins('location_kind, place_label, latitude, radius_meters', 'PICKED_PLACE', 'Monas', -6.17, 5000), CHECK); // no longitude
    await rejected(tx, ins('location_kind, place_label, latitude, longitude', 'PICKED_PLACE', 'Monas', -6.17, 106.82), CHECK); // no radius
    await rejected(tx, ins('location_kind, place_label, latitude, longitude, radius_meters, saved_location_id', 'PICKED_PLACE', 'Monas', -6.17, 106.82, 5000, saved), CHECK);

    // An unknown kind (including a wrong case) is refused.
    await rejected(tx, ins('location_kind, radius_meters', 'ANYWHERE', 5000), CHECK);
    await rejected(tx, ins('location_kind, radius_meters', 'current_position', 5000), CHECK);
  });
});

test('SCOUT_LOCATION_KINDS has the three valid shapes, each stored through Drizzle', async () => {
  expect([...SCOUT_LOCATION_KINDS]).toEqual(['CURRENT_POSITION', 'SAVED_LOCATION', 'PICKED_PLACE']);
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    const saved = await seedSavedLocation(tx, userId);
    await tx.insert(scoutFilters).values([
      { userId, position: 1, keyword: 'a', locationKind: 'CURRENT_POSITION', radiusMeters: 3000 },
      { userId, position: 2, keyword: 'b', locationKind: 'SAVED_LOCATION', savedLocationId: saved, radiusMeters: 3000 },
      { userId, position: 3, keyword: 'c', locationKind: 'PICKED_PLACE', placeLabel: 'Monas', latitude: -6.1754, longitude: 106.8272, radiusMeters: 3000 },
    ]);
    const rows = await tx.select().from(scoutFilters).where(eq(scoutFilters.userId, userId));
    expect(rows.map((r) => r.locationKind).sort()).toEqual([...SCOUT_LOCATION_KINDS].sort());
  });
});

test('deleting a saved location keeps the filter with its kind and a null id; deleting the user deletes both tables rows only for that user', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    const other = await seedUser(tx);
    const saved = await seedSavedLocation(tx, userId);
    await tx.execute(sql`insert into scout_filters (user_id, position, location_kind, radius_meters, saved_location_id) values (${userId}, 1, 'SAVED_LOCATION', 5000, ${saved})`);

    await tx.execute(sql`delete from user_locations where id = ${saved}`);
    const kept = (await tx.execute(sql`select location_kind, saved_location_id, radius_meters, deleted_at from scout_filters where user_id = ${userId}`)) as unknown as Record<string, unknown>[];
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ location_kind: 'SAVED_LOCATION', saved_location_id: null, radius_meters: 5000, deleted_at: null });

    // Both tables, for the user and for another user who must stay.
    for (const user of [userId, other]) {
      await tx.execute(sql`insert into scout_filters (user_id, position, keyword) values (${user}, 5, 'run')`);
      await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${user}, 'scout_extra_filter')`);
    }
    const counts = async (user: string) => {
      const rows = (await tx.execute(sql`
        select (select count(*) from scout_filters where user_id = ${user})::int as filters,
               (select count(*) from feature_interests where user_id = ${user})::int as interests
      `)) as unknown as Record<string, number>[];
      return { ...rows[0] };
    };
    expect(await counts(userId)).toEqual({ filters: 2, interests: 1 });

    await tx.execute(sql`delete from users where id = ${userId}`);
    expect(await counts(userId)).toEqual({ filters: 0, interests: 0 });
    expect(await counts(other)).toEqual({ filters: 1, interests: 1 });
  });
});

test('feature_interests: the primary key is (user_id, feature_id) and the id is 1 to 64 characters', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    const other = await seedUser(tx);
    await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${userId}, 'scout_extra_filter')`);
    await rejected(tx, sql`insert into feature_interests (user_id, feature_id) values (${userId}, 'scout_extra_filter')`, 'feature_interests_user_id_feature_id_pk');
    // Another feature for the same user and the same feature for another user are fine.
    await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${userId}, 'scout_filter_notification')`);
    await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${other}, 'scout_extra_filter')`);

    await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${other}, ${'a'})`);
    await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${other}, ${'a'.repeat(64)})`);
    await rejected(tx, sql`insert into feature_interests (user_id, feature_id) values (${other}, '')`, 'feature_interests_feature_id_check');
    await rejected(tx, sql`insert into feature_interests (user_id, feature_id) values (${other}, ${'a'.repeat(65)})`, 'feature_interests_feature_id_check');
  });
});

test('the two partial indexes of scout_filters exist with their WHERE', async () => {
  const rows = (await db.execute(sql`
    select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = 'scout_filters'
  `)) as unknown as { indexname: string; indexdef: string }[];
  const def = (name: string) => rows.find((r) => r.indexname === name)?.indexdef ?? '';
  expect(def('idx_scout_filters_active')).toMatch(/\(user_id, "position"\) WHERE \(deleted_at IS NULL\)/);
  expect(def('idx_scout_filters_deleted')).toMatch(/\(deleted_at\) WHERE \(deleted_at IS NOT NULL\)/);
});

test('SCOUT_TIME_WINDOWS and SCOUT_LOCATION_KINDS equal the words of the CHECKs, in the migration text and in the live database', async () => {
  expect(migration).toBeDefined();
  const words = (text: string) => Array.from(text.matchAll(/'([A-Z_0-9]+)'/g)).map((m) => m[1]);

  const timeFromSql = migration?.match(/"time_window" IN \(([^)]*)\)/)?.[1] ?? '';
  expect(words(timeFromSql)).toEqual([...SCOUT_TIME_WINDOWS]);

  // The location kinds are the words compared with "location_kind" in the CASE (CURRENT_POSITION, SAVED_LOCATION, PICKED_PLACE).
  const kindsFromSql = Array.from((migration ?? '').matchAll(/WHEN "location_kind" = '([A-Z_]+)'/g)).map((m) => m[1]);
  expect(kindsFromSql).toEqual([...SCOUT_LOCATION_KINDS]);

  const live = (await db.execute(sql`
    select conname, pg_get_constraintdef(oid) as def from pg_constraint where conname in ('scout_filters_time_window_check', 'scout_filters_location_check')
  `)) as unknown as { conname: string; def: string }[];
  const liveDef = (name: string) => live.find((r) => r.conname === name)?.def ?? '';
  for (const word of SCOUT_TIME_WINDOWS) {
    expect(liveDef('scout_filters_time_window_check')).toContain(`'${word}'`);
  }
  for (const word of SCOUT_LOCATION_KINDS) {
    expect(liveDef('scout_filters_location_check')).toContain(`'${word}'`);
  }
  // No word in the live CHECKs is missing from the code lists.
  expect(words(liveDef('scout_filters_time_window_check')).sort()).toEqual([...SCOUT_TIME_WINDOWS].sort());
});

test('every id of COMING_SOON_FEATURES passes feature_interests_feature_id_check (a length check only, by design)', async () => {
  const def = (await db.execute(sql`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'feature_interests_feature_id_check'`)) as unknown as { def: string }[];
  expect(def[0].def).toContain('char_length(feature_id)');
  expect(def[0].def).not.toContain('scout_extra_filter');
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    for (const id of COMING_SOON_FEATURES) {
      await tx.execute(sql`insert into feature_interests (user_id, feature_id) values (${userId}, ${id})`);
    }
  });
});

test('isComingSoonFeatureId: a known id, an unknown id, an empty string and an inherited key', () => {
  for (const id of COMING_SOON_FEATURES) {
    expect(isComingSoonFeatureId(id)).toBe(true);
  }
  expect(isComingSoonFeatureId('not_a_feature')).toBe(false);
  expect(isComingSoonFeatureId('')).toBe(false);
  expect(isComingSoonFeatureId('toString')).toBe(false);
  expect(isComingSoonFeatureId('constructor')).toBe(false);
  expect(isComingSoonFeatureId('__proto__')).toBe(false);
  expect(isComingSoonFeatureId('SCOUT_EXTRA_FILTER')).toBe(false);
});

test('the other constants of coming-soon.ts are the ones of contracts 4.2', () => {
  expect([...COMING_SOON_FEATURES]).toEqual(['scout_extra_filter', 'scout_filter_notification']);
  expect([...COMING_SOON_SURFACES]).toEqual(['scout_add_filter', 'scout_filter_row', 'scout_filter_editor']);
  expect(COMING_SOON_INTEREST_SCORES).toEqual({ coming_soon_opened: 1, coming_soon_subscribed: 5, coming_soon_unsubscribed: -5 });
  expect([...FEATURE_INTEREST_CHANGES]).toEqual(['CREATED', 'REMOVED', 'UNCHANGED']);
});

test('a filter with arrays, a null time and coordinates round trips through Drizzle, with the defaults', async () => {
  await inRolledBackTransaction(async (tx) => {
    const userId = await seedUser(tx);
    await tx.insert(scoutFilters).values({
      userId, position: 1, types: [EventType.FESTIVAL, EventType.WORKSHOP], categories: [EventCategory.MUSIC, EventCategory.FOOD_AND_DRINK], keyword: 'jazz',
      locationKind: 'PICKED_PLACE', placeLabel: 'Monas', latitude: -6.1754, longitude: 106.8272, radiusMeters: 10000,
    });
    await tx.insert(scoutFilters).values({ userId, position: 2, keyword: 'only a keyword' });
    await tx.insert(featureInterests).values({ userId, featureId: 'scout_extra_filter' });

    const rows = await tx.select().from(scoutFilters).where(eq(scoutFilters.userId, userId)).orderBy(scoutFilters.position);
    expect(rows[0]).toMatchObject({
      types: ['FESTIVAL', 'WORKSHOP'], categories: ['MUSIC', 'FOOD_AND_DRINK'], keyword: 'jazz', timeWindow: null, locationKind: 'PICKED_PLACE',
      savedLocationId: null, placeLabel: 'Monas', latitude: -6.1754, longitude: 106.8272, radiusMeters: 10000, notificationRequested: false, deletedAt: null,
    });
    expect(rows[1]).toMatchObject({ types: [], categories: [], timeWindow: null, locationKind: null, latitude: null, radiusMeters: null });
    expect(rows[1].createdAt).toBeInstanceOf(Date);
    expect(rows[1].updatedAt).toBeInstanceOf(Date);
    const [interest] = await tx.select().from(featureInterests).where(eq(featureInterests.userId, userId));
    expect(interest.featureId).toBe('scout_extra_filter');
    expect(interest.createdAt).toBeInstanceOf(Date);
  });
});

test('the migration enables row level security on both tables and writes no policy; the foreign keys are the ones of the contracts', () => {
  expect(migration).toBeDefined();
  for (const table of ['scout_filters', 'feature_interests']) {
    expect(migration).toContain(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`);
  }
  expect(migration).not.toMatch(/CREATE POLICY/i);
  expect(migration).not.toMatch(/auth\.uid|GRANT /i);

  const onDelete = (table: Parameters<typeof getTableConfig>[0]) =>
    Object.fromEntries(getTableConfig(table).foreignKeys.map((fk) => [fk.reference().columns[0].name, fk.onDelete]));
  expect(onDelete(scoutFilters)).toEqual({ user_id: 'cascade', saved_location_id: 'set null' });
  expect(onDelete(featureInterests)).toEqual({ user_id: 'cascade' });
});

test('the migration has the two partial indexes with their WHERE', () => {
  expect(migration).toContain('ON "scout_filters" ("user_id","position") WHERE "deleted_at" IS NULL');
  expect(migration).toContain('ON "scout_filters" ("deleted_at") WHERE "deleted_at" IS NOT NULL');
});
