// Accounts resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { Resolvers } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { posts, userLocations, socialMediaAccountProfiles, subscriptions, defaultLocationChangeRequests, accountVotes } from '@festgrid/database';
import { buildOptimizedDrizzleSelect, activeOnly } from '@festgrid/graphql-select';
import { requireAuth, requireModerator, type GraphQLContext } from '../../lib/auth/context.js';
import { eq, count, sql, and, desc, inArray, notInArray, or, lt, isNotNull, ilike } from 'drizzle-orm';
import { lookupAccountProfile, isScrapableAccountType, computeIsScrapeInProgress } from '@festgrid/domain/scraper';
import { postsAssociatedWithAccount } from '../../lib/posts/posts-associated-with-account.js';
import { findProfileByUsername } from '../../lib/accounts/find-profile-by-username.js';
import { resolveProfileByUsername } from '../../lib/accounts/resolve-profile-by-username.js';
import { postExtractionStatusCondition, withExtractionStatus } from '../../lib/posts/post-extraction-status.js';
import { loadAccountActivity, type AccountActivity } from '../../lib/accounts/load-account-activity.js';
import type { SocialMediaAccountProfileParent, SubscriptionParent } from '../../lib/graphql-mappers.js';
import { resolveLocationInputMode, InvalidUserLocationInputError } from '@festgrid/domain/user-locations';
import { resolveLocation, resolveAdminRegion } from '../../lib/geolocation/adapter.js';
import { GraphQLError, type GraphQLResolveInfo } from 'graphql';
import { SUPPORTED_PLATFORMS, SubscriptionCapReachedError, type ScrapablePlatform, type SupportedPlatform } from '@festgrid/domain/subscriptions';
import { ScraperCapacityExceededError, ApifyRequestTimeoutError, resolveScrapeHandle } from '@festgrid/domain';
import { subscribeToAccount as subscribeToAccountFn } from '../../lib/subscriptions/subscribe-to-account.js';
import { restoreSubscription } from '../../lib/subscriptions/restore-subscription.js';
import { verifyAccountProfileForDiscovery } from '../../lib/accounts/verify-account-profile-for-discovery.js';
import { triggerScrapeForAccount } from '../../lib/scraper/trigger-scrape-for-account.js';
import { decideInitialOrIncrementalNewerThan } from '../../lib/scraper/decide-initial-or-incremental-scrape.js';
import { loadBackendEnv } from '../../env.js';
import { applyDefaultLocationChange } from '../../lib/accounts/apply-default-location-change.js';
import { formatLocationDetails } from './shared.js';

/**
 * Story 10.3 (AC7): the typed cap refusal becomes the GraphQL error `SUBSCRIPTION_CAP_REACHED` with the three numbers in
 * `extensions` (the refusal screen and the upgrade call to action are Story 10.3a). Any other error is returned as is.
 */
export function toSubscriptionCapGraphQLError(err: unknown): unknown {
  if (err instanceof SubscriptionCapReachedError) {
    return new GraphQLError(err.message, {
      extensions: {
        code: 'SUBSCRIPTION_CAP_REACHED',
        activeCount: err.activeCount,
        reservedCount: err.reservedCount,
        cap: err.cap,
      },
    });
  }
  return err;
}

