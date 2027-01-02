import { QueryCondition } from '../query/queryDsl.js';
import { scopeFilterCondition } from './scope-filter-condition.js';
import { buildEventsQueryCondition, EventFilterInput, NearbyFilterInput } from './buildEventsQueryCondition.js';
import type { HeaderTimeValue } from './header-time.js';
import type { FilterNode } from '../ai-event-filters/filter-node.js';

export interface BuildFeedQueryConditionInput {
  search?: string;
  types?: string[];
  categories?: string[];
  subscriptions?: string[];
  nearby?: NearbyFilterInput;
  filter?: EventFilterInput;
  /**
   * Story 9.3 (AC3) -- an alternative, expression-shaped source for the same concern as `filter`.
   * Supplying both `filter` and `expression` in the same call is a caller error (matching AC1's
   * resolver-level mutual-exclusivity rule); this pure domain function documents that expectation
   * but does not itself re-validate -- it only reads whichever of the two the caller actually
   * set. The caller (the resolver) decides which to pass, having already validated upstream.
   */
  expression?: FilterNode;
  temporalFilter?: EventFilterInput['temporalFilter'];
  /** Story 18.2: the list header's time choice (Today, Tomorrow, Weekend or a date); see `buildEventsQueryCondition`. */
  headerTime?: HeaderTimeValue | null;
  /** Story 11.22: the viewer's IANA zone, forwarded so "today" is the viewer's day (BUG-097). */
  timezone?: string | null;
  /** Story 11.22: the request instant (test-pinnable); defaults to now. */
  currentDate?: Date;
}

export function buildFeedQueryCondition({
  search,
  types,
  categories,
  subscriptions,
  nearby,
  filter,
  expression,
  temporalFilter,
  headerTime,
  timezone,
  currentDate,
}: BuildFeedQueryConditionInput): QueryCondition {
  const baseConditions: QueryCondition[] = [
    {
      field: 'isFromSubscribedAccount',
      operator: 'eq',
      value: true,
    },
  ];

  if (subscriptions && subscriptions.length > 0) {
    baseConditions.push({
      field: 'socialMediaAccountProfileId',
      operator: 'in',
      value: subscriptions,
    });
  }

  const filterCondition = expression
    ? buildEventsQueryCondition({ expression, search, temporalFilter, headerTime, timezone, currentDate })
    : filter
      ? buildEventsQueryCondition({ filter: { ...filter, temporalFilter: temporalFilter ?? filter.temporalFilter }, headerTime, timezone, currentDate })
      : buildEventsQueryCondition({ search, types, categories, nearby, temporalFilter, headerTime, timezone, currentDate });

  return scopeFilterCondition(baseConditions, filterCondition);
}
