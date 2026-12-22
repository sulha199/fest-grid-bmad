import type { Coordinates, LocationDetails, LocationResolution } from '@festgrid/shared-types';
import { normalizeLocationKeywords } from '@festgrid/domain/events';
import {
  buildFallbackLocationQueries,
  buildKeywordQueries,
  checkCandidateCity,
  planLocationLookups,
  resolveCountryHint,
  type CountryHint,
  type GeolocationQuery,
  type LocationLadderStep,
  type LocationLadderStepName,
} from '@festgrid/domain/geolocation';
import { GeolocationNotFoundError } from '../geolocation/geoapify-client.js';

/**
 * The location ladder of ONE text, shared by the AI processor (`resolveAccountAndLocations`) and the pin-repair operator script
 * (Story 11.16), so there is one copy of it: the hint, the keyword or fallback queries, `planLocationLookups`, "not found moves down,
 * anything else ends it with `skipped`", and the city check of AC 2. No database, no environment, no logging of its own: the lookup
 * and the two callbacks are given.
 */
export interface AddressSource {
  text: string;
  keywords?: string[];
  countryCode?: string;
}

export interface LocationSourceOutcome {
  details?: LocationDetails;
  resolution: LocationResolution;
  hint: CountryHint;
}

export interface LocationSourceDeps {
  /** One lookup (a memoized, cached, budgeted geocode). Throws `GeolocationNotFoundError` for "no place". */
  lookup: (query: GeolocationQuery) => Promise<LocationDetails>;
  /** The account's default location, the proximity bias. */
  defaultLocation?: LocationDetails;
  /** The platform default country code. */
  defaultCountryCode: string | null;
  /** A lookup failed in a way that is not "not found" (an outage, a spent budget): the ladder ends with `skipped`. */
  onFailure: (address: string, error: unknown) => void;
  /** The candidate picked by a keyword step sits in another city than the keywords name: the ladder moves on (AC 2). */
  onCityRejected?: (step: LocationLadderStepName) => void;
}

/**
 * The account default location only helps (proximity bias and the 300 km plausibility filter) when it is in the same country as
 * the text's hint: a wrong default (Poland, Pennsylvania) would otherwise discard correct matches. No hint = used as before; a
 * default whose country is unknown is not trusted against a hint.
 */
export function proximityFor(defaultLocation: LocationDetails | undefined, hint: CountryHint): Coordinates | undefined {
  const coordinates = defaultLocation?.coordinates;
  if (!coordinates) return undefined;
  if (!hint.code) return coordinates;
  return defaultLocation?.countryCode?.toUpperCase() === hint.code ? coordinates : undefined;
}

export async function resolveLocationSource(source: AddressSource, deps: LocationSourceDeps): Promise<LocationSourceOutcome> {
  const hint = resolveCountryHint({ stringCountryCode: source.countryCode, platformDefault: deps.defaultCountryCode });
  const keywords = normalizeLocationKeywords(source.keywords);
  let steps: LocationLadderStep[] = keywords ? buildKeywordQueries(keywords) : buildFallbackLocationQueries(source.text, hint.code);
  if (steps.length === 0) steps = [{ step: 'fb1', query: source.text }];
  const proximity = proximityFor(deps.defaultLocation, hint);
  for (const attempt of planLocationLookups(steps, hint)) {
    const query: GeolocationQuery = {
      kind: 'ADDRESS',
      address: attempt.query,
      ...(attempt.countryFilter ? { countryFilter: attempt.countryFilter } : {}),
      ...(proximity ? { proximity } : {}),
    };
    try {
      const details = await deps.lookup(query);
      // Only the candidate that was picked is tested, and only against the keywords it was searched with.
      if (keywords && attempt.step.startsWith('kw') && checkCandidateCity(details, keywords) === 'mismatch') {
        deps.onCityRejected?.(attempt.step);
        continue;
      }
      return { details, resolution: attempt.step, hint };
    } catch (error) {
      // "Not found" moves down the ladder; anything else (an outage, a spent budget) ends it: nothing was learned about the place.
      if (error instanceof GeolocationNotFoundError) continue;
      deps.onFailure(attempt.query, error);
      return { resolution: 'skipped', hint };
    }
  }
  return { resolution: 'none', hint };
}
