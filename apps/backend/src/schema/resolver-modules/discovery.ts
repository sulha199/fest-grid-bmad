// Discovery resolvers. Composed into `resolvers` by ../resolvers.ts; a new field goes into one of these modules.

import { Resolvers } from '../../generated/resolvers-types.js';
import { events } from '@festgrid/database';
import { buildOptimizedDrizzleSelect, getRequestedFieldNames } from '@festgrid/graphql-select';
import { requireAuth } from '../../lib/auth/context.js';
import { GraphQLError } from 'graphql';
import { resolveTodayISO } from '@festgrid/domain/events';
import { isDiscoveryPersonalizationOn } from '../../env.js';
import { readDiscoveryPage, recordEventView, clearViewHistory, classifyDiscoveryCall, recordDiscoveryRead, assertViewerInputs, viewerLocation, lookupViewerTimezone, refreshDiscoveryBucket, readDiscoveryInfo, setNotInterested, nextDiscoveryBatch, resetPersonalization } from '../../lib/discovery/index.js';
import { DEFAULT_DISCOVERY_CONFIG } from '@festgrid/domain/discovery';
import { readDiscoverySettings } from '../../lib/user-settings/read-discovery-settings.js';
import { UUID_PATTERN, resolveRequestNow, DISCOVERY_PAGE_LIMIT_MAX, eventsAuthProbe, EVENT_FIELD_DEPENDENCIES, batchScheduleRowsForEvents, attachHighlightItems, type HighlightRow, requestsHighlight } from './shared.js';

export const DISCOVERY_IDS_MAX = 50;

export const DISCOVERY_EXCLUDE_IDS_MAX = 1000;

/** The keys a device sends with its first call: at most this many, each the first 8 hex characters of an event id (FR154). */
export const DISCOVERY_SEEN_KEYS_MAX = DEFAULT_DISCOVERY_CONFIG.maxSeenKeys;

export const SEEN_KEY_PATTERN = new RegExp(`^[0-9a-f]{${DEFAULT_DISCOVERY_CONFIG.seenKeyLength}}$`, 'i');

export const discoveryTypes = {
  DiscoveryRefresh: {
    // Story 15.5: answers like a first read with no build; the three aliased selections run one after another (one connection).
    bucket: (refresh, { list }) => readDiscoveryInfo(refresh, list),
  },
} satisfies Resolvers;

