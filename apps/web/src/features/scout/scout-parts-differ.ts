import type { ScoutFilterLocation, ScoutFilterParts } from '@festgrid/shared-types';
import { normalizeScoutFilterParts } from '@festgrid/domain/scout';

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v) => b.includes(v));

/** "Changed" = the normalized draft differs from the normalized initial parts (lists as sets), not "a field was touched". */
export function partsDiffer(a: ScoutFilterParts, b: ScoutFilterParts): boolean {
  const x = normalizeScoutFilterParts(a);
  const y = normalizeScoutFilterParts(b);
  if (!sameSet(x.types, y.types) || !sameSet(x.categories, y.categories) || x.keyword !== y.keyword || x.time !== y.time) return true;
  return locationsDiffer(x.location, y.location);
}

/** Field by field, never through `JSON.stringify` (key order and float form would make an unchanged place look changed). */
function locationsDiffer(a: ScoutFilterLocation | null, b: ScoutFilterLocation | null): boolean {
  if (a === null || b === null) return a !== b;
  if (a.kind !== b.kind || a.radiusMeters !== b.radiusMeters) return true;
  if (a.kind === 'SAVED_LOCATION' && b.kind === 'SAVED_LOCATION') return a.locationPreferenceId !== b.locationPreferenceId;
  if (a.kind === 'PICKED_PLACE' && b.kind === 'PICKED_PLACE') {
    return a.label !== b.label || a.coordinates.latitude !== b.coordinates.latitude || a.coordinates.longitude !== b.coordinates.longitude;
  }
  return false;
}
