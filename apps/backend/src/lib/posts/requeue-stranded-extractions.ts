import { and, desc, eq, gte, inArray, isNull, lt, lte, or, type SQL } from 'drizzle-orm';
import { posts } from '@festgrid/database';
import {
  PostAlreadyExtractedError,
  PostAlreadyQueuedError,
  PostNotFoundError,
  computeClaimCutoff,
  postImagesNeedRefresh,
} from '@festgrid/domain/posts';
import type { RetrySituation } from '@festgrid/domain/retry';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import { DAILY_RUN_WAIT_LIMIT_MINUTE_UTC } from '../discovery/daily-rebuild.js';
import { enqueuePostForProcessing } from './enqueue-post-for-processing.js';
import { recordExtractionFailure } from './extraction-ledger.js';
import { postHasUsableKey } from './post-has-usable-key.js';

// The requeue pass, run by the AI Lambda's 5-minute tick after the resume pass (AD-52). The resume pass only knows posts with a retry
// due; this one picks up the recent posts nothing will ever come back to: never enqueued (their one auto-enqueue found no key or did
// not happen), claimed and lost without a recorded failure, or given up on a failure that passes by itself.
//
// Image links die within days. A post whose links are dead would be read from its caption only and marked done, so it is not enqueued:
// it is recorded as given up with `image_expired`, and the daily Claude re-read (which fetches fresh images) takes it.

/** Failures that pass by themselves. A post given up on anything else (cut off, blocked, invalid) stays given up. */
export const REQUEUE_TRANSIENT_SITUATIONS: readonly RetrySituation[] = ['rate_limited', 'quota_exhausted_daily', 'unavailable', 'timeout'];
/** A new post is left to its own auto-enqueue for this long. */
export const REQUEUE_MIN_POST_AGE_MS = 10 * 60 * 1000;
/** A post that gave up is taken again this long after its first failure, so at most once a day. */
export const REQUEUE_GAVE_UP_COOLDOWN_MS = 24 * 60 * 60 * 1000;
/**
 * No requeue from here (04:00 UTC) until the daily discovery rebuild stops waiting for claimed posts
 * (`lib/discovery/daily-rebuild-gate.ts`), so requeued work never holds the rebuild.
 */
export const REQUEUE_PAUSE_FROM_MINUTE_UTC = 4 * 60;
/** How many stranded posts one tick looks at to fill its batch and to set aside those with dead image links. */
export const REQUEUE_SCAN_LIMIT = 200;

export interface RequeuePassResult {
  neverEnqueued: number;
  gaveUp: number;
  enqueued: number;
  skipped: number;
  deadImages: number;
}

export function isRequeuePaused(now: Date): boolean {
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return minute >= REQUEUE_PAUSE_FROM_MINUTE_UTC && minute < DAILY_RUN_WAIT_LIMIT_MINUTE_UTC;
}

export async function requeueStrandedExtractions(now: Date = new Date()): Promise<RequeuePassResult> {
  const env = loadBackendEnv();
  const result: RequeuePassResult = { neverEnqueued: 0, gaveUp: 0, enqueued: 0, skipped: 0, deadImages: 0 };
  // One line every tick, also when the pass is paused or switched off (all zeros), so a silent log means the pass did not run.
  const summarize = () => {
    console.info(
      `[requeue-stranded] neverEnqueued=${result.neverEnqueued} gaveUp=${result.gaveUp} ` +
        `enqueued=${result.enqueued} skipped=${result.skipped} deadImages=${result.deadImages}`
    );
    return result;
  };
  if (env.extractionRequeueBatchLimit === 0 || isRequeuePaused(now)) return summarize();

  const claimCutoff = computeClaimCutoff(env.postExtractionClaimTtlMinutes, now);
  const windowStart = new Date(now.getTime() - env.extractionRequeueWindowDays * 24 * 60 * 60 * 1000);
  const minAge = new Date(now.getTime() - REQUEUE_MIN_POST_AGE_MS);
  const cooledDown = new Date(now.getTime() - REQUEUE_GAVE_UP_COOLDOWN_MS);

  // What makes a post stranded. Also re-checked inside the claim, so a job that records its own outcome in between is not overwritten.
  const neverEnqueued = isNull(posts.extractionFailureReason);
  const gaveUpLongAgo = and(
    inArray(posts.extractionFailureReason, [...REQUEUE_TRANSIENT_SITUATIONS]),
    or(isNull(posts.extractionFirstFailureAt), lte(posts.extractionFirstFailureAt, cooledDown))
  );
  const stranded = and(isNull(posts.extractionNextAttemptAt), or(neverEnqueued, gaveUpLongAgo)) as SQL;
  const unclaimed = or(isNull(posts.queuedForExtractionAt), lt(posts.queuedForExtractionAt, claimCutoff)) as SQL;

  const found = await db
    .select({
      id: posts.id,
      failureReason: posts.extractionFailureReason,
      firstFailureAt: posts.extractionFirstFailureAt,
      imageUrl: posts.imageUrl,
      imageUrlExpiresAt: posts.imageUrlExpiresAt,
      additionalImageUrls: posts.additionalImageUrls,
    })
    .from(posts)
    .where(
      and(
        eq(posts.isExtracted, false),
        isNull(posts.extractionCursor),
        unclaimed,
        gte(posts.createdAt, windowStart),
        lte(posts.createdAt, minAge),
        stranded,
        // In the query, not after it, so posts without a key never use up the batch.
        postHasUsableKey()
      )
    )
    .orderBy(desc(posts.createdAt))
    .limit(REQUEUE_SCAN_LIMIT);

  const dead = found.filter((post) => postImagesNeedRefresh(post, now));
  for (const post of dead) {
    const marked = await db
      .update(posts)
      .set({
        extractionFailureReason: 'image_expired' satisfies RetrySituation,
        extractionFirstFailureAt: post.firstFailureAt ?? now,
        queuedForExtractionAt: null,
      })
      // A job that claimed the post in between keeps it.
      .where(and(eq(posts.id, post.id), eq(posts.isExtracted, false), stranded, unclaimed))
      .returning({ id: posts.id });
    result.deadImages += marked.length;
  }

  const candidates = found.filter((post) => !dead.includes(post)).slice(0, env.extractionRequeueBatchLimit);
  for (const post of candidates) {
    const hasGivenUp = post.failureReason !== null;
    if (hasGivenUp) result.gaveUp++;
    else result.neverEnqueued++;
    try {
      await enqueuePostForProcessing(post.id, {
        ...(hasGivenUp ? { resetLedger: true } : {}),
        onlyIf: stranded,
      });
      result.enqueued++;
    } catch (error) {
      result.skipped++;
      const lostRace =
        error instanceof PostAlreadyQueuedError || error instanceof PostAlreadyExtractedError || error instanceof PostNotFoundError;
      if (lostRace) continue;
      console.warn(`[requeue-stranded] post=${post.id} skipped:`, error instanceof Error ? error.message : error);
      // Recorded as a failed attempt, so the resume pass retries it with backoff and it cannot stay at the head of this selection.
      try {
        await recordExtractionFailure({ postId: post.id, situation: 'unavailable', now });
      } catch (recordError) {
        console.warn(`[requeue-stranded] post=${post.id} could not be rescheduled:`, recordError);
      }
    }
  }

  return summarize();
}
