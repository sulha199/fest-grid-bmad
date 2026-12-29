import { and, eq, exists, inArray, or, sql, type SQL } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { apiKeys, postAccountAssociations, posts, subscriptions } from '@festgrid/database';
import { db } from '../../db/client.js';

/**
 * The SQL form of `hasAvailableApiKeyForPost`, for selections over many posts: true for a `posts` row when an active subscriber of its
 * owner or of any associated account has a valid Gemini key. Both must change together (the test compares them).
 * Built with the query builder, not raw SQL (AD-31 Rule 4's ratchet on `post_account_associations`).
 */
export function postHasUsableKey(): SQL {
  const associatedAccountIds = db
    .select({ id: postAccountAssociations.accountId })
    .from(postAccountAssociations)
    .where(eq(postAccountAssociations.postId, posts.id));

  return exists(
    db
      .select({ one: sql`1` })
      .from(subscriptions)
      .innerJoin(apiKeys, eq(apiKeys.userId, subscriptions.userId))
      .where(
        and(
          activeOnly(subscriptions),
          activeOnly(apiKeys),
          eq(apiKeys.provider, 'gemini'),
          eq(apiKeys.isValid, true),
          or(eq(subscriptions.accountId, posts.accountId), inArray(subscriptions.accountId, associatedAccountIds))
        )
      )
  );
}