export function formatSubscription(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    accountId: row.accountId,
    isNewlyAdded: row.isNewlyAdded,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * One account-activity lookup per Subscription row per request: `isInactive`, `activityState` and
 * `latestPostAt` all read it, and a single query selecting all three would otherwise run three times.
 */
export const isSupportedPlatform = (platform: string): platform is SupportedPlatform =>
  (SUPPORTED_PLATFORMS as readonly string[]).includes(platform);

export function subscriptionActivity(parent: SubscriptionParent): Promise<AccountActivity> {
  parent.__activity ??= loadAccountActivity(parent.accountId);
  return parent.__activity;
}

export const accountsTypes = {
  // The GraphQL type is named `Subscription`, which codegen treats as the root subscription type (its
  // fields would need `subscribe`/`resolve`), so these ordinary field resolvers are cast to that slot.
  Subscription: {
    account: async (parent: SubscriptionParent, _args: unknown, _context: GraphQLContext, info: GraphQLResolveInfo) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.accountId));

      const profile = rows[0] as SocialMediaAccountProfileParent | undefined;
      if (!profile) {
        throw new GraphQLError('Profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      if (profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }

      return profile;
    },
    // Posts the user can still select on the manual extract screen: every post the account owns or is
    // associated with that is Pending or Attempt failed (PRD 3.10; a failed post used to read as Pending).
    pendingExtractionCount: async (parent: SubscriptionParent) => {
      const rows = await db.select({ count: count() })
        .from(posts)
        .where(
          and(
            postsAssociatedWithAccount(parent.accountId),
            postExtractionStatusCondition(['PENDING', 'ATTEMPT_FAILED'], loadBackendEnv().postExtractionClaimTtlMinutes)
          )
        );
      return rows[0]?.count ?? 0;
    },
    // The three fields below share one lookup per subscription row within a request.
    isInactive: async (parent: SubscriptionParent) => (await subscriptionActivity(parent)).state === 'INACTIVE',
    activityState: async (parent: SubscriptionParent) => (await subscriptionActivity(parent)).state,
    latestPostAt: async (parent: SubscriptionParent) => {
      const { newestPostAt } = await subscriptionActivity(parent);
      return newestPostAt ? newestPostAt.toISOString() : null;
    },
  } as unknown as Resolvers['Subscription'],
  SocialMediaAccountProfile: {
    hasPendingDefaultLocationReview: async (parent) => {
      const rows = await db.select({ id: defaultLocationChangeRequests.id })
        .from(defaultLocationChangeRequests)
        .where(
          and(
            eq(defaultLocationChangeRequests.accountId, parent.id),
            inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL'])
          )
        )
        .limit(1);
      return rows.length > 0;
    },
    isScrapeInProgress: async (parent) => {
      const rows = await db.select({
        scrapeTriggeredAt: socialMediaAccountProfiles.scrapeTriggeredAt,
        lastScrapedAt: socialMediaAccountProfiles.lastScrapedAt,
      })
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.id))
        .limit(1);

      const profile = rows[0];
      if (!profile || !profile.scrapeTriggeredAt) {
        return false;
      }

      const env = loadBackendEnv();
      return computeIsScrapeInProgress(
        { scrapeTriggeredAt: profile.scrapeTriggeredAt, lastScrapedAt: profile.lastScrapedAt },
        parseInt(env.scrapeInProgressTimeoutHours || '3', 10)
      );
    },
  },
  RankedAccountVote: {
    profile: async (parent, _, context, info) => {
      if (parent.profile) {
        return parent.profile;
      }
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, (parent.accountId || parent.profileId) as string));
      
      const profile = rows[0] as SocialMediaAccountProfileParent | undefined;
      if (profile && profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }
      return (profile || null) as SocialMediaAccountProfileParent;
    }
  },
  AccountVote: {
    createdAt: (parent) => parent.createdAt instanceof Date ? parent.createdAt.toISOString() : parent.createdAt,
    deletedAt: (parent) => parent.deletedAt instanceof Date ? parent.deletedAt.toISOString() : (parent.deletedAt || null),
  },
} satisfies Resolvers;

