// The resolver map. The fields live in resolver-modules/<domain>.ts: read the module of the field you change.
// A test that scans resolver source reads this file and every module, through lib/test-support/resolver-source.ts.

import { Resolvers } from '../generated/resolvers-types.js';
import { GraphQLJSON } from 'graphql-scalars';
import { eventsTypes, eventsQueries, eventsMutations } from './resolver-modules/events.js';
import { discoveryTypes, discoveryQueries, discoveryMutations } from './resolver-modules/discovery.js';
import { usersTypes, usersQueries, usersMutations } from './resolver-modules/users.js';
import { scheduleTimezoneMutations } from './resolver-modules/schedule-timezone.js';
import { accountsTypes, accountsQueries, accountsMutations } from './resolver-modules/accounts.js';
import { extractionQueries, extractionMutations } from './resolver-modules/extraction.js';
import { moderationTypes, moderationQueries, moderationMutations } from './resolver-modules/moderation.js';
import { filtersTypes, filtersQueries, filtersMutations } from './resolver-modules/filters.js';

export { toServedEventTiers, resolveFromPriceToday } from './resolver-modules/events.js';
export { triggerFirstScrapeAfterModeratorResolutionSeam, setTriggerFirstScrapeAfterModeratorResolutionSeam, endOfUtcDay } from './resolver-modules/moderation.js';
export { eventsAuthProbe, setEventsAuthProbe, decodeActorRunCursor, encodeActorRunCursor } from './resolver-modules/shared.js';

export const resolvers: Resolvers = {
  JSON: GraphQLJSON,
  ...eventsTypes,
  ...discoveryTypes,
  ...usersTypes,
  ...accountsTypes,
  ...moderationTypes,
  ...filtersTypes,
  Query: {
    ...eventsQueries,
    ...discoveryQueries,
    ...usersQueries,
    ...accountsQueries,
    ...extractionQueries,
    ...moderationQueries,
    ...filtersQueries,
  },
  Mutation: {
    ...eventsMutations,
    ...discoveryMutations,
    ...usersMutations,
    ...scheduleTimezoneMutations,
    ...accountsMutations,
    ...extractionMutations,
    ...moderationMutations,
    ...filtersMutations,
  },
};
