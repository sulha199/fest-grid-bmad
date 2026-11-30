import { db } from '../../db/client.js';
import { socialMediaAccountProfiles } from '@festgrid/database';
import { getScraperAdapter, HISTORY_SEED_LOOKBACK_DAYS, ScraperCapacityExceededError, ScrapedPost } from '@festgrid/domain';
import { persistScrapedPost } from '../posts/persist-scraped-post.js';
import { autoEnqueueNewPostForExtraction } from '../posts/auto-enqueue-new-post.js';
import { loadBackendEnv } from '../../env.js';
import { emitOpsMetric, OpsMetric } from '../metrics/emit-metric.js';
import { eq } from 'drizzle-orm';
import { getScrapeCursor } from './get-scrape-cursor.js';
import { markHistorySeeded } from './history-seeded-store.js';
import { ScrapeTarget } from './get-scrape-targets.js';
import { setApifyAuditContext, clearApifyAuditContext, apifyAuditContext, ApifyMonthlyUsageLimitError } from './instagram-adapter.js';
import { backfillAccountProfileAndInferDefaultLocation } from '../accounts/backfill-account-profile-and-infer-location.js';

export let backfillAccountProfileAndInferDefaultLocationSeam = backfillAccountProfileAndInferDefaultLocation;
export function setBackfillAccountProfileAndInferDefaultLocationSeam(fn: typeof backfillAccountProfileAndInferDefaultLocation) {
  backfillAccountProfileAndInferDefaultLocationSeam = fn;
}

const NEW_SUBSCRIBE_RETRY_WINDOWS_DAYS = [3, 7, 10, 14, 17, 21, 24, 27, 30];
const MAX_TOTAL_RETURNED = 15;
const MAX_UNIQUE_NEW_POSTS = 10;

/**
 * True when the database rejected the post's own data (SQLSTATE class 22 data exception, class 23 integrity
 * violation): the same post fails the same way on every redelivery, so retrying the message cannot save it.
 * 23503 (foreign key) is excluded: it can come from the profile being merged or deleted mid-job, which says
 * nothing about this post alone and would otherwise skip the whole batch and still count the job as done.
 * Anything else -- a connection or timeout error, a non-database error, an unknown one -- may be transient.
 */
function isDeterministicPersistFailure(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && (code.startsWith('22') || code.startsWith('23')) && code !== '23503';
}

/** Test seam: the per-post persist call, so a test can inject a failure that is not a database rejection. */
export let persistScrapedPostSeam: typeof persistScrapedPost = persistScrapedPost;
export function setPersistScrapedPostSeam(fn: typeof persistScrapedPost) {
  persistScrapedPostSeam = fn;
}

function publishedAtMs(post: ScrapedPost): number {
  const ms = Date.parse(post.publishedAt);
  return Number.isNaN(ms) ? Number.MAX_SAFE_INTEGER : ms;
}

/**
 * Persists a scrape's posts one by one, OLDEST FIRST. One post's failure never costs the rest of its account's
 * batch, but a failure is not swallowed:
 *  - deterministic (the database rejected this post's own data, see `isDeterministicPersistFailure`): logged,
 *    the post is skipped, the batch carries on and the job still completes -- redelivery would fail the same
 *    way and only fill the DLQ. One summary line and a `PostPersistSkipped` metric count what was skipped;
 *  - anything else: the loop STOPS and the error is rethrown, so the caller leaves the queue message undeleted
 *    (`rethrowOnFailure`) and SQS redelivers it. Oldest first plus stopping matters: the next scrape's cursor is
 *    the newest stored post of the profile plus one second (`getScrapeCursor`), so a newer post saved before
 *    the failed one would move the cursor past it and the redelivery would never request it again. Everything
 *    newer than the failure stays unsaved, so the cursor stays before it. (A post of this profile stored through
 *    another profile's scrape can still move the cursor; that is not prevented here.)
 * Posts already stored take `persistScrapedPost`'s already-existed branch on redelivery (no second AI job).
 * Returns how many posts were stored or already existed.
 */
