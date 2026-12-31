// Moderation resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { refreshEventDerivedFields } from '../../lib/events/refresh-event-derived-fields.js';
import { Resolvers, type UnprocessedPayloadSource } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { events, schedules, posts, socialMediaAccountProfiles, defaultLocationChangeRequests, corrections, reports, unprocessedScraperPayloads, parserVersionRegistry, scraperActorRuns, accountTypeClassificationReviews, eventMatchCandidates } from '@festgrid/database';
import { buildOptimizedDrizzleSelect, activeOnly } from '@festgrid/graphql-select';
import { requireAuth, requireModerator } from '../../lib/auth/context.js';
import { deleteRegistrationPhonesOfEvent, removeLinkOptionsNotListed } from '../../lib/events/registration-options.js';
import { eq, ne, count, sql, asc, and, desc, inArray, or, gte, lte, isNull, ilike, type SQL } from 'drizzle-orm';
import { isNotificationOwedAfterWrite } from '../../lib/events/event-notification-eligibility.js';
import { notifyNewEvent } from '../../lib/events/notify-new-event.js';
import { DATE_PRECISIONS } from '@festgrid/shared-types';
import { isScrapableAccountType, computeIsScrapeInProgress } from '@festgrid/domain/scraper';
import { SUBMIT_CORRECTION_LIMIT, SUBMIT_CORRECTION_OPERATION } from '../../lib/rate-limit/user-action-limits.js';
import type { EventGroupParent, SocialMediaAccountProfileParent } from '../../lib/graphql-mappers.js';
import { GraphQLError, type GraphQLResolveInfo } from 'graphql';
import { validateCorrectionConsistency, ProposedEventCorrection, getCancelledReportWindowCutoff, shouldSoftDeleteFromCancelledReports, DEFAULT_CANCELLED_REPORT_THRESHOLD, DEFAULT_CANCELLED_REPORT_WINDOW_DAYS, sanitizeEventLinks, classifyStage, DedupDecisionClueError } from '@festgrid/domain/events';
import { addOutboundLinkBlock, listOutboundLinkBlocks, setOutboundLinkBlockDeleted, type OutboundLinkBlockRow } from '../../lib/outbound-links/outbound-link-blocks.js';
import { type ScrapablePlatform } from '@festgrid/domain/subscriptions';
import { matchesChildrensDataKeywordFilter, buildCorrectionClassificationText, resolveScrapeHandle } from '@festgrid/domain';
import { triggerScrapeForAccount } from '../../lib/scraper/trigger-scrape-for-account.js';
import { decideInitialOrIncrementalNewerThan } from '../../lib/scraper/decide-initial-or-incremental-scrape.js';
import { compileValidator } from '../../validation/validate.js';
import { proposedEventCorrectionSchema } from '../../validation/proposed-event-correction.schema.js';
import { loadBackendEnv } from '../../env.js';
import { sendDangerousReportModeratorAlerts } from '../../lib/notifications/send-dangerous-report-moderator-alerts.js';
import { replayActorRun } from '../../lib/scraper/replay-actor-run.js';
import { EventGroupInvalidInputError, EventGroupInvalidStateError, EventGroupNotFoundError, changeGroupKind, detachMember, dissolveGroup, markGroupReviewed, renameGroup } from '../../lib/event-groups/event-group-writer.js';
import { readEventGroupById, readEventGroupsForReview, type EventGroupReview } from '../../lib/event-groups/read-event-groups.js';
import { undoEventMerge as undoEventMergeWrite, EventMergeInvalidStateError, EventMergeNotFoundError, EventMergeAlreadyUndoneError } from '../../lib/events/merge-events.js';
import { resolveSuggestedMatch, SuggestedMatchNotFoundError, SuggestedMatchNotPendingError, SuggestedMatchInvalidActionError } from '../../lib/events/resolve-suggested-match.js';
import { EVENT_FIELD_DEPENDENCIES, takeUserActionSlot, EVENT_SELECT_OPTIONS, formatLocationDetails, decodeActorRunCursor, encodeActorRunCursor } from './shared.js';

// `post_account_associations.account_id` is a uuid column: comparing it against a non-UUID string
// (e.g. an AI-filter `accountId` the model returned as a handle/name) makes Postgres throw
// "invalid input syntax for type uuid" -> a 500 on every `events` list that carries the filter
// (Favorites, Discovery, ...). Such a value can never equal a real account id, so it is dropped
// before it reaches SQL instead of being cast.
// Story 12.4: the moderator-only shape of a block row (dates as ISO strings).
export function toOutboundLinkBlockResponse(row: OutboundLinkBlockRow) {
  return { ...row, createdAt: row.createdAt.toISOString(), deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null };
}

export const validateProposedEventCorrection = compileValidator<ProposedEventCorrection>(proposedEventCorrectionSchema);

/**
 * Story 11.33 (AC 7): the post-commit notification of a merge winner that gained its first displayed `day` row. The account is the one
 * of the winner's primary post (`events.post_id`). Best effort: a failure here never fails the moderator's accept.
 */
export async function notifyWinnerAfterMerge(winnerEventId: string): Promise<void> {
  try {
    // `gainedFirstDisplayedDayRow: true` is a fact, not a default: the one caller runs this only when `mergeEvents` reported that the winner
    // was month-only before the merge and has a displayed day row after it (`gainedFirstDayRowFromMonth`).
    if (!(await isNotificationOwedAfterWrite(db, winnerEventId, { becameOrganizerAuthored: false, gainedFirstDisplayedDayRow: true }))) return;
    const [winner] = await db
      .select({ id: events.id, slug: events.slug, name: events.eventName, description: events.description, accountId: posts.accountId })
      .from(events)
      .innerJoin(posts, eq(events.postId, posts.id))
      .where(eq(events.id, winnerEventId))
      .limit(1);
    if (!winner) return;
    await notifyNewEvent(db, { id: winner.id, slug: winner.slug, name: winner.name, description: winner.description || '' }, winner.accountId);
  } catch (err) {
    console.error(`[resolveSuggestedEventMatch] Could not notify for event ${winnerEventId}:`, err);
  }
}

// Test seam for Part 3's moderator-resolution first-scrape trigger (resolveAccountTypeClassificationReview,
// 2026-10-20) -- lets a test assert "triggered exactly once" / "trigger failure doesn't fail the
// mutation" deterministically without a real Apify/queue round trip. Defaults to the real
// triggerScrapeForAccount; production behavior is unchanged.
export let triggerFirstScrapeAfterModeratorResolutionSeam = triggerScrapeForAccount;

export function setTriggerFirstScrapeAfterModeratorResolutionSeam(fn: typeof triggerScrapeForAccount): void {
  triggerFirstScrapeAfterModeratorResolutionSeam = fn;
}

