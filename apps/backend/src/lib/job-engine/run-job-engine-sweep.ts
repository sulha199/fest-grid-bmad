import { compactCatalogueChanges } from '../events/catalogue-version.js';
import { deleteExpiredRegistrationPhones } from '../events/delete-expired-registration-phones.js';
import { healDisplayFlags } from '../events/heal-display-flags.js';
import { recomputeStaleHighlights } from '../events/recompute-stale-highlights.js';
import { sweepStaleManualExtractionRetention } from '../extraction/sweep-stale-manual-extraction-jobs.js';
import { blankExpiredPostCaptions } from '../posts/blank-expired-post-captions.js';
import { pruneIpRateLimitRows } from '../rate-limit/prune-ip-budget.js';
import { announceEndedJobs } from './announce-ended-jobs.js';
import { collectLateVendorResults } from './late-results.js';
import { sweepExpiredEngineJobs } from './sweep-expired-jobs.js';
import {
  expireQueuedJobsWaitedTooLong,
  promoteOwnersWithQueuedJobs,
  readmitDueWaitingJobs,
  reinvokeStrandedAdmittedJobs,
  settleOrphanedAndFinishedFollowers,
} from './sweep-job-queue.js';

// Story 10.1a (AC4) -- the database-only job sweep, run every 5 minutes by its own EventBridge rule on the Scraper
// Lambda (`jobType: 'job-engine-sweep'`; owner decision 2026-11-08). The hourly vendor sweep also makes Bright Data and
// Apify progress calls and must not run more often; this one makes none, so a crashed or hung job ends within about
// five minutes instead of up to an hour. `runStaleJobSweep()` is not modified.

// Story 10.3 added the admission steps (queue-wait expiry, follower settling, re-admission, promotion). Order matters:
// expiries first (they free places and end leaders), then followers settle, then due WAITING jobs rejoin the queue, then
// promotion hands out the free places.
export interface JobEngineSweepSteps {
  expireJobs: () => Promise<number>;
  expireQueuedJobs: () => Promise<number>;
  settleFollowers: () => Promise<number>;
  readmitWaitingJobs: () => Promise<number>;
  promoteQueuedJobs: () => Promise<number>;
  reinvokeStranded: () => Promise<number>;
  collectLateResults: () => Promise<number>;
  /** Story 12.8 (AD-55 Rule 2): hard-deletes the registration phones of events past "event end + 1 day" (database only, capped per run; logs a count, never a number). */
  deleteExpiredRegistrationPhones: () => Promise<number>;
  /** Story 12.8a (AD-55, AD-56): blanks `posts.content` to null once every linked event is 30 days past its end (database only, capped per run; logs a count, never a caption or a post id). */
  blankExpiredPostCaptions: () => Promise<number>;
  /** Story 11.11 (AD-58 Rule 5): repairs the stored display flags of active events that differ from `computeDisplayFlags` (database only, capped per run). */
  healDisplayFlags: () => Promise<number>;
  /** Story 11.13 (AD-59 Rule 4): rewrites the highlight of active events stored with an older rules version (database only, capped per run). */
  recomputeHighlights: () => Promise<number>;
  /** Story 16.3 (AD-71): folds the rows of `event_catalogue_changes` into the base row in one statement; the version sum does not change (database only). */
  compactCatalogue: () => Promise<number>;
  retention: () => Promise<void>;
  /** Story 10.13: tells each job owner about the jobs that ended (the one announcer); last, so everything that ended this tick is in its final state. */
  announceEnded: () => Promise<number>;
}

/** Story 0.57 (AC 3): the retention step also prunes old `ip-limit:` rows. One failing never skips the other; a failure of the first is rethrown so the sweep's catch reports it. */
export async function retainManualExtractionAndPruneIpBudgets(
  parts: { retain?: () => Promise<void>; pruneIp?: () => Promise<void> } = {}
): Promise<void> {
  const retain = parts.retain ?? (() => sweepStaleManualExtractionRetention());
  const pruneIp = parts.pruneIp ?? (() => pruneIpRateLimitRows());
  try {
    await retain();
  } finally {
    await pruneIp(); // best effort, never throws
  }
}

/** Exported so a test can prove the default `retention` step is the combined retention-and-IP-prune function (AC 3). */
export const defaultSteps: JobEngineSweepSteps = {
  expireJobs: () => sweepExpiredEngineJobs(),
  expireQueuedJobs: () => expireQueuedJobsWaitedTooLong(),
  settleFollowers: () => settleOrphanedAndFinishedFollowers(),
  readmitWaitingJobs: () => readmitDueWaitingJobs(),
  promoteQueuedJobs: () => promoteOwnersWithQueuedJobs(),
  reinvokeStranded: () => reinvokeStrandedAdmittedJobs(),
  collectLateResults: () => collectLateVendorResults(),
  deleteExpiredRegistrationPhones: () => deleteExpiredRegistrationPhones(),
  blankExpiredPostCaptions: () => blankExpiredPostCaptions(),
  healDisplayFlags: () => healDisplayFlags(),
  recomputeHighlights: () => recomputeStaleHighlights(),
  compactCatalogue: () => compactCatalogueChanges(),
  retention: retainManualExtractionAndPruneIpBudgets,
  announceEnded: () => announceEndedJobs(),
};

/** Each step has its own try/catch, so one failing never skips the others, and the sweep itself never throws. */
export async function runJobEngineSweep(steps: JobEngineSweepSteps = defaultSteps): Promise<void> {
  const counted: Array<[string, () => Promise<number>, string]> = [
    ['expiring overdue jobs', steps.expireJobs, 'expired {n} job(s) past their deadline'],
    ['expiring queued jobs', steps.expireQueuedJobs, 'expired {n} queued job(s) that waited too long'],
    ['settling followers', steps.settleFollowers, 'settled {n} follower job(s)'],
    ['re-admitting waiting jobs', steps.readmitWaitingJobs, 're-admitted {n} waiting job(s)'],
    ['promoting queued jobs', steps.promoteQueuedJobs, 'promoted {n} queued job(s)'],
    ['re-invoking stranded jobs', steps.reinvokeStranded, 're-invoked {n} admitted job(s) nobody was running'],
    ['collecting late vendor results', steps.collectLateResults, 'collected {n} late vendor result(s)'],
    ['deleting expired registration phones', steps.deleteExpiredRegistrationPhones, 'deleted {n} registration phone option(s) past their retention'],
    ['blanking expired post captions', steps.blankExpiredPostCaptions, 'blanked {n} post caption(s) past their retention'],
    ['healing display flags', steps.healDisplayFlags, 'repaired the display flags of {n} event(s)'],
    ['recomputing stale highlights', steps.recomputeHighlights, 'recomputed {n} stale highlight(s)'],
    ['compacting catalogue changes', steps.compactCatalogue, 'folded {n} catalogue change row(s) into the base row'],
  ];
  for (const [label, step, message] of counted) {
    try {
      const n = await step();
      if (n > 0) console.log(`[job-engine-sweep] ${message.replace('{n}', String(n))}`);
    } catch (error) {
      console.error(`[job-engine-sweep] ${label} failed; continuing:`, error);
    }
  }
  try {
    await steps.retention();
  } catch (error) {
    console.error('[job-engine-sweep] manual-extraction retention failed:', error);
  }
  try {
    const n = await steps.announceEnded();
    if (n > 0) console.log(`[job-engine-sweep] announced ${n} job notice group(s)`);
  } catch (error) {
    console.error('[job-engine-sweep] announcing ended jobs failed; continuing:', error);
  }
}
