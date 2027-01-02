import { QueryCondition } from '../query/queryDsl.js';
import { scopeFilterCondition } from './scope-filter-condition.js';
import { buildEventsQueryCondition, EventFilterInput } from './buildEventsQueryCondition.js';
import type { HeaderTimeValue } from './header-time.js';
import type { FilterNode } from '../ai-event-filters/filter-node.js';

export interface BuildAccountEventsQueryConditionInput {
  search: string;
  types: string[];
  categories: string[];
  profileId: string;
  /**
   * Story 9.3 (AC3) -- mirrors `buildFeedQueryCondition`'s `expression` addition: an alternative,
   * expression-shaped source for the same concern as a flat filter. This pure domain function
   * does not itself re-validate; the caller (the resolver) decides which source to pass, having
   * already validated upstream.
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

export function buildAccountEventsQueryCondition({
  search,
  types,
  categories,
  profileId,
  expression,
  temporalFilter,
  headerTime,
  timezone,
  currentDate,
}: BuildAccountEventsQueryConditionInput): QueryCondition {
  const baseConditions: QueryCondition[] = [
    {
      field: 'socialMediaAccountProfileId',
      operator: 'in',
      value: [profileId],
    },
  ];

  const filterCondition = expression
    ? buildEventsQueryCondition({ expression, search, temporalFilter, headerTime, timezone, currentDate })
    : buildEventsQueryCondition({ search, types, categories, temporalFilter, headerTime, timezone, currentDate });

  return scopeFilterCondition(baseConditions, filterCondition);
}