async function persistScrapedPosts(job: ScrapeTarget, scrapedPosts: ScrapedPost[], scraperActorRunId?: string): Promise<number> {
  let persisted = 0;
  let skipped = 0;
  const oldestFirst = [...scrapedPosts].sort((a, b) => publishedAtMs(a) - publishedAtMs(b));
  for (const post of oldestFirst) {
    let result: Awaited<ReturnType<typeof persistScrapedPost>>;
    try {
      result = await persistScrapedPostSeam({
        accountId: job.profileId,
        platform: job.platform,
        content: post.content,
        imageUrl: post.imageUrl || null,
        videoUrl: post.videoUrl || null,
        postUrl: post.postUrl,
        originalPostUrl: post.originalPostUrl || null,
        publishedAt: post.publishedAt,
        scraperActorRunId,
        locationName: post.locationName || null,
        ownerDisplayName: post.ownerDisplayName || null,
        ownerUsername: post.ownerUsername || null,
        hashtags: post.hashtags || null,
        additionalImageUrls: post.additionalImageUrls || null,
        ownerId: post.ownerId,
        coauthors: post.coauthors,
        discoverySourceVendor: 'apify',
      });
    } catch (err) {
      if (isDeterministicPersistFailure(err)) {
        skipped += 1;
        console.error(`[processScrapeJob] skipping post ${post.postUrl} of ${job.profileId}: the database rejected it`, err);
        continue;
      }
      console.error(
        `[processScrapeJob] failed to persist post ${post.postUrl} of ${job.profileId}; stopping so the job is retried (${persisted} stored, ${skipped} skipped, ${oldestFirst.length - persisted - skipped} not stored)`,
        err
      );
      if (skipped > 0) emitOpsMetric(OpsMetric.PostPersistSkipped, skipped);
      throw err;
    }
    const { post: persistedPost, alreadyExisted } = result;
    persisted += 1;

    // Story 3.6z (AC1) — automatically enqueue a genuinely new post for extraction, subject
    // to a read-only pre-flight key-availability check. Applies uniformly to every
    // persistScrapedPosts call site, including a brand-new subscription's initial historical
    // backfill (explicit product decision, see this story's Dev Notes). One post's failure
    // here must never stop the loop or fail the whole scrape job -- mirrors this file's own
    // outer-catch isolation principle one level down, per post.
    await autoEnqueueNewPostForExtraction({ post: persistedPost, alreadyExisted }, 'processScrapeJob');
  }
  if (skipped > 0) {
    console.error(`[processScrapeJob] ${skipped} of ${oldestFirst.length} posts of ${job.profileId} were skipped (rejected by the database, not retried)`);
    emitOpsMetric(OpsMetric.PostPersistSkipped, skipped);
  }
  return persisted;
}

export interface ProcessScrapeJobOptions {
  /**
   * Rethrow a failed scrape instead of logging it. The queue worker sets this so the message stays
   * undeleted and SQS redelivers it (up to the queue's maxReceiveCount, then the DLQ); a caller with
   * no redelivery (the SQS-event-source branch, the local inline fallback) keeps AC7's log-and-continue.
   */
  rethrowOnFailure?: boolean;
}

