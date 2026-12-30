import { sql } from 'drizzle-orm';
import { resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';

/** The one connection, or a transaction opened on it (`markDiscoveryInputsChanged` runs in either). */
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Story 15.3 (AD-66 rule 1, AD-67 rule 7, contracts section 2.5): the one writer of `user_discovery_state` for the "inputs changed" mark.
 * It upserts the row (a missing row is inserted, so a later reader sees the mark after the bucket's `generated_at`) and sets
 * `inputs_changed_at` to `at`, keeping a later stored value. Called by clear history (this story), the saved-location writers (15.5) and
 * the personalization switch (15.10, only when its value changes) and the reset (15.10); never by the `keepViewHistory` switch, a favorite, a calendar addition, a read or Not
 * interested. Pass a transaction to make the mark atomic with the change that caused it.
 */
export async function markDiscoveryInputsChanged(executor: Db | Tx, userId: string, at: Date): Promise<void> {
  const atIso = at.toISOString();
  await executor.execute(sql`
    INSERT INTO user_discovery_state (user_id, inputs_changed_at, created_at, updated_at)
    VALUES (${userId}::uuid, ${atIso}::timestamptz, ${atIso}::timestamptz, ${atIso}::timestamptz)
    ON CONFLICT (user_id) DO UPDATE SET
      inputs_changed_at = GREATEST(user_discovery_state.inputs_changed_at, excluded.inputs_changed_at),
      updated_at = excluded.updated_at
  `);
}

/**
 * Story 15.10 (AD-68 rule 2, AD-64 rule 4, AD-66 rules 1 and 6): the reset's write on the state row, run on the transaction that holds the lock
 * (`lockUserDiscoveryState`). One `UPDATE`: `reset_at` and `inputs_changed_at` to `now` (never backwards: a stored later value is kept), the
 * discovered record to the empty array (never NULL), `updated_at`. It leaves the open days, the on-demand budget and the daily-failure columns alone.
 * `now` is a parameter, never read here.
 */
export async function resetDiscoveryState(tx: Tx, userId: string, now: Date): Promise<void> {
  const nowIso = now.toISOString();
  await tx.execute(sql`
    UPDATE user_discovery_state SET
      reset_at = GREATEST(COALESCE(reset_at, ${nowIso}::timestamptz), ${nowIso}::timestamptz),
      inputs_changed_at = GREATEST(COALESCE(inputs_changed_at, ${nowIso}::timestamptz), ${nowIso}::timestamptz),
      discovered_ids = '{}'::uuid[],
      updated_at = ${nowIso}::timestamptz
    WHERE user_id = ${userId}::uuid
  `);
}

/** The ids of the events the user's lists have returned as cards (AD-66 rule 7), as recorded (not resolved to merge winners). One statement. */
export async function readDiscoveredIds(userId: string): Promise<string[]> {
  const rows = (await db.execute(sql`
    SELECT to_json(discovered_ids) AS discovered_ids FROM user_discovery_state WHERE user_id = ${userId}::uuid LIMIT 1
  `)) as unknown as Array<{ discovered_ids: string[] | null }>;
  return rows[0]?.discovered_ids ?? [];
}

/** AD-66 rule 6 (untested start values from the PRD): at least this long between two on-demand builds of one user ... */
export const ON_DEMAND_MIN_INTERVAL_MINUTES = 30;
/** ... and at most this many per Asia/Jakarta day. */
export const ON_DEMAND_DAILY_CAP = 6;
/** The budget day is the server's, never the request's zone (a client could change it to get a new budget). */
const BUDGET_TIMEZONE = 'Asia/Jakarta';

export type UserDiscoveryStateRow = {
  userId: string;
  resetAt: Date | null;
  inputsChangedAt: Date | null;
  lastOpenedAt: Date | null;
  lastOnDemandBuildAt: Date | null;
  onDemandDay: string | null;
  onDemandCount: number;
  discoveredIds: string[];
};

type RawStateRow = {
  user_id: string;
  reset_at: string | null;
  inputs_changed_at: string | null;
  last_opened_at: string | null;
  last_on_demand_build_at: string | null;
  on_demand_day: string | null;
  on_demand_count: number;
  discovered_ids: string[] | null;
};

const toDate = (value: string | null): Date | null => (value === null ? null : new Date(value));

/**
 * Story 15.5 (AD-64 rule 4, contracts 2.5): inserts the user's state row when it is missing, then locks it (`FOR UPDATE`) until the
 * transaction ends. The one lock that serializes the writers of a user's bucket (and Story 15.10's reset). Raw SQL returns strings for
 * `timestamptz`, so they are converted here.
 */
export async function lockUserDiscoveryState(tx: Tx, userId: string): Promise<UserDiscoveryStateRow> {
  await tx.execute(sql`INSERT INTO user_discovery_state (user_id) VALUES (${userId}::uuid) ON CONFLICT (user_id) DO NOTHING`);
  const rows = (await tx.execute(sql`
    SELECT user_id, reset_at, inputs_changed_at, last_opened_at, last_on_demand_build_at, on_demand_day::text AS on_demand_day,
           on_demand_count, discovered_ids
    FROM user_discovery_state WHERE user_id = ${userId}::uuid FOR UPDATE
  `)) as unknown as RawStateRow[];
  const row = rows[0];
  return {
    userId: row.user_id,
    resetAt: toDate(row.reset_at),
    inputsChangedAt: toDate(row.inputs_changed_at),
    lastOpenedAt: toDate(row.last_opened_at),
    lastOnDemandBuildAt: toDate(row.last_on_demand_build_at),
    onDemandDay: row.on_demand_day,
    onDemandCount: row.on_demand_count,
    discoveredIds: row.discovered_ids ?? [],
  };
}

/**
 * Story 15.5 (AD-66 rule 6, PRD FR151): the on-demand budget, claimed in ONE atomic statement. A build is allowed when the count of the
 * Asia/Jakarta day is below the cap (a new day restarts it at 1 in the same statement) and the last claim is at least 30 minutes ago,
 * unless `exemption` is `ALLOWED` and the day changed or the inputs changed after the last claim (the exemption never skips the cap).
 * A claim spends its slot even when the build then fails. `now` is a parameter, never read here.
 */
export async function claimOnDemandBuild(args: { userId: string; now: Date; exemption: 'ALLOWED' | 'NONE'; dayChanged?: boolean }): Promise<boolean> {
  const { userId, now, exemption, dayChanged = false } = args;
  const nowIso = now.toISOString();
  const day = resolveTodayISO(now, BUDGET_TIMEZONE);
  const allowed = exemption === 'ALLOWED';
  const interval = sql.raw(`interval '${ON_DEMAND_MIN_INTERVAL_MINUTES} minutes'`);
  const cap = sql.raw(String(ON_DEMAND_DAILY_CAP));
  const rows = (await db.execute(sql`
    INSERT INTO user_discovery_state (user_id, last_on_demand_build_at, on_demand_day, on_demand_count, created_at, updated_at)
    VALUES (${userId}::uuid, ${nowIso}::timestamptz, ${day}::date, 1, ${nowIso}::timestamptz, ${nowIso}::timestamptz)
    ON CONFLICT (user_id) DO UPDATE SET
      last_on_demand_build_at = ${nowIso}::timestamptz,
      on_demand_count = CASE WHEN user_discovery_state.on_demand_day IS DISTINCT FROM ${day}::date THEN 1 ELSE user_discovery_state.on_demand_count + 1 END,
      on_demand_day = ${day}::date,
      updated_at = ${nowIso}::timestamptz
    WHERE (user_discovery_state.on_demand_day IS DISTINCT FROM ${day}::date OR user_discovery_state.on_demand_count < ${cap})
      AND (
        (${allowed}::boolean AND (${dayChanged}::boolean OR (user_discovery_state.inputs_changed_at IS NOT NULL
          AND (user_discovery_state.last_on_demand_build_at IS NULL OR user_discovery_state.inputs_changed_at > user_discovery_state.last_on_demand_build_at))))
        OR user_discovery_state.last_on_demand_build_at IS NULL
        OR user_discovery_state.last_on_demand_build_at <= ${nowIso}::timestamptz - ${interval}
      )
    RETURNING 1 AS claimed
  `)) as unknown as unknown[];
  return rows.length > 0;
}
