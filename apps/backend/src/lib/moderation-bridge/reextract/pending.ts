/**
 * The posts waiting for a Claude re-read (owner decision 2026-12-28), which the daily run of the `moderator-reextract-event` skill works
 * through: the recent posts the automatic extraction could not finish. Computed from stored data, so there is no queue to fill:
 *
 * - `stuck`: the answer was still cut off after every rerun (usually the model repeating one value);
 * - `dead_images`: its image links died before it was ever read, so the requeue set it aside (the export fetches fresh images);
 * - `over_limit`: extracted, but the model counted more events than the per-post limit and than were kept.
 *
 * A post leaves it once Claude has re-read it, which leaves one `extraction_audit_logs` row under `CLAUDE_REREAD_MODEL`.
 */
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, notExists, notInArray, or, sql } from 'drizzle-orm';
import { extractionAuditLogs, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { computeClaimCutoff, isPostGroupingReason } from '@festgrid/domain/posts';
import { db } from '../../../db/client.js';
import { loadBackendEnv } from '../../../env.js';
import { writeExtractionAuditLog } from '../../ai-processor/write-extraction-audit-log.js';
import { markPostExtracted } from '../../posts/mark-post-extracted.js';

export const CLAUDE_REREAD_MODEL = 'claude-reread';

/** What Claude found when it wrote no event: the post announces none, or its images and caption could not be read. */
export const DISMISS_OUTCOMES = ['no_events', 'unreadable'] as const;
export type DismissOutcome = (typeof DISMISS_OUTCOMES)[number];

export interface PendingReread {
  postId: string;
  reason: 'stuck' | 'dead_images' | 'over_limit';
  /** The most events the model ever counted for the post; null when it never said. */
  claimedEvents: number | null;
  extractedEvents: number;
}

export async function findPendingRereads({
  limit,
  exclude = [],
  now = new Date(),
}: {
  limit: number;
  /** Posts this run already handled or had to leave: a queue of newest first would return them again and again. */
  exclude?: readonly string[];
  now?: Date;
}): Promise<PendingReread[]> {
  const env = loadBackendEnv();
  const windowStart = new Date(now.getTime() - env.extractionRequeueWindowDays * 24 * 60 * 60 * 1000);
  const claimCutoff = computeClaimCutoff(env.postExtractionClaimTtlMinutes, now);
  // Written out with table names: in a select list Drizzle drops them from column references, which would compare the audit row to itself.
  const claimed = sql<number | null>`(select max(extraction_audit_logs.min_event_count) from extraction_audit_logs where extraction_audit_logs.post_id = posts.id)`;

  const stuck = and(
    eq(posts.isExtracted, false),
    inArray(posts.extractionFailureReason, ['truncated', 'image_expired']),
    isNull(posts.extractionNextAttemptAt),
    or(isNull(posts.queuedForExtractionAt), lt(posts.queuedForExtractionAt, claimCutoff))
  );
  const overLimit = and(
    eq(posts.isExtracted, true),
    sql`${claimed} > ${env.maxExtractedEventsPerPost}`,
    sql`${claimed} > coalesce(${posts.extractedEventCount}, 0)`
  );

  const rows = await db
    .select({
      postId: posts.id,
      isExtracted: posts.isExtracted,
      failureReason: posts.extractionFailureReason,
      claimedEvents: claimed,
      extractedEvents: posts.extractedEventCount,
    })
    .from(posts)
    .where(
      and(
        gte(posts.createdAt, windowStart),
        // A preview and an apply find the post by its shortcode.
        isNotNull(posts.platformPostId),
        isNull(posts.extractionCursor),
        or(stuck, overLimit),
        exclude.length ? notInArray(posts.id, [...exclude]) : undefined,
        notExists(
          db
            .select({ one: sql`1` })
            .from(extractionAuditLogs)
            .where(and(eq(extractionAuditLogs.postId, posts.id), eq(extractionAuditLogs.geminiModel, CLAUDE_REREAD_MODEL)))
        )
      )
    )
    .orderBy(desc(posts.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    postId: row.postId,
    reason: row.isExtracted ? 'over_limit' : row.failureReason === 'image_expired' ? 'dead_images' : 'stuck',
    claimedEvents: row.claimedEvents === null ? null : Number(row.claimedEvents),
    extractedEvents: row.extractedEvents ?? 0,
  }));
}

/**
 * Records that Claude re-read a post, which takes it out of the queue. A post the automatic extraction never finished is finished here:
 * marked extracted like any other, and a curator account's caption is removed (Story 3.4o). `unreadable` changes nothing but the queue.
 * All or nothing; the row that takes the post out of the queue is written last. Returns false, having written nothing, when an
 * extraction job holds the post right now: that job finishes it, or leaves it in the queue.
 */
export async function recordClaudeReread(
  post: typeof posts.$inferSelect,
  result: { eventCount: number; groupingReason?: string | null; dismissed?: DismissOutcome }
): Promise<boolean> {
  const groupingReason = result.groupingReason ?? null;
  const claimCutoff = computeClaimCutoff(loadBackendEnv().postExtractionClaimTtlMinutes, new Date());
  const finish = !post.isExtracted && result.dismissed !== 'unreadable';

  return db.transaction(async (tx) => {
    if (finish) {
      const [free] = await tx
        .select({ type: socialMediaAccountProfiles.accountType })
        .from(posts)
        .innerJoin(socialMediaAccountProfiles, eq(socialMediaAccountProfiles.id, posts.accountId))
        .where(and(eq(posts.id, post.id), or(isNull(posts.queuedForExtractionAt), lt(posts.queuedForExtractionAt, claimCutoff))))
        .for('update', { of: posts });
      if (!free) return false;
      await markPostExtracted(post.id, tx);
      await tx
        .update(posts)
        .set({
          queuedForExtractionAt: null,
          extractionPartial: false,
          ...(result.dismissed ? { extractedEventCount: 0 } : {}),
          ...(free.type === 'CURATOR_GUIDE' ? { content: null } : {}),
        })
        .where(eq(posts.id, post.id));
    }
    await writeExtractionAuditLog(
      {
        postId: post.id,
        geminiModel: CLAUDE_REREAD_MODEL,
        isEvent: result.eventCount > 0,
        hasFaceImage: null,
        faceImageCount: null,
        minEventCount: null,
        actualEventCount: result.eventCount,
        groupingReason: groupingReason !== null && isPostGroupingReason(groupingReason) ? groupingReason : null,
        eventsCompleteness: [],
        aiImageInput: 'original_mode_off',
      },
      tx
    );
    return true;
  });
}
