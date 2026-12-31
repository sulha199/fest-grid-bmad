/**
 * The signals of event matching that the rest of the app also needs (link equality, day difference, the date windows). No tier decision
 * here: this file must not import a decision module.
 */
import type { MatchLinkLike, MatchScheduleLike } from './match-types.js';
import type { DatePrecision } from '@festgrid/shared-types';

/**
 * Normalizes a URL for shared-link comparison: lowercase, trimmed, with any trailing slash and
 * query string stripped (matching AC1's "any URL in common ... normalized" instruction). Not a
 * full URL parser -- deliberately simple string normalization, since event links are free-form
 * strings extracted by Gemini, not guaranteed to be well-formed URLs a `URL` constructor would
 * accept without throwing.
 */
export function normalizeEventLinkUrl(url: string): string {
  let normalized = url.trim().toLowerCase();
  const queryIndex = normalized.indexOf('?');
  if (queryIndex !== -1) {
    normalized = normalized.slice(0, queryIndex);
  }
  if (normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * AC1's "sharedLink" signal: true when any (normalized) URL appears in both link lists. Either
 * list may be null/undefined/empty (an event with no `links` at all) -- always false in that
 * case, never a throw.
 */
export function hasSharedEventLink(
  a: MatchLinkLike[] | null | undefined,
  b: MatchLinkLike[] | null | undefined
): boolean {
  const normalizedA = new Set(
    (a ?? [])
      .map((link) => link.url)
      .filter((url): url is string => Boolean(url))
      .map(normalizeEventLinkUrl)
  );
  if (normalizedA.size === 0) return false;

  for (const link of b ?? []) {
    if (link.url && normalizedA.has(normalizeEventLinkUrl(link.url))) {
      return true;
    }
  }
  return false;
}

function precisionOf(schedule: MatchScheduleLike): DatePrecision {
  return schedule.datePrecision ?? 'day';
}

/**
 * AC1's "date-proximity" input: the smallest day difference between any new/candidate schedule
 * pair. Returns `Infinity` when neither list has a usable date pair (e.g. one side is empty, or
 * every date is null) -- `computeDateProximityScore` below treats `Infinity` as "no signal",
 * never `NaN`.
 *
 * Story 11.33 (dedup safety rule): only rows of EQUAL precision are paired. Two `month` rows are 0 days
 * apart when they are the same month and have no distance otherwise; a `month` row against a `day` row
 * has none, so a month placeholder is never read as the 1st of its month.
 */
export function minScheduleDayDifference(newSchedules: MatchScheduleLike[], candidateSchedules: MatchScheduleLike[]): number {
  let min = Infinity;
  for (const a of newSchedules) {
    if (!a.eventStartDate) continue;
    const aTime = Date.parse(`${a.eventStartDate}T00:00:00Z`);
    if (Number.isNaN(aTime)) continue;
    for (const b of candidateSchedules) {
      if (!b.eventStartDate) continue;
      if (precisionOf(a) !== precisionOf(b)) continue;
      const bTime = Date.parse(`${b.eventStartDate}T00:00:00Z`);
      if (Number.isNaN(bTime)) continue;
      if (precisionOf(a) === 'month') {
        if (a.eventStartDate.slice(0, 7) === b.eventStartDate.slice(0, 7)) min = 0;
        continue;
      }
      const diffDays = Math.abs(aTime - bTime) / 86_400_000;
      if (diffDays < min) {
        min = diffDays;
      }
    }
  }
  return min;
}

/**
 * AC1 -- ingestion admits a candidate whose schedule is within this many days of one of the new
 * item's schedules. Shared by ingestion, the drain script and the AI reviewer's floor.
 */
export const DATE_WINDOW_DAYS = 2;

/**
 * BUG-063 -- a candidate that shares a normalized event link with the new item is also admitted when
 * a schedule is within +/-90 days: a registration-deadline post and the race-day post of one event
 * sit weeks apart. It stays well short of a yearly re-run of the same event. Such a candidate is
 * capped at `mid` (see `capTierWhenOutsideDateWindow`), never auto-linked.
 */
export const SHARED_LINK_DATE_WINDOW_DAYS = 90;

/** True when the event has at least one row and every row is a `month` row. */
export function isMonthOnlySchedules(schedules: ReadonlyArray<{ datePrecision?: DatePrecision }>): boolean {
  return schedules.length > 0 && schedules.every((row) => row.datePrecision === 'month');
}