export async function processScrapeJob(job: ScrapeTarget, options: ProcessScrapeJobOptions = {}): Promise<void> {
  const env = loadBackendEnv();
  const allScrapedPostsThisJob: ScrapedPost[] = [];
  // Only a scrape that ran to the end stamps `lastScrapedAt`. A failed or timed-out one used to stamp it
  // too, which hid the account from the next batch's SCRAPE_SKIP_RECENT_HOURS window as if it were done
  // (2026-10-23: 11 accounts silently dropped). The stamp is the batch's "done" marker, nothing else.
  let completed = false;

  async function runBackfill() {
    try {
      await backfillAccountProfileAndInferDefaultLocationSeam(job.profileId, allScrapedPostsThisJob);
    } catch (backfillErr) {
      console.error(`[processScrapeJob] backfillAccountProfileAndInferDefaultLocation failed for ${job.profileId}:`, backfillErr);
    }
  }

  try {
    const adapter = getScraperAdapter(job.platform);

    if (job.isInitialNewSubscription) {
      if (adapter.supportsNewerThanAndLimitFiltering) {
        // Actor filters by newerThan and result count server-side, so one call with the
        // seeding window (newest posts, none older than HISTORY_SEED_LOOKBACK_DAYS) returns everything the
        // retry loop would otherwise need multiple actor runs to accumulate.
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - HISTORY_SEED_LOOKBACK_DAYS);
        const newerThan = cutoffDate.toISOString();

        setApifyAuditContext(job.profileId, 'SYNC', env.scrapeQueueApifyCallTimeoutMs);
        try {
          const scrapedPosts = await adapter.getNewestPosts(
            { accountId: job.accountId, username: job.username },
            { newerThan }
          );
          allScrapedPostsThisJob.push(...scrapedPosts);
          await persistScrapedPosts(job, scrapedPosts, apifyAuditContext?.runId);
        } finally {
          clearApifyAuditContext();
        }

        await runBackfill();
        completed = true;
        return;
      }

      const uniquePostUrls = new Set<string>();
      let totalReturned = 0;

      for (const days of NEW_SUBSCRIBE_RETRY_WINDOWS_DAYS) {
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - days);
        const newerThan = cutoffDate.toISOString();

        setApifyAuditContext(job.profileId, 'SYNC', env.scrapeQueueApifyCallTimeoutMs);
        try {
          const scrapedPosts = await adapter.getNewestPosts(
            { accountId: job.accountId, username: job.username },
            { newerThan }
          );
          allScrapedPostsThisJob.push(...scrapedPosts);

          const uniqueNewPosts = scrapedPosts.filter((post) => {
            if (uniquePostUrls.has(post.postUrl)) return false;
            uniquePostUrls.add(post.postUrl);
            return true;
          });

          const persisted = await persistScrapedPosts(job, uniqueNewPosts, apifyAuditContext?.runId);
          totalReturned += scrapedPosts.length;

          if (persisted === 0 && scrapedPosts.length === 0) continue;
          if (totalReturned >= MAX_TOTAL_RETURNED || uniquePostUrls.size >= MAX_UNIQUE_NEW_POSTS) {
            break;
          }
        } finally {
          clearApifyAuditContext();
        }
      }

      await runBackfill();
      completed = true;
      return;
    }

    // Same cursor rule as the daily batch triggers (posts owned or associated, one second past the newest for
    // Apify), so this path neither re-fetches a co-authored post nor the boundary post.
    const lookbackDate = new Date();
    lookbackDate.setDate(lookbackDate.getDate() - env.scrapeInitialLookbackDays);
    const newerThan = await getScrapeCursor('APIFY', job.profileId, lookbackDate.toISOString());

    setApifyAuditContext(job.profileId, 'SYNC', env.scrapeQueueApifyCallTimeoutMs);
    try {
      const scrapedPosts = await adapter.getNewestPosts(
        { accountId: job.accountId, username: job.username },
        { newerThan }
      );
      allScrapedPostsThisJob.push(...scrapedPosts);

      await persistScrapedPosts(job, scrapedPosts, apifyAuditContext?.runId);
    } finally {
      clearApifyAuditContext();
    }

    await runBackfill();
    completed = true;
  } catch (err) {
    if (err instanceof ApifyMonthlyUsageLimitError || err instanceof ScraperCapacityExceededError) {
      // Redelivery cannot help until Apify's usage cycle resets, and each one only fills the queue and the
      // DLQ with the same refusal (2026-10-30: 105 of them). One line; the next daily batch tries again. Since Story 10.2 the
      // refusal is also REMEMBERED for the rest of the cycle, after which every queued message meets the capacity gate
      // (`ScraperCapacityExceededError`) before any call: the same "nothing started, redelivery cannot help" condition.
      console.warn(`Skipping scrape of ${job.username} (${job.profileId}): ${err.message}`);
      return;
    }
    console.error(`Error processing scrape job for account ${job.username} (${job.profileId}):`, err);
    // AC7: catch and log, but do not rethrow to prevent failing other jobs in SQS batch -- unless the
    // caller redelivers (options.rethrowOnFailure).
    if (options.rethrowOnFailure) {
      throw err;
    }
  } finally {
    if (completed) {
      try {
        await db
          .update(socialMediaAccountProfiles)
          .set({
            lastScrapedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(socialMediaAccountProfiles.id, job.profileId));
      } catch (updateErr) {
        console.error(`Failed to stamp lastScrapedAt for profile ${job.profileId}:`, updateErr);
      }
      if (allScrapedPostsThisJob.length > 0) {
        await markHistorySeeded(job.profileId);
      }
    }
  }
}
