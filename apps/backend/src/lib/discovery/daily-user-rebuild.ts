import { sql } from 'drizzle-orm';
import type { DiscoveryCandidate, DiscoveryLists } from '@festgrid/domain/discovery';
import { resolveViewerTimezone } from '@festgrid/domain/users';
import { resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { isDiscoveryPersonalizationOn } from '../../env.js';
import { buildUserLists, loadUserBuildInputs } from './build-user-bucket.js';
import { DAILY_RUN_DUE_MINUTE_UTC, DAILY_RUN_MIN_REMAINING_MS } from './daily-rebuild.js';
import { loadDiscoveryCandidatesByList } from './load-candidates.js';
import { writeUserBucket } from './user-bucket-store.js';

/**
 * Story 15.12 AC 2 (AD-67 rule 3, FR151): at most this many users are rebuilt per UTC day, over all ticks. An untested start value, kept as a
 * constant: raising it is a reviewed code change, and `daily-user-rebuild.test.ts` fails it above 500 until `docs/infrastructure/2-backend.md`
 * holds a recorded GB-seconds figure (AC 10). It is not a runtime setting (owner, 2026-12-26).
 */
export const DAILY_USER_REBUILD_CAP = 500;

/** A user who failed this many times in one UTC day is not selected again that day (AD-67 rule 4: retried at most once). */
const MAX_FAILURES_PER_DAY = 2;

/** The zone of the anonymous step's candidate set. */
const ANONYMOUS_ZONE = 'Asia/Jakarta';

/** The candidates of one viewer day, with the clock read taken just before they were loaded (`generated_at` and `daily_run_at` of the rows built from them). */
export type LoadedCandidates = {
  candidates: DiscoveryLists<DiscoveryCandidate[]>;
  at: Date;
  /** The viewer day (`yyyy-mm-dd`) the set belongs to. */
  forDay: string;
};

export type DueUser = { userId: string; timezone: string | null };

type CandidatesLoader = typeof loadDiscoveryCandidatesByList;
let candidatesLoader: CandidatesLoader = loadDiscoveryCandidatesByList;

/** Test seam (the repo's setter convention): a loader that throws for one viewer day proves that one user's failure does not stop the tick. */
export function setDailyUserCandidatesLoaderForTest(fn: CandidatesLoader | null): void {
  candidatesLoader = fn ?? loadDiscoveryCandidatesByList;
}

const utcDayOf = (date: Date) => date.toISOString().slice(0, 10);
const dueBeforeOf = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, DAILY_RUN_DUE_MINUTE_UTC));

/**
 * AC 1 and 2: the users to rebuild, in ONE statement, most recently seen first, no cursor. `now`, the 04:30 UTC time, the UTC day and the cap
 * are bound parameters computed here (never `now()` in SQL). A stored zone Postgres does not know falls back to Asia/Jakarta inside the
 * statement, so one bad value cannot fail the run. The `LIMIT` is the cap minus the user rows the daily run already wrote today.
 */
export async function selectDueFrequentUsers({ now, cap }: { now: Date; cap: number }): Promise<DueUser[]> {
  const dueBefore = dueBeforeOf(now).toISOString();
  const rows = (await db.execute(sql`
    SELECT u.id::text AS user_id, u.timezone AS timezone
    FROM user_discovery_state s
    JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
    LEFT JOIN user_settings us ON us.user_id = s.user_id
    LEFT JOIN discovery_buckets b ON b.user_id = s.user_id
    CROSS JOIN LATERAL (
      SELECT (${now.toISOString()}::timestamptz AT TIME ZONE
        CASE WHEN u.timezone IN (SELECT name FROM pg_timezone_names) THEN u.timezone ELSE 'Asia/Jakarta' END)::date AS today
    ) v
    WHERE COALESCE(us.personalization_enabled, false)
      AND (SELECT count(*) FROM unnest(s.open_days) d WHERE d >= v.today - 6 AND d <= v.today) >= 3
      AND (b.daily_run_at IS NULL OR b.daily_run_at < ${dueBefore}::timestamptz)
      AND NOT (s.daily_run_failure_day = ${utcDayOf(now)}::date AND s.daily_run_failure_count >= ${MAX_FAILURES_PER_DAY}::int)
    ORDER BY s.last_opened_at DESC NULLS LAST, s.user_id
    LIMIT GREATEST(0, ${cap}::int - (
      SELECT count(*) FROM discovery_buckets WHERE user_id IS NOT NULL AND daily_run_at >= ${dueBefore}::timestamptz
    ))
  `)) as unknown as Array<{ user_id: string; timezone: string | null }>;
  return rows.map((row) => ({ userId: row.user_id, timezone: row.timezone }));
}

