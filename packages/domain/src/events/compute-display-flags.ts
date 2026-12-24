import type { DatePrecision, ScheduleStage } from '@festgrid/shared-types';
import { ACTIVITY_TYPE_RACE_PACK_COLLECTION } from './extraction-facts.js';
import { isVendorRegistrationTitle } from './registration-audience-label.js';

/**
 * Story 11.13 (AD-58 Rule 2): the ONLY source of `schedules.is_display` and `schedules.is_main_schedule`. Pure and dependency-free.
 * The model's own "main schedule" value is never an input: nothing here can read it.
 */

export type RegistrationAudience = 'PUBLIC' | 'VENDOR' | 'SPONSOR' | 'MIXED';

/** One schedule row as the function reads it. Dates are date-only strings (`YYYY-MM-DD`). */
export interface DisplayFlagRow {
  id: string;
  stage: ScheduleStage;
  title: string | null;
  startDate: string;
  endDate: string | null;
  /** Story 11.33: absent means `day`. A `month` row runs from the first to the last day of its month. */
  datePrecision?: DatePrecision;
}

export interface DisplayFlagInput {
  rows: readonly DisplayFlagRow[];
  /** The event's `EventType` strings. */
  types?: readonly string[];
  /** The stored `events.activity_type` text. */
  activityType?: string | null;
  registrationAudience?: RegistrationAudience | null;
}

export interface DisplayFlags {
  id: string;
  isDisplay: boolean;
  isMainSchedule: boolean;
}


function isBlockedRegistration(row: DisplayFlagRow, audience: RegistrationAudience | null | undefined): boolean {
  return row.stage === 'registration' && (audience === 'VENDOR' || audience === 'SPONSOR' || isVendorRegistrationTitle(row.title));
}

/**
 * Rule 0 (AD-58 planned amendment 2, Story 11.33): a `month` row is dropped before rules 1 to 5 when the event has a `day` row whose start
 * date is in that month and whose stage is `event` or equals the month row's stage (the dated row says the same thing more precisely).
 */
function withoutSupersededMonthRows(rows: readonly DisplayFlagRow[]): readonly DisplayFlagRow[] {
  const dayRows = rows.filter((row) => row.datePrecision !== 'month');
  if (dayRows.length === rows.length) return rows;
  return rows.filter(
    (row) =>
      row.datePrecision !== 'month' ||
      !dayRows.some(
        (day) => day.startDate.slice(0, 7) === row.startDate.slice(0, 7) && (day.stage === 'event' || day.stage === row.stage),
      ),
  );
}

/** The rows flagged by the first rule that flags at least one row (rules 1 to 5 of AD-58); empty when no rule does. */
function flaggedIds(input: DisplayFlagInput, rows: readonly DisplayFlagRow[]): Set<string> {
  const isCompetition = (input.types ?? []).includes('COMPETITION');
  const blocked = (row: DisplayFlagRow) => isBlockedRegistration(row, input.registrationAudience);
  const pick = (predicate: (row: DisplayFlagRow) => boolean): Set<string> =>
    new Set(rows.filter(predicate).map((row) => row.id));

  // Rule 1: `event` rows; `other` counts only when every row is `other`.
  const eventRows = pick((row) => row.stage === 'event');
  if (eventRows.size > 0) return eventRows;
  if (rows.length > 0 && rows.every((row) => row.stage === 'other')) return pick(() => true);

  if (isCompetition) {
    // Rule 2: a competition without a competition day: its submission rows count.
    const submissions = pick((row) => row.stage === 'submission');
    if (submissions.size > 0) return submissions;
    // Rule 3: the registration rows (not blocked) are the dummy date.
    const registrations = pick((row) => row.stage === 'registration' && !blocked(row));
    if (registrations.size > 0) return registrations;
  }

  // Rule 4: a race pack with no main event: the registration rows, else the pickup (preparation) rows.
  if (input.activityType === ACTIVITY_TYPE_RACE_PACK_COLLECTION) {
    const registrations = pick((row) => row.stage === 'registration' && !blocked(row));
    if (registrations.size > 0) return registrations;
    const pickups = pick((row) => row.stage === 'preparation');
    if (pickups.size > 0) return pickups;
  }

  // Rule 5: every row that is not `other` and not a blocked registration row.
  return pick((row) => row.stage !== 'other' && !blocked(row));
}

function compareRows(a: DisplayFlagRow, b: DisplayFlagRow): number {
  if (a.startDate !== b.startDate) return a.startDate < b.startDate ? -1 : 1;
  return a.id < b.id ? -1 : 1;
}

/**
 * The flags of every row of ONE event, in input order. Exactly one row is the main row: among the flagged rows (all rows when none is
 * flagged, e.g. a vendor-only event) the one with the earliest start date, ties by id (owner answer 2026-12-12), so the one-main-per-event
 * unique index (Story 0.36) always holds.
 */
export function computeDisplayFlags(input: DisplayFlagInput): DisplayFlags[] {
  const { rows } = input;
  if (rows.length === 0) return [];
  const ruleRows = withoutSupersededMonthRows(rows);
  const flagged = flaggedIds(input, ruleRows);
  const candidates = flagged.size > 0 ? ruleRows.filter((row) => flagged.has(row.id)) : ruleRows;
  const main = [...candidates].sort(compareRows)[0];
  return rows.map((row) => ({ id: row.id, isDisplay: flagged.has(row.id), isMainSchedule: row.id === main.id }));
}
