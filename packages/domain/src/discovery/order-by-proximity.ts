import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';
import { DEFAULT_DISCOVERY_CONFIG, type DiscoveryConfig } from './config.js';
import { isoWeekStart } from './dates.js';
import type { DiscoveryCandidate } from './types.js';

/**
 * `orderByProximity` (AD-65 rule 6): the anonymous list with a browser location. Sort key: ISO
 * week of the start date (Monday first, null last), a month-only date after the day-precision
 * ones, events not within `areaNearKm` of the location after those within it, then the original
 * position. A repeated id keeps its first occurrence only. The week comes from the date-only string, so the viewer's zone does not enter.
 */
export function orderByProximity(input: {
  items: readonly DiscoveryCandidate[];
  location: { latitude: number; longitude: number } | null;
  config?: DiscoveryConfig;
}): string[] {
  const { items, location, config = DEFAULT_DISCOVERY_CONFIG } = input;
  const seen = new Set<string>();
  const unique = items.filter((item) => !seen.has(item.id) && seen.add(item.id));
  const keyed = unique.map((item, position) => ({
    id: item.id,
    week: item.startDate === null ? Infinity : isoWeekStart(item.startDate),
    month: item.datePrecision === 'month' ? 1 : 0,
    far:
      location !== null && item.venues.some((venue) => computeDistanceKm(venue, location) <= config.areaNearKm)
        ? 0
        : 1,
    position,
  }));
  keyed.sort((a, b) => a.week - b.week || a.month - b.month || a.far - b.far || a.position - b.position);
  return keyed.map((entry) => entry.id);
}
