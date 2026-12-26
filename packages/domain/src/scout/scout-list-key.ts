// Story 16.4 (AC 7; scout-shared-contracts.md 5; AD-72 rules 4 and 5, AD-73 rule 10): the canonical text that
// says "this is the same list", and the rule that says "the device moved far enough to ask again". Pure.
import type { Coordinates, ScoutFilterParts } from '@festgrid/shared-types';
import { computeDistanceKm } from '../geolocation/computeDistanceKm.js'; // the file, not the barrel
import { SCOUT_MOVE_MIN_METERS, SCOUT_MOVE_RADIUS_SHARE } from './config.js';
import { compileScoutFilter } from './build-scout-condition.js';
import type { ScoutPlaces } from './build-scout-condition.js';

/** What of a usable filter decides its list, in a fixed field order. The device position is not part of it. */
function describeFilter(parts: ScoutFilterParts, point: Coordinates | null): unknown[] {
  const { location } = parts;
  return [
    [...parts.types].sort(),
    [...parts.categories].sort(),
    parts.keyword,
    parts.time,
    location === null
      ? null
      : location.kind === 'CURRENT_POSITION'
        ? ['CURRENT_POSITION', location.radiusMeters] // where the device is stays out of the key
        : ['POINT', location.radiusMeters, point?.latitude, point?.longitude], // saved and picked: the point itself, never an id
  ];
}

/**
 * The canonical text of the USABLE filters (those `buildScoutCondition` would use), sorted, with the coordinates
 * of saved and picked places, the radii and the zone. Same for reordered filters and reordered values; different
 * for a moved saved location, a changed radius, time, keyword or zone. It NEVER holds the device position
 * (`hasDeviceMoved` judges that). It holds places, so only its SHA-256 may leave memory (Story 16.9): never log
 * it, never put it in a URL or in analytics (AD-73 rule 10). The coordinates are not rounded.
 */
export function buildScoutListKey(args: {
  filters: readonly ScoutFilterParts[];
  places: ScoutPlaces;
  timezone: string;
}): string {
  const described = args.filters.flatMap((filter) => {
    // Only `problem` and the parts matter here, so any clock will do; the zone is the real one.
    const compiled = compileScoutFilter(filter, args.places, new Date(0), args.timezone);
    return compiled.problem === null ? [JSON.stringify(describeFilter(compiled.parts, compiled.point))] : [];
  });
  return JSON.stringify([described.sort(), args.timezone]);
}

/**
 * `true` only when the two points are MORE than the larger of `SCOUT_MOVE_MIN_METERS` and
 * `SCOUT_MOVE_RADIUS_SHARE` of the smallest radius among the `CURRENT_POSITION` filters apart (equal is not
 * moved). With no `CURRENT_POSITION` filter the device position matters to nothing, so it is `false`.
 */
export function hasDeviceMoved(args: {
  from: Coordinates;
  to: Coordinates;
  filters: readonly ScoutFilterParts[];
}): boolean {
  const radii = args.filters.flatMap(({ location }) =>
    location !== null && location.kind === 'CURRENT_POSITION' ? [location.radiusMeters] : [],
  );
  if (radii.length === 0) return false;
  const threshold = Math.max(SCOUT_MOVE_MIN_METERS, SCOUT_MOVE_RADIUS_SHARE * Math.min(...radii));
  return computeDistanceKm(args.from, args.to) * 1000 > threshold;
}
