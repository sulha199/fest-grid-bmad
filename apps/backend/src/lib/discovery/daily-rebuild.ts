import { emitOpsMetric, OpsMetric } from '../metrics/emit-metric.js';
import { readAnonymousDailyRunAt, writeAnonymousBucket } from './anonymous-bucket-store.js';
import { loadAndBuildAnonymousLists, logAnonymousBuild } from './build-anonymous-bucket.js';
import { readDailyScrapeState, type DailyScrapeCondition } from './daily-rebuild-gate.js';
import { runUserRebuildStep, type LoadedCandidates } from './daily-user-rebuild.js';

// Story 15.11 (AD-67): untested start values. The CDK stack cannot import these; `festgrid-backend-stack.test.ts` pins the cron strings and
// `daily-rebuild.test.ts` pins these constants, each naming the other.
/** "Due" means `daily_run_at` is before this UTC time of today (AD-67 rule 3). Minutes after 00:00 UTC. */
export const DAILY_RUN_DUE_MINUTE_UTC = 4 * 60 + 30;
/** From this UTC time on a tick no longer waits for the scrape (AD-67 rule 2). */
export const DAILY_RUN_WAIT_LIMIT_MINUTE_UTC = 5 * 60 + 30;
/** A tick at or after this UTC time is the last one of the day and reports what is left (AD-67 rule 5). */
export const DAILY_RUN_LAST_TICK_MINUTE_UTC = 5 * 60 + 55;
/** No new anonymous build starts with less time than this left (AD-67 rule 4). */
export const DAILY_RUN_MIN_REMAINING_MS = 30_000;

export type DiscoveryRebuildTickResult = {
  state: 'WAITING' | 'RAN';
  anonymousBuilt: boolean;
  usersBuilt: number;
  usersFailed: number;
  usersLeft: number;
};

const minuteOfDayUtc = (date: Date) => date.getUTCHours() * 60 + date.getUTCMinutes();

/**
 * Builds the anonymous row when due. Returns whether this tick built it and whether the row was due at all. When it loaded the candidates
 * (Asia/Jakarta, `userId: null`) it hands them over with the clock read taken just before the load, so the user step reuses them
 * (Story 15.12 AC 4, AD-67 rule 4); nothing loads, and `loaded` is absent, when the row is not due or there is no time.
 * The server switch is not read here (AD-69 rule 1, FR154). Only this function and the user step pass `dailyRunAt` (AD-67 rule 3).
 */
async function runAnonymousStep(now: Date, getRemainingTimeInMillis: () => number, readClock: () => Date): Promise<{ due: boolean; built: boolean; loaded?: LoadedCandidates }> {
  const dueBefore = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, DAILY_RUN_DUE_MINUTE_UTC));
  const dailyRunAt = await readAnonymousDailyRunAt();
  const due = dailyRunAt === null || dailyRunAt.getTime() < dueBefore.getTime();
  if (!due) return { due: false, built: false };
  if (getRemainingTimeInMillis() < DAILY_RUN_MIN_REMAINING_MS) return { due: true, built: false };

  // AC 5: the clock read just before the candidates are loaded. Injected so a test can pin it (testing.md, time in tests).
  const startedAt = Date.now();
  const buildStart = readClock();
  const { forDay, candidates, lists, soonIds, dayAdded } = await loadAndBuildAnonymousLists({ now });
  const written = await writeAnonymousBucket({ lists, soonIds, dayAdded, forDay, generatedAt: buildStart, builtBy: 'DAILY', dailyRunAt: buildStart });
  logAnonymousBuild({ builtBy: 'DAILY', candidates, lists, written, startedAt });
  return { due: true, built: written, loaded: { candidates, at: buildStart, forDay } };
}

/**
 * Story 15.11 (AD-67 rules 2 to 5, shared contracts 2.7): one tick of the daily discovery rebuild, called by the Notifier for
 * `{ jobType: 'discovery-rebuild' }`. Before 05:30 UTC it waits while the day's scrape is unsettled; then it builds the anonymous row when due and,
 * once that row is done, rebuilds the frequent users (Story 15.12, `runUserRebuildStep`, server switch on).
 * Never throws: an error is logged by name only and the next 5-minute tick retries (the row stays due). Logs counts and durations only.
 */
export async function runDiscoveryRebuildTick({ now, getRemainingTimeInMillis, readClock = () => new Date() }: {
  now: Date;
  getRemainingTimeInMillis: () => number;
  /** Clock read just before the candidates load (becomes `generatedAt` and `dailyRunAt`); defaults to the real clock. */
  readClock?: () => Date;
}): Promise<DiscoveryRebuildTickResult> {
  const startedAt = Date.now();
  const minute = minuteOfDayUtc(now);
  const lastTick = minute >= DAILY_RUN_LAST_TICK_MINUTE_UTC;
  const result: DiscoveryRebuildTickResult = { state: 'RAN', anonymousBuilt: false, usersBuilt: 0, usersFailed: 0, usersLeft: 0 };
  let waitingFor: DailyScrapeCondition[] = [];
  let stillDue = false;

  try {
    if (minute < DAILY_RUN_WAIT_LIMIT_MINUTE_UTC) {
      waitingFor = (await readDailyScrapeState({ now })).waitingFor;
    }
    if (waitingFor.length > 0) {
      result.state = 'WAITING';
    } else {
      const step = await runAnonymousStep(now, getRemainingTimeInMillis, readClock);
      result.anonymousBuilt = step.built;
      stillDue = step.due && !step.built;
      // Story 15.12 (AC 4): users are rebuilt only when the anonymous row is no longer due, so no user row is older than the daily run.
      const users = await runUserRebuildStep({ now, getRemainingTimeInMillis, readClock, anonymousStillDue: stillDue, anonymous: step.loaded ?? null });
      result.usersBuilt = users.usersBuilt;
      result.usersFailed = users.usersFailed;
      result.usersLeft = users.usersLeft;
    }
  } catch (error) {
    console.error(JSON.stringify({ event: 'discovery_rebuild_tick_failed', message: error instanceof Error ? error.name : 'error' }));
    // The row's state is unknown after an error: it counts as still due, so a failed last tick raises the alarm.
    stillDue = true;
  }

  console.log(JSON.stringify({
    event: 'discovery_rebuild_tick',
    ...result,
    waitingFor,
    durationMs: Date.now() - startedAt,
    lastTick,
  }));
  if (lastTick && (stillDue || result.usersLeft > 0)) emitOpsMetric(OpsMetric.DiscoveryDailyRunIncomplete);
  return result;
}