export function formatAjvInstancePath(instancePath: string, missingProperty?: string): string {
  if (!instancePath) {
    return missingProperty || '';
  }
  let path = instancePath.startsWith('/') ? instancePath.slice(1) : instancePath;
  path = path.replace(/\/(\d+)/g, '[$1]');
  path = path.replace(/\//g, '.');
  return path;
}

export function endOfUtcDay(date: Date): Date {
  const d = new Date(date);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

// Story 3.6w (AC1) -- `Query.suggestedEventMatches`'s own batched-IN idiom (AD-17): one join
// query over `events`/`posts`/`socialMediaAccountProfiles` keyed by `inArray(events.id, ...)`
// across every `eventId`/`candidateEventId` on the current page, grouped by id in JS, and
// attached to each edge's `event`/`candidateEvent` below -- never a per-row field resolver.
// Mirrors `Report.event`/`restoreEvent`'s own select shape (the same image/post join fields
// `Event.imageUrl` etc. read from their parent) rather than a fresh ad-hoc one.
export async function batchEventRowsForIds(eventIds: string[], info: GraphQLResolveInfo, paths: Array<string | string[]>): Promise<Map<string, any>> {
  if (eventIds.length === 0) return new Map();

  const requestedFields = paths.reduce(
    (acc, path) => ({ ...acc, ...buildOptimizedDrizzleSelect(events, info, { path, dependencies: EVENT_FIELD_DEPENDENCIES }) }),
    {} as Record<string, any>
  );

  const rows = await db.select({
    ...requestedFields,
    id: events.id,
    postId: events.postId,
    slug: events.slug,
    imageUrl: posts.imageUrl,
    durableImageUrl: posts.durableImageUrl,
    durableThumbnailUrl: posts.durableThumbnailUrl,
    imageUrlExpiresAt: posts.imageUrlExpiresAt,
    videoUrl: posts.videoUrl,
    sourcePostUrl: posts.postUrl,
    originalPostUrl: posts.originalPostUrl,
    isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
  }).from(events)
    .leftJoin(posts, eq(events.postId, posts.id))
    .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
    .where(inArray(events.id, eventIds));

  const byId = new Map<string, any>();
  for (const row of rows) {
    byId.set((row).id, row);
  }
  return byId;
}

// Story 13.1 (AD-63 Rule 10, 11) -- the moderator event-group reads and actions. The members and anchors of a whole page are loaded by ONE
// batched-IN query (`batchEventRowsForIds`), never a query per group. Nothing here selects the core name, the activity type or the series key.
export const EVENT_GROUP_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertEventGroupId(id: string): void {
  if (!EVENT_GROUP_UUID.test(id)) throw new GraphQLError('Event group not found.', { extensions: { code: 'NOT_FOUND' } });
}

export function toEventGroupGraphQLError(err: unknown): unknown {
  if (err instanceof EventGroupNotFoundError) return new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
  if (err instanceof EventGroupInvalidInputError) return new GraphQLError(err.message, { extensions: { code: 'BAD_USER_INPUT' } });
  if (err instanceof EventGroupInvalidStateError) return new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
  return err;
}

export async function toEventGroupParents(groups: EventGroupReview[], info: GraphQLResolveInfo, base: string[]): Promise<EventGroupParent[]> {
  const eventIds = Array.from(new Set(groups.flatMap((g) => [...g.memberEventIds, ...(g.anchorEventId ? [g.anchorEventId] : [])])));
  const eventsById = await batchEventRowsForIds(eventIds, info, [[...base, 'members'], [...base, 'anchorEvent']]);
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    kind: g.kind,
    status: g.status,
    source: g.source,
    confidence: g.confidence,
    windowStartDate: g.windowStartDate,
    windowEndDate: g.windowEndDate,
    needsReview: g.needsReview,
    reviewedAt: g.reviewedAt,
    createdAt: g.createdAt,
    memberCount: g.memberCount,
    anchorEvent: g.anchorEventId ? (eventsById.get(g.anchorEventId) ?? null) : null,
    members: g.memberEventIds.map((id) => eventsById.get(id)).filter((row) => row !== undefined),
  }));
}

/** Runs one group action in a transaction (the writer takes the caller's executor), then reads the group back for the answer. */
export async function runEventGroupAction(info: GraphQLResolveInfo, groupId: string | null, action: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<string>): Promise<EventGroupParent> {
  let id: string;
  try {
    id = await db.transaction(action);
  } catch (err) {
    throw toEventGroupGraphQLError(err);
  }
  const group = await readEventGroupById(db, id ?? groupId!);
  if (!group) throw new GraphQLError('Event group not found.', { extensions: { code: 'NOT_FOUND' } });
  return (await toEventGroupParents([group], info, []))[0];
}

export const CORRECTION_RATE_LIMITED_MESSAGE = 'The daily limit for submitting corrections is reached. Try again tomorrow.';

export const moderationTypes = {
  PayloadContext: {
    // context.source is persisted lowercase (see persist-unprocessed-payload.ts) but the
    // UnprocessedPayloadSource enum values are uppercase; normalize on the way out.
    source: (parent) => parent.source?.toUpperCase() as UnprocessedPayloadSource,
  },
  EventGroup: {
    reviewedAt: (parent) => (parent.reviewedAt ? parent.reviewedAt.toISOString() : null),
    createdAt: (parent) => parent.createdAt.toISOString(),
  },
  DefaultLocationChangeRequest: {
    account: async (parent, _, __, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.accountId));

      const profile = rows[0] as SocialMediaAccountProfileParent | undefined;
      if (profile && profile.defaultLocation) {
        profile.defaultLocation = formatLocationDetails(profile.defaultLocation);
      }

      return (profile || null) as SocialMediaAccountProfileParent;
    }
  },
  AccountTypeClassificationReview: {
    account: async (parent, _, __, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id,
      }).from(socialMediaAccountProfiles)
        .where(eq(socialMediaAccountProfiles.id, parent.accountId));

      return (rows[0]) || null;
    }
  },
  Report: {
    event: async (parent, _, __, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const rows = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        slug: events.slug,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.id, parent.eventId));
      
      return (rows[0]) || null;
    }
  },
} satisfies Resolvers;