/**
 * AC 3: one failed build of a user, written to the state row (the only `user_discovery_state` write of this file; the row may be missing).
 * One statement: the count restarts at 1 when the stored day differs, else adds 1. Returns the count for the UTC day of the run.
 */
export async function recordDailyRunFailure({ userId, now }: { userId: string; now: Date }): Promise<number> {
  const rows = (await db.execute(sql`
    INSERT INTO user_discovery_state (user_id, daily_run_failure_day, daily_run_failure_count)
    VALUES (${userId}::uuid, ${utcDayOf(now)}::date, 1)
    ON CONFLICT (user_id) DO UPDATE SET
      daily_run_failure_count = CASE
        WHEN user_discovery_state.daily_run_failure_day = excluded.daily_run_failure_day THEN user_discovery_state.daily_run_failure_count + 1
        ELSE 1 END,
      daily_run_failure_day = excluded.daily_run_failure_day,
      updated_at = now()
    RETURNING daily_run_failure_count AS count
  `)) as unknown as Array<{ count: number | string }>;
  return Number(rows[0]?.count ?? 1);
}

/** AC 10 (a): GB-seconds of one run, `durationMs / 1000 * memoryMb / 1024`, three decimals; `null` with no memory value. */
export function computeGbSeconds(durationMs: number, memoryMb: number | null): number | null {
  if (memoryMb === null) return null;
  return Number(((durationMs / 1000) * (memoryMb / 1024)).toFixed(3));
}

