import { sql, type SQL } from 'drizzle-orm';
import { DISCOVERY_ALGO_VERSION, DEFAULT_DISCOVERY_CONFIG, type DiscoveryBuiltBy, type DiscoveryLists, type DiscoveryRowMeta } from '@festgrid/domain/discovery';
import { db } from '../../db/client.js';
import { isDiscoveryPersonalizationOn } from '../../env.js';
import { readDiscoverySettings } from '../user-settings/read-discovery-settings.js';
import type { DiscoveryListName, PreviousBucket } from './bucket-types.js';
import { lockUserDiscoveryState, type Tx } from './user-discovery-state.js';

/** AD-65 rule 3: the stored list of one bucket holds at most this many ids (the migration CHECK, `DEFAULT_DISCOVERY_CONFIG.maxListSize`). */
export const USER_BUCKET_LIST_MAX = DEFAULT_DISCOVERY_CONFIG.maxListSize;

const LIST_COLUMN: Record<DiscoveryListName, string> = { ANYTIME: 'anytime_ids', TODAY: 'today_ids', NEXT_7_DAYS: 'next7_ids' };
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Raw SQL returns `timestamptz` as a driver string: ask for ISO 8601 UTC so the JS side parses it the same way everywhere. */
const isoSql = (column: string): SQL => sql.raw(`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);

type RowResult = {
  ids: string[] | null;
  generated_at: string;
  for_day: string;
  built_by: DiscoveryBuiltBy;
  algo_version: number;
  daily_run_at: string | null;
  inputs_changed_at: string | null;
};

export type UserBucketRow = {
  ids: string[];
  meta: DiscoveryRowMeta;
  dailyRunAt: Date | null;
  /** Contracts 2.4 addition: the state row's mark, so `isStale` needs no second statement. */
  inputsChangedAt: string | null;
};

/** One statement: the list column, the row meta, `daily_run_at` and the state row's `inputs_changed_at`. `null` for no row. */
export async function readUserBucketRow(userId: string, list: DiscoveryListName): Promise<UserBucketRow | null> {
  const column = sql.raw(`b.${LIST_COLUMN[list]}`);
  const rows = (await db.execute(sql`
    SELECT to_json(${column}) AS ids, ${isoSql('b.generated_at')} AS generated_at, b.for_day::text AS for_day, b.built_by, b.algo_version,
      ${isoSql('b.daily_run_at')} AS daily_run_at, ${isoSql('s.inputs_changed_at')} AS inputs_changed_at
    FROM discovery_buckets b
    LEFT JOIN user_discovery_state s ON s.user_id = b.user_id
    WHERE b.user_id = ${userId}::uuid
    LIMIT 1
  `)) as unknown as RowResult[];
  const row = rows[0];
  if (!row) return null;
  return {
    ids: row.ids ?? [],
    meta: { generatedAt: row.generated_at, forDay: row.for_day, builtBy: row.built_by, algoVersion: row.algo_version },
    dailyRunAt: row.daily_run_at === null ? null : new Date(row.daily_run_at),
    inputsChangedAt: row.inputs_changed_at,
  };
}

/** The previous lists of a rebuild, their day and the new ids beyond free room each list took that day, in one statement; empty with no day for no row. */
export async function readUserBucketPrevious(userId: string): Promise<PreviousBucket> {
  const rows = (await db.execute(sql`
    SELECT to_json(anytime_ids) AS anytime, to_json(today_ids) AS today, to_json(next7_ids) AS next7, for_day::text AS for_day, to_json(day_added) AS day_added
    FROM discovery_buckets WHERE user_id = ${userId}::uuid LIMIT 1
  `)) as unknown as Array<{ anytime: string[] | null; today: string[] | null; next7: string[] | null; for_day: string; day_added: number[] | null }>;
  const row = rows[0];
  return {
    lists: { anytime: row?.anytime ?? [], today: row?.today ?? [], next7: row?.next7 ?? [] },
    forDay: row?.for_day ?? null,
    dayAdded: row?.day_added ?? [],
  };
}

/** The three stored lists of a user; `null` for no row. */
export async function readUserBucketLists(userId: string): Promise<DiscoveryLists<string[]> | null> {
  const previous = await readUserBucketPrevious(userId);
  return previous.forDay === null ? null : previous.lists;
}

/** No duplicate, no NULL, no malformed id, at most 600, first position wins: the CHECKs of the table reject, they never trim. */
export function cleanStoredList(ids: ReadonlyArray<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const id of ids) {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id)) continue;
    const key = id.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(key);
    if (kept.length >= USER_BUCKET_LIST_MAX) break;
  }
  return kept;
}

/** One text parameter turned into a `uuid[]` (the pooler runs `prepare: false`); an empty list gives `{}`, never NULL. */
const uuidArraySql = (ids: string[]): SQL => sql`string_to_array(${ids.join(',')}, ',')::uuid[]`;

/**
 * Story 15.5 (AD-64 rule 4, contracts 2.4): the one writer of a user's `discovery_buckets` row. One transaction that locks the user's state
 * row and rechecks, in order: personalization on (server switch, then the user's setting read on this transaction) else `REVOKED`; `reset_at`
 * later than `generatedAt` else `REVOKED`; an existing row not older than `generatedAt` else `SUPERSEDED`; then it upserts. Every statement
 * inside uses `tx`: the API's `db` is one connection, so a read through `db` while the transaction is open would hang. `daily_run_at` is
 * written only when passed.
 */
export async function writeUserBucket(args: {
  userId: string;
  /** `dayAdded` comes with a build's lists (`buildUserLists`); without it the row counts nothing for the day. */
  lists: DiscoveryLists<string[]> & { dayAdded?: number[] };
  forDay: string;
  generatedAt: Date;
  builtBy: DiscoveryBuiltBy;
  dailyRunAt?: Date;
}): Promise<'WRITTEN' | 'SUPERSEDED' | 'REVOKED'> {
  const { userId, forDay, generatedAt, builtBy, dailyRunAt } = args;
  const anytime = cleanStoredList(args.lists.anytime);
  const today = cleanStoredList(args.lists.today);
  const next7 = cleanStoredList(args.lists.next7);
  const dayAdded = (args.lists.dayAdded ?? [0, 0, 0]).join(',');
  const generatedIso = generatedAt.toISOString();
  const dailyColumn = dailyRunAt ? sql`, daily_run_at` : sql``;
  const dailyValue = dailyRunAt ? sql`, ${dailyRunAt.toISOString()}::timestamptz` : sql``;
  const dailySet = dailyRunAt ? sql`, daily_run_at = excluded.daily_run_at` : sql``;

  return db.transaction(async (tx) => {
    const state = await lockUserDiscoveryState(tx, userId);
    if (!isDiscoveryPersonalizationOn()) return 'REVOKED';
    const settings = await readDiscoverySettings(userId, tx);
    if (!settings.personalizationEnabled) return 'REVOKED';
    if (state.resetAt && state.resetAt.getTime() > generatedAt.getTime()) return 'REVOKED';
    const written = (await tx.execute(sql`
      INSERT INTO discovery_buckets (user_id, anytime_ids, today_ids, next7_ids, day_added, for_day, generated_at, built_by, algo_version, created_at, updated_at${dailyColumn})
      VALUES (${userId}::uuid, ${uuidArraySql(anytime)}, ${uuidArraySql(today)}, ${uuidArraySql(next7)}, string_to_array(${dayAdded}, ',')::integer[], ${forDay}::date, ${generatedIso}::timestamptz,
        ${builtBy}, ${DISCOVERY_ALGO_VERSION}, now(), now()${dailyValue})
      ON CONFLICT (user_id) DO UPDATE SET
        anytime_ids = excluded.anytime_ids, today_ids = excluded.today_ids, next7_ids = excluded.next7_ids, day_added = excluded.day_added, for_day = excluded.for_day,
        generated_at = excluded.generated_at, built_by = excluded.built_by, algo_version = excluded.algo_version, updated_at = now()${dailySet}
      WHERE discovery_buckets.generated_at < excluded.generated_at
      RETURNING 1 AS written
    `)) as unknown as unknown[];
    return written.length > 0 ? 'WRITTEN' : 'SUPERSEDED';
  });
}

/**
 * Story 15.10 (AD-68 rule 2): deletes the user's own `discovery_buckets` row (the anonymous row has `user_id` null and is never matched). Runs on the
 * transaction of the personalization switch or the reset, after `lockUserDiscoveryState`; no row is fine.
 */
export async function deleteUserBucket(tx: Tx, userId: string): Promise<void> {
  await tx.execute(sql`DELETE FROM discovery_buckets WHERE user_id = ${userId}::uuid`);
}