export const moderationQueries = {
    outboundLinkBlocks: async (_, { includeDeleted }, context) => {
      requireModerator(context);
      return (await listOutboundLinkBlocks(includeDeleted === true)).map(toOutboundLinkBlockResponse);
    },
    myReports: async (_, __, context): Promise<any> => {
      const authUser = requireAuth(context);
      const rows = await db.select().from(reports)
        .where(eq(reports.reporterUserId, authUser.userId))
        .orderBy(desc(reports.createdAt));
      return rows.map(r => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      }));
    },
    reportedEvents: async (_, { status, reason }, context): Promise<any> => {
      requireModerator(context);
      const conditions: SQL[] = [];
      if (status) {
        conditions.push(eq(reports.status, status));
      }
      if (reason) {
        conditions.push(eq(reports.reason, reason));
      }
      const rows = await db.select()
        .from(reports)
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(reports.createdAt));
      return rows.map(r => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      }));
    },
    moderatorPendingItemCount: async (_, __, context): Promise<number> => {
      requireModerator(context);
      // ONE statement, four scalar subqueries. This used to be four `db.select` calls in a
      // `Promise.all`; on the API's single pooled connection (`max: 1`, transaction pooler,
      // `prepare: false`) four queries in flight at once never returned, so the Lambda ran into
      // its 28 s timeout on most polls of the moderator badge (prod 2026-12-22..24, reproduced
      // against the pooler on 2026-12-24). Keep this a single round trip, or run the queries one
      // after another: never four or more concurrent queries on `db` (see
      // `_bmad-output/project-rules/backend-database.md`, "One connection per Lambda").
      // The last term is Story 3.6w (AC8, PRD amendment 2026-10-02): pending suggested event-match
      // rows (the "Duplicate Events" tab's own list) count toward this same combined total.
      const rows = (await db.execute(sql`
        select (
          (select count(*) from ${reports} where ${reports.status} = 'pending')
          + (select count(*) from ${defaultLocationChangeRequests} where ${defaultLocationChangeRequests.status} in ('PENDING_REVIEW', 'AWAITING_APPROVAL'))
          + (select count(*) from ${accountTypeClassificationReviews} where ${accountTypeClassificationReviews.reviewedAt} is null)
          + (select count(*) from ${eventMatchCandidates} where ${eventMatchCandidates.status} = 'pending')
        )::int as total
      `)) as unknown as Array<{ total: number }>;
      return Number(rows[0]?.total ?? 0);
    },
    pendingDefaultLocationChanges: async (_, __, context): Promise<any> => {
      requireModerator(context);
      const rows = await db.select()
        .from(defaultLocationChangeRequests)
        .where(inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL']))
        .orderBy(asc(defaultLocationChangeRequests.createdAt));

      return rows.map((r) => ({
        ...r,
        previousLocation: formatLocationDetails(r.previousLocation),
        newLocation: formatLocationDetails(r.newLocation),
        createdAt: r.createdAt.toISOString(),
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      }));
    },
    pendingAccountTypeClassificationReviews: async (_, __, context): Promise<any> => {
      requireModerator(context);
      const rows = await db.select()
        .from(accountTypeClassificationReviews)
        .where(isNull(accountTypeClassificationReviews.reviewedAt))
        .orderBy(asc(accountTypeClassificationReviews.createdAt));

      return rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      }));
    },
    queryUnprocessedPayloads: async (_, { filters, first, after }, context) => {
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const conditions = [activeOnly(unprocessedScraperPayloads)];

      if (filters?.source) {
        conditions.push(
          or(
            sql`context->>'source' = ${filters.source.toLowerCase()}`,
            sql`(("context"#>>'{}')::jsonb)->>'source' = ${filters.source.toLowerCase()}`
          )!
        );
      }
      if (filters?.createdAfter) {
        conditions.push(gte(unprocessedScraperPayloads.createdAt, new Date(filters.createdAfter)));
      }
      if (filters?.createdBefore) {
        conditions.push(sql`${unprocessedScraperPayloads.createdAt} <= ${endOfUtcDay(new Date(filters.createdBefore))}`);
      }
      if (filters?.parserVersion) {
        conditions.push(
          or(
            sql`context->>'parserVersion' = ${filters.parserVersion}`,
            sql`(("context"#>>'{}')::jsonb)->>'parserVersion' = ${filters.parserVersion}`
          )!
        );
      }

      const rows = await db
        .select()
        .from(unprocessedScraperPayloads)
        .where(and(...conditions))
        .orderBy(desc(unprocessedScraperPayloads.createdAt), desc(unprocessedScraperPayloads.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const edges = rows.slice(0, first || 10).map((row, idx) => ({
        node: row,
        cursor: encodeActorRunCursor(offset + idx + 1),
      }));

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      const totalCountRows = await db
        .select({ count: count() })
        .from(unprocessedScraperPayloads)
        .where(and(...conditions));

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
        totalCount: totalCountRows[0]?.count || 0,
      };
    },
    parserVersions: async (_, { onlyActive, source }, context) => {
      requireModerator(context);

      const conditions = [];
      if (onlyActive) {
        conditions.push(eq(parserVersionRegistry.isActive, true));
      }
      if (source) {
        conditions.push(eq(parserVersionRegistry.source, source));
      }

      const rows = await db
        .select()
        .from(parserVersionRegistry)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(parserVersionRegistry.deployedAt));

      return rows;
    },
    queryActorRuns: async (_, { filters, first, after }, context) => {
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const conditions = [];

      if (filters?.vendor) {
        conditions.push(eq(scraperActorRuns.vendor, filters.vendor));
      }
      if (filters?.status) {
        conditions.push(eq(scraperActorRuns.status, filters.status));
      }
      if (filters?.profileId) {
        conditions.push(eq(scraperActorRuns.profileId, filters.profileId));
      }
      if (filters?.createdAfter) {
        conditions.push(gte(scraperActorRuns.createdAt, new Date(filters.createdAfter)));
      }
      if (filters?.createdBefore) {
        conditions.push(lte(scraperActorRuns.createdAt, endOfUtcDay(new Date(filters.createdBefore))));
      }

      const rows = await db
        .select()
        .from(scraperActorRuns)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(scraperActorRuns.createdAt), desc(scraperActorRuns.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const edges = rows.slice(0, first || 10).map((row, idx) => ({
        node: row,
        cursor: encodeActorRunCursor(offset + idx + 1),
      }));

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      const totalCountRows = await db
        .select({ count: count() })
        .from(scraperActorRuns)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
        totalCount: totalCountRows[0]?.count || 0,
      };
    },
    queryModeratorAccountProfiles: async (_, { filters, first, after }, context, info) => {
      // Deliberately NOT gated on isVerifiedForDiscovery (Story 3.17): moderators need full
      // visibility into unverified/scrape-discovered profiles, unlike rankedVoteAccounts /
      // votedAccountSuggestions. Do not "fix" this as an oversight.
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const conditions = [];

      if (filters?.search) {
        const searchVal = `%${filters.search}%`;
        conditions.push(
          or(
            ilike(socialMediaAccountProfiles.displayName, searchVal),
            ilike(socialMediaAccountProfiles.username, searchVal),
            ilike(socialMediaAccountProfiles.platform, searchVal)
          )
        );
      }

      const rows = await db
        .select()
        .from(socialMediaAccountProfiles)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(asc(socialMediaAccountProfiles.displayName), asc(socialMediaAccountProfiles.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const edges = rows.slice(0, first || 10).map((row, idx: number) => {
        const node = { ...row };
        if (node.defaultLocation) {
          node.defaultLocation = formatLocationDetails(node.defaultLocation);
        }
        return {
          node,
          cursor: encodeActorRunCursor(offset + idx + 1),
        };
      });

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      const totalCountRows = await db
        .select({ count: count() })
        .from(socialMediaAccountProfiles)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
        totalCount: totalCountRows[0]?.count || 0,
      };
    },
    // Story 13.1 (AD-63 Rule 11) -- moderator only. Two queries for a page of groups (the groups, then all their members), plus one batched
    // event read for the members and anchors of the whole page.
    moderatorEventGroups: async (_, { first, after, needsReview }, context, info) => {
      requireModerator(context);
      const limit = Math.min(Math.max(first ?? 20, 1), 50);
      const offset = decodeActorRunCursor(after);
      const { groups, hasNextPage } = await readEventGroupsForReview(db, { limit, offset, needsReview });
      const parents = await toEventGroupParents(groups, info, ['edges', 'node']);
      const edges = parents.map((node, idx) => ({ node, cursor: encodeActorRunCursor(offset + idx + 1) }));
      return { edges, pageInfo: { hasNextPage, endCursor: edges.length > 0 ? edges[edges.length - 1].cursor : null } };
    },
    moderatorEventGroup: async (_, { id }, context, info) => {
      requireModerator(context);
      if (!EVENT_GROUP_UUID.test(id)) return null;
      const group = await readEventGroupById(db, id);
      return group ? (await toEventGroupParents([group], info, []))[0] : null;
    },
    // Story 3.6w (AC1, AC5) -- the "Duplicate Events" tab's own list. Always filtered to
    // status: 'pending', oldest-queued-first (matching pendingDefaultLocationChanges's own
    // ordering) -- there is no current need to list already-accepted/rejected suggestions.
    suggestedEventMatches: async (_, { first, after }, context, info) => {
      requireModerator(context);

      const limit = (first || 10) + 1; // +1 to detect hasNextPage
      const offset = decodeActorRunCursor(after);

      const rows = await db
        .select()
        .from(eventMatchCandidates)
        .where(eq(eventMatchCandidates.status, 'pending'))
        .orderBy(asc(eventMatchCandidates.createdAt), asc(eventMatchCandidates.id))
        .limit(limit)
        .offset(offset);

      const hasNextPage = rows.length > (first || 10);
      const pageRows = rows.slice(0, first || 10);

      // Batched-IN event load (AD-17) -- one join query over both eventId/candidateEventId
      // across the whole page, never a per-row field resolver.
      const allEventIds = Array.from(new Set(pageRows.flatMap((r) => [r.eventId, r.candidateEventId])));
      const eventsById = await batchEventRowsForIds(allEventIds, info, [
        ['edges', 'node', 'event'],
        ['edges', 'node', 'candidateEvent'],
      ]);

      const edges = pageRows.map((row, idx) => ({
        node: {
          id: row.id,
          event: eventsById.get(row.eventId) ?? null,
          candidateEvent: eventsById.get(row.candidateEventId) ?? null,
          score: row.score,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
        },
        cursor: encodeActorRunCursor(offset + idx + 1),
      }));

      const endCursor = edges.length > 0 ? edges[edges.length - 1].cursor : null;

      return {
        edges,
        pageInfo: { hasNextPage, endCursor },
      };
    },
} satisfies NonNullable<Resolvers['Query']>;

