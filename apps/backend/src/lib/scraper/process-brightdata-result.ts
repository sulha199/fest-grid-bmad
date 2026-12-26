import { db } from '../../db/client.js';
import { socialMediaAccountProfiles } from '@festgrid/database';
import { eq } from 'drizzle-orm';
import { persistScrapedPost } from '../posts/persist-scraped-post.js';
import { autoEnqueueNewPostForExtraction } from '../posts/auto-enqueue-new-post.js';
import { markPendingJobCompleted } from './brightdata-pending-jobs-store.js';
import type { BrightdataPendingJob } from './brightdata-pending-jobs-store.js';
import { mapBrightDataRecordToScrapedPost } from './brightdata-record-mapper.js';
import { markHistorySeeded } from './history-seeded-store.js';
import { recordRunNewPosts } from './run-yield-store.js';

export async function processBrightDataResult(
  pendingJob: BrightdataPendingJob,
  records: unknown[],
  scraperActorRunId?: string
): Promise<{ newPosts: number }> {
  // Posts this delivery added that were not stored before (a re-delivery of a known post is not new).
  let newPosts = 0;
  let deliveredPosts = 0;

  // Map Bright Data records to ScrapedPost format and persist each
  for (const record of records) {
    const candidate = await mapBrightDataRecordToScrapedPost(record, scraperActorRunId);
    if (!candidate) continue;
    deliveredPosts += 1;

    try {
      const persistResult = await persistScrapedPost({
        accountId: pendingJob.profileId,
        platform: 'instagram', // Bright Data adapter only handles Instagram today
        postUrl: candidate.postUrl,
        imageUrl: candidate.imageUrl || null,
        videoUrl: candidate.videoUrl || null,
        originalPostUrl: candidate.originalPostUrl || null,
        content: candidate.content,
        publishedAt: candidate.publishedAt,
        scraperActorRunId,
        locationName: candidate.locationName || null,
        ownerDisplayName: candidate.ownerDisplayName || null,
        ownerUsername: candidate.ownerUsername || null,
        hashtags: candidate.hashtags || null,
        additionalImageUrls: candidate.additionalImageUrls || null,
      });

      if (!persistResult.alreadyExisted) newPosts += 1;

      // Story 3.6z (AC1) -- auto-enqueue a genuinely new post for extraction. This async path
      // was missed when 3.6z wired only processScrapeJob, so posts persisted via the Bright Data
      // webhook (and the stale-job sweep, which reuses this function) were never extracted.
      // The helper never throws, so it cannot disturb this loop or markPendingJobCompleted.
      await autoEnqueueNewPostForExtraction(persistResult, 'processBrightDataResult');
    } catch (error) {
      console.error(`Failed to persist post from Bright Data: ${candidate.postUrl}`, error);
      // Continue processing other records
    }
  }

  // A delivered post means this scrape reached the profile's own timeline (a no-op once it is seeded).
  if (deliveredPosts > 0) {
    await markHistorySeeded(pendingJob.profileId);
  }

  // Stamp lastScrapedAt
  await db
    .update(socialMediaAccountProfiles)
    .set({ lastScrapedAt: new Date() })
    .where(eq(socialMediaAccountProfiles.id, pendingJob.profileId));

  await recordRunNewPosts(scraperActorRunId, newPosts);

  // Mark job completed
  await markPendingJobCompleted(pendingJob.id);
  return { newPosts };
}
