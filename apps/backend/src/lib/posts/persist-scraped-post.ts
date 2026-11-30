import { db } from '../../db/client.js';
import { posts } from '@festgrid/database';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { parseImageUrlExpiry, parsePlatformPostIdentity } from '@festgrid/domain/scraper';
import { getOrCreateDiscoveredAccountProfile } from '../accounts/get-or-create-discovered-account-profile.js';
import { persistPostAccountAssociations } from './persist-post-account-associations.js';
import { emitOpsMetric, OpsMetric } from '../metrics/emit-metric.js';

interface PersistScrapedPostParams {
  accountId: string;
  platform: string;
  content: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  postUrl: string;
  originalPostUrl?: string | null;
  publishedAt: string;
  scraperActorRunId?: string;
  locationName?: string | null;
  ownerDisplayName?: string | null;
  ownerUsername?: string | null;
  hashtags?: string[] | null;
  additionalImageUrls?: string[] | null;
  /** The publisher's stable platform account ID (Apify's ScrapedPost.ownerId), Story 3.14. */
  ownerId?: string;
  /** Normalized coauthor identities (Apify's coauthorProducers), Story 3.14. */
  coauthors?: { accountId: string; username?: string }[];
  /**
   * Explicit, caller-supplied vendor label (e.g. 'apify') for discovered-identity
   * provenance tracking (Story 3.14). Deliberately NOT derived implicitly from the
   * presence of ownerId/coauthors -- see this story's Dev Notes "Design Decisions".
   */
  discoverySourceVendor?: string;
}

interface ResolvedDiscoveredIdentities {
  /** The resolved `social_media_account_profiles.id` of the publisher, if resolvable. */
  publisherProfileId?: string;
  /** The resolved `social_media_account_profiles.id`s of every coauthor that resolved successfully. */
  coauthorProfileIds: string[];
}

/**
 * Resolves publisher/coauthor identity discovery for the given post (Story 3.14
 * AC1/AC2/AC3/AC5, restructured by Story 3.15 to run before the existing-post-vs-new-post
 * branch decision and to **return** its resolved ids instead of only firing side-effect
 * writes). Runs on EVERY persistScrapedPost call -- not gated on whether the post itself
 * was newly inserted -- since lastSeen tracks "this identity was observed again," not
 * "this exact post object is new" (see Dev Notes).
 *
 * A no-op (both fields absent/empty) when neither `ownerId` nor `coauthors` is present.
 * Each `getOrCreateDiscoveredAccountProfile` call is wrapped in its own try/catch -- on
 * failure, that identity's id is simply omitted from the returned result, which is what
 * makes Story 3.15 AC3's "or when publisher resolution itself fails" fallback work with
 * zero extra branching at the call site.
 */
async function resolveDiscoveredIdentities({
  platform,
  scraperActorRunId,
  ownerId,
  ownerUsername,
  ownerDisplayName,
  coauthors,
  discoverySourceVendor,
}: {
  platform: string;
  scraperActorRunId?: string;
  ownerId?: string;
  ownerUsername?: string | null;
  ownerDisplayName?: string | null;
  coauthors?: { accountId: string; username?: string }[];
  discoverySourceVendor?: string;
}): Promise<ResolvedDiscoveredIdentities> {
  const result: ResolvedDiscoveredIdentities = { coauthorProfileIds: [] };

  if (!ownerId && !(coauthors && coauthors.length > 0)) {
    return result;
  }

  if (!discoverySourceVendor) {
    // Defensive guard against future drift -- every current call site passes
    // discoverySourceVendor whenever ownerId/coauthors is present (Task 5). This
    // should never happen in practice.
    console.error(
      `persistScrapedPost: ownerId/coauthors present but discoverySourceVendor missing for platform ${platform}; skipping identity processing`
    );
    return result;
  }

  if (ownerId) {
    try {
      const profile = await getOrCreateDiscoveredAccountProfile({
        platform,
        accountId: ownerId,
        username: ownerUsername ?? undefined,
        displayName: ownerDisplayName ?? undefined,
        vendor: discoverySourceVendor,
        runId: scraperActorRunId,
      });
      result.publisherProfileId = profile.id;
    } catch (err) {
      console.error(`Failed to get-or-create discovered account profile for publisher ${ownerId} on platform ${platform}`, err);
    }
  }

  if (coauthors && coauthors.length > 0) {
    for (const coauthor of coauthors) {
      try {
        const profile = await getOrCreateDiscoveredAccountProfile({
          platform,
          accountId: coauthor.accountId,
          username: coauthor.username,
          vendor: discoverySourceVendor,
          runId: scraperActorRunId,
        });
        result.coauthorProfileIds.push(profile.id);
      } catch (err) {
        console.error(`Failed to get-or-create discovered account profile for coauthor ${coauthor.accountId} on platform ${platform}`, err);
      }
    }
  }

  return result;
}

