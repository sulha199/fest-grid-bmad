// Story 16.4 (AC 1 to 4, 9; scout-shared-contracts.md 5 and 6; AD-73 rules 1 to 5): turns the saved Scout
// filters into ONE query condition, or `null` when none can be used. Pure: the clock is the `now` parameter,
// the places come in through `places`. A filter with a problem is left out whole and never widened.
import type { Coordinates, ScoutFilterParts } from '@festgrid/shared-types';
import type { QueryCondition } from '../query/queryDsl.js';
import {
  buildCategoriesCondition,
  buildKeywordCondition,
  buildLocationCondition,
  buildNotEndedCondition,
  buildTypesCondition,
} from '../events/buildEventsQueryCondition.js';
import { normalizeScoutFilterParts, validateScoutFilterParts } from './scout-filter-input.js';
import { buildScoutTimeCondition } from './scout-time-window.js';

export interface ScoutPlaces {
  /** The device position in memory, or `null`. It is never stored. */
  devicePosition: Coordinates | null;
  /** The user's ACTIVE saved locations (`myLocations`): a soft-deleted one is not a key of this map. */
  savedLocations: ReadonlyMap<string, Coordinates>;
}

export type ScoutFilterProblem = 'DEVICE_POSITION_MISSING' | 'SAVED_LOCATION_MISSING' | 'NOTHING_TO_MATCH';

/** The nine fields a Scout condition can use (contracts 6.3). Story 16.3's column test compares its columns with this list. */
export const SCOUT_CONDITION_FIELDS = [
  'types',
  'categories',
  'hashtags',
  'eventName',
  'performers',
  'location',
  'scheduleDateRange',
  'scheduleEndedBoundary',
  'scheduleCoordinates',
] as const;

type CompiledFilter = { problem: ScoutFilterProblem } | { problem: null; group: QueryCondition; parts: ScoutFilterParts; point: Coordinates | null };

function resolvePoint(location: NonNullable<ScoutFilterParts['location']>, places: ScoutPlaces): Coordinates | null {
  if (location.kind === 'CURRENT_POSITION') return places.devicePosition;
  if (location.kind === 'SAVED_LOCATION') {
    return location.locationPreferenceId === null ? null : (places.savedLocations.get(location.locationPreferenceId) ?? null);
  }
  return location.coordinates ?? null; // `?? null`: a stored row is trusted, a runtime value is not
}

/**
 * The one place a filter is compiled: the problem finder, the condition builder and the list key all call it,
 * so they cannot disagree about which filters take part.
 */
export function compileScoutFilter(filter: ScoutFilterParts, places: ScoutPlaces, now: Date, timezone: string): CompiledFilter {
  const location = filter.location;
  // 1. The two location problems come first. A saved location that is gone, blank or soft-deleted is not in the map.
  let point: Coordinates | null = null;
  let locationLeaf: QueryCondition | undefined;
  if (location !== null) {
    point = resolvePoint(location, places);
    if (point === null) {
      if (location.kind === 'CURRENT_POSITION') return { problem: 'DEVICE_POSITION_MISSING' };
      return { problem: location.kind === 'SAVED_LOCATION' ? 'SAVED_LOCATION_MISSING' : 'NOTHING_TO_MATCH' };
    }
    locationLeaf = buildLocationCondition({ coordinates: { lat: point.latitude, lng: point.longitude }, radiusMeters: location.radiusMeters });
  }
  // 2. Anything the editor would refuse to save means the filter cannot say what it matches.
  if (validateScoutFilterParts(filter).length > 0) return { problem: 'NOTHING_TO_MATCH' };

  const parts = normalizeScoutFilterParts(filter);
  // Order inside a filter group: types, categories, keyword, time, location.
  const leaves: Array<{ filled: boolean; leaf: QueryCondition | undefined }> = [
    { filled: parts.types.length > 0, leaf: buildTypesCondition(parts.types) },
    { filled: parts.categories.length > 0, leaf: buildCategoriesCondition(parts.categories) },
    { filled: parts.keyword !== null, leaf: buildKeywordCondition(parts.keyword) },
    { filled: parts.time !== null, leaf: parts.time === null ? undefined : buildScoutTimeCondition(parts.time, now, timezone) },
    { filled: location !== null, leaf: locationLeaf },
  ];
  // A part that is filled but compiles to nothing (an unknown time value) leaves the whole filter out.
  if (leaves.some(({ filled, leaf }) => filled && leaf === undefined)) return { problem: 'NOTHING_TO_MATCH' };
  const conditions = leaves.flatMap(({ leaf }) => (leaf === undefined ? [] : [leaf]));
  return { problem: null, group: { operator: 'and', conditions }, parts, point };
}

// The compile result of a filter does not depend on the clock beyond the leaf values, so the problem finder uses a fixed one.
const FIXED_NOW = new Date(0);

/** `null` for a usable filter, otherwise exactly one problem (location problems first, then `NOTHING_TO_MATCH`). */
export function findScoutFilterProblem(filter: ScoutFilterParts, places: ScoutPlaces): ScoutFilterProblem | null {
  return compileScoutFilter(filter, places, FIXED_NOW, 'UTC').problem;
}

/**
 * `and [ or [ one and-group per usable filter ], notEnded ]`, or `null` when no filter is usable. The `or` stays
 * for one filter (AD-73 rule 2). A saved location is sent as coordinates, never as an id. Never logged, never put
 * in a URL or in analytics (AD-73 rule 10): it holds places.
 */
export function buildScoutCondition(args: {
  filters: readonly ScoutFilterParts[];
  places: ScoutPlaces;
  now: Date;
  timezone: string;
}): QueryCondition | null {
  const groups = args.filters.flatMap((filter) => {
    const compiled = compileScoutFilter(filter, args.places, args.now, args.timezone);
    return compiled.problem === null ? [compiled.group] : [];
  });
  if (groups.length === 0) return null;
  return {
    operator: 'and',
    conditions: [{ operator: 'or', conditions: groups }, buildNotEndedCondition(args.now, args.timezone)],
  };
}