export const moderationMutations = {
    // Story 13.1 (AD-63 Rule 10) -- moderator only; each action is a reversal and never a gate on display. The bodies are in
    // `lib/event-groups/event-group-writer.ts` (the one writer); the moderator is the caller, never an argument.
    detachEventFromGroup: async (_, { eventId }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(eventId);
      return runEventGroupAction(info, null, async (tx) => (await detachMember(tx, eventId, moderator.userId)).group.id);
    },
    renameEventGroup: async (_, { id, name }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await renameGroup(tx, id, name, moderator.userId)).id);
    },
    changeEventGroupKind: async (_, { id, kind }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await changeGroupKind(tx, id, kind, moderator.userId)).id);
    },
    dissolveEventGroup: async (_, { id }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await dissolveGroup(tx, id, moderator.userId)).id);
    },
    markEventGroupReviewed: async (_, { id }, context, info) => {
      const moderator = requireModerator(context);
      assertEventGroupId(id);
      return runEventGroupAction(info, id, async (tx) => (await markGroupReviewed(tx, id, moderator.userId)).id);
    },
    // Story 12.4 (AD-57 Rule 1, owner decision B1) -- moderator only; the creator is the caller, never an argument.
    addOutboundLinkBlock: async (_, { input }, context) => {
      const moderator = requireModerator(context);
      return toOutboundLinkBlockResponse(await addOutboundLinkBlock(input, moderator.userId));
    },
    deleteOutboundLinkBlock: async (_, { id, action }, context) => {
      requireModerator(context);
      return toOutboundLinkBlockResponse(await setOutboundLinkBlockDeleted(id, action));
    },
    submitCorrection: async (_, { eventId, proposedData: proposedInput, source, guardianPermissionConfirmed }, context) => {
      const authUser = requireAuth(context);
      // Story 17.3 (D7): every call counts, rejected submissions included; nothing is read or written over the cap.
      if (!(await takeUserActionSlot(authUser, SUBMIT_CORRECTION_OPERATION, SUBMIT_CORRECTION_LIMIT))) {
        throw new GraphQLError(CORRECTION_RATE_LIMITED_MESSAGE, { extensions: { code: 'RATE_LIMITED' } });
      }

      // The GraphQL input and the stored ProposedEventCorrection describe the same values but are
      // typed differently (string-literal unions vs enums, null vs undefined). AJV below is the
      // runtime gate, and rejected rows deliberately store the payload as received.
      const proposedData = proposedInput as unknown as ProposedEventCorrection;

      // 1. Look up event
      const eventRows = await db.select().from(events).where(eq(events.id, eventId));
      if (eventRows.length === 0) {
        throw new GraphQLError('Event not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const validationErrors: { field: string; message: string }[] = [];

      // 2. AJV pass
      const valid = validateProposedEventCorrection(proposedData);
      if (!valid && validateProposedEventCorrection.errors) {
        for (const error of validateProposedEventCorrection.errors) {
          const field = formatAjvInstancePath(error.instancePath, error.params?.missingProperty as string);
          validationErrors.push({
            field,
            message: error.message || 'Validation error'
          });
        }
      }

      // 3. Consistency pass (only if AJV passed)
      if (validationErrors.length === 0) {
        const consistencyErrors = validateCorrectionConsistency(proposedData);
        validationErrors.push(...consistencyErrors);
      }

      // 4. Schedule ownership check (only if AJV passed)
      if (validationErrors.length === 0) {
        const ids = proposedData.schedules.map((s) => s.id).filter((id: any): id is string => !!id);
        if (ids.length > 0) {
          const existingSchedules = await db.select()
            .from(schedules)
            .where(and(eq(schedules.eventId, eventId), inArray(schedules.id, ids)));
          const existingIds = new Set(existingSchedules.map((s) => s.id));

          proposedData.schedules.forEach((s, index: number) => {
            if (s.id && !existingIds.has(s.id)) {
              validationErrors.push({
                field: `schedules[${index}].id`,
                message: `Schedule ID "${s.id}" does not belong to this event`,
              });
            }
          });
        }
      }

      // 5. If rejected
      if (validationErrors.length > 0) {
        const [inserted] = await db.insert(corrections)
          .values({
            eventId,
            submittedByUserId: authUser.userId,
            proposedData,
            source,
            status: 'rejected',
            resolvedAt: new Date(),
          })
          .returning();

        return {
          ...inserted,
          createdAt: inserted.createdAt.toISOString(),
          resolvedAt: inserted.resolvedAt ? inserted.resolvedAt.toISOString() : null,
          validationErrors,
        };
      }

      // 6. If applied (inside transaction)
      // Story 3.6k (AC2, AC5): a keyword match against this correction's free-text
      // fields means the non-performer data is still applied immediately, but
      // performer names are suppressed and the correction is held as
      // 'awaiting_verification' rather than 'applied' pending guardian verification.
      const childrensDataMatch = matchesChildrensDataKeywordFilter(buildCorrectionClassificationText(proposedData));

      const correction = await db.transaction(async (tx) => {
        // Update event
        await tx.update(events)
          .set({
            eventName: proposedData.eventName,
            types: proposedData.types,
            categories: proposedData.categories,
            location: proposedData.location,
            // Keywords describe the location text: when the text changes they are cleared (a stale list must never drive a
            // search for the new place); when it is unchanged (ignoring case and surrounding spaces) they stay. Evaluated against
            // the row's old value.
            locationKeywords: sql`CASE WHEN lower(btrim(${events.location})) IS DISTINCT FROM lower(btrim(${proposedData.location})) THEN NULL ELSE ${events.locationKeywords} END`,
            organizerName: proposedData.organizerName || null,
            contactInfo: proposedData.contactInfo || null,
            description: proposedData.description || null,
            // Story 4.10 (AC5): three-state semantics — omitted `links` leaves the column
            // unchanged (protects AI-extracted links from a stale client); `[]` sanitizes to
            // `undefined` and `?? null` clears the column; a non-empty array fully replaces it.
            ...(proposedData.links !== undefined && { links: sanitizeEventLinks(proposedData.links) ?? null }),
            updatedAt: new Date(),
          })
          .where(eq(events.id, eventId));

        // Story 12.1 (AD-55, AC7): a correction that SETS `links` removes the registration options made from a link that is no longer
        // listed, and never adds one (it needs only a signed-in user, so it does not vouch for a link). Omitted `links` changes nothing.
        if (proposedData.links !== undefined) {
          await removeLinkOptionsNotListed(tx, eventId, proposedData.links ?? undefined);
        }

        // Update/insert schedules
        for (const s of proposedData.schedules) {
          // Story 11.13 (AD-58 Rule 2): the input's `isMainSchedule` is accepted for old clients and ignored; the refresh below derives it.
          const fields = {
            eventStartDate: s.eventStartDate,
            eventEndDate: s.eventEndDate || null,
            eventStartTime: s.eventStartTime || null,
            eventEndTime: s.eventEndTime || null,
            title: s.title || null,
            performers: childrensDataMatch ? null : (s.performers || null),
            location: s.location || null,
            ticketPrice: s.ticketPrice || null,
            updatedAt: new Date(),
          };

          if (s.id) {
            await tx.update(schedules)
              .set({
                ...fields,
                // Story 11.33 (AC 11, review rounds): a user who TYPES a date or a time states a day, so the precision becomes `day` only
                // when the start date, the end date, the start time or the end time differs from the stored row (a `month` row stores both
                // times null, so any typed time differs: the invariant "a month row has null times" cannot be broken by a correction). A
                // title or location edit of a `month` row (the form sends back its first and last day) leaves it `month`. A new row gets
                // `day` from the column default.
                datePrecision: sql`CASE WHEN ${schedules.eventStartDate} IS DISTINCT FROM ${fields.eventStartDate}::date OR ${schedules.eventEndDate} IS DISTINCT FROM ${fields.eventEndDate}::date OR ${schedules.eventStartTime} IS DISTINCT FROM ${fields.eventStartTime}::time OR ${schedules.eventEndTime} IS DISTINCT FROM ${fields.eventEndTime}::time THEN ${DATE_PRECISIONS[0]} ELSE ${schedules.datePrecision} END`,
                // Same rule as the event-level keywords above: cleared when this schedule's location text changes.
                locationKeywords: sql`CASE WHEN lower(btrim(${schedules.location})) IS DISTINCT FROM lower(btrim(${s.location || null})) THEN NULL ELSE ${schedules.locationKeywords} END`,
              })
              .where(and(eq(schedules.id, s.id), eq(schedules.eventId, eventId)));
          } else {
            await tx.insert(schedules)
              .values({
                ...fields,
                isMainSchedule: false,
                eventId,
                // Story 11.4 (AC 8, 19; owner 2026-12-14, gate item 8): a NEW row gets the title rule's stage with source `rule_v2`, only
                // while the stage switch is on; with it off the column defaults (`event`, `default`) apply. Existing rows keep their stage.
                ...(loadBackendEnv().stageWritesEnabled
                  ? { stage: classifyStage({ title: fields.title, startDate: fields.eventStartDate, endDate: fields.eventEndDate }), stageSource: 'rule_v2' as const }
                  : {}),
              });
          }
        }

        // Story 11.13: flags, the one main row and the highlight are derived from the stored rows, in this transaction.
        await refreshEventDerivedFields(tx, eventId);

        // Insert applied correction row
        const [inserted] = await tx.insert(corrections)
          .values({
            eventId,
            submittedByUserId: authUser.userId,
            proposedData,
            source,
            status: childrensDataMatch ? 'awaiting_verification' : 'applied',
            guardianPermissionConfirmed: guardianPermissionConfirmed ?? false,
            resolvedAt: new Date(),
          })
          .returning();

        return inserted;
      });

      return {
        ...correction,
        createdAt: correction.createdAt.toISOString(),
        resolvedAt: correction.resolvedAt ? correction.resolvedAt.toISOString() : null,
        validationErrors: [],
      };
    },
    submitReport: async (_, { eventId, reason, details }, context): Promise<any> => {
      const authUser = requireAuth(context);
      const [existingEvent] = await db.select().from(events).where(eq(events.id, eventId));
      if (!existingEvent) {
        throw new GraphQLError('Event not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (reason === 'dangerous') {
        const existingReport = await db.select()
          .from(reports)
          .where(and(
            eq(reports.reporterUserId, authUser.userId),
            eq(reports.eventId, eventId),
            eq(reports.reason, 'dangerous'),
            eq(reports.moderatorIgnored, true)
          ));
        if (existingReport.length > 0) {
          throw new GraphQLError('This report has already been reviewed and will not be re-submitted.', {
            extensions: { code: 'REPORT_IGNORED' }
          });
        }
      }
      const [newReport] = await db.insert(reports).values({
        eventId,
        reporterUserId: authUser.userId,
        reason,
        details: details ?? null,
        status: 'pending',
      }).returning();

      if (reason === 'cancelled') {
        const cutoff = getCancelledReportWindowCutoff({ windowDays: DEFAULT_CANCELLED_REPORT_WINDOW_DAYS });
        const countRes = await db.select({
          count: sql<number>`count(distinct ${reports.reporterUserId})`
        })
        .from(reports)
        .where(
          and(
            eq(reports.eventId, eventId),
            eq(reports.reason, 'cancelled'),
            gte(reports.createdAt, cutoff)
          )
        );
        const uniqueCount = Number(countRes[0]?.count ?? 0);
        if (shouldSoftDeleteFromCancelledReports({
          uniqueReporterCount: uniqueCount,
          threshold: DEFAULT_CANCELLED_REPORT_THRESHOLD,
        })) {
          await db.update(events)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(events.id, eventId));
        }
      }

      if (reason === 'dangerous') {
        await sendDangerousReportModeratorAlerts(existingEvent.eventName, existingEvent.id);
      }

      return {
        ...newReport,
        createdAt: newReport.createdAt.toISOString(),
        resolvedAt: newReport.resolvedAt ? newReport.resolvedAt.toISOString() : null,
      };
    },
    resolveReport: async (_, { id, outcome }, context): Promise<any> => {
      const moderator = requireModerator(context);
      const [report] = await db.select().from(reports).where(eq(reports.id, id));
      if (!report) {
        throw new GraphQLError('Report not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (report.status !== 'pending') {
        throw new GraphQLError('Report is already resolved', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }
      const [updated] = await db.update(reports).set({
        status: outcome,
        resolvedByModeratorId: moderator.userId,
        resolvedAt: new Date(),
      }).where(eq(reports.id, id)).returning();
      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
      };
    },
    ignoreSubsequentReports: async (_, { reportId }, context): Promise<any> => {
      requireModerator(context);
      const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
      if (!report) {
        throw new GraphQLError('Report not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }
      if (report.reason !== 'dangerous') {
        throw new GraphQLError('ignoreSubsequentReports only applies to dangerous-reason reports', {
          extensions: { code: 'BAD_REQUEST' },
        });
      }
      const [updated] = await db.update(reports).set({
        moderatorIgnored: true,
      }).where(eq(reports.id, reportId)).returning();
      return {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
      };
    },
    resolveReportsForEvent: async (_, { eventId }, context): Promise<any> => {
      const moderator = requireModerator(context);
      const [existingEvent] = await db.select().from(events).where(eq(events.id, eventId));
      if (!existingEvent) {
        throw new GraphQLError('Event not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }

      const updatedReports = await db.transaction(async (tx) => {
        if (existingEvent.deletedAt !== null) {
          await tx.update(events)
            .set({ deletedAt: null, updatedAt: new Date() })
            .where(eq(events.id, eventId));
        }

        const rows = await tx.update(reports)
          .set({
            status: 'dismissed',
            resolvedByModeratorId: moderator.userId,
            resolvedAt: new Date(),
          })
          .where(and(eq(reports.eventId, eventId), eq(reports.status, 'pending')))
          .returning();

        return rows;
      });

      return updatedReports.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      }));
    },
    restoreEvent: async (_, { id, action }, context, info) => {
      requireModerator(context);
      const existingRows = await db.select().from(events).where(eq(events.id, id));
      if (existingRows.length === 0) {
        throw new GraphQLError('Event not found', { extensions: { code: 'NOT_FOUND' } });
      }

      const existing = existingRows[0];
      if (action === 'DELETE') {
        if (existing.deletedAt !== null) {
          throw new GraphQLError('Event is already deleted', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        // Story 12.8 (AC 10): a takedown also hard-deletes the event's registration phones, in the same transaction; a later restore does
        // not bring them back (AD-55 Rule 2: the structured phone lives no longer than the event is visible).
        await db.transaction(async (tx) => {
          await tx.update(events)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(events.id, id));
          await deleteRegistrationPhonesOfEvent(tx, id);
        });
      } else if (action === 'RESTORE') {
        if (existing.deletedAt === null) {
          throw new GraphQLError('Event is already active', { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        // Story 3.6w (AC9) -- a merged event's restore path is not a plain soft-delete: every
        // favorite/calendar entry/link already repointed to the winner, so un-deleting it
        // through this generic mutation would leave it "active" but empty. Direct the caller to
        // undoEventMerge instead, which reverses the full repoint set.
        if (existing.mergedIntoEventId !== null) {
          throw new GraphQLError('This event was merged into another event. Use undoEventMerge to restore it.', {
            extensions: { code: 'INVALID_STATE_TRANSITION' },
          });
        }
        await db.update(events)
          .set({ deletedAt: null, updatedAt: new Date() })
          .where(eq(events.id, id));
      } else {
        throw new GraphQLError('Invalid action', { extensions: { code: 'BAD_REQUEST' } });
      }

      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const rows = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.id, id));

      return (rows[0]) || null;
    },
    // Story 3.6w (AC1, AC3) -- the suggested-match list's Accept/Reject action. The accept/reject
    // logic lives in `resolveSuggestedMatch` (AD-30 Rule 9), the one entry point every caller
    // shares; this resolver only opens the transaction, maps its typed errors to GraphQL codes and
    // shapes the response. ACCEPT merges the suggestion's eventId (the newly-ingested event) and
    // its candidateEventId (the existing event) through `mergeEvents`; the candidate is the winner,
    // except that a dated new event wins against a month-only stub candidate (Story 11.35 winner
    // rule, `chooseWinnerEventId`); REJECT is a recorded
    // dismissal with no merge side effects (AC3). Both run in one transaction with the suggestion
    // row locked, so a concurrent resolve cannot overwrite this one.
    resolveSuggestedEventMatch: async (_, { id, action, clues, note }, context, info) => {
      const moderator = requireModerator(context);

      let mergeId: string | null;
      let resolved: Awaited<ReturnType<typeof resolveSuggestedMatch>>;
      try {
        resolved = await db.transaction((tx) => resolveSuggestedMatch(tx, { id, action, moderatorId: moderator.userId, clues, note }));
        ({ mergeId } = resolved);
      } catch (err) {
        if (err instanceof SuggestedMatchNotFoundError) {
          throw new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
        }
        if (err instanceof SuggestedMatchNotPendingError || err instanceof EventMergeInvalidStateError) {
          throw new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        if (err instanceof SuggestedMatchInvalidActionError || err instanceof DedupDecisionClueError) {
          throw new GraphQLError(err.message, { extensions: { code: 'BAD_REQUEST' } });
        }
        throw err;
      }

      // Story 11.33 (AD-30 planned amendment 5): after the commit, a merge that gave the winner its first displayed `day` row notifies once
      // (the winner is an organizer-authored month teaser that a dated post just completed). Awaited (FIND-061); never fails the mutation.
      if (resolved.winnerEventId && resolved.gainedFirstDisplayedDayRow) {
        await notifyWinnerAfterMerge(resolved.winnerEventId);
      }

      const [updatedSuggestion] = await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.id, id));
      const eventsById = await batchEventRowsForIds(
        [updatedSuggestion.eventId, updatedSuggestion.candidateEventId],
        info,
        [
          ['suggestion', 'event'],
          ['suggestion', 'candidateEvent'],
        ]
      );

      return {
        suggestion: {
          id: updatedSuggestion.id,
          event: eventsById.get(updatedSuggestion.eventId) ?? null,
          candidateEvent: eventsById.get(updatedSuggestion.candidateEventId) ?? null,
          score: updatedSuggestion.score,
          status: updatedSuggestion.status,
          createdAt: updatedSuggestion.createdAt.toISOString(),
        },
        mergeId,
      };
    },
    // Story 3.6w (AC7) -- reverses a merge's full repoint set exactly, via the journal
    // mergeEvents wrote.
    undoEventMerge: async (_, { mergeId }, context, info) => {
      const moderator = requireModerator(context);

      let restoredEventId: string;
      try {
        restoredEventId = await db.transaction(async (tx) => {
          const restored = await undoEventMergeWrite(tx, mergeId, moderator.userId);
          return restored.id;
        });
      } catch (err) {
        if (err instanceof EventMergeNotFoundError) {
          throw new GraphQLError(err.message, { extensions: { code: 'NOT_FOUND' } });
        }
        if (err instanceof EventMergeAlreadyUndoneError) {
          throw new GraphQLError(err.message, { extensions: { code: 'INVALID_STATE_TRANSITION' } });
        }
        throw err;
      }

      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const [restoredRow] = await db.select({
        ...requestedFields,
        id: events.id,
        postId: events.postId,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        durableThumbnailUrl: posts.durableThumbnailUrl,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        videoUrl: posts.videoUrl,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.id, restoredEventId));

      return (restoredRow) || null;
    },
    deleteEventPermanently: async (_, { id }, context) => {
      requireModerator(context);
      const existingRows = await db.select().from(events).where(eq(events.id, id));
      if (existingRows.length === 0) {
        throw new GraphQLError('Event not found', { extensions: { code: 'NOT_FOUND' } });
      }
      await db.delete(events).where(eq(events.id, id));
      return true;
    },
    resolveDefaultLocationChange: async (_, { id, action }, context): Promise<any> => {
      const moderator = requireModerator(context);
      
      const [reqRow] = await db.select()
        .from(defaultLocationChangeRequests)
        .where(eq(defaultLocationChangeRequests.id, id));

      if (!reqRow) {
        throw new GraphQLError('DefaultLocationChangeRequest not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }

      if (reqRow.status !== 'PENDING_REVIEW' && reqRow.status !== 'AWAITING_APPROVAL') {
        throw new GraphQLError('DefaultLocationChangeRequest is already resolved', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      if (reqRow.status === 'AWAITING_APPROVAL' && action !== 'APPROVE' && action !== 'REJECT') {
        throw new GraphQLError('An AWAITING_APPROVAL request must be APPROVEd or REJECTed, not ACCEPTed/REVERTed', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }
      if (reqRow.status === 'PENDING_REVIEW' && (action === 'APPROVE' || action === 'REJECT')) {
        throw new GraphQLError('A PENDING_REVIEW request must be ACCEPTed or REVERTed, not APPROVEd/REJECTed', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      const updatedRow = await db.transaction(async (tx) => {
        if (action === 'ACCEPT') {
          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'ACCEPTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();
          return updated;
        } else if (action === 'REVERT') {
          if (reqRow.previousLocation === null && reqRow.changeSource !== 'AI_INFERENCE') {
            throw new GraphQLError('Cannot revert change because previous location was not recorded', {
              extensions: { code: 'BAD_REQUEST' },
            });
          }

          await tx.update(socialMediaAccountProfiles)
            .set({
              defaultLocation: reqRow.previousLocation || null,
            })
            .where(eq(socialMediaAccountProfiles.id, reqRow.accountId));

          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'REVERTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();
          return updated;
        } else if (action === 'APPROVE') {
          // AWAITING_APPROVAL -> ACCEPTED is the one transition that actually applies newLocation
          // for the first time (PENDING_REVIEW's ACCEPTED above just keeps an already-applied value).
          await tx.update(socialMediaAccountProfiles)
            .set({ defaultLocation: reqRow.newLocation })
            .where(
              and(
                eq(socialMediaAccountProfiles.id, reqRow.accountId),
                isNull(socialMediaAccountProfiles.defaultLocation)
              )
            );

          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'ACCEPTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();

          await tx.update(defaultLocationChangeRequests)
            .set({ status: 'SUPERSEDED' })
            .where(
              and(
                eq(defaultLocationChangeRequests.accountId, reqRow.accountId),
                inArray(defaultLocationChangeRequests.status, ['PENDING_REVIEW', 'AWAITING_APPROVAL']),
                ne(defaultLocationChangeRequests.id, id)
              )
            );

          return updated;
        } else if (action === 'REJECT') {
          // Never applied -- socialMediaAccountProfiles.defaultLocation is untouched.
          const [updated] = await tx.update(defaultLocationChangeRequests)
            .set({
              status: 'REJECTED',
              reviewedByModeratorId: moderator.userId,
              reviewedAt: new Date(),
            })
            .where(eq(defaultLocationChangeRequests.id, id))
            .returning();
          return updated;
        } else {
          throw new GraphQLError('Invalid action', {
            extensions: { code: 'BAD_REQUEST' },
          });
        }
      });

      return {
        ...updatedRow,
        previousLocation: formatLocationDetails(updatedRow.previousLocation),
        newLocation: formatLocationDetails(updatedRow.newLocation),
        createdAt: updatedRow.createdAt.toISOString(),
        reviewedAt: updatedRow.reviewedAt ? updatedRow.reviewedAt.toISOString() : null,
      };
    },
    resolveAccountTypeClassificationReview: async (_, { id, accountType }, context): Promise<any> => {
      const moderator = requireModerator(context);

      const [reqRow] = await db.select()
        .from(accountTypeClassificationReviews)
        .where(eq(accountTypeClassificationReviews.id, id));

      if (!reqRow) {
        throw new GraphQLError('AccountTypeClassificationReview not found', {
          extensions: { code: 'NOT_FOUND' },
        });
      }

      if (reqRow.reviewedAt !== null) {
        throw new GraphQLError('AccountTypeClassificationReview is already resolved', {
          extensions: { code: 'INVALID_STATE_TRANSITION' },
        });
      }

      const updatedRow = await db.transaction(async (tx) => {
        const [updated] = await tx.update(accountTypeClassificationReviews)
          .set({
            resolvedAccountType: accountType,
            reviewedByModeratorId: moderator.userId,
            reviewedAt: new Date(),
          })
          .where(eq(accountTypeClassificationReviews.id, id))
          .returning();

        await tx.update(socialMediaAccountProfiles)
          .set({
            accountType,
            accountTypeStatus: 'CONFIRMED',
          })
          .where(eq(socialMediaAccountProfiles.id, reqRow.accountId));

        return updated;
      });

      // Part 3 (2026-10-20, infokonsermusik follow-up): today the first scrape after a
      // moderator resolves a classification only happens via a manual trigger or the next daily
      // batch. Start it here, after the resolution transaction has committed, using the same
      // gate (AD-34) and the same target shape/initial-window the subscribe-time cascade uses.
      // A failed trigger must never fail or roll back the resolution -- the daily batch is the
      // backstop -- so this is deliberately outside the transaction above and swallows its own
      // errors.
      if (isScrapableAccountType(accountType, 'CONFIRMED')) {
        try {
          const [refreshedProfile] = await db.select({
            id: socialMediaAccountProfiles.id,
            platform: socialMediaAccountProfiles.platform,
            accountId: socialMediaAccountProfiles.accountId,
            username: socialMediaAccountProfiles.username,
            scrapeTriggeredAt: socialMediaAccountProfiles.scrapeTriggeredAt,
            lastScrapedAt: socialMediaAccountProfiles.lastScrapedAt,
          })
            .from(socialMediaAccountProfiles)
            .where(eq(socialMediaAccountProfiles.id, reqRow.accountId));

          if (refreshedProfile) {
            const env = loadBackendEnv();
            const scrapeInProgressTimeoutHours = parseInt(env.scrapeInProgressTimeoutHours || '3', 10);
            const alreadyInProgress = computeIsScrapeInProgress(
              { scrapeTriggeredAt: refreshedProfile.scrapeTriggeredAt, lastScrapedAt: refreshedProfile.lastScrapedAt },
              scrapeInProgressTimeoutHours
            );

            if (!alreadyInProgress) {
              const { isInitialScrape, newerThan } = await decideInitialOrIncrementalNewerThan(refreshedProfile.id);
              await triggerFirstScrapeAfterModeratorResolutionSeam(
                {
                  profileId: refreshedProfile.id,
                  platform: refreshedProfile.platform as ScrapablePlatform,
                  accountId: refreshedProfile.accountId,
                  username: resolveScrapeHandle(refreshedProfile),
                  isInitialNewSubscription: isInitialScrape,
                },
                newerThan
              );
            }
          }
        } catch (err) {
          console.error(
            `[resolveAccountTypeClassificationReview] Failed to trigger first scrape for account ${reqRow.accountId} after moderator resolution:`,
            err
          );
        }
      }

      return {
        ...updatedRow,
        createdAt: updatedRow.createdAt.toISOString(),
        reviewedAt: updatedRow.reviewedAt ? updatedRow.reviewedAt.toISOString() : null,
      };
    },
    reprocessPayload: async (_, { payloadId, parserVersion }, context) => {
      requireModerator(context);

      // Verify payload exists
      const payloadRows = await db
        .select()
        .from(unprocessedScraperPayloads)
        .where(eq(unprocessedScraperPayloads.id, payloadId))
        .limit(1);

      if (!payloadRows.length || payloadRows[0].deletedAt) {
        return { success: false, message: 'Payload not found or already deleted' };
      }
      const payload = payloadRows[0];
      const payloadContext = payload.context as { source?: string; postUrl?: string | null };

      // Verify parser version exists
      const versionRows = await db
        .select()
        .from(parserVersionRegistry)
        .where(eq(parserVersionRegistry.version, parserVersion))
        .limit(1);

      if (!versionRows.length) {
        return { success: false, message: `Parser version ${parserVersion} not found in registry` };
      }
      const registeredVersion = versionRows[0];

      // A version registered for a different provider than this payload's can't
      // meaningfully reprocess it -- the mapping logic it names doesn't apply here.
      if (
        registeredVersion.source &&
        payloadContext.source &&
        registeredVersion.source !== payloadContext.source.toUpperCase()
      ) {
        return {
          success: false,
          message: `Parser version ${parserVersion} is registered for ${registeredVersion.source}, not ${payloadContext.source.toUpperCase()} (this payload's source)`,
        };
      }

      // Reprocessing means re-mapping the *actual* raw vendor output, not this row's
      // own rawPayload -- for a payload that failed AJV validation, rawPayload is
      // already the lossy, post-mapping candidate (see brightdata-record-mapper.ts),
      // not the real raw record, so re-mapping it would just reproduce the same
      // failure. The real raw output lives on the linked scraper_actor_runs row, and
      // replayActorRun already re-maps (with whatever the current mapper code does --
      // there's no per-version mapper to select between) and persists from it.
      if (!payload.scraperActorRunId) {
        return {
          success: false,
          message: 'This payload has no linked actor run to reprocess from (it predates actor-run audit-trail linking); re-scraping the account is the only option',
        };
      }

      const replayResult = await replayActorRun(payload.scraperActorRunId);
      if (!replayResult.success) {
        return { success: false, queueId: payload.scraperActorRunId, message: replayResult.message };
      }

      // A successful replay doesn't guarantee *this* payload's post specifically was
      // the one persisted -- its run may contain other records too -- so check directly
      // rather than trusting the run-level result.
      if (!payloadContext.postUrl) {
        return {
          success: false,
          queueId: payload.scraperActorRunId,
          message: `Actor run replayed (${replayResult.message}) but this payload has no postUrl to verify against`,
        };
      }

      const persistedPost = await db
        .select({ id: posts.id })
        .from(posts)
        .where(eq(posts.postUrl, payloadContext.postUrl))
        .limit(1);

      if (persistedPost.length === 0) {
        return {
          success: false,
          queueId: payload.scraperActorRunId,
          message: `Actor run replayed (${replayResult.message}) but this specific post still was not persisted -- it likely still fails validation`,
        };
      }

      await db
        .update(unprocessedScraperPayloads)
        .set({ deletedAt: new Date() })
        .where(eq(unprocessedScraperPayloads.id, payloadId));

      return {
        success: true,
        queueId: payload.scraperActorRunId,
        message: `Reprocessed successfully: ${replayResult.message}`,
      };
    },
    deleteUnprocessedPayload: async (_, { payloadId }, context) => {
      requireModerator(context);

      const result = await db
        .update(unprocessedScraperPayloads)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(unprocessedScraperPayloads.id, payloadId),
            activeOnly(unprocessedScraperPayloads)
          )
        )
        .returning({ id: unprocessedScraperPayloads.id });

      return result.length > 0;
    },
    replayActorRun: async (_, { actorRunId }, context) => {
      requireModerator(context);
      return replayActorRun(actorRunId);
    },
} satisfies NonNullable<Resolvers['Mutation']>;
