// Events resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { readCatalogueVersion } from '../../lib/events/catalogue-version.js';
import { alias } from 'drizzle-orm/pg-core';
import { Resolvers } from '../../generated/resolvers-types.js';
import { db } from '../../db/client.js';
import { events, schedules, posts, users, favorites, calendarAdditions, userLocations, socialMediaAccountProfiles, subscriptions, reports, postAccountAssociations, eventPosts, eventSlugAliases, registrationOptions } from '@festgrid/database';
import { buildOptimizedDrizzleSelect, buildDrizzleWhere, activeOnly, getRequestedFieldNames, buildPastCutoffDateSql, buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { requireAuth, requireModerator } from '../../lib/auth/context.js';
import { buildEventAccountMatchCondition } from '../../lib/events/event-account-match.js';
import { buildEventFieldMap, buildEventListVisibilityConditions, buildDefaultEventDateOrder, eventListRowProjection, mainSchedulesOnly, flaggedOrNoFlaggedRowSql, pastRowRangeSql } from '../../lib/events/event-list-conditions.js';
import { eq, ne, count, sql, asc, and, exists, desc, inArray, or, isNull, type SQL } from 'drizzle-orm';
import { QueryCondition, resolveWithinRadiusConditions, UnknownLocationPreferenceError } from '@festgrid/domain/query';
import { buildInstagramPermalink } from '@festgrid/domain/scraper';
import { postExtractionProgressByPostId } from '../../lib/posts/post-extraction-progress.js';
import type { EventParent, SocialMediaAccountProfileParent } from '../../lib/graphql-mappers.js';
import { InvalidUserLocationInputError } from '@festgrid/domain/user-locations';
import { isValidIanaTimezone, resolveViewerTimezone, DEFAULT_VIEWER_TIMEZONE } from '@festgrid/domain/users';
import { getOrCreateUserSettings } from '../../lib/user-settings/get-or-create-user-settings.js';
import { resolveInstagramOEmbed } from '../../lib/instagram-oembed/adapter.js';
import { GraphQLError } from 'graphql';
import { buildEventsQueryCondition, resolveTodayISO, DEFAULT_HIDE_PAST_EVENTS_AFTER_DAYS, resolveServedImageUrl, resolveInstagramEmbedResult, parsePlatformPrefixedEventSlug, toRegistrationOptionDescriptor, composeWhatsAppMessage, type RegistrationMessageLocale, readStoredEventLinks, toEventLinkPublicId, toSafeRegistrationLabel, getDestinationHost } from '@festgrid/domain/events';
import { resolveOutboundLink } from '../../lib/outbound-links/resolve-outbound-link.js';
import { revealRegistrationContact } from '../../lib/registration-contact/reveal-registration-contact.js';
import { deriveEventLinkHash, getLinkIdSecret } from '../../lib/outbound-links/event-link-hash.js';
import { validateFilterNode, compileFilterNodeToQueryCondition } from '@festgrid/domain/ai-event-filters';
import { readStoredEventTiers, computeDisplayFromPrice, type HighlightEntry } from '@festgrid/domain';
import { postGroupingReasonToGraphQL } from '@festgrid/domain/posts';
import { readViewHistoryPage, parseViewHistoryCursor } from '../../lib/discovery/index.js';
import { UUID_PATTERN, DISCOVERY_PAGE_LIMIT_MAX, resolveRequestNow, EVENT_FIELD_DEPENDENCIES, batchScheduleRowsForEvents, attachHighlightItems, type HighlightRow, requestsHighlight, eventsAuthProbe, formatFilterValidationIssues, EVENT_SELECT_OPTIONS } from './shared.js';

// Story 12.3 -- the most options one unauthenticated read returns (10 links at most per event, plus phones, a file and a contact).
export const REGISTRATION_OPTIONS_READ_LIMIT = 20;

// Story 12.6 Part B: GraphQL `Int` carries only 32-bit signed integers. A stored price outside that (a fraction, or above 2147483647) is shown as
// "no price" instead of failing the whole non-null list. `readStoredEventTiers` stays as it is: the extraction merge uses it.
export const GRAPHQL_INT_MAX = 2147483647;

export function toServedEventTiers(stored: unknown) {
  return readStoredEventTiers(stored).map((tier) =>
    typeof tier.price === 'number' && !(Number.isSafeInteger(tier.price) && tier.price >= 0 && tier.price <= GRAPHQL_INT_MAX)
      ? { ...tier, price: undefined }
      : tier,
  );
}

// An empty, invalid or missing stored zone falls back to the default viewer zone (`resolveTodayISO` would use the UTC date for an invalid one).
export function resolveFromPriceToday(now: Date, storedZone: unknown): string {
  const zone = typeof storedZone === 'string' && isValidIanaTimezone(storedZone) ? storedZone : DEFAULT_VIEWER_TIMEZONE;
  return resolveTodayISO(now, zone);
}

export const eventsTypes = {
  // Story 12.4 (AD-57 Rule 3) -- the id is derived lazily, so an old document that asks only `links { url label }` never needs the secret.
  RegistrationOptionDescriptor: {
    // Story 12.10 (readiness G1-4): the preview text equals the `text` parameter `/go/` puts in the wa.me link (one domain function).
    whatsAppMessage: (parent: { whatsAppEventName?: string | null }, { locale }: { locale?: RegistrationMessageLocale }) =>
      typeof parent.whatsAppEventName === 'string'
        ? composeWhatsAppMessage({ locale: locale ?? 'ID', eventName: parent.whatsAppEventName })
        : null,
  },
  EventLinkDescriptor: {
    id: (parent) => {
      const secret = getLinkIdSecret();
      if (secret === null || !parent.eventId) {
        throw new GraphQLError('Link ids are unavailable', { extensions: { code: 'LINK_ID_UNAVAILABLE' } });
      }
      return toEventLinkPublicId(parent.eventId, deriveEventLinkHash(secret, parent.eventId, parent.url));
    },
    label: (parent) => toSafeRegistrationLabel(parent.label),
    host: (parent) => getDestinationHost(parent.url) || null,
    // Part C (AC 13): the stored destination stays in the parent only so `id` and `host` can be derived; the public read never returns it.
    url: () => null,
  },
  Event: {
    // Story 12.6 Part B: the stored tiers through the one parser that accepts the jsonb-string form (BUG-063); `coreEventName` is never a field.
    eventTiers: (parent) => toServedEventTiers(parent.eventTiers),
    // Story 12.6 Part B (owner gate 2026-12-24): the display rule, counted from "today" in the event's timezone.
    fromPrice: (parent, _args, context) =>
      computeDisplayFromPrice(toServedEventTiers(parent.eventTiers), resolveFromPriceToday(resolveRequestNow(context), parent.fromPriceTimezone)),
    links: (parent) =>
      parent.links === null || parent.links === undefined
        ? null
        : readStoredEventLinks(parent.links).map((link) => ({ eventId: parent.id, ...link })),
    sourceSocialMediaAccountProfile: async (parent, args, context, info) => {
      if (!parent.postId) {
        return null;
      }
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id
      }).from(socialMediaAccountProfiles)
        .innerJoin(posts, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(posts.id, parent.postId));

      return (rows[0]) || null;
    },
    coauthors: async (parent, args, context, info) => {
      if (!parent.postId) {
        return [];
      }
      const requestedFields = buildOptimizedDrizzleSelect(socialMediaAccountProfiles, info);
      const rows = await db.select({
        ...requestedFields,
        id: socialMediaAccountProfiles.id
      }).from(postAccountAssociations)
        .innerJoin(socialMediaAccountProfiles, eq(postAccountAssociations.accountId, socialMediaAccountProfiles.id))
        .where(and(eq(postAccountAssociations.postId, parent.postId), eq(postAccountAssociations.role, 'COAUTHOR')))
        .orderBy(asc(postAccountAssociations.createdAt));

      return rows;
    },
    // Story 3.6u (AC1, AD-30 Rule 11) — every post linked to this event (not just the primary
    // post), primary-first-then-link-order. Follows `batchScheduleRowsForEvents`'s batched-`IN`
    // idiom (AD-17): one query over `event_posts`/`posts` keyed by `inArray(eventPosts.eventId,
    // ...)` (a singleton array here since this field is confined to `getEventBySlug`'s singular
    // lookup, AC1), grouped in JS, plus one batched-`IN` follow-up query for every linked post's
    // own `coauthors` (keyed by `postId`, mirroring `Event.coauthors` above but per-post) --
    // never a per-post-per-field N+1.
    sourcePosts: async (parent, args, context, info) => {
      const linkRows = await db.select({
        postId: eventPosts.postId,
        extractionOrdinal: eventPosts.extractionOrdinal,
        linkCreatedAt: eventPosts.createdAt,
        postedAt: posts.publishedAt,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        groupingReason: posts.groupingReason,
        extractedEventCount: posts.extractedEventCount,
        title: posts.title,
        platformPostId: posts.platformPostId,
        postType: posts.platformPostType,
        accountId: socialMediaAccountProfiles.id,
        accountIdentifier: socialMediaAccountProfiles.accountId,
        accountPlatform: socialMediaAccountProfiles.platform,
        accountDisplayName: socialMediaAccountProfiles.displayName,
        accountUsername: socialMediaAccountProfiles.username,
        accountProfileImageUrl: socialMediaAccountProfiles.profileImageUrl,
      }).from(eventPosts)
        .innerJoin(posts, eq(eventPosts.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(inArray(eventPosts.eventId, [parent.id]));

      if (linkRows.length === 0) {
        return [];
      }

      const postIds = linkRows.map((row) => row.postId);
      const coauthorRows = await db.select({
        postId: postAccountAssociations.postId,
        id: socialMediaAccountProfiles.id,
        accountId: socialMediaAccountProfiles.accountId,
        platform: socialMediaAccountProfiles.platform,
        displayName: socialMediaAccountProfiles.displayName,
        username: socialMediaAccountProfiles.username,
        profileImageUrl: socialMediaAccountProfiles.profileImageUrl,
        createdAt: postAccountAssociations.createdAt,
      }).from(postAccountAssociations)
        .innerJoin(socialMediaAccountProfiles, eq(postAccountAssociations.accountId, socialMediaAccountProfiles.id))
        .where(and(inArray(postAccountAssociations.postId, postIds), eq(postAccountAssociations.role, 'COAUTHOR')))
        .orderBy(asc(postAccountAssociations.createdAt));

      const coauthorsByPost = new Map<string, any[]>();
      for (const row of coauthorRows) {
        const list = coauthorsByPost.get(row.postId) ?? [];
        list.push({
          id: row.id,
          accountId: row.accountId,
          platform: row.platform,
          displayName: row.displayName,
          username: row.username,
          profileImageUrl: row.profileImageUrl,
        });
        coauthorsByPost.set(row.postId, list);
      }

      const primaryFirst = (row: { postId: string }) => (row.postId === parent.postId ? 0 : 1);
      const sorted = [...linkRows].sort((a, b) => {
        const primaryDiff = primaryFirst(a) - primaryFirst(b);
        if (primaryDiff !== 0) return primaryDiff;
        const ordinalA = a.extractionOrdinal ?? Number.MAX_SAFE_INTEGER;
        const ordinalB = b.extractionOrdinal ?? Number.MAX_SAFE_INTEGER;
        if (ordinalA !== ordinalB) return ordinalA - ordinalB;
        const createdAtA = a.linkCreatedAt instanceof Date ? a.linkCreatedAt.getTime() : 0;
        const createdAtB = b.linkCreatedAt instanceof Date ? b.linkCreatedAt.getTime() : 0;
        return createdAtA - createdAtB;
      });

      return sorted.map((row) => ({
        postId: row.postId,
        isPrimary: row.postId === parent.postId,
        groupingReason: row.groupingReason ? postGroupingReasonToGraphQL(row.groupingReason) : null,
        extractedEventCount: row.extractedEventCount ?? null,
        title: row.title || null,
        postedAt: row.postedAt instanceof Date ? row.postedAt.toISOString() : (row.postedAt || null),
        sourcePostUrl: row.sourcePostUrl || null,
        originalPostUrl: row.originalPostUrl || null,
        platformPostId: row.platformPostId || null,
        postType: row.postType || null,
        account: row.accountId ? ({
          id: row.accountId,
          accountId: row.accountIdentifier,
          platform: row.accountPlatform,
          displayName: row.accountDisplayName,
          username: row.accountUsername,
          profileImageUrl: row.accountProfileImageUrl,
        } as SocialMediaAccountProfileParent) : null,
        coauthors: coauthorsByPost.get(row.postId) ?? [],
      }));
    },
    schedules: async (parent, args, context, info) => {
      // Story 1.i1h (Task 3.4) — windowed-mode short-circuit. `Query.events`' windowed
      // (`perDayLimit`) branch is schedule-first, so it pre-populates the exact matched
      // schedule(s) for this row on this resolver-internal marker. Checked *first*, ahead of
      // the Story 1.3j `parent.schedules` passthrough below, because the windowed branch
      // deliberately does not select a `schedules` array column.
      //
      // A strict no-op for every other caller: only rows produced by the windowed branch ever
      // carry this property, so Discovery/Feed/Favorites/My-Calendar/the event-detail page all
      // fall straight through to the existing behaviour. Never exposed through the GraphQL
      // schema.
      if (parent.__schedulesPreloaded) {
        return parent.__schedulesPreloaded;
      }
      // Story 1.3j (AC3, AD-17 Rule 2) — passthrough: read the batched schedules already
      // pre-populated on the parent by the `events` resolver. Fall back to the legacy per-row
      // query only when absent (a defensive path for a caller that reaches this resolver
      // without pre-population; never the expected path once this ships).
      if (parent.schedules !== undefined) {
        return parent.schedules;
      }
      const requestedFields = buildOptimizedDrizzleSelect(schedules, info);
      const rows = await db.select({
        ...requestedFields,
        id: schedules.id
      }).from(schedules).where(eq(schedules.eventId, parent.id));
      return rows;
    },
    imageUrl: (parent) => resolveServedImageUrl({
      imageUrl: parent.imageUrl,
      durableImageUrl: parent.durableImageUrl,
      durableThumbnailUrl: parent.durableThumbnailUrl,
      imageUrlExpiresAt: parent.imageUrlExpiresAt,
      isImageStorageOptedIn: parent.isImageStorageOptedIn === true,
    }),
    durableImageUrl: (parent) => parent.durableImageUrl || null,
    durableThumbnailUrl: (parent) => parent.durableThumbnailUrl || null,
    videoUrl: (parent) => parent.videoUrl || null,
    instagramEmbed: async (parent) => {
      const postUrl = parent.originalPostUrl || parent.sourcePostUrl;
      if (!postUrl) {
        return null;
      }
      const adapterResult = await resolveInstagramOEmbed(postUrl);
      return resolveInstagramEmbedResult({
        adapterResult,
        isImageStorageOptedIn: parent.isImageStorageOptedIn === true,
        durableImageUrl: parent.durableImageUrl,
      });
    },
    sourcePostUrl: (parent) => parent.sourcePostUrl || null,
    originalPostUrl: (parent) => parent.originalPostUrl || null,
    publishedAt: (parent) => parent.publishedAt instanceof Date ? parent.publishedAt.toISOString() : (parent.publishedAt || null),
    isFavorited: async (parent, _, context) => {
      // Story 1.3j (AC1, AD-17 Rule 1) — passthrough: read the value pre-populated on the
      // parent by the `events` resolver's batched select. Fall back to the legacy per-row
      // query (with its anonymous/error → false shape preserved) only when absent.
      if (parent.isFavorited !== undefined) {
        return parent.isFavorited;
      }
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: favorites.id })
          .from(favorites)
          .where(and(
            eq(favorites.userId, authUser.userId),
            eq(favorites.eventId, parent.id),
            activeOnly(favorites)
          ));
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    favoriteCount: async (parent) => {
      // Story 1.3j (AC1, AD-17 Rule 1) — passthrough: read the value pre-populated on the
      // parent by the `events` resolver's batched select. Fall back to the legacy per-row
      // query only when absent.
      if (parent.favoriteCount !== undefined) {
        return parent.favoriteCount;
      }
      const rows = await db.select({ count: count() })
        .from(favorites)
        .where(and(
          eq(favorites.eventId, parent.id),
          activeOnly(favorites)
        ));
      return rows[0]?.count ?? 0;
    },
    isAddedToCalendar: async (parent, _, context) => {
      // Story 1.3j (AC1, AD-17 Rule 1) — passthrough: read the value pre-populated on the
      // parent by the `events` resolver's batched select. Fall back to the legacy per-row
      // query (with its anonymous/error → false shape preserved) only when absent.
      if (parent.isAddedToCalendar !== undefined) {
        return parent.isAddedToCalendar;
      }
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: calendarAdditions.id })
          .from(calendarAdditions)
          .where(and(
            eq(calendarAdditions.userId, authUser.userId),
            eq(calendarAdditions.eventId, parent.id),
            activeOnly(calendarAdditions)
          ));
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    isHiddenForCurrentUser: async (parent, _, context) => {
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: reports.id })
          .from(reports)
          .where(and(eq(reports.reporterUserId, authUser.userId), eq(reports.eventId, parent.id)));
        return rows.length > 0;
      } catch {
        return false;
      }
    },
    // Story 11.13: pre-populated by `attachHighlightItems` when requested; an event row that never went through it has none.
    highlightItems: (parent) => (parent as { highlightItems?: string[] }).highlightItems ?? [],
    highlightEntries: (parent) => (parent as { highlightEntries?: HighlightEntry[] }).highlightEntries ?? [],
    isExpiredForCurrentUser: async (parent, _, context) => {
      try {
        const authUser = requireAuth(context);
        const settings = await getOrCreateUserSettings(authUser.userId);
        const hidePastEventsAfterDays = settings.hidePastEventsAfterDays;

        // Own independent `now()` capture — this is a separate resolver invocation/request,
        // not sharing Query.events' request lifecycle (Story 0.36 AC7 Dev Notes).
        const now = resolveRequestNow(context);
        const pastCutoff = { instant: now.toISOString(), hidePastEventsAfterDays };

        // Negated past-event overlaps check
        const rows = await db.select({ id: schedules.id })
          .from(schedules)
          .where(and(
            eq(schedules.eventId, parent.id),
            flaggedOrNoFlaggedRowSql(parent.id),
            sql`${pastRowRangeSql()} && daterange(${buildPastCutoffDateSql(pastCutoff, schedules.timezone, schedules.timezoneStatus)}, NULL, '[]')`
          ));
        return rows.length === 0;
      } catch {
        return false;
      }
    }
  },
  Schedule: {
    // Story 11.13: the generated column is never NULL in Postgres (`is_display AND stage NOT IN (...)`), but drizzle types it nullable.
    displayIsDummy: (parent) => parent.displayIsDummy ?? false,
    isAddedToCalendar: async (parent, _, context) => {
      // Story 1.6c (AC1) — passthrough: read the value pre-populated on the parent by the
      // batched schedules query (`event`/`eventBySlug`, Task 2). Falls back to the legacy
      // per-schedule query only when absent — mirrors the Event-level passthrough pattern
      // already shipped by Story 1.3j (`Event.isFavorited`/`favoriteCount`/`isAddedToCalendar`).
      // Without this check, Task 2's batched `isAddedToCalendar` virtual field would be computed
      // but silently discarded, and this resolver would still issue one query per schedule.
      if (parent.isAddedToCalendar !== undefined) {
        return parent.isAddedToCalendar;
      }
      try {
        const authUser = requireAuth(context);
        const rows = await db.select({ id: calendarAdditions.id })
          .from(calendarAdditions)
          .where(and(
            eq(calendarAdditions.userId, authUser.userId),
            eq(calendarAdditions.scheduleId, parent.id),
            activeOnly(calendarAdditions)
          ));
        return rows.length > 0;
      } catch {
        return false;
      }
    }
  },
} satisfies Resolvers;

