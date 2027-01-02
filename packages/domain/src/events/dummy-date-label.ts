/**
 * Story 11.14: the short dummy-date label of the grid card ("Reg. by Nov 6"). Pure rule, no clock, no React, no DB:
 * `getDummyDateLabelParts` says which stage and which day the label prints and until which day it stays;
 * `isDummyDateLabelActive` says whether that last day is over in the venue time zone.
 *
 * The day rule is the one `EventScheduleTimeline` (detail page) uses for its dummy-date sentence: a window stage
 * (`registration`, `submission`) prints the END of its window, `announcement` and `preparation` print the START.
 * The card and the detail page use the same day rule for a valid window of a known stage; for an inverted window or
 * an unknown stage this module gives no label, and the timeline has no such check.
 */

const LABEL_STAGES = new Set(['registration', 'announcement', 'preparation', 'submission']);
const WINDOW_STAGES = new Set(['registration', 'submission']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar day in `YYYY-MM-DD` form ("2026-02-30" has the shape but is not a day). */
export function isRealCalendarDay(value: string | null | undefined): value is string {
  if (!value || !DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export interface DummyDateLabelScheduleInput {
  stage?: string | null;
  displayIsDummy?: boolean | null;
  displayStartDate?: string | null;
  displayEndDate?: string | null;
  eventStartDate: string;
  eventEndDate?: string | null;
}

export interface DummyDateLabelParts {
  stage: string;
  /** The day the label prints (`YYYY-MM-DD`). */
  day: string;
  /** The last day of the row (`YYYY-MM-DD`): the label stays through it. */
  lastDay: string;
}

/** The label parts of a flagged schedule, or `null` when the schedule gets no label (or its dates are unusable). */
export function getDummyDateLabelParts(schedule: DummyDateLabelScheduleInput): DummyDateLabelParts | null {
  const stage = schedule.stage;
  if (!schedule.displayIsDummy || !stage || !LABEL_STAGES.has(stage)) return null;
  const start = schedule.displayStartDate ?? schedule.eventStartDate;
  const lastDay = schedule.displayEndDate ?? schedule.eventEndDate ?? start;
  const day = WINDOW_STAGES.has(stage) ? lastDay : start;
  if (!isRealCalendarDay(start) || !isRealCalendarDay(day) || !isRealCalendarDay(lastDay)) return null;
  // A row whose last day is before its first day has no usable window.
  if (lastDay < start) return null;
  return { stage, day, lastDay };
}

/** The `YYYY-MM-DD` date of `now` in `timeZone`; an invalid or missing zone uses the runtime zone. `null` for an invalid instant. */
export function localDay(now: Date, timeZone: string | undefined): string | null {
  if (Number.isNaN(now.getTime())) return null;
  const format = (zone: string | undefined) =>
    new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', ...(zone ? { timeZone: zone } : {}) }).format(now);
  try {
    return format(timeZone);
  } catch {
    return format(undefined);
  }
}

/** True while the local date of `now` in `timeZone` is not after `lastDay` (the label stays through the whole last day). */
export function isDummyDateLabelActive(lastDay: string, now: Date, timeZone: string | undefined): boolean {
  if (!isRealCalendarDay(lastDay)) return false;
  const today = localDay(now, timeZone);
  return today !== null && today <= lastDay;
}
