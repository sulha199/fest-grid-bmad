import { sql, type SQL } from 'drizzle-orm';
import { DISCOVERY_ALGO_VERSION, type DiscoveryLists } from '@festgrid/domain/discovery';
import type { DiscoveryBucketBuiltBy } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import type { DiscoveryListName, PreviousBucket } from './bucket-types.js';

/**
 * Story 15.6, "The claim": the lease of the read that rebuilds the anonymous row, in seconds. An untested start value. `discovery_buckets`
 * has no claim column and this story adds no migration, so `updated_at` is the lease: a claim sets it to `now()`, and no other reader can
 * claim before this many seconds have passed. It also bounds the cost of a public read: at most one build per lease period.
 */
export const ANONYMOUS_BUILD_LEASE_SECONDS = 60;

/** The one `area_key` in use: one shared row for every area. Splitting by city is IDEA-261230-ig4. */
export const DISCOVERY_SHARED_AREA = 'all';

/** The shared row of the one area (migration 0119: at most one row per `area_key` with `user_id` null). */
const SHARED_ROW = sql`user_id IS NULL AND area_key = ${DISCOVERY_SHARED_AREA}`;

const LIST_COLUMN_SQL: Record<DiscoveryListName, SQL> = {
  ANYTIME: sql.raw('anytime_ids'),
  TODAY: sql.raw('today_ids'),
  NEXT_7_DAYS: sql.raw('next7_ids'),
};

/** What the reader needs of the anonymous row: one list, and the fields that say whether it is still good. */
export type AnonymousRow = {
  ids: string[];
  /** `yyyy-mm-dd`: the Jakarta day the lists were built for. */
  forDay: string;
  algoVersion: number;
  generatedAt: Date;
  /** The ids of the row's candidates that start soon on `forDay` (one set for the three lists). */
  soonIds: string[];
};

type RowShape = { ids: string[] | null; for_day: string; algo_version: number | string; generated_at: string; soon_ids: string[] | null };

function toRow(row: RowShape): AnonymousRow {
  // Raw SQL through `db.execute` returns `date` and `timestamptz` as strings (and a number column as it comes): converted here.
  return { ids: row.ids ?? [], forDay: row.for_day, algoVersion: Number(row.algo_version), generatedAt: new Date(row.generated_at), soonIds: row.soon_ids ?? [] };
}

const GENERATED_AT_SQL = sql`to_char(generated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS generated_at`;

/** The shared row's one list column plus its day, version, time and soon ids. One `SELECT`. `null` when there is no row. */
export async function readAnonymousRow(list: DiscoveryListName): Promise<AnonymousRow | null> {
  const rows = (await db.execute(sql`
    SELECT ${LIST_COLUMN_SQL[list]}::text[] AS ids, soon_ids::text[] AS soon_ids, for_day::text AS for_day, algo_version, ${GENERATED_AT_SQL}
    FROM discovery_buckets WHERE ${SHARED_ROW} LIMIT 1
  `)) as unknown as RowShape[];
  return rows[0] ? toRow(rows[0]) : null;
}

/**
 * The previous lists of a shared build. One `SELECT`; empty lists and no day when there is no row, or when the row was built by an older
 * `algo_version`: the lists then start over, so the whole list follows today's ranking. (A user's lists keep accumulating.)
 */
export async function readAnonymousPrevious(): Promise<PreviousBucket> {
  const rows = (await db.execute(sql`
    SELECT anytime_ids::text[] AS anytime, today_ids::text[] AS today, next7_ids::text[] AS next7, for_day::text AS for_day, day_added
    FROM discovery_buckets WHERE ${SHARED_ROW} AND algo_version >= ${DISCOVERY_ALGO_VERSION}::int LIMIT 1
  `)) as unknown as Array<{ anytime: string[] | null; today: string[] | null; next7: string[] | null; for_day: string; day_added: Array<number | string> | null }>;
  const row = rows[0];
  return {
    lists: { anytime: row?.anytime ?? [], today: row?.today ?? [], next7: row?.next7 ?? [] },
    forDay: row?.for_day ?? null,
    dayAdded: (row?.day_added ?? []).map(Number),
  };
}

/**
 * AD-66 rule 4: the claim of a rebuild, one atomic statement. A returned row means "you claimed it": the row was missing (an empty
 * placeholder for the day 1970-01-01 is inserted, so a build that never finishes reads as an empty list, which the pipeline serves as `DATE`) or
 * it was stale (an earlier day or another `algo_version`) and its lease had run out. No returned row: another reader holds a fresh claim, or
 * the row is not stale. `for_day` and the lists are NOT changed by a claim, so a build that dies leaves the old row as it was.
 * `today` is the Jakarta day of the request's `now`; the lease clock is the database's `now()`.
 */