export async function persistScrapedPost({
  accountId,
  platform,
  content,
  imageUrl,
  videoUrl,
  postUrl,
  originalPostUrl,
  publishedAt,
  scraperActorRunId,
  locationName,
  ownerDisplayName,
  ownerUsername,
  hashtags,
  additionalImageUrls,
  ownerId,
  coauthors,
  discoverySourceVendor,
}: PersistScrapedPostParams) {
  // Resolve publisher/coauthor identities once, before the existing-post-vs-new-post
  // branch decision (Story 3.15) -- unlike Story 3.14's original placement, the
  // new-post branch below now needs the resolved publisher profile id *before* its
  // own INSERT runs (AC3: it is the FK target for posts.accountId).
  const { publisherProfileId, coauthorProfileIds } = await resolveDiscoveredIdentities({
    platform,
    scraperActorRunId,
    ownerId,
    ownerUsername,
    ownerDisplayName,
    coauthors,
    discoverySourceVendor,
  });

  // The platform identity is derived once: it is both the second lookup key below and the value the
  // insert stores. (platform, platformPostType, platformPostId) is unique (`posts_platform_post_identity_idx`),
  // and one post has several URL forms (host with or without `www.`, trailing slash, query string, the
  // `/<username>/p/<id>/` form), so a URL miss does not mean the post is new.
  const { platformPostId, platformPostType } = parsePlatformPostIdentity({ postUrl, originalPostUrl });

  const existing = await findExistingPost({ platform, postUrl, originalPostUrl, platformPostId, platformPostType });
  if (existing) {
    return finishExistingPost({
      post: existing,
      imageUrl,
      videoUrl,
      accountId,
      publisherProfileId,
      coauthorProfileIds,
      scraperActorRunId,
    });
  }

  // 2. If absent, insert a new row. `ON CONFLICT DO NOTHING` without a target covers BOTH unique
  // constraints (`post_url` and the partial identity index), so a concurrent writer of the same post,
  // under the same URL or another form of it, makes this insert a no-op instead of throwing. (A targeted
  // clause would have to repeat the index's WHERE predicate and would name only one of the two.)
  const imageUrlExpiresAt = parseImageUrlExpiry(imageUrl);

  // New-post branch only (AC3): posts.accountId resolves to the verified canonical
  // publisher profile id when the vendor owner identity was present and resolved
  // successfully, falling back to today's scraping-account value (the caller-supplied
  // `accountId`) otherwise. `accountId` itself is left untouched -- it is still needed
  // below as the SCRAPING_SOURCE association target regardless of what wins here.
  const insertValues = {
    accountId: publisherProfileId ?? accountId,
    platform,
    content,
    imageUrl,
    videoUrl,
    postUrl,
    originalPostUrl,
    publishedAt: new Date(publishedAt),
    scraperActorRunId,
    locationName,
    ownerDisplayName,
    ownerUsername,
    hashtags,
    imageUrlExpiresAt,
    additionalImageUrls,
    platformPostId,
    platformPostType,
  };

  let inserted: typeof posts.$inferSelect | undefined;
  try {
    inserted = await insertPostOrNothing(insertValues);
  } catch (err) {
    // Graceful FK error handling (AC7 per Story 3-4j): catch FK violations and log without rethrowing
    const dbErr = err as any;
    if (dbErr?.code === '23503') {
      console.warn(
        `FK constraint violation inserting post ${postUrl} with runId ${scraperActorRunId}; retrying without run link`,
        err
      );
      try {
        inserted = await insertPostOrNothing({ ...insertValues, scraperActorRunId: null });
      } catch (retryErr) {
        console.error(`Failed to persist post ${postUrl} on fallback without run link`, retryErr);
        throw retryErr;
      }
    } else {
      throw err;
    }
  }

  if (!inserted) {
    // Lost a race: another writer stored this post (by URL or by identity) between our lookup and our
    // insert. Resolve to the winner's row and take the already-existed branch -- no PostsSaved metric and no
    // second AI job for a post this call did not create.
    const winner = await findExistingPost({ platform, postUrl, originalPostUrl, platformPostId, platformPostType });
    if (!winner) {
      // The conflicting row vanished again (deleted between the conflict and this select). Surfacing it
      // lets the caller's retry path handle it; never continue with an undefined post.
      throw new Error(`persistScrapedPost: insert of ${postUrl} conflicted but no existing post could be found`);
    }
    return finishExistingPost({
      post: winner,
      imageUrl,
      videoUrl,
      accountId,
      publisherProfileId,
      coauthorProfileIds,
      scraperActorRunId,
    });
  }

  await persistPostAccountAssociations({
    postId: inserted.id,
    scrapingAccountId: accountId,
    publisherAccountId: publisherProfileId,
    coauthorAccountIds: coauthorProfileIds,
    scraperActorRunId,
  });

  // IDEA-096: the vendor-agnostic "is data arriving" signal the PostsSaved alarm watches.
  emitOpsMetric(OpsMetric.PostsSaved);

  return {
    post: inserted,
    alreadyExisted: false,
  };
}

