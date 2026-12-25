import { sql, type SQL } from 'drizzle-orm';
import { DISCOVERY_ALGO_VERSION, type DiscoveryLists } from '@festgrid/domain/discovery';
import type { DiscoveryBucketBuiltBy } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import type { DiscoveryListName } from './bucket-types.js';

/**
 * Story 15.6, "The claim": the lease of the read that rebuilds the anonymous row, in seconds. An untested start value. `discovery_buckets`
 * has no claim column and this story adds no migration, so `updated_at` is the lease: a claim sets it to `now()`, and no other reader can
 * claim before this many seconds have passed. It also bounds the cost of a public read: at most one build per lease period.
 */
export const ANONYMOUS_BUILD_LEASE_SECONDS = 60;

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
};

type RowShape = { ids: string[] | null; for_day: string; algo_version: number | string; generated_at: string };

function toRow(row: RowShape): AnonymousRow {
  // Raw SQL through `db.execute` returns `date` and `timestamptz` as strings (and a number column as it comes): converted here.
  return { ids: row.ids ?? [], forDay: row.for_day, algoVersion: Number(row.algo_version), generatedAt: new Date(row.generated_at) };
}

const GENERATED_AT_SQL = sql`to_char(generated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS generated_at`;

/** The anonymous row's one list column plus its day, version and time. One `SELECT`. `null` when there is no row. */
export async function readAnonymousRow(list: DiscoveryListName): Promise<AnonymousRow | null> {
  const rows = (await db.execute(sql`
    SELECT ${LIST_COLUMN_SQL[list]}::text[] AS ids, for_day::text AS for_day, algo_version, ${GENERATED_AT_SQL}
    FROM discovery_buckets WHERE user_id IS NULL LIMIT 1
  `)) as unknown as RowShape[];
  return rows[0] ? toRow(rows[0]) : null;
}

/** The three lists of the anonymous row (the previous lists of a build). One `SELECT`; empty lists when there is no row. */
export async function readAnonymousLists(): Promise<DiscoveryLists<string[]>> {
  const rows = (await db.execute(sql`
    SELECT anytime_ids::text[] AS anytime, today_ids::text[] AS today, next7_ids::text[] AS next7 FROM discovery_buckets WHERE user_id IS NULL LIMIT 1
  `)) as unknown as Array<{ anytime: string[] | null; today: string[] | null; next7: string[] | null }>;
  const row = rows[0];
  return { anytime: row?.anytime ?? [], today: row?.today ?? [], next7: row?.next7 ?? [] };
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
    INSERT INTO discovery_buckets (user_id, anytime_ids, today_ids, next7_ids, for_day, generated_at, built_by, algo_version)
    VALUES (NULL, '{}'::uuid[], '{}'::uuid[], '{}'::uuid[], '1970-01-01'::date, 'epoch'::timestamptz, 'INLINE', 0)
    ON CONFLICT ((1)) WHERE user_id IS NULL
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
 * `discovery_buckets_one_anonymous_idx` is not modelled in `schema.ts` and `ON CONFLICT (user_id)` never fires for NULL. A write wins only over an
 * older `generated_at`; returns `false` when a newer one won (the caller then serves the lists it built). `dailyRunAt` is written only when passed:
 * only the daily run of Story 15.11 passes it (AD-67 rule 3).
 */
export async function writeAnonymousBucket({ lists, forDay, generatedAt, builtBy, dailyRunAt }: {
  lists: DiscoveryLists<string[]>;
  forDay: string;
  generatedAt: Date;
  builtBy: DiscoveryBucketBuiltBy;
  dailyRunAt?: Date;
}): Promise<boolean> {
  const dailyColumn = dailyRunAt ? sql`, daily_run_at` : sql``;
  const dailyValue = dailyRunAt ? sql`, ${dailyRunAt.toISOString()}::timestamptz` : sql``;
  const dailyUpdate = dailyRunAt ? sql`, daily_run_at = EXCLUDED.daily_run_at` : sql``;
  const rows = (await db.execute(sql`
    INSERT INTO discovery_buckets (user_id, anytime_ids, today_ids, next7_ids, for_day, generated_at, built_by, algo_version${dailyColumn})
    VALUES (NULL, ${uuidArray(lists.anytime)}, ${uuidArray(lists.today)}, ${uuidArray(lists.next7)}, ${forDay}::date,
      ${generatedAt.toISOString()}::timestamptz, ${builtBy}, ${DISCOVERY_ALGO_VERSION}::int${dailyValue})
    ON CONFLICT ((1)) WHERE user_id IS NULL
    DO UPDATE SET anytime_ids = EXCLUDED.anytime_ids, today_ids = EXCLUDED.today_ids, next7_ids = EXCLUDED.next7_ids,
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
    FROM discovery_buckets WHERE user_id IS NULL LIMIT 1
  `)) as unknown as Array<{ daily_run_at: string | null }>;
  const value = rows[0]?.daily_run_at;
  return value ? new Date(value) : null;
}