export async function claimAnonymousBuild({ today }: { today: string }): Promise<{ claimed: boolean; inserted: boolean }> {
  const rows = (await db.execute(sql`
    INSERT INTO discovery_buckets (user_id, area_key, anytime_ids, today_ids, next7_ids, for_day, generated_at, built_by, algo_version)
    VALUES (NULL, ${DISCOVERY_SHARED_AREA}, '{}'::uuid[], '{}'::uuid[], '{}'::uuid[], '1970-01-01'::date, 'epoch'::timestamptz, 'INLINE', 0)
    ON CONFLICT (area_key) WHERE user_id IS NULL
    DO UPDATE SET updated_at = now()
    WHERE (discovery_buckets.for_day < ${today}::date OR discovery_buckets.algo_version <> ${DISCOVERY_ALGO_VERSION}::int)
      AND discovery_buckets.updated_at < now() - ${ANONYMOUS_BUILD_LEASE_SECONDS}::int * interval '1 second'
    RETURNING (xmax = 0) AS inserted
  `)) as unknown as Array<{ inserted: boolean }>;
  return { claimed: rows.length > 0, inserted: rows[0]?.inserted === true };
}

/** One list as a `uuid[]` text parameter (the pooler runs `prepare: false`): ids are UUIDs, so they hold no comma. An empty list is `'{}'`, never NULL. */
function uuidArray(ids: string[]): SQL {
  return ids.length === 0 ? sql`'{}'::uuid[]` : sql`string_to_array(${ids.join(',')}, ',')::uuid[]`;
}

/**
 * The one write of the anonymous row (AD-64 rule 4, here without the user lock: no user state exists). Raw SQL because the partial unique index
 * `discovery_buckets_one_shared_per_area_idx` is not modelled in `schema.ts` and `ON CONFLICT (user_id)` never fires for NULL. A write wins only over an
 * older `generated_at`; returns `false` when a newer one won (the caller then serves the lists it built). `dailyRunAt` is written only when passed:
 * only the daily run of Story 15.11 passes it (AD-67 rule 3).
 */
export async function writeAnonymousBucket({ lists, soonIds = [], dayAdded = [0, 0, 0], forDay, generatedAt, builtBy, dailyRunAt }: {
  lists: DiscoveryLists<string[]>;
  soonIds?: string[];
  dayAdded?: number[];
  forDay: string;
  generatedAt: Date;
  builtBy: DiscoveryBucketBuiltBy;
  dailyRunAt?: Date;
}): Promise<boolean> {
  const dailyColumn = dailyRunAt ? sql`, daily_run_at` : sql``;
  const dailyValue = dailyRunAt ? sql`, ${dailyRunAt.toISOString()}::timestamptz` : sql``;
  const dailyUpdate = dailyRunAt ? sql`, daily_run_at = EXCLUDED.daily_run_at` : sql``;
  const rows = (await db.execute(sql`
    INSERT INTO discovery_buckets (user_id, area_key, anytime_ids, today_ids, next7_ids, soon_ids, day_added, for_day, generated_at, built_by, algo_version${dailyColumn})
    VALUES (NULL, ${DISCOVERY_SHARED_AREA}, ${uuidArray(lists.anytime)}, ${uuidArray(lists.today)}, ${uuidArray(lists.next7)},
      ${uuidArray(soonIds)}, string_to_array(${dayAdded.join(',')}, ',')::integer[], ${forDay}::date,
      ${generatedAt.toISOString()}::timestamptz, ${builtBy}, ${DISCOVERY_ALGO_VERSION}::int${dailyValue})
    ON CONFLICT (area_key) WHERE user_id IS NULL
    DO UPDATE SET anytime_ids = EXCLUDED.anytime_ids, today_ids = EXCLUDED.today_ids, next7_ids = EXCLUDED.next7_ids,
      soon_ids = EXCLUDED.soon_ids, day_added = EXCLUDED.day_added,
      for_day = EXCLUDED.for_day, generated_at = EXCLUDED.generated_at, built_by = EXCLUDED.built_by,
      algo_version = EXCLUDED.algo_version, updated_at = now()${dailyUpdate}
    WHERE discovery_buckets.generated_at < EXCLUDED.generated_at
      OR discovery_buckets.for_day < EXCLUDED.for_day
      OR discovery_buckets.algo_version <> EXCLUDED.algo_version
    RETURNING id
  `)) as unknown as Array<{ id: string }>;
  return rows.length > 0;
}

/**
 * Story 15.11 (shared contracts 2.4, used by 15.12): when the daily run last built the anonymous row. `null` when there is no row, or the row
 * was never built by the daily run (a build by a read never sets it). One `SELECT`.
 */
export async function readAnonymousDailyRunAt(): Promise<Date | null> {
  const rows = (await db.execute(sql`
    SELECT to_char(daily_run_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS daily_run_at
    FROM discovery_buckets WHERE ${SHARED_ROW} LIMIT 1
  `)) as unknown as Array<{ daily_run_at: string | null }>;
  const value = rows[0]?.daily_run_at;
  return value ? new Date(value) : null;
}
