// Extraction resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import '../../lib/job-engine/register-job-retry-starters.js'; // side effect, as in the former single file
import { randomUUID } from 'node:crypto';
import { Resolvers } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { posts, apiKeys, subscriptions } from '@festgrid/database';
import { activeOnly, getRequestedFieldNames } from '@festgrid/graphql-select';
import { requireAuth, requireModerator } from '../../lib/auth/context.js';
import { eq, and, inArray, or } from 'drizzle-orm';
import { getScraperAdapter, detectPlatformFromUrl } from '@festgrid/domain/scraper';
import { applyPostReextraction, toGraphQLApplySummary } from '../../lib/extraction/apply-post-reextraction.js';
import { ACCOUNT_NOT_SCRAPABLE_MESSAGE, SCRAPE_IN_PROGRESS_MESSAGE, isOwnerAccountScrapable } from '../../lib/scraper/post-scrape-gate.js';
import { claimPostUrlScrape } from '../../lib/scraper/post-url-scrape-lease.js';
import { EXTRACT_FROM_URL_LIMIT, EXTRACT_FROM_URL_OPERATION } from '../../lib/rate-limit/user-action-limits.js';
import { getPostAccessAccountIds } from '../../lib/posts/posts-associated-with-account.js';
import { withExtractionStatus } from '../../lib/posts/post-extraction-status.js';
import { selectApiKey } from '@festgrid/domain/ai-gateway';
import { fetchCandidateKeys } from '../../lib/ai-gateway/usage-store.js';
import { startManualExtractionJob, getManualExtractionJobStatus } from '../../lib/extraction/manual-extraction-job.js';
import { startPostReextractionPreview } from '../../lib/extraction/start-post-reextraction-preview.js';
import { assertJobsFilterAllowed, readActiveJobs, readJobById, readMyJobsPage, type JobViewer } from '../../lib/job-engine/read-jobs.js';
import { retryJob } from '../../lib/job-engine/retry-job.js';
import { acknowledgeJobEnded, countJobsFinishedSinceLastOpened, markJobsOpened } from '../../lib/job-engine/job-notice-state.js';
import { getReextractPreviewJobStatus } from '../../lib/extraction/reextract-preview-job.js';
import { GraphQLError } from 'graphql';
import { isCycleElapsed } from '@festgrid/domain';
import { PostAlreadyExtractedError, PostNotFoundError, PostAlreadyQueuedError, postGroupingReasonToGraphQL, isPostGroupingReason, REEXTRACT_APPLY_WINDOW_MS, type ReextractionPreviewResult } from '@festgrid/domain/posts';
import { loadBackendEnv } from '../../env.js';
import { enqueuePostForProcessing } from '../../lib/posts/enqueue-post-for-processing.js';
import { takeUserActionSlot, decodeActorRunCursor, encodeActorRunCursor } from './shared.js';

// Story 17.3 (D5, D7): per-user daily caps on the two mutations that cost something or write freely. Moderators are exempt (they re-extract in
// bulk; PRD 3.9.1). The role is the one `requireAuth` returned; the user id is never an argument. A limiter database error propagates.
export const EXTRACT_RATE_LIMITED_MESSAGE = 'The daily limit for reading post links is reached. Try again tomorrow.';