/** Inserts the post; returns the new row, or undefined when a unique constraint (URL or identity) already holds it. */
async function insertPostOrNothing(values: typeof posts.$inferInsert): Promise<typeof posts.$inferSelect | undefined> {
  const [row] = await db.insert(posts).values(values).onConflictDoNothing().returning();
  return row;
}

/**
 * Finds the stored post for a scraped one. Deterministic order: `postUrl` (unique), then `originalPostUrl`, then the platform identity. The two
 * could name different rows (a legacy row without identity, or a URL stored under another form), and the
 * URL row is the one this post was already attached to. The identity lookup runs only when the identity is
 * complete, which is exactly the partial index's predicate.
 */
async function findExistingPost({
  platform,
  postUrl,
  originalPostUrl,
  platformPostId,
  platformPostType,
}: {
  platform: string;
  postUrl: string;
  originalPostUrl?: string | null;
  platformPostId: string | null;
  platformPostType: string | null;
}): Promise<typeof posts.$inferSelect | undefined> {
  // Strict order, one query each, so two rows that match different keys never depend on row order:
  // postUrl, then originalPostUrl, then the identity.
  const byPostUrl = await db
    .select()
    .from(posts)
    .where(eq(posts.postUrl, postUrl))
    .limit(1)
    .then((rows) => rows[0]);
  if (byPostUrl) return byPostUrl;

  if (originalPostUrl) {
    const byOriginalUrl = await db
      .select()
      .from(posts)
      .where(eq(posts.originalPostUrl, originalPostUrl))
      .orderBy(asc(posts.id))
      .limit(1)
      .then((rows) => rows[0]);
    if (byOriginalUrl) return byOriginalUrl;
  }

  if (platformPostId === null || platformPostType === null) return undefined;

  // Instagram's `p`, `reel` and `reels` permalinks share one shortcode space, and the two vendors do not agree
  // on the type of one reel (Bright Data `/reel/<code>/`, Apify `/p/<code>/`), so the type is not part of what
  // makes two scraped posts the same post. Rows of more than one type may already exist: prefer the exact type,
  // then the others in a fixed order, then id.
  const types = equivalentPostTypes(platform, platformPostType);
  const matches = await db
    .select()
    .from(posts)
    .where(and(eq(posts.platform, platform), inArray(posts.platformPostType, types), eq(posts.platformPostId, platformPostId)))
    .orderBy(asc(posts.id));
  matches.sort((a, b) => types.indexOf(a.platformPostType ?? '') - types.indexOf(b.platformPostType ?? ''));
  return matches[0];
}

const INSTAGRAM_PERMALINK_TYPES = ['p', 'reel', 'reels'];

/** The permalink types that name the same post as `type` on `platform`, `type` itself first. */
function equivalentPostTypes(platform: string, type: string): string[] {
  if (platform !== 'instagram' || !INSTAGRAM_PERMALINK_TYPES.includes(type)) return [type];
  return [type, ...INSTAGRAM_PERMALINK_TYPES.filter((t) => t !== type)];
}

/** The already-existed branch: media backfill patch, association rows, `alreadyExisted: true`. */
async function finishExistingPost({
  post: found,
  imageUrl,
  videoUrl,
  accountId,
  publisherProfileId,
  coauthorProfileIds,
  scraperActorRunId,
}: {
  post: typeof posts.$inferSelect;
  imageUrl?: string | null;
  videoUrl?: string | null;
  accountId: string;
  publisherProfileId?: string;
  coauthorProfileIds: string[];
  scraperActorRunId?: string;
}) {
  let post = found;
  const backfillPatch: Record<string, unknown> = {};
  if (!post.videoUrl && videoUrl) {
    backfillPatch.videoUrl = videoUrl;
  }
  if (!post.imageUrl && imageUrl) {
    backfillPatch.imageUrl = imageUrl;
    backfillPatch.imageUrlExpiresAt = parseImageUrlExpiry(imageUrl);
  }

  if (Object.keys(backfillPatch).length > 0) {
    const [updated] = await db
      .update(posts)
      .set(backfillPatch)
      .where(eq(posts.id, post.id))
      .returning();
    post = updated;
  }

  // Already-existed branch: post.accountId is never touched here (unchanged, matches
  // AC3's "for new posts" framing and the existing backfillPatch mechanism's scope).
  // The resolved identities are still written to the association table (AC2/AC4/AC5).
  await persistPostAccountAssociations({
    postId: post.id,
    scrapingAccountId: accountId,
    publisherAccountId: publisherProfileId,
    coauthorAccountIds: coauthorProfileIds,
    scraperActorRunId,
  });

  return {
    post,
    alreadyExisted: true,
  };
}
