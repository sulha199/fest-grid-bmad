// The zoned-day helpers both `buildEventsQueryCondition.ts` and `header-time.ts` need. They live here so the
// header builder never imports the list builder back (no ESM cycle); `buildEventsQueryCondition.ts`
// re-exports them, so no public export path changes.
import { QueryCondition } from '../query/queryDsl.js';
import { isValidIanaTimezone } from '../users/validateTimezone.js';

/** `YYYY-MM-DD` of a date's own UTC calendar day. */
export const formatUtcDate = (d: Date) => d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');

/**
 * DW-074: computes the zoned Y-M-D "today" as seen in `timezone`, degrading gracefully to the
 * instant's own UTC calendar date (via `formatUtcDate`) when `timezone` is absent, invalid, or `Intl` throws
 * -- matching `project-context.md`'s established Intl-degradation convention. Used for
 * date-boundary computation (the resolved `dateRange`/`dayOfWeek` window, and the temporal filters'
 * `today`/`tomorrow`); the `notEnded` clock comes from `resolveZonedNowISO` in the same zone.
 */
export function resolveTodayISO(instant: Date, timezone?: string | null): string {
  if (timezone && isValidIanaTimezone(timezone)) {
    try {
      // en-CA formats as YYYY-MM-DD, matching `formatUtcDate`'s own output shape.
      return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
    } catch {
      return formatUtcDate(instant);
    }
  }
  return formatUtcDate(instant);
}

/**
 * Story 11.22 (AC 16, Q2 option A): the viewer's wall-clock instant in `timezone`, as
 * `YYYY-MM-DDTHH:mm:ss` with no offset -- the shape the `notEnded` condition compares against a
 * schedule's local end date + end time. `hourCycle: 'h23'` makes midnight `00`, never `24`.
 * Degrades to the instant's UTC ISO string when the zone is absent, invalid or `Intl` throws, as
 * `resolveTodayISO` does (`notEnded` strips the trailing `Z`).
 */
export function resolveZonedNowISO(instant: Date, timezone?: string | null): string {
  if (timezone && isValidIanaTimezone(timezone)) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(instant);
      const v = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      return `${v.year}-${v.month}-${v.day}T${v.hour}:${v.minute}:${v.second}`;
    } catch {
      return instant.toISOString();
    }
  }
  return instant.toISOString();
}

/**
 * Story 16.4 (G3-5): the one `notEnded` leaf (the viewer's wall clock and day in `timezone`),
 * shared by the `TODAY` and `NEXT_7_DAYS` temporal filters, the Scout builder and the header time.
 */
export function buildNotEndedCondition(now: Date, timezone?: string | null): QueryCondition {
  return {
    field: 'scheduleEndedBoundary',
    operator: 'notEnded',
    value: { now: resolveZonedNowISO(now, timezone), today: resolveTodayISO(now, timezone) },
  };
}
