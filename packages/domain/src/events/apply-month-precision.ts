/**
 * Story 11.34 (FR147, AD-58 planned amendment 1): the ONE writer of the `month` precision. The model marks a schedule whose source gives
 * only a month with `datePrecision: 'month'` and an invented first day; this pure function turns every such row into the whole-month
 * shape of Story 11.33 (first and last day of the start date's month, both times removed) through `normalizeMonthSchedule`, in code and
 * never in the model, so the invariant "a `month` row is one whole month with null times" holds for every row it emits.
 *
 * It runs on the parsed, validated events BEFORE the extraction cursor's "new event" key is read (the key is name plus earliest start
 * date), so a month item the model dated with a different invented day in two steps is one event.
 *
 * No name rule (owner, 2026-12-25): no event and no schedule is ever dropped. A row it cannot normalise stays a day row, as the model
 * gave it, and is counted:
 *   - start date is not a calendar date            -> `monthDateInvalid` (the precision is removed; today's behaviour for such a row)
 *   - end date lies in a LATER month               -> `monthSpanKeptAsDay` (a day range with the model's own dates and times;
 *                                                     owner decision 2026-12-25, recorded in the story; PRD FR147 is not edited)
 *   - `applicableDaysOfWeek` present and non-empty -> `monthWeekdaysKeptAsDay` (a finite period with its weekdays is dated, rule 4a)
 * A `day`, `null` or absent precision leaves the row as it is, with the `day` and `null` key removed so a day row equals today's.
 *
 * The input is never mutated (unlike `stripMalformedLocationKeywords`), and applying the function twice gives the same events.
 */
import type { GeminiEventPayload, GeminiSchedulePayload } from './types.js';
import { normalizeMonthSchedule } from './normalize-month-schedule.js';

export interface MonthPrecisionCounts {
  /** Rows that were normalised to a `month` row. */
  monthRows: number;
  /** Month rows that carried a non-empty start or end time (the times were removed). */
  monthTimeDropped: number;
  /** Rows marked `month` whose end date lies in a later month: kept as a day range as the model returned it. */
  monthSpanKeptAsDay: number;
  /** Rows marked `month` that also carry weekdays: kept as day rows. */
  monthWeekdaysKeptAsDay: number;
  /** Rows marked `month` whose start date is not a calendar date: kept as day rows. */
  monthDateInvalid: number;
}

export interface MonthPrecisionResult {
  events: GeminiEventPayload[];
  counts: MonthPrecisionCounts;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_PREFIX_PATTERN = /^\d{4}-\d{2}/;

/** True for `YYYY-MM-DD` with a month 01 to 12 and a day that exists in that month (leap years included). */
function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

/** A copy of the schedule without the `datePrecision` key. */
function withoutPrecision(schedule: GeminiSchedulePayload): GeminiSchedulePayload {
  const copy = { ...schedule };
  delete copy.datePrecision;
  return copy;
}

export function applyMonthPrecision(events: readonly GeminiEventPayload[]): MonthPrecisionResult {
  const counts: MonthPrecisionCounts = { monthRows: 0, monthTimeDropped: 0, monthSpanKeptAsDay: 0, monthWeekdaysKeptAsDay: 0, monthDateInvalid: 0 };

  const convert = (schedule: GeminiSchedulePayload): GeminiSchedulePayload => {
    if (schedule.datePrecision !== 'month') return withoutPrecision(schedule);
    if (!isCalendarDate(schedule.eventStartDate)) {
      counts.monthDateInvalid += 1;
      return withoutPrecision(schedule);
    }
    const end = schedule.eventEndDate;
    if (typeof end === 'string' && MONTH_PREFIX_PATTERN.test(end) && end.slice(0, 7) > schedule.eventStartDate.slice(0, 7)) {
      counts.monthSpanKeptAsDay += 1;
      return withoutPrecision(schedule);
    }
    const days = schedule.applicableDaysOfWeek;
    if (days != null && days.length > 0) {
      counts.monthWeekdaysKeptAsDay += 1;
      return withoutPrecision(schedule);
    }
    const whole = normalizeMonthSchedule(schedule.eventStartDate);
    const row = withoutPrecision(schedule);
    if (hasText(row.eventStartTime) || hasText(row.eventEndTime)) counts.monthTimeDropped += 1;
    delete row.eventStartTime;
    delete row.eventEndTime;
    delete row.applicableDaysOfWeek;
    counts.monthRows += 1;
    return { ...row, eventStartDate: whole.startDate, eventEndDate: whole.endDate, datePrecision: 'month' };
  };

  return {
    events: events.map((event) => ({ ...event, schedules: event.schedules.map(convert) })),
    counts,
  };
}

/** True when any of the five counts is above 0 (the one log line of a post is printed only then). */
export function hasMonthPrecisionActivity(counts: MonthPrecisionCounts): boolean {
  return Object.values(counts).some((count) => count > 0);
}

/**
 * The one log line per post (per request on the stepped path): numbers and the post id only, never a name or a caption.
 * `caller` is the bracketed tag of the caller, for example `processAiJob`. Null when there is nothing to report.
 */
export function formatMonthPrecisionLog(caller: string, postId: string, counts: MonthPrecisionCounts): string | null {
  if (!hasMonthPrecisionActivity(counts)) return null;
  return (
    `[${caller}] month-precision post=${postId} monthRows=${counts.monthRows} monthTimeDropped=${counts.monthTimeDropped} ` +
    `monthSpanKeptAsDay=${counts.monthSpanKeptAsDay} monthWeekdaysKeptAsDay=${counts.monthWeekdaysKeptAsDay} monthDateInvalid=${counts.monthDateInvalid}`
  );
}
