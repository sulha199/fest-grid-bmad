import { db } from '../../db/client.js';
import { users, subscriptions, posts } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import { and, or, eq, gte, inArray, lte, isNull, not, sql } from 'drizzle-orm';
import type { RetrySituation } from '@festgrid/domain/retry';
import { loadBackendEnv } from '../../env.js';
import { postHasUsableKey } from '../posts/post-has-usable-key.js';

/** Failures that are about a key or its limits, whether or not a key is usable now. */
const KEY_SITUATIONS: RetrySituation[] = ['rate_limited', 'quota_exhausted_daily', 'invalid_credential'];
/** Failures that count as waiting for a key only when no usable key exists (with one, the vendor or the post is the cause). */
const PASSING_SITUATIONS: RetrySituation[] = ['unavailable', 'timeout'];

export async function getUsersWithStaleQueuedPosts(
  thresholdDays: number,
  thresholdCount: number,
  cooldownDays: number
): Promise<{ userId: string; email: string; name: string | null; queuedPostCount: number }[]> {
  const postsCutoff = new Date(Date.now() - thresholdDays * 24 * 60 * 60 * 1000);
  // Older posts are never requeued, so they are not "waiting" and are not counted.
  const windowStart = new Date(Date.now() - loadBackendEnv().extractionRequeueWindowDays * 24 * 60 * 60 * 1000);
  const cooldownCutoff = new Date(Date.now() - cooldownDays * 24 * 60 * 60 * 1000);

  const query = db
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      queuedPostCount: sql<number>`count(${posts.id})`.mapWith(Number),
    })
    .from(users)
    .innerJoin(subscriptions, eq(users.id, subscriptions.userId))
    .innerJoin(posts, eq(subscriptions.accountId, posts.accountId))
    .where(
      and(
        activeOnly(subscriptions),
        eq(posts.isExtracted, false),
        lte(posts.createdAt, postsCutoff),
        gte(posts.createdAt, windowStart),
        isNull(posts.extractionCursor),
        // Only what a key or a key limit holds: a post stuck for any other reason is not the key owner's to fix.
        or(
          inArray(posts.extractionFailureReason, KEY_SITUATIONS),
          and(
            or(isNull(posts.extractionFailureReason), inArray(posts.extractionFailureReason, PASSING_SITUATIONS)),
            not(postHasUsableKey())
          )
        ),
        or(
          isNull(users.lastQuotaWarningEmailSentAt),
          lte(users.lastQuotaWarningEmailSentAt, cooldownCutoff)
        )
      )
    )
    .groupBy(users.id, users.email, users.name)
    .having(sql`count(${posts.id}) >= ${thresholdCount}`);

  const result = await query;
  return result;
}
