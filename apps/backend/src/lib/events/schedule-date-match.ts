import { DATE_PRECISIONS, type DatePrecision } from '@festgrid/shared-types';

/**
 * Story 3.6v's `mergeSchedules` (set-event-primary-post.ts) and Story 3.6w's `mergeEvents`
 * (merge-events.ts) both need to answer the exact same question -- "does one of these existing
 * schedules already cover this date" -- before deciding to update/repoint an existing schedule
 * vs. insert a new one. Extracted here once (Story 3.6w Dev Notes, "Reuse, not duplicate")
 * instead of two divergent implementations.
 */
export function findScheduleByStartDate<T extends { id: string; eventStartDate: string; datePrecision?: DatePrecision }>(
  candidates: T[],
  eventStartDate: string,
  /** Story 11.33: required so a caller cannot forget it; a `month` row and a `day` row on the same start date are different rows. */
  datePrecision: DatePrecision,
  excludeIds: Set<string> = new Set()
): T | undefined {
  return candidates.find(
    (s) => s.eventStartDate === eventStartDate && (s.datePrecision ?? DATE_PRECISIONS[0]) === datePrecision && !excludeIds.has(s.id)
  );
}
