import type { Coordinates, ScoutFilterParts } from '@festgrid/shared-types';
import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';
import type { ScoutPlaces } from './build-scout-condition.js';
import { isUsableCoordinates } from './scout-list-policy.js';

/**
 * Story 16.10 (owner, 2026-12-30; contracts 5): the distance on a Scout card.
 *
 * Measured from the NEAREST filter place whose radius contains the event; if no filter place covers it, from the device position; when that
 * is unknown, no distance. Never prompts for the location. The client does not work out which filter matched (no keyword, type or time
 * matching): it only does geometry over the places of the filters that can run. `computeDistanceKm` is the formula of the server's
 * `withinRadius`, and "contains" means distance <= radius, as there.
 */
export interface ScoutDistancePlace {
  coordinates: Coordinates;
  radiusKm: number;
}

/**
 * The places of the given (usable) filters with their radius in km. A filter on the device position has the device position as its place; a
 * saved location is read from `savedLocations`; a picked place carries its own point. A place whose point fails `isUsableCoordinates` is not a place.
 */
export function collectScoutDistancePlaces(args: {
  filters: readonly ScoutFilterParts[];
  savedLocations: ScoutPlaces['savedLocations'];
  devicePosition: Coordinates | null;
}): ScoutDistancePlace[] {
  const places: ScoutDistancePlace[] = [];
  for (const { location } of args.filters) {
    if (location === null) continue;
    let point: unknown;
    if (location.kind === 'CURRENT_POSITION') point = args.devicePosition;
    else if (location.kind === 'SAVED_LOCATION') point = location.locationPreferenceId === null ? null : args.savedLocations.get(location.locationPreferenceId);
    else point = location.coordinates;
    if (isUsableCoordinates(point)) places.push({ coordinates: point, radiusKm: location.radiusMeters / 1000 });
  }
  return places;
}

/** The distance in km to show on a card, or `null` for none. `event` is the point of the schedule row the card shows. */
export function resolveScoutCardDistanceKm(args: {
  event: Coordinates | null | undefined;
  places: readonly ScoutDistancePlace[];
  devicePosition: Coordinates | null;
}): number | null {
  if (!isUsableCoordinates(args.event)) return null;
  const event = args.event;
  let nearest: number | null = null;
  for (const place of args.places) {
    const distance = computeDistanceKm(place.coordinates, event);
    if (distance <= place.radiusKm && (nearest === null || distance < nearest)) nearest = distance;
  }
  if (nearest !== null) return nearest;
  return isUsableCoordinates(args.devicePosition) ? computeDistanceKm(args.devicePosition, event) : null;
}
