/**
 * Story 11.16 (AC 4 to 8) -- the pure decision of the pin repair: what happens to the pin of ONE active schedule, given the facts the
 * script read and, for a text, what the ladder found. No I/O. A pin is four columns that move together: `location_details`,
 * `latitude`, `longitude` and `location_resolution` (the list query's nearby filter reads the two coordinate columns).
 *
 * Outcomes that write: `replaced`, `unchanged` (same point; still written, Decision 7), `cleared`, `inherited`.
 * Outcomes that never write: `protected`, `unresolved` (the lookup could not run, or no answer exists yet), `online-left-to-part-2`.
 */
import type { Coordinates, LocationDetails, LocationResolution } from '@festgrid/shared-types';
import { isOnlineOnlyPlace } from '../events/normalize-location-keywords.js';
import { shouldInheritAccountDefaultLocation, type AccountForLocationInheritance } from './should-inherit-account-default-location.js';

export type PinRepairWritingOutcome = 'replaced' | 'unchanged' | 'cleared' | 'inherited';
export type PinRepairOutcomeLabel = PinRepairWritingOutcome | 'protected' | 'unresolved' | 'online-left-to-part-2';

/** What the ladder (or the answers file) says about a text: a step that found a place, "nothing found", or "could not look". */
export interface PinRepairLadderAnswer {
  resolution: 'kw1' | 'kw2' | 'fb1' | 'fb2' | 'none' | 'skipped';
  details?: LocationDetails;
}

export interface PinRepairInput {
  /** An applied correction names this schedule's place (Design Decision 3). */
  protectedByCorrection: boolean;
  /** The text the schedule's pin comes from (its own, else the event's) with the keywords OF THAT TEXT; null when there is none. */
  source: { text: string; keywords?: readonly string[] | null } | null;
  /** The stored pin. */
  storedCoordinates: Coordinates | null;
  /** The answer for the text's query; null when none exists yet. Ignored when there is no text. */
  ladder: PinRepairLadderAnswer | null;
  /** The deciding account of a schedule without text (Story 11.19): its kind and stored default location. null = not decidable. */
  decidingAccount: (AccountForLocationInheritance & { defaultLocation?: LocationDetails | null }) | null;
}

export interface PinRepairAfter {
  locationDetails: LocationDetails | null;
  latitude: number | null;
  longitude: number | null;
  locationResolution: LocationResolution | null;
}

export type PinRepairDecision = { outcome: 'protected' | 'unresolved' | 'online-left-to-part-2'; after: null } | { outcome: PinRepairWritingOutcome; after: PinRepairAfter };

/** Two points are "the same" when each coordinate differs by less than half a unit of the fifth decimal (about 0.6 m). A difference, not a string: `-0.000001` and `0` are the same point. */
const SAME_POINT_TOLERANCE = 0.5e-5;

function sameToFiveDecimals(a: Coordinates, b: Coordinates): boolean {
  return Math.abs(a.latitude - b.latitude) < SAME_POINT_TOLERANCE && Math.abs(a.longitude - b.longitude) < SAME_POINT_TOLERANCE;
}

/** A cleared pin: the four columns, with the resolution the caller names (`none` after a ladder that found nothing, null for no text). */
function cleared(resolution: LocationResolution | null): PinRepairDecision {
  return { outcome: 'cleared', after: { locationDetails: null, latitude: null, longitude: null, locationResolution: resolution } };
}

function pinOf(details: LocationDetails, resolution: LocationResolution): PinRepairAfter {
  return {
    locationDetails: details,
    latitude: details.coordinates.latitude,
    longitude: details.coordinates.longitude,
    locationResolution: resolution,
  };
}

export function decidePinRepair(input: PinRepairInput): PinRepairDecision {
  if (input.protectedByCorrection) return { outcome: 'protected', after: null };

  if (input.source) {
    // An online-only text names no place: part 2 (the clearing script) owns it, never this one.
    if (isOnlineOnlyPlace(input.source.text, input.source.keywords)) return { outcome: 'online-left-to-part-2', after: null };
    const ladder = input.ladder;
    // A lookup that could not run is not "found nothing": nothing is written and the next run tries again.
    if (!ladder || ladder.resolution === 'skipped') return { outcome: 'unresolved', after: null };
    if (ladder.resolution === 'none' || !ladder.details) return cleared('none');
    const unchanged = input.storedCoordinates !== null && sameToFiveDecimals(input.storedCoordinates, ladder.details.coordinates);
    return { outcome: unchanged ? 'unchanged' : 'replaced', after: pinOf(ladder.details, ladder.resolution) };
  }

  // No text: only a confirmed organizer or venue account lends its stored default location; every other case has no pin and the
  // resolution stays null (Story 11.19, Decision 6).
  const inheritable = shouldInheritAccountDefaultLocation(input.decidingAccount) ? input.decidingAccount?.defaultLocation : null;
  if (inheritable?.coordinates) return { outcome: 'inherited', after: pinOf(inheritable, 'account_default') };
  return cleared(null);
}
