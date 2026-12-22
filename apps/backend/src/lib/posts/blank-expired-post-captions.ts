import { and, eq, inArray, isNotNull, isNull, ne, not, sql, type SQL } from 'drizzle-orm';
import { buildEventHasScheduleCondition, buildEventWithinCaptionRetentionCondition } from '@festgrid/graphql-select';
import { eventPosts, events, posts } from '@festgrid/database';
import { db } from '../../db/client.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';

/**
 * Story 12.8a (AD-55, AD-56, AD-40 Rule 9) -- the stored caption of a post is BLANKED (`posts.content = NULL`, never `''`) once EVERY event linked
 * to it through `event_posts`, live or soft-deleted, is past its end by 30 days. The date rule is only `buildEventWithinCaptionRetentionCondition`
 * (packages/graphql-select, the registration-retention builder with a 30-day grace); nothing here writes a second one, and no `deletedAt` filter is
 * written on the events (a soft-deleted event still counts as linked).
 *
 * A blank cannot be undone, so the post is left alone when: it has no linked event; any linked event has no schedule row (the builder reads that
 * as "past", fail closed, which is wrong here); a stepped extraction is running or paused (`extraction_cursor IS NOT NULL`) or it is not yet
 * extracted (the chain and the resume pass read the caption); the caption is already `null` (curator posts) or `''` (nothing private to blank).
 *
 * Bounded: at most `MAX_POSTS_PER_STATEMENT` posts per statement and `MAX_BATCHES_PER_RUN` statements per run (a run ends early when a statement
 * blanks nothing). Row locks only (`FOR UPDATE SKIP LOCKED`, one autocommit statement per batch), never a table lock. Database only, no vendor
 * call. The function logs nothing; the job-engine sweep logs a count.
 */
export const MAX_POSTS_PER_STATEMENT = 500;
export const MAX_BATCHES_PER_RUN = 10;

/** The whole eligibility condition: the one definition, used by both the candidate select and the write. */
function buildBlankEligibilityCondition(nowIso: string): SQL {
  const hasLinkedEvent = sql`EXISTS (SELECT 1 FROM ${eventPosts} WHERE ${eventPosts.postId} = ${posts.id})`;
  const hasEventKeepingCaption = sql`EXISTS (SELECT 1 FROM ${eventPosts} INNER JOIN ${events} ON ${events.id} = ${eventPosts.eventId} WHERE ${eventPosts.postId} = ${posts.id} AND (${buildEventWithinCaptionRetentionCondition(nowIso, events)} OR NOT ${buildEventHasScheduleCondition(events)}))`;
  return and(
    isNotNull(posts.content),
    ne(posts.content, ''),
    eq(posts.isExtracted, true),
    isNull(posts.extractionCursor),
    hasLinkedEvent,
    not(hasEventKeepingCaption)
  ) as SQL;
}

export async function blankExpiredPostCaptions(
  options: { executor?: DbExecutor; now?: Date; postIds?: readonly string[]; maxPerStatement?: number; maxBatches?: number } = {}
): Promise<number> {
  const executor = options.executor ?? db;
  const nowIso = (options.now ?? new Date()).toISOString();
  const maxPerStatement = options.maxPerStatement ?? MAX_POSTS_PER_STATEMENT;
  const maxBatches = options.maxBatches ?? MAX_BATCHES_PER_RUN;
  // An empty `postIds` means "these posts: none" (a test option), never "every post": `inArray` with no values is an error.
  if (options.postIds?.length === 0) return 0;
  let blanked = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    // `ORDER BY id` makes progress certain; the eligibility sits inside the candidate select, so a reject can only come from a race. The
    // candidates are locked (`FOR UPDATE SKIP LOCKED`): overlapping sweeps take different rows, and a post whose link a writer is inserting right
    // now (uncommitted: the foreign key holds a share lock on it) is left for the next tick. The select is a subquery of the same UPDATE, so both
    // predicates read one statement snapshot: a link that commits after that snapshot is not seen (a window of milliseconds, accepted, the
    // caption of such a post is then only recoverable by a rescrape, which the re-extract preview already does).
    const candidates = executor
      .select({ id: posts.id })
      .from(posts)
      .where(and(buildBlankEligibilityCondition(nowIso), ...(options.postIds ? [inArray(posts.id, [...options.postIds])] : [])))
      .orderBy(posts.id)
      .limit(maxPerStatement)
      .for('update', { of: posts, skipLocked: true });
    const removed = await executor
      .update(posts)
      .set({ content: null })
      .where(and(inArray(posts.id, candidates), buildBlankEligibilityCondition(nowIso)))
      .returning({ id: posts.id });
    blanked += removed.length;
    if (removed.length === 0) break;
  }
  return blanked;
}