export const extractionQueries = {
    job: async (_, { id }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      return readJobById({ userId: authUser.userId, role: authUser.role }, id, { info });
    },
    myJobs: async (_, { filter, onlyEnded, first, after }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      const viewer: JobViewer = { userId: authUser.userId, role: authUser.role };
      assertJobsFilterAllowed(viewer, filter);
      const offset = decodeActorRunCursor(after);
      const page = await readMyJobsPage(
        viewer,
        { filter, onlyEnded, first, offset },
        { info, path: 'edges.node' },
        { wantsTotal: getRequestedFieldNames(info).has('totalCount') }
      );
      const edges = page.jobs.map((node, idx) => ({ node, cursor: encodeActorRunCursor(offset + idx + 1) }));
      return {
        edges,
        pageInfo: { hasNextPage: page.hasNextPage, endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null },
        totalCount: page.totalCount,
      };
    },
    activeJobs: async (_, { filter, subject, endedWithinMinutes }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      const viewer: JobViewer = { userId: authUser.userId, role: authUser.role };
      assertJobsFilterAllowed(viewer, filter);
      return readActiveJobs(viewer, { filter, subject, endedWithinMinutes }, { info });
    },
    jobsFinishedSinceLastOpened: async (_, __, context): Promise<number> => {
      const authUser = requireAuth(context);
      return countJobsFinishedSinceLastOpened(authUser.userId);
    },
    extractionJob: async (_, { id }, context): Promise<any> => {
      const authUser = requireAuth(context);
      const job = await getManualExtractionJobStatus(id, authUser.userId);
      // A re-extract preview (AD-40) is read through `postReextractionPreview`, not as a correction.
      if (!job || job.mode === 'REEXTRACT_PREVIEW') {
        throw new GraphQLError('Extraction job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      return job;
    },
    postReextractionPreview: async (_, { id }, context): Promise<any> => {
      const moderator = requireModerator(context);
      // Story 10.6: a preview lives on the engine job (`reextract-post`) or on a manual job; one read serves both.
      const job = await getReextractPreviewJobStatus(id, moderator.userId);
      if (!job) {
        throw new GraphQLError('Extraction job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      // A correction job is read through `extractionJob`; its id here is a wrong id, in any state.
      if (job.mode !== 'REEXTRACT_PREVIEW') {
        throw new GraphQLError('Extraction job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      const result = job.data as ReextractionPreviewResult | null;
      return {
        status: job.status,
        preview: result
          ? {
              ...result,
              // A job finished before BUG-099 shipped has no image counts: 0 of 0 shows no warning.
              imagesAvailable: result.imagesAvailable ?? 0,
              imagesSent: result.imagesSent ?? 0,
              // AD-40 Apply: offered while the extraction is still kept, unapplied, and young enough.
              applicable:
                job.status === 'SUCCEEDED' &&
                result.postStored &&
                Boolean(result.extracted) &&
                result.extracted!.events.length > 0 &&
                !result.applied &&
                Date.now() - (job.completedAt?.getTime() ?? 0) <= REEXTRACT_APPLY_WINDOW_MS,
              applied: result.applied ? toGraphQLApplySummary(result.applied) : null,
              groupingReason:
                result.groupingReason && isPostGroupingReason(result.groupingReason)
                  ? postGroupingReasonToGraphQL(result.groupingReason)
                  : null,
              // Story 12.1: a preview finished before the registration options existed has no field: served as an empty list.
              events: result.events.map((e) => ({ ...e, registrationOptions: e.registrationOptions ?? [], dedup: { ...e.dedup, tier: e.dedup.tier.toUpperCase() } })),
            }
          : null,
        errorCode: job.errorCode,
        errorMessage: job.errorMessage,
      };
    },
    myExtractionQuota: async (_, __, context) => {
      const authUser = requireAuth(context);

      const keysRows = await db.select().from(apiKeys)
        .where(and(
          eq(apiKeys.userId, authUser.userId),
          eq(apiKeys.provider, 'gemini'),
          activeOnly(apiKeys)
        ));

      const env = loadBackendEnv();
      const cycleDays = env.apiKeyUsageCycleDays;
      const now = new Date();

      let used = 0;
      for (const row of keysRows) {
        const isElapsed = isCycleElapsed(row.usageCycleResetAt.toISOString(), cycleDays, now);
        used += isElapsed ? 0 : row.usageCount;
      }

      const limit = keysRows.length * env.geminiPostsPerKeyPerCycle;
      const remaining = Math.max(0, limit - used);

      return {
        limit,
        used,
        remaining
      };
    },
} satisfies NonNullable<Resolvers['Query']>;

export const extractionMutations = {
    retryJob: async (_, { jobId }, context, info): Promise<any> => {
      const authUser = requireAuth(context);
      const viewer: JobViewer = { userId: authUser.userId, role: authUser.role };
      return retryJob(viewer, jobId, info);
    },
    markJobsOpened: async (_, __, context): Promise<boolean> => {
      const authUser = requireAuth(context);
      return markJobsOpened(authUser.userId);
    },
    acknowledgeJobEnded: async (_, { jobId }, context): Promise<boolean> => {
      const authUser = requireAuth(context);
      return acknowledgeJobEnded(authUser.userId, jobId);
    },
    extractEventDataFromUrl: async (_, { url }, context) => {
      const authUser = requireAuth(context);

      // Story 4.2b -- only the synchronous pre-checks run here (same branching, same error codes
      // as Story 4.2a). The Gemini call -- and the pre-AI face blur that must precede it -- runs
      // in the AI Lambda (process-manual-extraction-job.ts), which this mutation hands off to.

      // 1. Dual-lookup posts table
      const existingPostRows = await db
        .select()
        .from(posts)
        .where(or(eq(posts.postUrl, url), eq(posts.originalPostUrl, url)))
        .limit(1);

      if (existingPostRows.length > 0) {
        // Existing-post path
        const post = existingPostRows[0];
        // null = cleared for privacy; '' is a real, empty caption.
        if (post.content == null) {
          return {
            errorCode: 'EXTRACTION_FAILED',
            errorMessage: 'The source post content has been removed for privacy compliance.',
          };
        }
        // Story 17.3 (D5): the job start is the cost; refusals above spend no slot.
        if (!(await takeUserActionSlot(authUser, EXTRACT_FROM_URL_OPERATION, EXTRACT_FROM_URL_LIMIT))) {
          return { errorCode: 'RATE_LIMITED', errorMessage: EXTRACT_RATE_LIMITED_MESSAGE };
        }
        return startManualExtractionJob(authUser.userId, url, {
          message: {
            postId: post.id,
            accountId: post.accountId,
            content: post.content,
            imageUrl: post.imageUrl ?? undefined,
            postUrl: post.postUrl,
            publishedAt: post.publishedAt.toISOString(),
          },
          existingPostAccountId: post.accountId,
        });
      }

      // New-post path
      const platform = detectPlatformFromUrl(url);
      if (!platform) {
        return {
          errorCode: 'UNSUPPORTED_PLATFORM',
          errorMessage: 'This URL is not from a supported platform.',
        };
      }

      // NO_API_KEY Pre-Check
      const candidates = await fetchCandidateKeys('gemini', [authUser.userId]);
      const chosenKey = selectApiKey(candidates, 'TIER_1_USER_SPECIFIC');
      if (!chosenKey) {
        return {
          errorCode: 'NO_API_KEY',
          errorMessage: 'Contribute your own Gemini API key to use this feature.',
        };
      }

      // Story 17.3 (D5): the scrape is the cost; the slot comes before the lease, so a refused call claims nothing.
      if (!(await takeUserActionSlot(authUser, EXTRACT_FROM_URL_OPERATION, EXTRACT_FROM_URL_LIMIT))) {
        return { errorCode: 'RATE_LIMITED', errorMessage: EXTRACT_RATE_LIMITED_MESSAGE };
      }

      // FIND-110 -- one scrape of this URL at a time (shared with the moderator re-extract). A busy
      // lease means another request is fetching it right now; this one does not scrape again.
      const lease = await claimPostUrlScrape(url);
      if (!lease) {
        return {
          errorCode: 'SCRAPE_IN_PROGRESS',
          errorMessage: SCRAPE_IN_PROGRESS_MESSAGE,
        };
      }

      try {
        const adapter = getScraperAdapter(platform);
        let scrapedPost;
        try {
          scrapedPost = await adapter.getPostByUrl(url);
          if (!scrapedPost) {
            return {
              errorCode: 'SCRAPE_FAILED',
              errorMessage: 'Could not retrieve content from the provided URL.',
            };
          }
        } catch (err) {
          console.error(`Failed to scrape post from URL ${url}:`, err);
          return {
            errorCode: 'SCRAPE_FAILED',
            errorMessage: 'Could not retrieve content from the provided URL.',
          };
        }

        // AD-34 -- an unknown URL cannot be gated before the scrape, so the account it returned is
        // looked up now. A known personal / awaiting-classification account refuses the post: no
        // job is started and nothing the scrape returned is kept.
        if (!(await isOwnerAccountScrapable(platform, { username: scrapedPost.ownerUsername, ownerId: scrapedPost.ownerId }))) {
          return {
            errorCode: 'ACCOUNT_NOT_SCRAPABLE',
            errorMessage: ACCOUNT_NOT_SCRAPABLE_MESSAGE,
          };
        }

        return await startManualExtractionJob(authUser.userId, url, {
          message: {
            postId: randomUUID(),
            accountId: '',
            content: scrapedPost.content,
            imageUrl: scrapedPost.imageUrl ?? undefined,
            postUrl: scrapedPost.postUrl,
            publishedAt: scrapedPost.publishedAt,
            // BUG-099 -- the carousel slides after the cover; they were dropped here, so a correction
            // of a multi-slide post read the first image only.
            additionalImageUrls: scrapedPost.additionalImageUrls,
          },
        });
      } finally {
        await lease.release();
      }
    },
    previewPostReextraction: async (_, { postId, url }, context): Promise<any> => {
      const moderator = requireModerator(context);
      if ((postId ? 1 : 0) + (url ? 1 : 0) !== 1) {
        throw new GraphQLError('Provide exactly one of postId or url', { extensions: { code: 'BAD_REQUEST' } });
      }
      return startPostReextractionPreview(moderator.userId, { postId, url });
    },
    applyPostReextraction: async (_, { jobId }, context): Promise<any> => {
      const moderator = requireModerator(context);
      const applied = await applyPostReextraction(moderator.userId, jobId);
      if ('errorCode' in applied) return applied;
      return { summary: toGraphQLApplySummary(applied.summary) };
    },
    selectPostsForExtraction: async (_, { postIds }, context) => {
      // Manual post selection is for moderators only (owner, 2026-12-25).
      const authUser = requireModerator(context);

      if (postIds.length === 0) {
        return [];
      }

      // Quota check
      const keysRows = await db.select().from(apiKeys)
        .where(and(
          eq(apiKeys.userId, authUser.userId),
          eq(apiKeys.provider, 'gemini'),
          activeOnly(apiKeys)
        ));
      const env = loadBackendEnv();
      const cycleDays = env.apiKeyUsageCycleDays;
      const now = new Date();

      let used = 0;
      for (const row of keysRows) {
        const isElapsed = isCycleElapsed(row.usageCycleResetAt.toISOString(), cycleDays, now);
        used += isElapsed ? 0 : row.usageCount;
      }

      const limit = keysRows.length * env.geminiPostsPerKeyPerCycle;
      const remainingQuota = Math.max(0, limit - used);

      if (postIds.length > remainingQuota) {
        throw new GraphQLError('Selection exceeds remaining API quota', {
          extensions: { code: 'QUOTA_EXHAUSTED' }
        });
      }

      // Security Check: hold active subscriptions for all submitted post accounts
      const submitPosts = await db.select({ id: posts.id, accountId: posts.accountId })
        .from(posts)
        .where(inArray(posts.id, postIds));

      if (submitPosts.length !== postIds.length) {
        throw new GraphQLError('One or more posts not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const activeSubs = await db.select({ accountId: subscriptions.accountId })
        .from(subscriptions)
        .where(and(eq(subscriptions.userId, authUser.userId), activeOnly(subscriptions)));
      
      const subAccountIds = new Set(activeSubs.map(s => s.accountId));
      const postAccessAccountIds = await getPostAccessAccountIds(submitPosts);
      for (const post of submitPosts) {
        const reachableVia = postAccessAccountIds.get(post.id) ?? new Set([post.accountId]);
        if (![...reachableVia].some((id) => subAccountIds.has(id))) {
          throw new GraphQLError('No active subscription to this account', {
            extensions: { code: 'FORBIDDEN' }
          });
        }
      }

      const enqueueResults = await Promise.allSettled(
        // AD-52 Rule 6: a moderator's selection starts a failed post's attempts over.
        postIds.map((id: string) => enqueuePostForProcessing(id, { resetLedger: true }).then(() => id))
      );

      const succeededIds: string[] = [];
      const failures: { postId: string; error: unknown }[] = [];
      enqueueResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          succeededIds.push(result.value);
        } else {
          failures.push({ postId: postIds[index], error: result.reason });
        }
      });

      for (const failure of failures) {
        console.error('Failed to enqueue post for extraction', failure);
      }

      if (succeededIds.length === 0) {
        const err = failures[0]?.error;
        if (err instanceof PostAlreadyExtractedError) {
          throw new GraphQLError('Post has already been extracted', { extensions: { code: 'BAD_REQUEST' } });
        }
        if (err instanceof PostNotFoundError) {
          throw new GraphQLError('Post not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (err instanceof PostAlreadyQueuedError) {
          throw new GraphQLError('Post is already queued for extraction', { extensions: { code: 'CONFLICT' } });
        }
        throw err;
      }

      const updatedPosts = await withExtractionStatus(
        await db.select().from(posts).where(inArray(posts.id, succeededIds)),
        loadBackendEnv().postExtractionClaimTtlMinutes
      );
      return updatedPosts.map(p => ({
        ...p,
        publishedAt: p.publishedAt.toISOString(),
        extractionNextAttemptAt: p.extractionNextAttemptAt?.toISOString() ?? null
      }));
    },
} satisfies NonNullable<Resolvers['Mutation']>;