export const accountsQueries = {
    mySubscriptions: async (_, __, context) => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(subscriptions)
        .where(and(eq(subscriptions.userId, authUser.userId), activeOnly(subscriptions)))
        .orderBy(desc(subscriptions.createdAt));
      return rows.map(row => formatSubscription(row));
    },
    postsByAccount: async (_, { accountId, cursor, limit, onlyUnextracted, statuses }, context) => {
      const authUser = requireAuth(context);

      // Security Scope Check: Caller must have an active subscription to the account
      const subRows = await db.select({ id: subscriptions.id })
        .from(subscriptions)
        .where(and(
          eq(subscriptions.userId, authUser.userId),
          eq(subscriptions.accountId, accountId),
          activeOnly(subscriptions)
        ))
        .limit(1);

      if (subRows.length === 0) {
        throw new GraphQLError('No active subscription to this account', {
          extensions: { code: 'FORBIDDEN' }
        });
      }

      const qLimit = limit ?? 20;
      // Posts owned by the account, plus posts whose scrape ran under it but are stored under a
      // twin profile of the same platform account (see posts-associated-with-account.ts).
      const conditions = [postsAssociatedWithAccount(accountId)];
      // Manual extraction only lists posts still awaiting extraction (PRD 3.10); the filter runs in
      // SQL so cursor pages stay full instead of being thinned out by client-side hiding.
      if (onlyUnextracted) {
        conditions.push(eq(posts.isExtracted, false));
      }
      // PRD 3.10 status filter (multi-select). Omitted or empty means every status.
      const claimTtlMinutes = loadBackendEnv().postExtractionClaimTtlMinutes;
      if (Array.isArray(statuses) && statuses.length > 0) {
        conditions.push(postExtractionStatusCondition(statuses, claimTtlMinutes));
      }
      // Keyset cursor "<publishedAt ISO>|<post id>": id breaks ties between posts sharing a
      // timestamp so a page boundary never skips one. A bare ISO cursor (no "|") is still accepted.
      // The comparison uses typed column helpers: a Date interpolated into a raw sql`` template is
      // rejected by the postgres driver, which made every "next page" request fail.
      if (cursor) {
        const [cursorTime, cursorId] = cursor.split('|');
        const cursorDate = new Date(cursorTime);
        if (Number.isNaN(cursorDate.getTime())) {
          throw new GraphQLError('Invalid cursor', { extensions: { code: 'BAD_REQUEST' } });
        }
        conditions.push(
          cursorId
            ? or(lt(posts.publishedAt, cursorDate), and(eq(posts.publishedAt, cursorDate), lt(posts.id, cursorId)))!
            : lt(posts.publishedAt, cursorDate)
        );
      }

      const postsRows = await db.select()
        .from(posts)
        .where(and(...conditions))
        .orderBy(desc(posts.publishedAt), desc(posts.id))
        .limit(qLimit + 1);

      const hasMore = postsRows.length > qLimit;
      const items = hasMore ? postsRows.slice(0, qLimit) : postsRows;
      const lastItem = items[items.length - 1];
      const nextCursor = hasMore ? `${lastItem.publishedAt.toISOString()}|${lastItem.id}` : null;

      const itemsWithStatus = await withExtractionStatus(items, claimTtlMinutes);
      return {
        items: itemsWithStatus.map(p => ({
          ...p,
          publishedAt: p.publishedAt.toISOString(),
          extractionNextAttemptAt: p.extractionNextAttemptAt?.toISOString() ?? null
        })),
        nextCursor,
        hasMore
      };
    },
    socialMediaAccountProfileByUsername: async (_, { platform, username }, context, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const row = await resolveProfileByUsername(platform, username, {
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      });

      const profile = row as SocialMediaAccountProfileParent | undefined;
      if (!profile) return null;

      if (profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }

      return profile;
    },
    rankedVoteAccounts: async (_, { nearMe, locationPreferenceId }, context, info) => {
      const activeSubs = await db.select({ accountId: subscriptions.accountId })
        .from(subscriptions)
        .where(activeOnly(subscriptions));
      const excludedAccountIds = activeSubs.map(s => s.accountId);

      let userId: string | null = null;
      try {
        const authUser = requireAuth(context);
        userId = authUser.userId;
      } catch {
        // Not authenticated
      }

      let locationPref: typeof userLocations.$inferSelect | null = null;
      if (nearMe && locationPreferenceId && userId) {
        const [loc] = await db.select().from(userLocations)
          .where(and(eq(userLocations.id, locationPreferenceId), eq(userLocations.userId, userId), activeOnly(userLocations)));
        if (loc) {
          locationPref = loc;
        }
      }

      const conditions = [activeOnly(accountVotes)];
      if (excludedAccountIds.length > 0) {
        conditions.push(notInArray(accountVotes.accountId, excludedAccountIds));
      }

      let rows;
      if (locationPref) {
        const callerLat = locationPref.latitude;
        const callerLng = locationPref.longitude;
        const callerRadiusKm = locationPref.radius / 1000;

        const distanceSql = sql`6371 * acos(LEAST(1, GREATEST(-1,
          cos(radians(${callerLat})) * cos(radians(${userLocations.latitude})) *
          cos(radians(${userLocations.longitude}) - radians(${callerLng})) +
          sin(radians(${callerLat})) * sin(radians(${userLocations.latitude}))
        )))`;

        const voterWeights = db.select({
          userId: userLocations.userId,
          weight: sql<number>`MAX(CASE WHEN ${distanceSql} <= ${callerRadiusKm} THEN 10 ELSE 1 END)`.as('weight')
        })
        .from(userLocations)
        .where(activeOnly(userLocations))
        .groupBy(userLocations.userId)
        .as('voter_weights');

        rows = await db.select({
          accountId: accountVotes.accountId,
          voteCount: sql<number>`count(${accountVotes.id})::int`,
          weightedScore: sql<number>`SUM(COALESCE(${voterWeights.weight}, 1))::int`,
          userVoteId: userId ? sql<string | null>`MAX(CASE WHEN ${accountVotes.userId} = ${userId} THEN ${accountVotes.id}::text ELSE NULL END)` : sql<string | null>`NULL`,
        })
        .from(accountVotes)
        .leftJoin(voterWeights, eq(accountVotes.userId, voterWeights.userId))
        .where(and(...conditions))
        .groupBy(accountVotes.accountId)
        .orderBy(desc(sql`SUM(COALESCE(${voterWeights.weight}, 1))`), desc(sql`count(${accountVotes.id})`));
      } else {
        rows = await db.select({
          accountId: accountVotes.accountId,
          voteCount: sql<number>`count(${accountVotes.id})::int`,
          userVoteId: userId ? sql<string | null>`MAX(CASE WHEN ${accountVotes.userId} = ${userId} THEN ${accountVotes.id}::text ELSE NULL END)` : sql<string | null>`NULL`,
        })
        .from(accountVotes)
        .where(and(...conditions))
        .groupBy(accountVotes.accountId)
        .orderBy(desc(sql`count(${accountVotes.id})`));
      }

      const result = [];
      for (const row of rows) {
        const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, row.accountId));
        // Demand-gated discovery (Story 3.17, AC1): exclude a profile that hasn't yet earned
        // isVerifiedForDiscovery from this broad ranked-discovery surface.
        if (profile && profile.isVerifiedForDiscovery) {
          if (profile.defaultLocation) {
            profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
          }
          result.push({
            profile: profile,
            voteCount: row.voteCount,
            userVoteId: row.userVoteId,
          });
        }
      }
      return result;
    },
    voteRegionBreakdown: async (_, { accountId }, context) => {
      const votes = await db.select({
        userId: accountVotes.userId,
        latitude: userLocations.latitude,
        longitude: userLocations.longitude,
        locationDetails: userLocations.locationDetails,
      })
      .from(accountVotes)
      .leftJoin(userLocations, and(eq(accountVotes.userId, userLocations.userId), activeOnly(userLocations)))
      .where(and(eq(accountVotes.accountId, accountId), activeOnly(accountVotes)));

      const voterLocationsMap = new Map<string, { latitude: number; longitude: number; city?: string; province?: string }>();
      for (const row of votes) {
        if (row.latitude !== null && row.longitude !== null && !voterLocationsMap.has(row.userId)) {
          const details = row.locationDetails;
          voterLocationsMap.set(row.userId, {
            latitude: row.latitude,
            longitude: row.longitude,
            city: details?.city,
            province: details?.province,
          });
        }
      }

      const bucketsMap = new Map<string, number>();
      for (const [_, loc] of voterLocationsMap.entries()) {
        let city = loc.city;
        let province = loc.province;
        if (!city || !province) {
          const resolved = await resolveAdminRegion({ latitude: loc.latitude, longitude: loc.longitude });
          city = resolved.city;
          province = resolved.province;
        }

        if (city && province && city !== 'Unknown' && province !== 'Unknown') {
          const label = `${city}, ${province}`;
          bucketsMap.set(label, (bucketsMap.get(label) || 0) + 1);
        }
      }

      const result = [];
      for (const [label, count] of bucketsMap.entries()) {
        if (count >= 5) {
          result.push({ label, voterCount: count });
        }
      }

      return result;
    },
    votedAccountSuggestions: async (_, { query }, context) => {
      const authUser = requireAuth(context);

      const activeSubs = await db.select({ accountId: subscriptions.accountId })
        .from(subscriptions)
        .where(activeOnly(subscriptions));
      const excludedAccountIds = activeSubs.map(s => s.accountId);

      const conditions = [activeOnly(accountVotes), eq(socialMediaAccountProfiles.isVerifiedForDiscovery, true)];
      if (excludedAccountIds.length > 0) {
        conditions.push(notInArray(accountVotes.accountId, excludedAccountIds));
      }

      const profileConditions = [];
      if (query) {
        profileConditions.push(
          or(
            ilike(socialMediaAccountProfiles.username, `%${query}%`),
            ilike(socialMediaAccountProfiles.displayName, `%${query}%`),
            ilike(socialMediaAccountProfiles.platform, `%${query}%`)
          )
        );
      }

      const votesQuery = db.select({
        accountId: accountVotes.accountId,
        voteCount: sql<number>`count(${accountVotes.id})::int`,
        userVoteId: sql<string | null>`MAX(CASE WHEN ${accountVotes.userId} = ${authUser.userId} THEN ${accountVotes.id}::text ELSE NULL END)`,
      })
      .from(accountVotes)
      .innerJoin(socialMediaAccountProfiles, eq(accountVotes.accountId, socialMediaAccountProfiles.id))
      .where(and(
        ...conditions,
        ...(profileConditions.length > 0 ? profileConditions : [])
      ))
      .groupBy(accountVotes.accountId)
      .orderBy(desc(sql`count(${accountVotes.id})`));

      const rows = await votesQuery;

      const result = [];
      for (const row of rows) {
        const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, row.accountId));
        if (profile) {
          if (profile.defaultLocation) {
            profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
          }
          result.push({
            profile: profile,
            voteCount: row.voteCount,
            userVoteId: row.userVoteId,
          });
        }
      }
      return result;
    },
} satisfies NonNullable<Resolvers['Query']>;