function readMemoryMb(): number | null {
  const value = Number(process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Thrown to the later users of a zone and date whose shared candidate load already failed this tick: no build of theirs ran, so no failure is charged to their state row. */
class RememberedLoadFailure extends Error {
  constructor(cause: unknown) {
    super('candidate load failed earlier in this tick');
    this.name = cause instanceof Error ? cause.name : 'error';
  }
}

const errorName = (error: unknown) => (error instanceof Error ? error.name : 'error');

const sizes = (lists: DiscoveryLists<unknown[]>) => ({ anytime: lists.anytime.length, today: lists.today.length, next7: lists.next7.length });

/**
 * Story 15.12 (AD-67 rules 3 to 5, contracts 2.5 and 2.7): rebuilds the frequent users once a day, after the anonymous step. Returns the three
 * counts of the tick result. It does nothing with the server switch off or while the anonymous row is still due (a user row written before
 * the anonymous `daily_run_at` would read as older than the daily run and be served merged). Per user, in series: inputs, lists, the one
 * writer with `dailyRunAt`; the daily run claims no on-demand budget. Each user has its own `try/catch`. A throw from the selection goes up to
 * the tick's own `catch`. Logs hold counts, durations and error names only.
 */
export async function runUserRebuildStep({ now, getRemainingTimeInMillis, readClock, anonymousStillDue, anonymous }: {
  now: Date;
  getRemainingTimeInMillis: () => number;
  /** Clock read just before a candidate set is loaded (becomes `generated_at` and `daily_run_at` of the rows built from it). */
  readClock: () => Date;
  anonymousStillDue: boolean;
  /** The Asia/Jakarta set the anonymous step loaded this tick, or `null` when it loaded none. */
  anonymous: LoadedCandidates | null;
}): Promise<{ usersBuilt: number; usersFailed: number; usersLeft: number }> {
  if (!isDiscoveryPersonalizationOn() || anonymousStillDue) return { usersBuilt: 0, usersFailed: 0, usersLeft: 0 };

  const startedAt = Date.now();
  const selected = await selectDueFrequentUsers({ now, cap: DAILY_USER_REBUILD_CAP });
  let built = 0;
  let failed = 0;
  let superseded = 0;
  let revoked = 0;
  let retryLeft = 0;
  let candidateLoads = 0;
  let attempted = 0;

  // The candidate sets of this tick, by zone and viewer day: the load depends on the zone (the list windows and the ended cutoff), so a date
  // alone is not a key. The Jakarta set of the anonymous step is reused for every user in Asia/Jakarta on its day; another zone or date costs
  // one load (AD-67 rule 4, contracts 2.7). A failed load is remembered for the tick, so the next user of that key fails fast (counted in `usersFailed`
  // and `usersLeft`, no failure written to its state row) and the slow load is not repeated (AC 4). Loads run in series, never `Promise.all` (one connection per Lambda).
  const sets = new Map<string, LoadedCandidates>();
  const failedLoads = new Map<string, unknown>();
  if (anonymous) sets.set(`${ANONYMOUS_ZONE}|${anonymous.forDay}`, anonymous);
  async function candidatesFor(day: string, timezone: string): Promise<LoadedCandidates> {
    const key = `${timezone}|${day}`;
    const held = sets.get(key);
    if (held) return held;
    if (failedLoads.has(key)) throw new RememberedLoadFailure(failedLoads.get(key));
    const at = readClock();
    candidateLoads += 1;
    try {
      const candidates = await candidatesLoader({ userId: null, now, timezone });
      const loaded = { candidates, at, forDay: day };
      sets.set(key, loaded);
      return loaded;
    } catch (error) {
      failedLoads.set(key, error);
      throw error;
    }
  }

  for (const user of selected) {
    // AD-67 rule 4: no new build (and so no extra candidate load) starts with less than 30 s left; the rest stay due for the next tick.
    if (getRemainingTimeInMillis() < DAILY_RUN_MIN_REMAINING_MS) break;
    attempted += 1;
    const userStartedAt = Date.now();
    try {
      const timezone = resolveViewerTimezone({ stored: user.timezone });
      const day = resolveTodayISO(now, timezone);
      const { candidates, at } = await candidatesFor(day, timezone);
      const inputs = await loadUserBuildInputs({ userId: user.userId, now });
      const lists = await buildUserLists({ userId: user.userId, now, timezone, candidates, browserLocation: null, inputs });
      const outcome = await writeUserBucket({ userId: user.userId, lists, forDay: day, generatedAt: at, builtBy: 'DAILY', dailyRunAt: at });
      if (outcome === 'WRITTEN') built += 1;
      else if (outcome === 'SUPERSEDED') superseded += 1;
      else revoked += 1;
      console.log(JSON.stringify({
        event: 'discovery_user_build',
        builtBy: 'DAILY',
        outcome,
        candidates: sizes(candidates),
        sizes: sizes(lists),
        durationMs: Date.now() - userStartedAt,
      }));
    } catch (error) {
      failed += 1;
      console.error(JSON.stringify({ event: 'discovery_user_build', builtBy: 'DAILY', outcome: 'FAILED', message: errorName(error), durationMs: Date.now() - userStartedAt }));
      if (error instanceof RememberedLoadFailure) {
        // Count once per key (owner, 2026-12-26): the user whose own attempt hit the load error was charged; this one fails fast, writes nothing and stays due.
        retryLeft += 1;
        continue;
      }
      try {
        // Below the limit the user stays due and is retried by a later tick; at the limit it is given up for the day.
        if ((await recordDailyRunFailure({ userId: user.userId, now })) < MAX_FAILURES_PER_DAY) retryLeft += 1;
      } catch (writeError) {
        // The count is unknown, so the user is selected again by the next tick: it counts as left.
        retryLeft += 1;
        console.error(JSON.stringify({ event: 'discovery_user_failure_write_failed', message: errorName(writeError) }));
      }
    }
  }

  const left = selected.length - attempted + retryLeft;
  const durationMs = Date.now() - startedAt;
  const memoryMb = readMemoryMb();
  console.log(JSON.stringify({
    event: 'discovery_user_rebuild_run',
    selected: selected.length,
    built,
    failed,
    superseded,
    revoked,
    left,
    candidateLoads,
    durationMs,
    memoryMb,
    gbSeconds: computeGbSeconds(durationMs, memoryMb),
  }));
  return { usersBuilt: built, usersFailed: failed, usersLeft: left };
}
