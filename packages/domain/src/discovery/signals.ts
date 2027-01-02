import { computeDistanceKm } from '../geolocation/computeDistanceKm.js';
import type { DiscoveryConfig } from './config.js';
import { daysBetweenInstants, startsWithin } from './dates.js';
import type {
  DiscoveryArea,
  DiscoveryCandidate,
  DiscoveryNotInterested,
  DiscoverySignal,
} from './types.js';

/** One signal event, counted once at its highest points. */
interface SignalEvent {
  categories: string[]; // non-neutral only
  types: string[];
  points: number;
}

export interface InterestModel {
  /** Signal events that count: not neutral-only, reads of Not-interested events dropped. */
  countingEvents: number;
  interestOf(candidate: DiscoveryCandidate): number;
}

function isRead(signal: DiscoverySignal): boolean {
  return signal.kind === 'READ_10S' || signal.kind === 'READ_5S';
}

/**
 * Categories whose points are halved at `now` (FR152, this story's reading, pinned by tests):
 * per non-neutral category, the Not-interested marks after the latest favorite or calendar
 * addition in that category (the addition restores at once and resets the count). The category
 * is lowered when `lowering.marks` consecutive marks fall within `windowDays` and the mark that
 * completes the latest such group is less than `durationDays` old.
 */
export function loweredCategories(
  signals: readonly DiscoverySignal[],
  notInterested: readonly DiscoveryNotInterested[],
  now: Date,
  config: DiscoveryConfig,
): Set<string> {
  const neutral = new Set(config.neutralCategories);
  const { marks, windowDays, durationDays } = config.lowering;

  const restoredAt = new Map<string, number>();
  for (const signal of signals) {
    if (signal.kind !== 'FAVORITE' && signal.kind !== 'CALENDAR') continue;
    const at = Date.parse(signal.at);
    if (Number.isNaN(at)) continue;
    for (const category of signal.categories) {
      if (at > (restoredAt.get(category) ?? -Infinity)) restoredAt.set(category, at);
    }
  }

  const markTimes = new Map<string, number[]>();
  for (const mark of notInterested) {
    const at = Date.parse(mark.markedAt);
    if (Number.isNaN(at)) continue;
    for (const category of mark.categories) {
      if (neutral.has(category)) continue;
      if (at <= (restoredAt.get(category) ?? -Infinity)) continue;
      markTimes.set(category, [...(markTimes.get(category) ?? []), at]);
    }
  }

  const lowered = new Set<string>();
  for (const [category, times] of markTimes) {
    times.sort((a, b) => a - b);
    for (let last = times.length - 1; last >= marks - 1; last--) {
      if (daysBetweenInstants(times[last - (marks - 1)], times[last]) > windowDays) continue;
      if (daysBetweenInstants(times[last], now.getTime()) < durationDays) lowered.add(category);
      break;
    }
  }
  return lowered;
}

/**
 * Scores for the signal events (AD-64 rule 8, FR149): each signal event once at its highest
 * points; a read of a Not-interested event does not count; a signal event with no non-neutral
 * category adds nothing, its types included (AD-64 rule 5).
 */
export function buildInterestModel(
  signals: readonly DiscoverySignal[],
  notInterested: readonly DiscoveryNotInterested[],
  now: Date,
  config: DiscoveryConfig,
): InterestModel {
  const neutral = new Set(config.neutralCategories);
  const refused = new Set(notInterested.map((mark) => mark.eventId));
  const events = new Map<string, SignalEvent>();
  for (const signal of signals) {
    if (isRead(signal) && refused.has(signal.eventId)) continue;
    const categories = signal.categories.filter((category) => !neutral.has(category));
    if (categories.length === 0) continue;
    const points = config.points[signal.kind];
    const known = events.get(signal.eventId);
    if (known === undefined || points > known.points) {
      events.set(signal.eventId, { categories, types: signal.types, points });
    }
  }

  const byCategory = new Map<string, SignalEvent[]>();
  const byType = new Map<string, SignalEvent[]>();
  for (const event of events.values()) {
    for (const category of event.categories) byCategory.set(category, [...(byCategory.get(category) ?? []), event]);
    for (const type of event.types) byType.set(type, [...(byType.get(type) ?? []), event]);
  }

  const lowered = loweredCategories(signals, notInterested, now, config);

  return {
    countingEvents: events.size,
    interestOf(candidate) {
      const candidateCategories = candidate.categories.filter((category) => !neutral.has(category));
      const matched = new Set<SignalEvent>();
      for (const category of candidateCategories) for (const event of byCategory.get(category) ?? []) matched.add(event);
      for (const type of candidate.types) for (const event of byType.get(type) ?? []) matched.add(event);
      let interest = 0;
      for (const event of matched) {
        const weakened = candidateCategories.some((category) => lowered.has(category) && event.categories.includes(category));
        interest += weakened ? event.points * config.lowering.factor : event.points;
      }
      return interest;
    },
  };
}

/**
 * "In area" (AD-64 rule 8): a venue inside a saved location's radius, or within `areaNearKm` of
 * the browser location. No venue means not in area.
 */
export function isInArea(
  candidate: DiscoveryCandidate,
  areas: readonly DiscoveryArea[],
  browserLocation: { latitude: number; longitude: number } | null | undefined,
  config: DiscoveryConfig,
): boolean {
  return candidate.venues.some(
    (venue) =>
      areas.some((area) => computeDistanceKm(venue, area) <= area.radiusKm) ||
      (browserLocation != null && computeDistanceKm(venue, browserLocation) <= config.areaNearKm),
  );
}

/**
 * The discovered ids that rank below every undiscovered candidate (AD-64 rule 6): the discovered
 * ids minus the FR152 cases (starts within `imminentDays` on a day-precision date; opened,
 * favorited or added to the calendar).
 */
export function selectDemotedIds(input: {
  discoveredIds: readonly string[];
  candidates: readonly DiscoveryCandidate[];
  signalEventIds: Iterable<string>;
  today: string;
  config: DiscoveryConfig;
}): Set<string> {
  const { discoveredIds, candidates, today, config } = input;
  const exempt = new Set<string>(input.signalEventIds);
  for (const candidate of candidates) {
    if (startsWithin(candidate, today, config.imminentDays)) exempt.add(candidate.id);
  }
  return new Set(discoveredIds.filter((id) => !exempt.has(id)));
}