export const discoveryQueries = {
    // Story 15.4 (AD-64, AD-65): the Discovery read. Public with an optional session, like `Query.events` (declared in `PUBLIC_ROOT_FIELDS`, AD-65
    // rule 7; it never calls `requireAuth`, so the ratchet does not take it as optional-auth): the user id comes only from the context, through the same silent probe. Every limit is checked before any database read.
    discovery: async (_, { input, limit, offset, timezone: timezoneArg }, context, info) => {
      const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
      const qLimit = limit ?? DISCOVERY_PAGE_LIMIT_MAX;
      if (!Number.isInteger(qLimit) || qLimit < 1 || qLimit > DISCOVERY_PAGE_LIMIT_MAX) {
        throw badInput(`limit must be between 1 and ${DISCOVERY_PAGE_LIMIT_MAX}.`);
      }
      const qOffset = offset ?? 0;
      if (!Number.isInteger(qOffset) || qOffset < 0) throw badInput('offset must be 0 or more.');
      if (input.ids != null && input.ids.length > DISCOVERY_IDS_MAX) throw badInput(`ids holds at most ${DISCOVERY_IDS_MAX} ids.`);
      if (input.excludeIds != null && input.excludeIds.length > DISCOVERY_EXCLUDE_IDS_MAX) throw badInput(`excludeIds holds at most ${DISCOVERY_EXCLUDE_IDS_MAX} ids.`);
      if ([...(input.ids ?? []), ...(input.excludeIds ?? [])].some((id) => !UUID_PATTERN.test(id))) throw badInput('ids and excludeIds must be UUIDs.');
      if (input.seen != null && input.seen.length > DISCOVERY_SEEN_KEYS_MAX) throw badInput(`seen holds at most ${DISCOVERY_SEEN_KEYS_MAX} keys.`);
      if ((input.seen ?? []).some((key) => !SEEN_KEY_PATTERN.test(key))) throw badInput('Each seen key is 8 hexadecimal characters.');
      // Story 15.5 AC 15: the timezone and coordinate checks (same order, codes and messages) live in one helper.
      assertViewerInputs({ timezone: timezoneArg, latitude: input.latitude, longitude: input.longitude });

      let userId: string | null = null;
      try {
        userId = eventsAuthProbe(context).userId;
      } catch (err) {
        // Same silent probe as `Query.events`: only UNAUTHENTICATED is swallowed.
        if ((err as { extensions?: { code?: string } })?.extensions?.code !== 'UNAUTHENTICATED') {
          throw err;
        }
      }

      const now = resolveRequestNow(context);
      const viewerTimezone = await lookupViewerTimezone({ userId, requested: timezoneArg });
      const requestedItemFields = getRequestedFieldNames(info, 'items');

      const page = await readDiscoveryPage({
        userId,
        input: { list: input.list, ids: input.ids, excludeIds: input.excludeIds, personalized: input.personalized, seen: input.seen },
        limit: qLimit,
        offset: qOffset,
        now,
        timezone: viewerTimezone,
        today: resolveTodayISO(now, viewerTimezone),
        wantsTotalCount: getRequestedFieldNames(info).has('totalCount'),
        location: viewerLocation(input),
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
            // The same batched hydration as the list: one `IN` read for the schedules and one for the highlight, only when requested.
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
      // Story 15.5 AC 10 (AD-67 rule 7): one record per viewer day, after the read, awaited; it never fails the list (logged inside).
      if (userId) {
        await recordDiscoveryRead({
          userId,
          now,
          timezone: viewerTimezone,
          callKind: classifyDiscoveryCall({ list: input.list, ids: input.ids, excludeIds: input.excludeIds }, qOffset),
          returnedIds: page.items.map((item) => item.id),
          personalizationOn: page.personalizationOn,
        });
      }
      return { items: page.items, hasMore: page.hasMore, totalCount: page.totalCount, discovery: page.discovery };
    },
} satisfies NonNullable<Resolvers['Query']>;

export const discoveryMutations = {
    // Story 15.3 (AD-68 rules 1 and 3): record one opening of an event. The user id comes only from the context; every input is checked
    // before any database read; the keep switch is read through `readDiscoverySettings` (never creates a row) and ignores the server switch.
    recordEventView: async (_, { eventId, level }, context) => {
      const authUser = requireAuth(context);
      if (!Number.isInteger(level) || level < 0 || level > 2) {
        throw new GraphQLError('level must be 0, 1 or 2.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (!UUID_PATTERN.test(eventId)) {
        throw new GraphQLError('eventId must be a UUID.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      const settings = await readDiscoverySettings(authUser.userId);
      if (!settings.keepViewHistory) return false;
      return recordEventView({ userId: authUser.userId, eventId: eventId.toLowerCase(), level, now: resolveRequestNow(context) });
    },
    clearViewHistory: async (_, __, context) => {
      const authUser = requireAuth(context);
      return clearViewHistory({ userId: authUser.userId, now: resolveRequestNow(context) });
    },
    // Story 15.5 (AD-66 rule 5): the refresh. The user id comes only from the context; every input is checked before any database read; the
    // function in `lib/discovery` rechecks staleness and builds once only when the row is stale or missing. The location is for that build only.
    refreshDiscoveryBucket: async (_, { timezone: timezoneArg, latitude, longitude }, context) => {
      const authUser = requireAuth(context);
      assertViewerInputs({ timezone: timezoneArg, latitude, longitude });
      const timezone = await lookupViewerTimezone({ userId: authUser.userId, requested: timezoneArg });
      return refreshDiscoveryBucket({ userId: authUser.userId, now: resolveRequestNow(context), timezone, location: viewerLocation({ latitude, longitude }) });
    },
    // Story 15.8 (AD-68 rule 2, AD-69 rule 1): Not interested. Auth first; the user id comes only from the context; the id is checked before any database
    // read; `true` is refused while the server switch is off (the user's own setting is not read); Undo is never blocked.
    setNotInterested: async (_, { eventId, value }, context) => {
      const authUser = requireAuth(context);
      if (!UUID_PATTERN.test(eventId)) {
        throw new GraphQLError('eventId must be a UUID.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (value && !isDiscoveryPersonalizationOn()) {
        throw new GraphQLError('Not available.', { extensions: { code: 'FORBIDDEN' } });
      }
      return setNotInterested({ userId: authUser.userId, eventId: eventId.toLowerCase(), value, now: resolveRequestNow(context) });
    },
    // Story 15.9 (AD-66 rule 8): the next batch. Auth first; the user id comes only from the context; every input is checked before any database read;
    // the function in `lib/discovery` answers `[]` when not available, refused, used up or failed. The ids are lower-cased and de-duplicated here.
    nextDiscoveryBatch: async (_, { list, timezone: timezoneArg, excludeIds, latitude, longitude }, context) => {
      const authUser = requireAuth(context);
      const badInput = (message: string) => new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
      if (excludeIds != null && excludeIds.length > DISCOVERY_EXCLUDE_IDS_MAX) throw badInput(`excludeIds holds at most ${DISCOVERY_EXCLUDE_IDS_MAX} ids.`);
      if ((excludeIds ?? []).some((id) => !UUID_PATTERN.test(id))) throw badInput('excludeIds must be UUIDs.');
      assertViewerInputs({ timezone: timezoneArg, latitude, longitude });
      return nextDiscoveryBatch({
        userId: authUser.userId,
        list,
        now: resolveRequestNow(context),
        requestedTimezone: timezoneArg,
        excludeIds: [...new Set((excludeIds ?? []).map((id) => id.toLowerCase()))],
        location: viewerLocation({ latitude, longitude }),
      });
    },
    // Story 15.10 (AD-68 rule 2, FR153): the reset. Auth first; the user id comes only from the context; no argument; the function in `lib/discovery`
    // runs one transaction. It works whatever the server switch and the user's setting say.
    resetPersonalization: async (_, __, context) => {
      const authUser = requireAuth(context);
      return resetPersonalization({ userId: authUser.userId, now: resolveRequestNow(context) });
    },
} satisfies NonNullable<Resolvers['Mutation']>;
