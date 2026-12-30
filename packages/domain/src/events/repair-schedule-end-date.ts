import type { GeminiEventPayload, GeminiSchedulePayload } from './types.js';

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
/**
 * Longest run a repaired range may have: a season-long exhibition across New Year passes. A pair swapped by a few weeks or months lands
 * nearly a year later and is dropped; one swapped by half a year or more cannot be told from a range over New Year.
 */
const MAX_REPAIRED_SPAN_DAYS = 183;
const MS_PER_DAY = 86_400_000;

/** UTC midnight of a `YYYY-MM-DD` day, or null when the text is not a real calendar day. */
function toUtc(date: string): number | null {
  const match = DATE_ONLY.exec(date);
  if (!match) return null;
  const [, y, m, d] = match;
  const time = Date.UTC(Number(y), Number(m) - 1, Number(d));
  return new Date(time).toISOString().slice(0, 10) === date ? time : null;
}

/**
 * An end date before the start date cannot be stored (`daterange` refuses it, and the whole post then fails to ingest). Models
 * mostly produce it from a range over New Year ("25 Dec - 3 Jan") with the year not moved on, sometimes from a mistyped year.
 *
 * Returns the end date to store: unchanged when it is not before the start (or either date is not a real `YYYY-MM-DD` day);
 * else the first day with the end's month and day on or after the start, when that is at most `MAX_REPAIRED_SPAN_DAYS` later;
 * else `undefined` (no end date, the row is one day).
 */
export function repairScheduleEndDate(startDate: string, endDate: string | null | undefined): string | null | undefined {
  if (!endDate) return endDate;
  const start = toUtc(startDate);
  const end = toUtc(endDate);
  if (start === null || end === null || end >= start) return endDate;

  const startYear = Number(startDate.slice(0, 4));
  const monthDay = endDate.slice(4);
  const year = `${startYear}${monthDay}` >= startDate ? startYear : startYear + 1;
  const candidate = `${year}${monthDay}`;
  const time = toUtc(candidate);
  return time !== null && (time - start) / MS_PER_DAY <= MAX_REPAIRED_SPAN_DAYS ? candidate : undefined;
}

export interface ScheduleEndDateRepairCounts {
  /** End dates moved to the first fitting year. */
  moved: number;
  /** End dates removed because no fitting day exists. */
  dropped: number;
}

/** `repairScheduleEndDate` over every schedule of a parsed model answer. Untouched rows are returned as they are. */
export function repairScheduleEndDates(events: readonly GeminiEventPayload[]): { events: GeminiEventPayload[]; counts: ScheduleEndDateRepairCounts } {
  const counts: ScheduleEndDateRepairCounts = { moved: 0, dropped: 0 };

  const repair = (schedule: GeminiSchedulePayload): GeminiSchedulePayload => {
    const end = repairScheduleEndDate(schedule.eventStartDate, schedule.eventEndDate);
    if (end === schedule.eventEndDate) return schedule;
    if (typeof end !== 'string') {
      counts.dropped += 1;
      const row = { ...schedule };
      delete row.eventEndDate;
      return row;
    }
    counts.moved += 1;
    return { ...schedule, eventEndDate: end };
  };

  return { events: events.map((event) => ({ ...event, schedules: event.schedules.map(repair) })), counts };
}
