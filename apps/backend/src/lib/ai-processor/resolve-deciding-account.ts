import { and, eq } from 'drizzle-orm';
import { postAccountAssociations, socialMediaAccountProfiles } from '@festgrid/database';
import type { LocationDetails } from '@festgrid/shared-types';
import { db } from '../../db/client.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';

/** The profile fields the default-location inheritance decision reads (Story 11.19). */
export interface DecidingAccount {
  id: string;
  accountType: 'ORGANIZER_VENUE_EVENT' | 'PERSONAL' | 'CURATOR_GUIDE' | null;
  accountTypeStatus: 'CONFIRMED' | 'AWAITING_APPROVAL' | null;
  defaultLocation: LocationDetails | null;
}

const decidingAccountColumns = {
  id: socialMediaAccountProfiles.id,
  accountType: socialMediaAccountProfiles.accountType,
  accountTypeStatus: socialMediaAccountProfiles.accountTypeStatus,
  defaultLocation: socialMediaAccountProfiles.defaultLocation,
};

/**
 * Story 11.19 (owner answer Q8) -- the account whose kind decides whether an event without a place takes an account default
 * location: the post's `PUBLISHER` account (`post_account_associations`, AD-31) when a verified one exists, else the profile
 * `posts.account_id` (`postsAccountId`, which `persist-scraped-post` sets to the publisher or, failing that, the scraping
 * account).
 *
 * `PUBLISHER_UNKNOWN`, `COAUTHOR` and `SCRAPING_SOURCE` rows never decide: an unverified publisher is not a publisher, and a post
 * can have several scraping sources so they cannot name one account. Modelled on `resolvePostPublisherOptIn`; the partial unique
 * index `idx_post_account_associations_one_publisher_per_post` guarantees at most one `PUBLISHER` row.
 *
 * `options.strict` (Story 11.16, review): a read error is rethrown instead of swallowed, for a caller that must not mistake "could not
 * read" for "no account" (the pin-repair scripts: a transient error must never turn into a cleared pin). Off by default.
 *
 * Fails safe: a failed publisher lookup is logged once and falls back to the `posts.account_id` profile; it never fails the
 * post. Returns `null` only when even the fallback profile cannot be read (the caller then keeps the profile it already read).
 */
export async function resolveDecidingAccount(
  postId: string,
  postsAccountId: string,
  executor: DbExecutor = db,
  options: { strict?: boolean } = {}
): Promise<DecidingAccount | null> {
  try {
    const [publisher] = await executor
      .select(decidingAccountColumns)
      .from(postAccountAssociations)
      .innerJoin(socialMediaAccountProfiles, eq(postAccountAssociations.accountId, socialMediaAccountProfiles.id))
      .where(and(eq(postAccountAssociations.postId, postId), eq(postAccountAssociations.role, 'PUBLISHER')))
      .limit(1);
    if (publisher) return publisher;
  } catch (error) {
    if (options.strict) throw error;
    console.error(`[resolveDecidingAccount] publisher lookup failed for post ${postId}; using the posting account:`, error);
  }

  try {
    const [own] = await executor
      .select(decidingAccountColumns)
      .from(socialMediaAccountProfiles)
      .where(eq(socialMediaAccountProfiles.id, postsAccountId))
      .limit(1);
    return own ?? null;
  } catch (error) {
    if (options.strict) throw error;
    console.error(`[resolveDecidingAccount] posting account lookup failed for post ${postId}:`, error);
    return null;
  }
}