export const accountsMutations = {
    subscribeToAccount: async (_, { input }, context) => {
      // Only moderators follow accounts (owner, 2026-12-25). Unfollowing stays open to the owner of the row.
      const authUser = requireModerator(context);
      const platform = input.platform.toLowerCase();
      if (!isSupportedPlatform(platform)) {
        throw new GraphQLError('Unsupported platform', { extensions: { code: 'BAD_REQUEST' } });
      }
      try {
        const result = await subscribeToAccountFn({
          userId: authUser.userId,
          platform,
          accountId: input.accountId,
          profile: {
            username: input.username,
            displayName: input.displayName,
          },
        });
        return {
          subscription: formatSubscription(result.subscription),
          alreadySubscribed: result.alreadySubscribed,
        };
      } catch (err) {
        if (err instanceof ScraperCapacityExceededError) {
          throw new GraphQLError(err.message, {
            extensions: { code: 'SCRAPER_CAPACITY_EXCEEDED' },
          });
        }
        throw toSubscriptionCapGraphQLError(err);
      }
    },
    removeSubscription: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      const existingRows = await db.select().from(subscriptions)
        .where(and(eq(subscriptions.id, id), eq(subscriptions.userId, authUser.userId)));
      
      if (existingRows.length === 0) {
        throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Subscription is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(subscriptions)
          .set({ deletedAt: new Date(), updatedAt: new Date() })
          .where(eq(subscriptions.id, id))
          .returning();
        return formatSubscription(updated);
      } else if (action === 'RESTORE') {
        // Restoring is following again: moderators only, like subscribeToAccount.
        requireModerator(context);
        if (existing.deletedAt === null) {
          throw new GraphQLError('Subscription is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        // Story 10.3: restoring makes a subscription active again, so the cap applies (FR122).
        let restored;
        try {
          restored = await restoreSubscription(authUser.userId, id);
        } catch (err) {
          throw toSubscriptionCapGraphQLError(err);
        }
        if (!restored) {
          throw new GraphQLError('Subscription is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        return formatSubscription(restored);
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
    triggerAccountScrape: async (_, { accountId }, context) => {
      // Manual post selection is for moderators only (owner, 2026-12-25).
      const authUser = requireModerator(context);

      // 1. Check that the user has an active subscription to this account
      const activeSubRows = await db.select()
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, authUser.userId),
            eq(subscriptions.accountId, accountId),
            activeOnly(subscriptions)
          )
        )
        .limit(1);

      if (activeSubRows.length === 0) {
        throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
      }

      // 2. Get the account profile
      const profileRows = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId))
        .limit(1);

      if (profileRows.length === 0) {
        throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const profile = profileRows[0];

      // Gate check: same rule as the daily batch and the subscribe-time cascade -- never-classified,
      // or CONFIRMED as an organizer/venue/event or curator/guide (Story 3.4o).
      if (!isScrapableAccountType(profile.accountType, profile.accountTypeStatus)) {
        throw new GraphQLError('Scraping is not allowed for this account type.', {
          extensions: { code: 'FORBIDDEN' },
        });
      }

      // 3. Re-check isScrapeInProgress server-side (shared with Subscription.activityState via
      // computeIsScrapeInProgress -- see AD-34-adjacent decide-initial-or-incremental-scrape.ts
      // for the other half of this shared decision, also used by the moderator-resolution
      // scrape trigger below).
      const env = loadBackendEnv();
      const scrapeInProgressTimeoutHours = parseInt(env.scrapeInProgressTimeoutHours || '3', 10);

      const isScrapeInProgress = computeIsScrapeInProgress(
        { scrapeTriggeredAt: profile.scrapeTriggeredAt, lastScrapedAt: profile.lastScrapedAt },
        scrapeInProgressTimeoutHours
      );

      if (isScrapeInProgress) {
        throw new GraphQLError('Scrape already in progress for this account.', {
          extensions: { code: 'SCRAPE_ALREADY_IN_PROGRESS' },
        });
      }

      // 4. Decide branch: count posts to determine if initial or incremental
      const { isInitialScrape, newerThan } = await decideInitialOrIncrementalNewerThan(accountId);

      // 5. Build ScrapeTarget and trigger the cascade
      const scrapeTarget = {
        profileId: profile.id,
        platform: profile.platform as ScrapablePlatform,
        accountId: profile.accountId,
        username: resolveScrapeHandle(profile),
        isInitialNewSubscription: isInitialScrape,
      };

      try {
        await triggerScrapeForAccount(scrapeTarget, newerThan);
      } catch (err) {
        if (err instanceof ScraperCapacityExceededError) {
          throw new GraphQLError(err.message, {
            extensions: { code: 'SCRAPER_CAPACITY_EXCEEDED' },
          });
        }
        throw err;
      }

      return {
        triggered: true,
        isInitialScrape,
      };
    },
    setAccountDefaultLocation: async (_, { accountId, input, asModeratorCorrection }, context, info) => {
      try {
        const authUser = requireAuth(context);
        // AC15: mirrors editAccountDefaultLocation's AD-11 additive-auth shape exactly --
        // the calling page decides via the explicit asModeratorCorrection intent flag, not
        // an ambient role check. A non-moderator passing the flag still needs the
        // subscription (defense in depth).
        const isModerator = authUser.role === 'moderator' && asModeratorCorrection === true;

        // 1. Look up caller's active subscription to accountId only if not a moderator
        if (!isModerator) {
          const activeSubRows = await db.select()
            .from(subscriptions)
            .where(
              and(
                eq(subscriptions.userId, authUser.userId),
                eq(subscriptions.accountId, accountId),
                activeOnly(subscriptions)
              )
            );

          if (activeSubRows.length === 0) {
            throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
          }
        }

        // 2. Look up the social_media_account_profiles row by id = accountId
        const profileRows = await db.select()
          .from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        if (profileRows.length === 0) {
          throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const profile = profileRows[0];

        // 3. If defaultLocation is already non-null, throw INVALID_STATE_TRANSITION
        if (profile.defaultLocation !== null) {
          throw new GraphQLError('Default location already set', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        // 4. Call resolveLocationInputMode(input)
        const mode = resolveLocationInputMode(input);
        if (!mode) {
          throw new GraphQLError('Address or coordinates required', { extensions: { code: 'BAD_REQUEST' } });
        }

        let resolved;
        if (mode.kind === 'ADDRESS') {
          resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
        } else if (mode.kind === 'PLACE_ID') {
          resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
        } else {
          resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
        }

        // 5. Update social_media_account_profiles set default_location = resolved
        await db.update(socialMediaAccountProfiles)
          .set({
            defaultLocation: resolved,
          })
          .where(eq(socialMediaAccountProfiles.id, accountId));

        // 6. Return the updated profile with defaultLocation formatted via formatLocationDetails
        const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
        const rows = await db.select({
          ...requestedFields,
          id: socialMediaAccountProfiles.id,
        }).from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
        if (updatedProfile && updatedProfile.defaultLocation) {
          updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
        }

        return updatedProfile;
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    editAccountDefaultLocation: async (_, { accountId, input, asModeratorCorrection }, context, info) => {
      try {
        const authUser = requireAuth(context);
        // Which mutation semantics apply is decided by the calling page (via the explicit
        // asModeratorCorrection intent flag), not by the caller's role alone -- a moderator
        // editing their own subscription's default location from /settings/subscriptions
        // (which never passes this flag) still goes through the ordinary subscriber/review
        // flow below. Role is still required as a defense-in-depth check: a non-moderator
        // caller cannot self-grant the moderator path just by passing the flag.
        const isModerator = authUser.role === 'moderator' && asModeratorCorrection === true;

        // 1. Look up caller's active subscription to accountId only if not a moderator
        if (!isModerator) {
          const activeSubRows = await db.select()
            .from(subscriptions)
            .where(
              and(
                eq(subscriptions.userId, authUser.userId),
                eq(subscriptions.accountId, accountId),
                activeOnly(subscriptions)
              )
            );

          if (activeSubRows.length === 0) {
            throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
          }
        }

        // 2. Look up the social_media_account_profiles row by id = accountId
        const profileRows = await db.select()
          .from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        if (profileRows.length === 0) {
          throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
        }

        const profile = profileRows[0];

        // 3. If defaultLocation is null, throw INVALID_STATE_TRANSITION
        if (profile.defaultLocation === null || profile.defaultLocation === undefined) {
          throw new GraphQLError('No default location set yet', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        const previousLocation = profile.defaultLocation;

        // 4. Call resolveLocationInputMode(input)
        const mode = resolveLocationInputMode(input);
        if (!mode) {
          throw new GraphQLError('Address or coordinates required', { extensions: { code: 'BAD_REQUEST' } });
        }

        let resolved;
        if (mode.kind === 'ADDRESS') {
          resolved = await resolveLocation({ kind: 'ADDRESS', address: mode.address });
        } else if (mode.kind === 'PLACE_ID') {
          resolved = await resolveLocation({ kind: 'PLACE_ID', placeId: mode.placeId });
        } else {
          resolved = await resolveLocation({ kind: 'COORDINATES', coordinates: { latitude: mode.latitude, longitude: mode.longitude } });
        }

        const newLocation = resolved;

        const result = await applyDefaultLocationChange({
          accountId,
          newLocation,
          previousLocation,
          changedByUserId: authUser.userId,
          changeSource: isModerator ? 'MODERATOR' : 'USER',
          accountDisplayName: profile.displayName,
        });

        if (!result.applied) {
          throw new GraphQLError('Failed to apply default location change', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        // 8. Return the updated profile with defaultLocation formatted via formatLocationDetails
        const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
        const rows = await db.select({
          ...requestedFields,
          id: socialMediaAccountProfiles.id,
        }).from(socialMediaAccountProfiles)
          .where(eq(socialMediaAccountProfiles.id, accountId));

        const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
        if (updatedProfile && updatedProfile.defaultLocation) {
          updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
        }

        return updatedProfile;
      } catch (err) {
        if (err instanceof InvalidUserLocationInputError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }
    },
    clearAccountDefaultLocation: async (_, { accountId }, context, info) => {
      // Moderator-only, no subscriber path -- clearing has no subscriber-facing equivalent
      // anywhere in the product (see Story 4.9 Dev Notes). Mirrors setImageStorageOptIn's shape.
      requireModerator(context);

      // 1. Look up the social_media_account_profiles row by id = accountId
      const profileRows = await db.select()
        .from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      if (profileRows.length === 0) {
        throw new GraphQLError('Account profile not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const profile = profileRows[0];

      // 2. If defaultLocation is already null, throw INVALID_STATE_TRANSITION -- mirrors
      // setAccountDefaultLocation's own symmetric check (its mirror-image).
      if (profile.defaultLocation === null || profile.defaultLocation === undefined) {
        throw new GraphQLError('No default location set yet', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      // 3. Inside one transaction: null the defaultLocation and supersede every still-open
      // defaultLocationChangeRequests row for this account -- mirroring
      // applyDefaultLocationChange's own superseding-transaction pattern (AD-11 rule 3,
      // generalized here to the clear action). Deliberately does NOT call
      // applyDefaultLocationChange() and does NOT insert a new defaultLocationChangeRequests
      // row for the clear itself -- that table's newLocation column is NOT NULL and a clear
      // has no new location value to log (user-confirmed tradeoff, see Story 4.9 Dev Notes).
      await db.transaction(async (tx) => {
        // Conditional on the location still being set: the non-null check above ran outside this
        // transaction, so a concurrent clear (or an edit landing in between) must not be
        // silently overwritten -- no row back means the state changed under us.
        const cleared = await tx.update(socialMediaAccountProfiles)
          .set({ defaultLocation: null, updatedAt: new Date() })
          .where(and(
            eq(socialMediaAccountProfiles.id, accountId),
            isNotNull(socialMediaAccountProfiles.defaultLocation)
          ))
          .returning({ id: socialMediaAccountProfiles.id });

        if (cleared.length === 0) {
          throw new GraphQLError('No default location set yet', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }

        await tx.update(defaultLocationChangeRequests)
          .set({ status: 'SUPERSEDED' })
          .where(
            and(
              eq(defaultLocationChangeRequests.accountId, accountId),
              inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL'])
            )
          );
      });

      // 4. Return the updated profile with defaultLocation formatted via formatLocationDetails
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, accountId));

      const updatedProfile = rows[0] as SocialMediaAccountProfileParent;
      if (updatedProfile && updatedProfile.defaultLocation) {
        updatedProfile.defaultLocation = formatLocationDetails(updatedProfile.defaultLocation);
      }

      return updatedProfile;
    },
    markSubscriptionViewed: async (_, { subscriptionId }, context) => {
      const authUser = requireAuth(context);
      const [updated] = await db.update(subscriptions)
        .set({ isNewlyAdded: false })
        .where(and(eq(subscriptions.id, subscriptionId), eq(subscriptions.userId, authUser.userId)))
        .returning();
      if (!updated) {
        throw new GraphQLError('Subscription not found', { extensions: { code: 'NOT_FOUND' } });
      }
      return formatSubscription(updated);
    },
    castVote: async (_, { input }, context) => {
      const authUser = requireAuth(context);
      
      let accountId = input.accountId;
      
      if (!accountId) {
        if (!input.platform || !input.handleOrUrl) {
          throw new GraphQLError('accountId or platform + handleOrUrl required', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        const platform = input.platform.toLowerCase();
        if (!isSupportedPlatform(platform)) {
          throw new GraphQLError('Unsupported platform', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        let lookupResult;
        try {
          lookupResult = await lookupAccountProfile(platform, input.handleOrUrl);
        } catch (err) {
          if (err instanceof ApifyRequestTimeoutError) {
            throw new GraphQLError(err.message, { extensions: { code: 'SCRAPE_TIMEOUT' } });
          }
          throw new GraphQLError('Failed to lookup account profile', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        if (!lookupResult) {
          throw new GraphQLError('Account profile lookup failed or account not found on platform', { extensions: { code: 'BAD_REQUEST' } });
        }
        
        // STOPGAP (BUG-059): reuse a profile a user already created from a typed handle instead of
        // adding a numeric-keyed twin for the same platform account.
        const handleKeyedProfile = await findProfileByUsername(
          platform,
          lookupResult.username,
          { handleKeyedOnly: true }
        );
        const [profile] = handleKeyedProfile && handleKeyedProfile.accountId !== lookupResult.accountId
          ? [handleKeyedProfile]
          : await db.insert(socialMediaAccountProfiles)
          .values({
            platform: input.platform.toLowerCase(),
            accountId: lookupResult.accountId,
            username: lookupResult.username,
            displayName: lookupResult.displayName,
            profileImageUrl: lookupResult.profileImageUrl || null,
          })
          .onConflictDoUpdate({
            target: [socialMediaAccountProfiles.platform, socialMediaAccountProfiles.accountId],
            set: {
              username: lookupResult.username,
              displayName: lookupResult.displayName,
              profileImageUrl: lookupResult.profileImageUrl || null,
              updatedAt: new Date(),
            }
          })
          .returning();
          
        accountId = profile.id;
      } else {
        const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, accountId));
        if (!profile) {
          throw new GraphQLError('Social media account profile not found', { extensions: { code: 'NOT_FOUND' } });
        }
      }
      
      const existingVote = await db.select().from(accountVotes)
        .where(and(eq(accountVotes.userId, authUser.userId), eq(accountVotes.accountId, accountId)));

      let voteResult;
      if (existingVote.length > 0) {
        const vote = existingVote[0];
        if (vote.deletedAt !== null) {
          const [updated] = await db.update(accountVotes)
            .set({ deletedAt: null, createdAt: new Date() })
            .where(eq(accountVotes.id, vote.id))
            .returning();
          voteResult = { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
        } else {
          voteResult = { ...vote, createdAt: vote.createdAt.toISOString(), deletedAt: null };
        }
      } else {
        const [newVote] = await db.insert(accountVotes)
          .values({
            userId: authUser.userId,
            accountId: accountId,
          })
          .returning();
        voteResult = { ...newVote, createdAt: newVote.createdAt.toISOString(), deletedAt: null };
      }

      // Casting a vote is a "real demand" signal for discovery (Story 3.17, AC1) -- flip
      // isVerifiedForDiscovery false -> true via the same shared helper subscribeToAccount uses
      // (Story 3.16, AC4). Runs once, after the vote write and on all three outcomes (new vote /
      // reactivated vote / idempotent no-op): the flip is one-way, so it must never be committed
      // for a vote that failed to land. If this call fails after the vote persisted, a retry
      // takes the no-op branch above and re-runs it. The return value isn't needed here
      // (castVote returns the vote row, not the profile).
      await verifyAccountProfileForDiscovery(accountId);

      return voteResult;
    },
    withdrawVote: async (_, { id, action }, context) => {
      const authUser = requireAuth(context);
      
      const existingVote = await db.select().from(accountVotes)
        .where(and(eq(accountVotes.id, id), eq(accountVotes.userId, authUser.userId)));
        
      if (existingVote.length === 0) {
        throw new GraphQLError('Vote not found', { extensions: { code: 'NOT_FOUND' } });
      }
      
      const vote = existingVote[0];
      if (action === 'DELETE') {
        if (vote.deletedAt !== null) {
          throw new GraphQLError('Vote has already been withdrawn', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(accountVotes)
          .set({ deletedAt: new Date() })
          .where(eq(accountVotes.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: updated.deletedAt ? updated.deletedAt.toISOString() : null };
      } else if (action === 'RESTORE') {
        if (vote.deletedAt === null) {
          throw new GraphQLError('Vote is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        const [updated] = await db.update(accountVotes)
          .set({ deletedAt: null })
          .where(eq(accountVotes.id, id))
          .returning();
        return { ...updated, createdAt: updated.createdAt.toISOString(), deletedAt: null };
      }
      throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
    },
} satisfies NonNullable<Resolvers['Mutation']>;