export const eventsQueries = {
    // Story 12.4 (AD-57 Rule 1, PRD FR132) -- public: the first-party `/go/` route reads it without a session. Takes only an opaque id, never
    // a URL; never says why an id is unavailable; carries no user identifier. Story 12.10: a destination that carries a phone number takes one
    // slot of the per-IP budget (`context.clientIp`) after every other check, and over budget gives RATE_LIMITED; `locale` is a closed value.
    resolveOutboundLink: async (_, { id, locale }: { id: string; locale?: RegistrationMessageLocale }, context) =>
      resolveOutboundLink(id, { clientIp: context.clientIp, locale }),
    // Story 12.4 (readiness G1-2, owner decision G4) -- the raw stored links for the correction dialog, any signed-in user. No existence oracle.
    eventLinksForCorrection: async (_, { eventId }, context) => {
      requireAuth(context);
      if (!UUID_PATTERN.test(eventId)) {
        return [];
      }
      const [row] = await db
        .select({ links: events.links })
        .from(events)
        .where(and(eq(events.id, eventId), activeOnly(events), isNull(events.mergedIntoEventId)))
        .limit(1);
      return row ? readStoredEventLinks(row.links) : [];
    },
    health: () => true,
    events: async (_, { query, filter, expression, limit, offset, perDayLimit, includeSoftDeleted, includeMyArchived, timezone: timezoneArg, history, historyCursor }, context, info) => {
      // Story 15.3 (AD-68 rule 4): the History read is an early branch; the list path below is untouched. Arguments are checked before any
      // database read, then `requireAuth` (a top-level call, so the auth ratchet keeps `Query.events` optional-auth), then it returns.
      if (history === true || historyCursor != null) {
        const badHistoryInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
        if (history !== true) throw badHistoryInput('historyCursor needs history: true.');
        if (query != null || filter != null || expression != null || perDayLimit != null || includeSoftDeleted != null || includeMyArchived != null
          || (offset != null && offset !== 0)) {
          throw badHistoryInput('history: true takes only limit and historyCursor.');
        }
        const historyLimit = limit ?? DISCOVERY_PAGE_LIMIT_MAX;
        if (!Number.isInteger(historyLimit) || historyLimit < 1 || historyLimit > DISCOVERY_PAGE_LIMIT_MAX) {
          throw badHistoryInput(`limit must be between 1 and ${DISCOVERY_PAGE_LIMIT_MAX}.`);
        }
        const cursor = historyCursor != null ? parseViewHistoryCursor(historyCursor) : null;
        if (historyCursor != null && !cursor) throw badHistoryInput('historyCursor must be <ISO 8601 UTC time>|<event id>.');
        const authUser = requireAuth(context);
        const requestedItemFields = getRequestedFieldNames(info, 'items');
        return readViewHistoryPage({
          userId: authUser.userId,
          now: resolveRequestNow(context),
          limit: historyLimit,
          cursor,
          items: {
            select: (fieldMap) => buildOptimizedDrizzleSelect(events, info, {
              path: 'items',
              dependencies: EVENT_FIELD_DEPENDENCIES,
              virtualFields: {
                isFavorited: fieldMap.isFavorited,
                favoriteCount: fieldMap.favoriteCount,
                isAddedToCalendar: fieldMap.isAddedToCalendar,
              },
            }),
            hydrate: async (items) => {
              if (requestedItemFields.has('schedules') && items.length > 0) {
                const schedulesByEvent = await batchScheduleRowsForEvents({ eventIds: items.map((i) => i.id), info, path: ['items', 'schedules'] });
                for (const item of items) {
                  item.schedules = schedulesByEvent.get(item.id) ?? [];
                }
              }
              await attachHighlightItems(items as HighlightRow[], requestsHighlight(requestedItemFields));
            },
          },
        });
      }
      if (filter && expression) {
        throw new GraphQLError('Provide either the flat filter or the expression, not both.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }
      // Story 11.22 (BUG-097, G1-2): the viewer's zone, sent by the page, decides "today". A
      // non-null value must be a valid IANA zone; null/absent falls back below.
      if (timezoneArg != null && !isValidIanaTimezone(timezoneArg)) {
        throw new GraphQLError('Invalid IANA timezone.', {
          extensions: { code: 'BAD_USER_INPUT' }
        });
      }
      const hasFavoritedEqTrue = (condition: QueryCondition | undefined): boolean => {
        if (!condition) {
          return false;
        }
        if ('conditions' in condition) {
          return condition.conditions.some(hasFavoritedEqTrue);
        }
        return condition.field === 'isFavorited' && condition.operator === 'eq' && condition.value === true;
      };

      const hasWithinRadiusCondition = (condition: QueryCondition | undefined): boolean => {
        if (!condition) return false;
        if ('conditions' in condition) return condition.conditions.some(hasWithinRadiusCondition);
        return condition.operator === 'withinRadius';
      };

      // Story 1.i1h (Task 4.1, AC6) — collects every exact schedule-date pinned by the
      // (already-merged) condition tree, i.e. an `overlaps` on `scheduleDateRange` whose
      // `from === to`. The caller only uses the result when it holds exactly *one* distinct
      // date: the ORDER BY tie-break it enables is only sound when the entire result set
      // provably shares one date, and an ambiguous tree (two different exact dates) must not
      // silently pick one. The week-level fetch's own `{from: weekStart, to: weekEnd}`
      // overlap is deliberately not "exact" and contributes nothing, so that caller's ordering
      // is untouched. Mirrors the `hasWithinRadiusCondition`/`hasFavoritedEqTrue` walkers above.
      const collectExactDates = (condition: QueryCondition | undefined, found: Set<string>): void => {
        if (!condition) return;
        if ('conditions' in condition) {
          // Story 9.3 -- an exact date pinned *inside* a negation is excluded by the filter, not
          // positively pinned by it, so it must never reach the calendar-view ORDER BY tie-break
          // this collector feeds. Reachable now that `Query.events`'s new `expression` argument
          // can produce a `'not'`-operator group wrapping a `dateRange`/`dayOfWeek` leaf.
          // Epic 9 review (P18): the same holds for an `or` -- `OR(dateRange TODAY, keyword jazz)`
          // matches events on other dates, so one branch's exact date does not pin the result set.
          if (condition.operator !== 'and') return;
          for (const child of condition.conditions) {
            collectExactDates(child, found);
          }
          return;
        }
        if (condition.field !== 'scheduleDateRange' || condition.operator !== 'overlaps') {
          return;
        }
        const value = condition.value as { from?: unknown; to?: unknown } | null | undefined;
        if (value && typeof value.from === 'string' && value.from === value.to) {
          found.add(value.from);
        }
      };

      // Create field map for DSL
      // Check auth silently for filter correlations
      let userId: string | null = null;
      try {
        const authUser = eventsAuthProbe(context);
        userId = authUser.userId;
      } catch (err) {
        // Public events query: swallow only UNAUTHENTICATED errors from the
        // silent auth probe. Any other error is a genuine failure and must
        // propagate instead of being hidden.
        if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
          throw err;
        }
      }

      let hidePastEventsAfterDays = DEFAULT_HIDE_PAST_EVENTS_AFTER_DAYS;
      if (userId) {
        const settings = await getOrCreateUserSettings(userId);
        hidePastEventsAfterDays = settings.hidePastEventsAfterDays;
      }

      // The one captured `now` for this request. `buildDefaultEventVisibilityConditions` and the
      // `isPastEvent` expression below both take their cutoff from this instant, in each
      // schedule's own timezone (BUG-096, `buildPastCutoffDateSql`), so they stay complements.
      // Story 0.i5d Task 3: allow tests to pin `now` via `context.now` so the TODAY
      // temporal-filter's `!ended` boundary can be asserted deterministically against the
      // shared `ended-cases` fixture. Only honored in test builds -- never exposed as GraphQL
      // input, so this cannot be influenced by a real client request.
      const now = resolveRequestNow(context);
      const pastCutoff = { instant: now.toISOString(), hidePastEventsAfterDays };

      // Story 11.22 (AC 14): the viewer's zone = the argument; when it is absent, for a signed-in
      // user the stored `users.timezone` (one select, issued ONLY when the argument is absent: no
      // new unconditional secondary query on this hot endpoint); then Asia/Jakarta. The same
      // `resolveViewerTimezone` the pages call, so the order cannot drift.
      let storedTimezone: string | null = null;
      if (timezoneArg == null && userId) {
        const storedRows = await db.select({ timezone: users.timezone }).from(users)
          .where(eq(users.id, userId))
          .limit(1);
        storedTimezone = storedRows[0]?.timezone ?? null;
      }
      const viewerTimezone = resolveViewerTimezone({ requested: timezoneArg, stored: storedTimezone });

      // Story 2.7 — the display/sort key uses the next-upcoming schedule,
      // defined as one whose (end ?? start) date is today or later, counted on the VIEWER's
      // day (Story 11.22; it was the UTC date), picked by the earliest start date, falling back
      // to the main schedule.
      const today = resolveTodayISO(now, viewerTimezone);

      // Story 0.36 AC7: pass the same `now` explicitly so isPastEvent (above) and the
      // default-visibility gate always agree on the same instant within this request,
      // instead of buildDefaultEventVisibilityConditions defaulting to its own new Date().
      const defaultVisibilityConditions = buildEventListVisibilityConditions({ hidePastEventsAfterDays, userId, now });

      let baseQuery = query;
      if (filter) {
        try {
          const filterQuery = buildEventsQueryCondition({ filter, currentDate: now, timezone: viewerTimezone });
          if (filterQuery) {
            if (baseQuery) {
              baseQuery = {
                operator: 'and',
                conditions: [baseQuery, filterQuery],
              };
            } else {
              baseQuery = filterQuery;
            }
          }
        } catch (err) {
          throw new GraphQLError((err as Error).message, { extensions: { code: 'BAD_REQUEST' } });
        }
      }
      if (expression) {
        const validation = validateFilterNode(expression);
        if (!validation.valid) {
          throw new GraphQLError(formatFilterValidationIssues(validation.issues), {
            extensions: { code: 'BAD_USER_INPUT' }
          });
        }
        try {
          const expressionQuery = compileFilterNodeToQueryCondition(validation.node, { currentDate: now, timezone: viewerTimezone });
          if (expressionQuery) {
            if (baseQuery) {
              baseQuery = {
                operator: 'and',
                conditions: [baseQuery, expressionQuery],
              };
            } else {
              baseQuery = expressionQuery;
            }
          }
        } catch (err) {
          throw new GraphQLError((err as Error).message, { extensions: { code: 'BAD_REQUEST' } });
        }
      }

      if (hasWithinRadiusCondition(baseQuery as QueryCondition | undefined) && userId === null) {
        requireAuth(context);
      }

      let resolvedQuery = baseQuery;
      if (userId && hasWithinRadiusCondition(baseQuery as QueryCondition | undefined)) {
        const locationRows = await db.select({
          id: userLocations.id,
          latitude: userLocations.latitude,
          longitude: userLocations.longitude,
        }).from(userLocations).where(eq(userLocations.userId, userId));
        
        const locationsById = new Map(locationRows.map(r => [r.id, { latitude: r.latitude, longitude: r.longitude }]));
        try {
          resolvedQuery = resolveWithinRadiusConditions(baseQuery as QueryCondition, locationsById);
        } catch (err) {
          if (err instanceof UnknownLocationPreferenceError) {
            throw new GraphQLError('Location not found', { extensions: { code: 'NOT_FOUND' } });
          }
          if (err instanceof InvalidUserLocationInputError) {
            throw new GraphQLError((err as Error).message, { extensions: { code: 'BAD_REQUEST' } });
          }
          throw err;
        }
      }

      // The field map of the DSL, shared with `Query.discovery` (Story 15.4, AD-64 rule 1).
      const fieldMap = buildEventFieldMap({ userId, pastCutoff, excludesDeletedEvents: includeMyArchived !== true && includeSoftDeleted !== true });

      let mergedCondition: QueryCondition;
      let whereClause;
      if (includeMyArchived === true) {
        requireAuth(context);
        const forcedHiddenCondition: QueryCondition = {
          operator: 'or',
          conditions: [
            { field: 'isPastEvent', operator: 'eq', value: true },
            { field: 'isHiddenByModeration', operator: 'eq', value: true },
            { field: 'isReportedByCurrentUser', operator: 'eq', value: true },
          ],
        };
        const forcedConnectionCondition: QueryCondition = {
          operator: 'or',
          conditions: [
            { field: 'isFavorited', operator: 'eq', value: true },
            { field: 'isAddedToCalendar', operator: 'eq', value: true },
            { field: 'isFromSubscribedAccount', operator: 'eq', value: true },
          ],
        };
        const finalCondition: QueryCondition = {
          operator: 'and',
          conditions: [
            ...(resolvedQuery ? [resolvedQuery as QueryCondition] : []),
            forcedHiddenCondition,
            forcedConnectionCondition,
          ],
        };
        mergedCondition = finalCondition;
        whereClause = buildDrizzleWhere(finalCondition, fieldMap);
      } else {
        const finalCondition: QueryCondition = {
          operator: 'and',
          conditions: [
            ...(resolvedQuery ? [resolvedQuery as QueryCondition] : []),
            ...defaultVisibilityConditions,
          ],
        };
        mergedCondition = finalCondition;
        whereClause = buildDrizzleWhere(finalCondition, fieldMap);

        if (includeSoftDeleted === true) {
          requireModerator(context);
        } else {
          whereClause = whereClause ? and(whereClause, activeOnly(events)) : activeOnly(events);
        }
      }
      
      const qLimit = Math.min(limit ?? 1000, 1000);
      const qOffset = offset ?? 0;
      const sortByFavoritedAt = Boolean(userId) && hasFavoritedEqTrue(query as QueryCondition | undefined);

      const requestedFields = buildOptimizedDrizzleSelect(events, info, {
        path: 'items',
        // Story 1.3j (AC1, AD-17 Rule 1) — computed/virtual fields resolved during the
        // parent-row select instead of per-row field resolvers. Each expression is emitted
        // only when its GraphQL field is actually requested. `isFavorited`/`isAddedToCalendar`
        // reuse the exact `fieldMap` EXISTS expressions (previously used only for WHERE
        // filtering); `favoriteCount` is the new correlated-subquery count added above.
        dependencies: EVENT_FIELD_DEPENDENCIES,
        virtualFields: {
          isFavorited: fieldMap.isFavorited,
          favoriteCount: fieldMap.favoriteCount,
          isAddedToCalendar: fieldMap.isAddedToCalendar,
        },
      });
      // Story 16.3 (AD-71 rule 7): the catalogue version, read ONLY when asked, as its own awaited statement placed AFTER every argument
      // check and throw of this resolver (BAD_REQUEST, BAD_USER_INPUT, NOT_FOUND, requireAuth, requireModerator: an invalid request never
      // spends a statement on the single connection) and BEFORE the first statement that reads events, schedules or posts for the list
      // (never in a Promise.all: READ COMMITTED, so the search sees at least what the version counted and the error is always a needless
      // rebuild, never a missed change). A failed read is `null`, the list still returns.
      const catalogueVersion = getRequestedFieldNames(info).has('catalogueVersion') ? await readCatalogueVersion() : null;

      // -----------------------------------------------------------------------------------
      // Story 1.i1h (AC1-AC3, AC5-AC6) — "calendar windowed mode".
      //
      // Triggered by the new optional `perDayLimit` argument, and used only by `apps/web`'s
      // Discovery calendar week fetch (`CalendarView.tsx`). Two things change versus the flat
      // event-first path below:
      //
      // 1. Row granularity becomes *schedule*-first, not event-first. The fairness problem this
      //    fixes (BUG-036) is per-day, and a day is made of schedule occurrences —
      //    `WeeklyCalendarView`'s `dayBuckets` flattens each event's `schedules` into one
      //    calendar card per schedule client-side. The old flat `ORDER BY + LIMIT` over events
      //    let one popular day consume the entire 1000-row budget and silently starve a later
      //    day of the same week.
      // 2. Each day gets its own budget via a SQL window function partitioned on
      //    `schedules.event_start_date` (the first `ROW_NUMBER()`/`OVER (PARTITION BY)` use in
      //    this file — deliberately resolver-local for now; extract only once a second
      //    "fair per-group pagination" need appears, following `resolveWithinRadiusConditions`).
      //
      // Everything above this point (auth, visibility defaults, `includeSoftDeleted`/
      // `includeMyArchived`, the DSL `whereClause`, `fieldMap`) is *shared* with the flat path
      // and unchanged — the two paths diverge only from here down, so a bug in one cannot
      // regress the other by construction.
      // -----------------------------------------------------------------------------------
      if (perDayLimit != null) {
        const safePerDayLimit = Math.max(1, Math.min(Math.floor(perDayLimit), 1000));

        // AC1 (multi-day exemption) — a schedule spanning more than one day is one continuous
        // occurrence, so its per-day segments must never be counted against a day's budget:
        // otherwise a week-long festival could evict a genuinely different single-day event
        // just by existing. Exempt rows are always returned, whatever their rank.
        //
        // BUG-026 note: the "collapsed day-of-week runs" half of AD-23 rule 2 is deliberately
        // NOT implemented here — `Schedule.applicableDaysOfWeek` does not exist in the schema
        // yet (confirmed by full-codebase grep at story-authoring time). Once that column
        // ships, extend this predicate with
        // `OR (schedules.applicable_days_of_week IS NOT NULL AND cardinality(schedules.applicable_days_of_week) > 0)`.
        // Do not build speculative SQL against a column that does not exist.
        // Story 11.13 (AD-58 Rule 3): the calendar reads the DISPLAY dates and only the rows that count (`is_display`), so a day's budget counts flagged rows.
        const isMultiDaySchedule = sql`(${schedules.displayEndDate} IS NOT NULL AND ${schedules.displayEndDate} <> ${schedules.displayStartDate})`;

        // AC1/AC6 — the per-day rank. This ORDER BY is the *same* key the flat path's
        // single-exact-date tie-break uses (Task 4), which is what keeps the windowed fetch's
        // first `perDayLimit` rows of a day and the overflow dialog's own offset-`perDayLimit`
        // continuation of that same day on one consistent ordering.
        //
        // The leading `CASE ... END` is what makes AC1's exemption real rather than nominal: an
        // exempt multi-day occurrence is ranked *after* every single-day one in its partition, so
        // the `rn <= N` cutoff below can never trim a day's single-day budget because a multi-day
        // occurrence happens to start earlier. The exempt row's own `rn` is therefore meaningless
        // (it is included by the `isMultiDay` disjunction, never by its rank) and the outer
        // chronological ORDER BY re-sorts the surviving rows, so this ranking order never leaks
        // into the response order.
        const dayRank = sql<number>`ROW_NUMBER() OVER (
          PARTITION BY ${schedules.displayStartDate}
          ORDER BY
            CASE WHEN ${isMultiDaySchedule} THEN 1 ELSE 0 END ASC,
            ${schedules.eventStartTime} ASC NULLS LAST,
            ${schedules.id} ASC
        )`;

        // Stage 1 — windowed *occurrence identification* only (event id, schedule id, and the
        // window/order keys). Deliberately a narrow projection: spreading the full Event and
        // Schedule column sets into a single flat row here would alias-collide (`id`,
        // `location`, `isAddedToCalendar`, `createdAt`, `updatedAt` all exist on both tables),
        // so the full rows are fetched separately below and zipped back by id — the same
        // two-query shape the flat path already uses for its batched `Event.schedules` select
        // (Story 1.3j AC3). `posts` is joined only because `fieldMap.hashtags` maps to
        // `posts.hashtags` and therefore may appear in `whereClause`.
        const windowedCandidates = db.select({
          // Every projection needs an explicit SQL alias: drizzle aliases a plain column by the
          // column's own SQL name, and showing both `events.id` and `schedules.id` in one subquery
          // select list would render two columns named `id`, making every outer reference
          // ("column reference \"id\" is ambiguous") unresolvable.
          eventId: sql<string>`${events.id}`.as('event_id'),
          scheduleId: sql<string>`${schedules.id}`.as('schedule_id'),
          startDate: sql<string>`${schedules.displayStartDate}`.as('start_date'),
          startTime: sql<string | null>`${schedules.eventStartTime}`.as('start_time'),
          // The two window-computed projections are raw `sql` expressions, and drizzle likewise
          // requires them to be explicitly aliased before an outer query can reference them through
          // the subquery — without `.as(...)` the outer WHERE/ORDER BY below throws "You tried to
          // reference \"dayRank\" field from a subquery, which is a raw SQL field, but it doesn't
          // have an alias declared".
          dayRank: dayRank.as('day_rank'),
          isMultiDay: isMultiDaySchedule.as('is_multi_day'),
        }).from(schedules)
          .innerJoin(events, eq(schedules.eventId, events.id))
          .leftJoin(posts, eq(events.postId, posts.id))
          // Story 11.33 (AC 4, review round 2): `whereClause` matches an EVENT (an `exists` over its rows), but this select lists every
          // displayed row of a matched event, so a `month` row that sits beside the day row of the week would come back as a multi-day,
          // `perDayLimit`-exempt occurrence. A month row is never a calendar occurrence (a week never contains a whole month).
          .where(and(whereClause ?? sql`true`, eq(schedules.isDisplay, true), sql`${schedules.datePrecision} IS DISTINCT FROM 'month'`))
          .as('calendar_window_candidates');

        // The cutoff lives in an outer WHERE because Postgres cannot reference a window
        // function at the same query level that defines it. Exempt (multi-day) rows are never
        // subject to the cutoff — see AC1 above. The outer ORDER BY makes the whole week arrive
        // chronological across days, not merely correctly windowed within each day.
        const dayFairRows = await db.select({
          eventId: windowedCandidates.eventId,
          scheduleId: windowedCandidates.scheduleId,
          startDate: windowedCandidates.startDate,
          startTime: windowedCandidates.startTime,
        }).from(windowedCandidates)
          .where(sql`${windowedCandidates.dayRank} <= ${safePerDayLimit} OR ${windowedCandidates.isMultiDay}`)
          .orderBy(
            sql`${windowedCandidates.startDate} ASC`,
            sql`${windowedCandidates.startTime} ASC NULLS LAST`,
            sql`${windowedCandidates.scheduleId} ASC`
          );

        if (dayFairRows.length === 0) {
          return { items: [], hasMore: false, totalCount: 0, catalogueVersion };
        }

        // Stage 2 — the full Event rows, using the exact same projection the flat path's items
        // query builds, so every `Event` field resolver (`imageUrl`/`durableImageUrl`/
        // `videoUrl`/`sourceSocialMediaAccountProfile`/…) reads the same pre-selected columns
        // in both modes. No ORDER BY/LIMIT/OFFSET here: row order and the per-day budget were
        // already decided by `dayFairRows` above.
        const windowedEventRows = await db.select({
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
          .where(inArray(events.id, Array.from(new Set(dayFairRows.map((row) => row.eventId)))));

        const eventRowById = new Map<string, any>();
        for (const row of windowedEventRows) {
          eventRowById.set((row).id as string, row);
        }

        // Stage 3 (AC3 / Task 3.3) — the one matched schedule per occurrence, shaped with the
        // same field-selection helper the flat path's batched schedules query uses. The
        // dot-separated `path` form is Story 1.i1h Task 1's new capability; the array form
        // (`['items', 'schedules']`) remains equivalent.
        //
        // Each item carries exactly one schedule: an event with two schedules that both land in
        // the visible week intentionally appears as two `items` entries (one calendar card per
        // schedule), which is what `WeeklyCalendarView` already renders. No merging of multiple
        // schedules onto one event row is attempted in this branch.
        const wantsSchedules = getRequestedFieldNames(info, 'items').has('schedules');
        const scheduleRowById = new Map<string, any>();
        if (wantsSchedules) {
          const windowedScheduleRows = await db.select({
            ...buildOptimizedDrizzleSelect(schedules, info, { path: 'items.schedules' }),
            id: schedules.id,
            eventId: schedules.eventId,
          }).from(schedules).where(inArray(schedules.id, dayFairRows.map((row) => row.scheduleId)));

          for (const row of windowedScheduleRows) {
            scheduleRowById.set((row).id as string, row);
          }
        }

        // Zip stages 1-3 back into the `Event`-shaped rows the GraphQL layer expects.
        const windowedItems: EventParent[] = [];
        for (const row of dayFairRows) {
          const eventRow = eventRowById.get(row.eventId);
          if (!eventRow) {
            continue;
          }
          const item: EventParent = { ...(eventRow as EventParent) };
          if (wantsSchedules) {
            const scheduleRow = scheduleRowById.get(row.scheduleId);
            // Task 3.4's `Event.schedules` short-circuit reads this resolver-internal marker
            // first. It is never exposed through the GraphQL schema — that field resolver
            // consumes it and the schema only ever sees `schedules`.
            if (scheduleRow) {
              item.__schedulesPreloaded = [scheduleRow];
            }
          }
          windowedItems.push(item);
        }

        // Task 3.5 / AC3 — `hasMore`/`totalCount` are not consumed by windowed mode's only
        // caller (`CalendarView.tsx` destructures `data?.events?.items` only), so they are
        // computed cheaply from the page already in hand rather than paying for a second,
        // expensive COUNT query over the whole week. Do not "fix" this into a real count query
        // while there is still no consumer.
        return {
          items: windowedItems,
          hasMore: false,
          totalCount: windowedItems.length,
          catalogueVersion,
        };
      }



      // Note: to filter on schedules' columns safely with a left join, or sort, we filter schedules in the join or where clause.
      // The AC specifies: "default sort order... is by the event's main schedule's eventStartDate/eventStartTime ascending".
      // Let's ensure we only join main schedules for sorting/filtering.
      // Wait, AC1: "join schedules (filtered isMainSchedule = true) for the default sort key"
      
      const itemsQuery = db.select({
        ...requestedFields,
        ...eventListRowProjection,
      }).from(events)
        .leftJoin(schedules, mainSchedulesOnly)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .$dynamic();

      if (sortByFavoritedAt && userId) {
        itemsQuery.leftJoin(
          favorites,
          and(
            eq(favorites.userId, userId),
            eq(favorites.eventId, events.id),
            activeOnly(favorites)
          )
        );
      }

      if (whereClause) {
        itemsQuery.where(whereClause);
      }

      if (sortByFavoritedAt) {
        itemsQuery.orderBy(desc(favorites.createdAt));
      } else {
        // Story 2.7 — order by the event's next-upcoming schedule date, falling
        // back to its main schedule date, then to its earliest-start schedule
        // date. Keep this chain (upcoming → main → earliest-start) in sync with
        // `packages/domain/src/events/selectDisplaySchedule.ts` (the shared
        // display/sort contract). Story 16.2: the key is one timestamp per
        // schedule (date, then start time; see `buildDefaultEventDateOrder`
        // in event-list-conditions.ts), and the order ends in events.id. The join above is still required for
        // WHERE fields (performers, scheduleLocation, scheduleCoordinates);
        // sorting uses a correlated subquery so it considers every schedule for
        // the event.
        // Story 1.i1h (Task 4.2, AC6), reworked by spec-calendar-unified-banded-grid — when the
        // active condition pins exactly one date, the order is NOT the event-level key below but
        // the pinned-date order that mirrors the windowed path's `dayRank` (see the branch). Two
        // independently offset-paginated calls share that single-date filter (the windowed week
        // fetch's per-day rows, then the calendar's day continuation from `offset: perDayLimit`),
        // so both must walk one sequence or rows duplicate/skip across the two calls.
        //
        // Degenerate case: an event with two distinct same-date schedules cannot express
        // per-schedule position through an event-level ordering. The client merges pages keyed by
        // schedule id, so that narrowing never surfaces as a duplicate card.
        const exactDates = new Set<string>();
        collectExactDates(mergedCondition, exactDates);
        const singleExactDate = exactDates.size === 1 ? [...exactDates][0] : undefined;

        if (singleExactDate !== undefined) {
          // spec-calendar-unified-banded-grid — the day-scoped continuation of a truncated calendar
          // day. It must walk the SAME sequence the windowed week fetch ranked that day by
          // (`dayRank`): single-day occurrences first, by `event_start_time ASC NULLS LAST`, then
          // `schedules.id` — which is the calendar's one ordering (start date, end date, start time,
          // id) restricted to the single-day rows of one date. Multi-day occurrences covering the
          // date were all returned (exempt) by the week fetch already, so they sort LAST here: the
          // week fetch's first `perDayLimit` single-day rows are then exactly the `offset` this
          // call continues from, and nothing is duplicated or skipped. The "matching" schedule of an
          // event is the one overlapping the pinned date.
          //
          // The previous event-level "next upcoming date" key could not express that (it ranks an
          // event by a date unrelated to the pinned one), so the pinned-date path no longer uses it.
          // Same pick in all three keys: among the event's schedules overlapping the date,
          // single-day ones before multi-day ones, then time, then id (mirrors `dayRank`).
          // Story 11.13 (AD-58 Rule 3): s5, s6 and s7 read the DISPLAY dates of the flagged rows (`is_display`).
          itemsQuery.orderBy(sql`
            (SELECT CASE WHEN s5.display_end_date IS NOT NULL AND s5.display_end_date <> s5.display_start_date THEN 1 ELSE 0 END
              FROM schedules s5
              WHERE s5.event_id = ${events.id}
                AND s5.is_display
                AND daterange(s5.display_start_date, COALESCE(s5.display_end_date, s5.display_start_date), '[]')
                    && daterange(${singleExactDate}::date, ${singleExactDate}::date, '[]')
              ORDER BY CASE WHEN s5.display_end_date IS NOT NULL AND s5.display_end_date <> s5.display_start_date THEN 1 ELSE 0 END ASC,
                s5.event_start_time ASC NULLS LAST, s5.id ASC
              LIMIT 1) ASC NULLS LAST,
            (SELECT s6.event_start_time FROM schedules s6
              WHERE s6.event_id = ${events.id}
                AND s6.is_display
                AND daterange(s6.display_start_date, COALESCE(s6.display_end_date, s6.display_start_date), '[]')
                    && daterange(${singleExactDate}::date, ${singleExactDate}::date, '[]')
              ORDER BY CASE WHEN s6.display_end_date IS NOT NULL AND s6.display_end_date <> s6.display_start_date THEN 1 ELSE 0 END ASC,
                s6.event_start_time ASC NULLS LAST, s6.id ASC
              LIMIT 1) ASC NULLS LAST,
            (SELECT s7.id FROM schedules s7
              WHERE s7.event_id = ${events.id}
                AND s7.is_display
                AND daterange(s7.display_start_date, COALESCE(s7.display_end_date, s7.display_start_date), '[]')
                    && daterange(${singleExactDate}::date, ${singleExactDate}::date, '[]')
              ORDER BY CASE WHEN s7.display_end_date IS NOT NULL AND s7.display_end_date <> s7.display_start_date THEN 1 ELSE 0 END ASC,
                s7.event_start_time ASC NULLS LAST, s7.id ASC
              LIMIT 1) ASC
          `);
        } else {
          // The key is a date, and hundreds of events share one, so it alone is not a total order:
          // under LIMIT/OFFSET Postgres may break the ties differently per page, which repeated one
          // card and skipped another while Discovery scrolled (2026-10-30: one pass over 664 rows held
          // 614 distinct events). `events.id` as the last key makes the order total.
          // Story 11.13 (AD-58 Rule 3): the shape (upcoming, main, earliest) and the final `events.id` tie-break are unchanged; every
          // subquery reads the DISPLAY date of the flagged rows (`is_display`). A main row that is not flagged has no display date, so
          // the key falls through to the earliest flagged row.
          // Story 11.33 (AD-58 planned amendment 3): a `month` row sorts by the LAST day of its month (`nextDateSortSql`), so a month-only event
          // never rises above events dated earlier in that month; the pinned-date keys s5 to s7 above need no change (a single-date window
          // excludes a month row).
          itemsQuery.orderBy(buildDefaultEventDateOrder(today));
        }
      }
      itemsQuery.limit(qLimit + 1).offset(qOffset);

      const fetchedItems = (await itemsQuery) as EventParent[];

      const hasMore = fetchedItems.length > qLimit;
      const items = hasMore ? fetchedItems.slice(0, qLimit) : fetchedItems;

      // Story 1.3j (AC3, AD-17 Rule 2) — batch-resolve the `schedules` one-to-many relation as
      // a single `IN (...)` query when requested (instead of one per-row query per Event), then
      // group by eventId and attach to each parent row. The batched rows are pre-populated on
      // the parent so `Event.schedules`'s passthrough (Task 4) reads them without an extra query.
      // Story 1.6c (Task 1) extracted this into the shared `batchScheduleRowsForEvents` helper —
      // this call site's own behavior/output is unchanged by that extraction.
      if (getRequestedFieldNames(info, 'items').has('schedules') && items.length > 0) {
        const schedulesByEvent = await batchScheduleRowsForEvents({
          eventIds: items.map(i => (i).id),
          info,
          path: ['items', 'schedules'],
        });
        for (const item of items) {
          (item).schedules = schedulesByEvent.get((item).id) ?? [];
        }
      }

      // Story 11.13: the detail list, one batched read for the page, only when requested (the shared list documents never request it).
      await attachHighlightItems(items as HighlightRow[], requestsHighlight(getRequestedFieldNames(info, 'items')));

      // Story 1.3j (AC4, FIND-027) — the `totalCount` count query (formerly unconditional) is
      // gated on the field actually being requested, using the same info-driven signal
      // `buildOptimizedDrizzleSelect` applies to `items`. `hasMore` above is computed from the
      // fetched page length, not this query, so gating it off does not affect pagination.
      let totalCount = 0;
      if (getRequestedFieldNames(info).has('totalCount')) {
        const totalCountRes = await db.select({ count: count() })
          .from(events)
          .leftJoin(schedules, mainSchedulesOnly)
          .leftJoin(posts, eq(events.postId, posts.id))
          .where(whereClause);
        totalCount = totalCountRes[0]?.count ?? 0;
      }

      return {
        items: items, // Cast since buildOptimizedDrizzleSelect returns partial shapes
        hasMore,
        totalCount,
        catalogueVersion,
      };
    },
    event: async (_, { id, includeMyArchived }, context, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const isModerator = context.user?.role === 'moderator';
      
      let condition;
      if (isModerator) {
        condition = eq(events.id, id);
      } else if (includeMyArchived === true) {
        const authUser = requireAuth(context);
        const userId = authUser.userId;
        const personalConnectionCheck = or(
          exists(
            db.select({ id: favorites.id })
              .from(favorites)
              .where(and(
                eq(favorites.userId, userId),
                eq(favorites.eventId, events.id),
                activeOnly(favorites)
              ))
          ),
          exists(
            db.select({ id: calendarAdditions.id })
              .from(calendarAdditions)
              .where(and(
                eq(calendarAdditions.userId, userId),
                eq(calendarAdditions.eventId, events.id),
                activeOnly(calendarAdditions)
              ))
          ),
          // Story 3.18 (AD-31 Rule 4) -- routed through the shared account-match helper instead
          // of a bare innerJoin on `posts.accountId` scoped to `events.postId` (the primary post
          // only). The helper checks every post linked via `event_posts` and any of the four
          // `post_account_associations` roles, so a user subscribed only to a coauthor account
          // keeps their personal connection to a moderator-archived event.
          exists(
            db.select({ id: subscriptions.id })
              .from(subscriptions)
              .where(and(
                eq(subscriptions.userId, userId),
                activeOnly(subscriptions),
                buildEventAccountMatchCondition(subscriptions.accountId)
              ))
          ),
          exists(
            db.select({ id: reports.id })
              .from(reports)
              .where(and(
                eq(reports.reporterUserId, userId),
                eq(reports.eventId, events.id)
              ))
          )
        );
        condition = and(
          eq(events.id, id),
          or(
            activeOnly(events),
            and(
              sql`${events.deletedAt} IS NOT NULL`,
              personalConnectionCheck
            )
          )
        );
      } else {
        condition = and(eq(events.id, id), activeOnly(events));
      }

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
        publishedAt: posts.publishedAt,
        hashtags: posts.hashtags,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .leftJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(condition);

      const row = (rows[0] as EventParent | undefined) || null;

      // Story 1.6c (AC1, AC6) — reuse Story 1.3j's shared batched-schedules code path (Task 1)
      // instead of a separate per-row query, with a schedule-level `isAddedToCalendar` virtual
      // field mirroring `fieldMap.isAddedToCalendar`'s existing Event-level shape one level down.
      // An `IN (...)` query over a single-element id array is the same query shape as the
      // `events` list resolver's page case, so no resolver-arity special-casing is needed.
      if (row && getRequestedFieldNames(info).has('schedules')) {
        // Silent auth probe — mirrors the `events` list resolver's own userId derivation. This
        // resolver must keep working for anonymous visitors, so auth failure is swallowed here
        // rather than propagated (no `requireAuth()`).
        let userId: string | null = null;
        try {
          const authUser = eventsAuthProbe(context);
          userId = authUser.userId;
        } catch (err) {
          if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
            throw err;
          }
        }

        const schedulesByEvent = await batchScheduleRowsForEvents({
          eventIds: [row.id],
          info,
          path: 'schedules',
          virtualFields: {
            isAddedToCalendar: userId ? exists(
              db.select({ id: calendarAdditions.id })
                .from(calendarAdditions)
                .where(and(
                  eq(calendarAdditions.userId, userId),
                  eq(calendarAdditions.scheduleId, schedules.id),
                  activeOnly(calendarAdditions)
                ))
            ) : sql`false`,
          },
        });
        row.schedules = schedulesByEvent.get(row.id) ?? [];
      }

      // Story 11.13: the detail list, one batched read, only when requested.
      if (row) {
        await attachHighlightItems([row as HighlightRow], requestsHighlight(getRequestedFieldNames(info)));
      }

      return row;
    },
    eventBySlug: async (_, { slug, includeMyArchived }, context, info) => {
      const requestedFields = buildOptimizedDrizzleSelect(events, info, EVENT_SELECT_OPTIONS);
      const isModerator = context.user?.role === 'moderator';

      // Story 3.6v (AC5/AC6) — factored out of the original inline `condition`/select so the
      // alias fallback below (on a slug-lookup miss) can re-run the EXACT same
      // moderator/includeMyArchived/visibility logic keyed on `events.id` instead of
      // `events.slug`, with zero duplicated logic between the two call sites.
      async function selectEventRow(matchClause: SQL) {
        let condition;
        if (isModerator) {
          condition = matchClause;
        } else if (includeMyArchived === true) {
          const authUser = requireAuth(context);
          const userId = authUser.userId;
          const personalConnectionCheck = or(
            exists(
              db.select({ id: favorites.id })
                .from(favorites)
                .where(and(
                  eq(favorites.userId, userId),
                  eq(favorites.eventId, events.id),
                  activeOnly(favorites)
                ))
            ),
            exists(
              db.select({ id: calendarAdditions.id })
                .from(calendarAdditions)
                .where(and(
                  eq(calendarAdditions.userId, userId),
                  eq(calendarAdditions.eventId, events.id),
                  activeOnly(calendarAdditions)
                ))
            ),
            // Story 3.18 (AD-31 Rule 4) -- routed through the shared account-match helper
            // instead of a bare innerJoin on `posts.accountId` scoped to `events.postId` (the
            // primary post only). The helper checks every post linked via `event_posts` and any
            // of the four `post_account_associations` roles, so a user subscribed only to a
            // coauthor account keeps their personal connection to a moderator-archived event.
            exists(
              db.select({ id: subscriptions.id })
                .from(subscriptions)
                .where(and(
                  eq(subscriptions.userId, userId),
                  activeOnly(subscriptions),
                  buildEventAccountMatchCondition(subscriptions.accountId)
                ))
            ),
            exists(
              db.select({ id: reports.id })
                .from(reports)
                .where(and(
                  eq(reports.reporterUserId, userId),
                  eq(reports.eventId, events.id)
                ))
            )
          );
          condition = and(
            matchClause,
            or(
              activeOnly(events),
              and(
                sql`${events.deletedAt} IS NOT NULL`,
                personalConnectionCheck
              )
            )
          );
        } else {
          condition = and(matchClause, activeOnly(events));
        }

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
          publishedAt: posts.publishedAt,
          hashtags: posts.hashtags,
          isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
        }).from(events)
          .leftJoin(posts, eq(events.postId, posts.id))
          .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
          .where(condition);

        return (rows[0] as EventParent | undefined) || null;
      }

      let row = await selectEventRow(eq(events.slug, slug));

      // Story 3.6v (AC5/AC6, Design Decision 1 "Chosen redirect-signal mechanism") — on a direct
      // slug miss, consult `event_slug_aliases` before giving up. A hit re-runs the identical
      // select keyed on the alias's `eventId`, returning the exact same `Event` shape the direct
      // hit above would have returned -- with its own (canonical, different) `slug` field intact.
      // No new GraphQL field, no thrown/caught signal: the caller (Task 7's two route files)
      // detects "this was a redirect" structurally, by the returned event's `slug` disagreeing
      // with the slug it requested. A genuine not-found (alias also misses, or resolves to a row
      // visibility excludes) still returns `null`, unchanged from today. Zero extra query cost
      // on the common direct-hit path -- this only runs when `row` is already null.
      if (!row) {
        const [aliasRow] = await db
          .select({ eventId: eventSlugAliases.eventId })
          .from(eventSlugAliases)
          .where(eq(eventSlugAliases.slug, slug))
          .limit(1);

        if (aliasRow) {
          row = await selectEventRow(eq(events.id, aliasRow.eventId));
        }
      }

      // Story 1.6c (AC1, AC6) — see the identical `event` resolver comment above; this is the
      // same shared batched-schedules code path, reused verbatim for the slug lookup.
      if (row && getRequestedFieldNames(info).has('schedules')) {
        let userId: string | null = null;
        try {
          const authUser = eventsAuthProbe(context);
          userId = authUser.userId;
        } catch (err) {
          if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
            throw err;
          }
        }

        const schedulesByEvent = await batchScheduleRowsForEvents({
          eventIds: [row.id],
          info,
          path: 'schedules',
          virtualFields: {
            isAddedToCalendar: userId ? exists(
              db.select({ id: calendarAdditions.id })
                .from(calendarAdditions)
                .where(and(
                  eq(calendarAdditions.userId, userId),
                  eq(calendarAdditions.scheduleId, schedules.id),
                  activeOnly(calendarAdditions)
                ))
            ) : sql`false`,
          },
        });
        row.schedules = schedulesByEvent.get(row.id) ?? [];
      }

      // Story 11.13: the detail list, one batched read, only when requested.
      if (row) {
        await attachHighlightItems([row as HighlightRow], requestsHighlight(getRequestedFieldNames(info)));
      }

      return row;
    },
    // Story 12.3 (AD-55 Rule 3, PRD FR131) -- public, uncached, never part of `Query.events` or the cached event read. Returns safe
    // descriptors only (host, masked phone, safe label); the URL and the number are selected to derive those and never leave here.
    // A number-carrying option is hidden past "event end + 1 day" (`buildEventWithinRetentionCondition`). Unknown, malformed, deleted
    // and merged events all give [] (no existence oracle). No rate limit: only the reveal (Story 12.10) has one.
    registrationOptions: async (_, { eventId }: { eventId: string }) => {
      if (!UUID_PATTERN.test(eventId)) {
        return [];
      }
      const nowIso = new Date().toISOString();
      const rows = await db
        .select({
          id: registrationOptions.id,
          type: registrationOptions.type,
          label: registrationOptions.label,
          url: registrationOptions.url,
          phoneE164: registrationOptions.phoneE164,
          lowConfidence: registrationOptions.lowConfidence,
          eventName: events.eventName,
        })
        .from(registrationOptions)
        .innerJoin(events, eq(events.id, registrationOptions.eventId))
        .where(and(
          eq(registrationOptions.eventId, eventId),
          activeOnly(events),
          isNull(events.mergedIntoEventId),
          or(isNull(registrationOptions.phoneE164), buildEventWithinRetentionCondition(nowIso, events))
        ))
        .orderBy(asc(registrationOptions.createdAt), asc(registrationOptions.id))
        .limit(REGISTRATION_OPTIONS_READ_LIMIT);
      // Story 12.10: the event name rides on the parent of the descriptor for the `whatsAppMessage` field only (it is not a schema field), and
      // only for a WHATSAPP option that carries a number; the field never carries the number.
      return rows.map((row) => ({
        ...toRegistrationOptionDescriptor(row),
        whatsAppEventName: row.type === 'WHATSAPP' && row.phoneE164 !== null ? row.eventName : null,
      }));
    },
    // Story 3.6u (AC3, AD-30 Rule 11) — a standalone, index-driven read of `event_posts`
    // self-joined on `post_id`, excluding the subject event itself and any soft-deleted/merged
    // candidate, grouped by `post_id` in JS. No new `Query.events` filter, no per-row field
    // resolver (confirmed scoped by the batch readiness report) -- this is an ordinary top-level
    // query reusing the existing `event_posts` PK/index.
    // Story 3.6x (AC2, AD-30 Rule 11) — widened to accept a `postId`-keyed variant alongside the
    // original `eventId`-keyed one (unchanged below). Exactly one of the two must be supplied.
    relatedEventIds: async (_, { eventId, postId }: { eventId?: string | null; postId?: string | null }) => {
      if ((!eventId && !postId) || (eventId && postId)) {
        throw new GraphQLError('Exactly one of eventId or postId must be provided', { extensions: { code: 'BAD_REQUEST' } });
      }

      if (postId) {
        // Simpler, non-self-joined read: no "self" to exclude for a post-keyed lookup, and no
        // grouping-by-post step needed since every row already belongs to the one requested
        // post. Returned as a singleton array (or [] if the post has no linked events).
        const rows = await db.select({
          eventId: eventPosts.eventId,
        }).from(eventPosts)
          .innerJoin(events, eq(events.id, eventPosts.eventId))
          .where(and(
            eq(eventPosts.postId, postId),
            activeOnly(events),
            isNull(events.mergedIntoEventId)
          ));

        if (rows.length === 0) {
          return [];
        }

        const progress = await postExtractionProgressByPostId([postId]);
        return [{ postId, eventIds: rows.map((row) => row.eventId), extractionProgress: progress.get(postId) ?? 'COMPLETE' }];
      }

      const ep1 = alias(eventPosts, 'ep1');
      const rows = await db.select({
        postId: eventPosts.postId,
        eventId: eventPosts.eventId,
      }).from(ep1)
        .innerJoin(eventPosts, eq(eventPosts.postId, ep1.postId))
        .innerJoin(events, eq(events.id, eventPosts.eventId))
        .where(and(
          eq(ep1.eventId, eventId!),
          ne(eventPosts.eventId, eventId!),
          activeOnly(events),
          isNull(events.mergedIntoEventId)
        ));

      const groups = new Map<string, string[]>();
      for (const row of rows) {
        const list = groups.get(row.postId) ?? [];
        list.push(row.eventId);
        groups.set(row.postId, list);
      }

      const progress = await postExtractionProgressByPostId([...groups.keys()]);
      return [...groups.entries()].map(([postId, eventIds]) => ({
        postId,
        eventIds,
        extractionProgress: progress.get(postId) ?? 'COMPLETE',
      }));
    },
    // Story 3.6x (AC1) — backend-only lookup powering the Post Collection Page route's
    // generateMetadata/content fetch. Reuses the existing EventSourcePost type (Story 3.6u);
    // isPrimary/coauthors are hardcoded (meaningless/unused outside an event's own post list) for
    // type-shape completeness only, costing nothing since GraphQL never evaluates an unselected
    // field.
    postByPlatformIdentifiers: async (_, { platform, postType, platformPostId }) => {
      const [row] = await db.select({
        postId: posts.id,
        groupingReason: posts.groupingReason,
        extractedEventCount: posts.extractedEventCount,
        postedAt: posts.publishedAt,
        sourcePostUrl: posts.postUrl,
        originalPostUrl: posts.originalPostUrl,
        platformPostId: posts.platformPostId,
        postType: posts.platformPostType,
        accountId: socialMediaAccountProfiles.id,
        accountIdentifier: socialMediaAccountProfiles.accountId,
        accountPlatform: socialMediaAccountProfiles.platform,
        accountDisplayName: socialMediaAccountProfiles.displayName,
        accountUsername: socialMediaAccountProfiles.username,
        accountProfileImageUrl: socialMediaAccountProfiles.profileImageUrl,
      }).from(posts)
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(and(
          eq(posts.platform, platform),
          eq(posts.platformPostType, postType),
          eq(posts.platformPostId, platformPostId)
        ))
        .limit(1);

      if (!row) {
        return null;
      }

      return {
        postId: row.postId,
        isPrimary: false,
        groupingReason: row.groupingReason ? postGroupingReasonToGraphQL(row.groupingReason) : null,
        extractedEventCount: row.extractedEventCount ?? null,
        postedAt: row.postedAt instanceof Date ? row.postedAt.toISOString() : (row.postedAt || null),
        sourcePostUrl: row.sourcePostUrl || null,
        originalPostUrl: row.originalPostUrl || null,
        platformPostId: row.platformPostId || null,
        postType: row.postType || null,
        account: row.accountId ? ({
          id: row.accountId,
          accountId: row.accountIdentifier,
          platform: row.accountPlatform,
          displayName: row.accountDisplayName,
          username: row.accountUsername,
          profileImageUrl: row.accountProfileImageUrl,
        } as SocialMediaAccountProfileParent) : null,
        coauthors: [],
      };
    },
    instagramEmbedBySlug: async (_, { slug }: { slug: string }) => {
      const parsed = parsePlatformPrefixedEventSlug(slug);
      if (!parsed || parsed.platform !== 'instagram') {
        return { status: 'NOT_RESOLVABLE_FROM_SLUG', html: null, durableImageUrl: null };
      }

      const permalink = buildInstagramPermalink(parsed.platformPostType, parsed.platformPostId);
      const adapterResult = await resolveInstagramOEmbed(permalink);

      if (adapterResult.status === 'AVAILABLE') {
        // Happy path stays lookup-free beyond the adapter's own cache check (user-confirmed
        // "Lazy join" design, Dev Notes below) -- AVAILABLE never needs the opt-in/durable
        // fallback data, so no posts/account join runs here.
        return { status: 'AVAILABLE', html: adapterResult.html, durableImageUrl: null };
      }

      // UNAVAILABLE only: now fetch the opt-in-aware fallback data via the one join this
      // story's design intentionally defers to this branch -- events.slug's existing unique
      // index keeps this a single indexed lookup, not a scan.
      const [row] = await db.select({
        durableImageUrl: posts.durableImageUrl,
        isImageStorageOptedIn: socialMediaAccountProfiles.isImageStorageOptedIn,
      }).from(events)
        .innerJoin(posts, eq(events.postId, posts.id))
        .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
        .where(eq(events.slug, slug))
        .limit(1);

      const resolved = resolveInstagramEmbedResult({
        adapterResult,
        isImageStorageOptedIn: row?.isImageStorageOptedIn === true,
        durableImageUrl: row?.durableImageUrl ?? null,
      });

      return resolved ?? { status: 'UNAVAILABLE', html: null, durableImageUrl: null };
    },
} satisfies NonNullable<Resolvers['Query']>;

export const eventsMutations = {
    // Story 12.10 (AD-7 amendment, AD-55 Rule 3, PRD FR133) -- public, no `requireAuth`: a visitor reveals a number by an action. It reads
    // `context.clientIp` only (the per-IP budget), takes no user argument and returns no user identifier. Never log the result.
    revealRegistrationContact: async (_, { optionId }: { optionId: string }, context) =>
      revealRegistrationContact(optionId, context.clientIp),
} satisfies NonNullable<Resolvers['Mutation']>;
