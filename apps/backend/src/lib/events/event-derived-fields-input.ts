import {
  computeDisplayFlags,
  type DisplayFlagInput,
  type DisplayFlagRow,
  type HighlightFacts,
  readPrizeFacts,
  readPromoFacts,
  readStoredEventTiers,
  type RegistrationAudience,
} from '@festgrid/domain';
import type { DatePrecision, ScheduleStage } from '@festgrid/shared-types';

/**
 * Story 11.13 (AD-58 Rule 2, AD-59): the stored-row readers of `refreshEventDerivedFields`. They turn the STORED event and schedule rows
 * into the pure functions' inputs, never the in-flight message, so every write path and the recompute step agree. `prizes` and `promos` are
 * typed jsonb since Story 11.4's migration 0110: `readPrizeFacts` / `readPromoFacts` accept an array or the double-encoded string (BUG-063),
 * and a bare string stays an `OTHER` fact. `event_tiers` and `registration_audience` are read here since Story 11.4 Task 7.2: the audience feeds the display flags (a blocked registration
 * row, AD-58 Rule 2) and the tiers feed the highlight composer. Both are optional on the input, so a caller that has neither reads `null` and `[]`.
 */

export interface StoredEventFacts {
  types: readonly string[] | null;
  activityType: string | null;
  /** jsonb written through Drizzle: an array, or a string holding the array. */
  prizes: unknown;
  promos: unknown;
  inclusions: readonly string[] | null;
  isFree: boolean | null;
  /** Text column with a CHECK on the closed list (migration 0110); any other value is read as unknown (`null`). */
  registrationAudience?: string | null;
  /** jsonb written through Drizzle: an array, or a string holding the array (`readStoredEventTiers` accepts both). */
  eventTiers?: unknown;
}

const REGISTRATION_AUDIENCE_VALUES: readonly string[] = ['PUBLIC', 'VENDOR', 'SPONSOR', 'MIXED'];

/** The stored audience as the flag function reads it: only a value of the closed list counts, anything else is unknown. */
export function readRegistrationAudience(stored: string | null | undefined): RegistrationAudience | null {
  return stored != null && REGISTRATION_AUDIENCE_VALUES.includes(stored) ? (stored as RegistrationAudience) : null;
}

export interface StoredScheduleFacts {
  id: string;
  stage: ScheduleStage;
  /** Story 11.33: absent means `day`. Reaches `computeDisplayFlags` (rule 0). */
  datePrecision?: DatePrecision;
  title: string | null;
  eventStartDate: string;
  eventEndDate: string | null;
  eventStartTime: string | null;
  performers: readonly string[] | null;
  ticketPrice: string | null;
}

/** The rows in the one order every reader uses: start date, start time (nulls last), id. */
export function sortStoredSchedules<T extends StoredScheduleFacts>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      a.eventStartDate.localeCompare(b.eventStartDate) ||
      (a.eventStartTime ?? '99:99:99').localeCompare(b.eventStartTime ?? '99:99:99') ||
      a.id.localeCompare(b.id),
  );
}

/** The flag function's input from stored rows, in the same order as the facts (code review 2026-12-13: one ordering for both). `registrationAudience` is `undefined` until Story 11.4 Task 7.2 wires it (the column exists since migration 0110; the wiring waits for the smoke review of the audience values). */
export function buildDisplayFlagInput(event: StoredEventFacts, scheduleRows: readonly StoredScheduleFacts[]): DisplayFlagInput {
  const rows: DisplayFlagRow[] = sortStoredSchedules(scheduleRows).map((s) => ({
    id: s.id,
    stage: s.stage,
    title: s.title,
    startDate: s.eventStartDate,
    endDate: s.eventEndDate,
    datePrecision: s.datePrecision,
  }));
  return { rows, types: event.types ?? [], activityType: event.activityType, registrationAudience: readRegistrationAudience(event.registrationAudience) };
}

/**
 * The composer's facts from stored rows. Programme items are the named rows that count (flagged by `computeDisplayFlags`); performers
 * and ticket prices come from all rows. Tiers come from the stored `event_tiers`.
 */
export function buildHighlightFacts(event: StoredEventFacts, scheduleRows: readonly StoredScheduleFacts[]): HighlightFacts {
  const sorted = sortStoredSchedules(scheduleRows);
  const flags = computeDisplayFlags(buildDisplayFlagInput(event, sorted));
  const counting = new Set(flags.filter((f) => f.isDisplay).map((f) => f.id));
  return {
    types: event.types ?? [],
    prizes: readPrizeFacts(event.prizes),
    promos: readPromoFacts(event.promos),
    inclusions: event.inclusions ?? [],
    isFree: event.isFree,
    performers: [...new Set(sorted.flatMap((s) => s.performers ?? []).map((name) => name.trim()).filter(Boolean))],
    ticketPrices: sorted.map((s) => s.ticketPrice).filter((price): price is string => price !== null && price.trim() !== ''),
    tiers: readStoredEventTiers(event.eventTiers).map((tier) => ({ label: tier.label, kind: tier.kind, audience: tier.audience })),
    programmeItems: sorted
      .filter((s) => counting.has(s.id) && s.title !== null && s.title.trim() !== '')
      .map((s) => ({ title: s.title as string, startDate: s.eventStartDate, hasSpeakers: (s.performers ?? []).length > 0 })),
  };
}

/** A schedule as the extraction would store it, the shape `previewDerivedFields` and the replay gate (Story 11.2) read. */
export interface PreviewScheduleValue {
  title?: string | null;
  eventStartDate?: string | null;
  eventEndDate?: string | null;
  eventStartTime?: string | null;
  performers?: string[] | null;
  ticketPrice?: string | null;
  stage?: ScheduleStage;
}

/** The event facts the extraction would store. */
export interface PreviewEventFacts {
  activityType?: string | null;
  prizes?: unknown;
  promos?: unknown;
  inclusions?: string[] | null;
  isFree?: boolean | null;
  registrationAudience?: string | null;
  eventTiers?: unknown;
}

/**
 * Story 11.2 (AC 16): the stored-shaped rows of an extraction that is not stored yet, so `previewDerivedFields` (the moderator preview) and the
 * replay gate derive their highlight from the same rows (the gate never copies this). The position in the list stands in for the id; a row
 * with no start date is not a date row and takes no part in the flags or the facts (an empty date would sort first and become the main row).
 */
export function buildStoredRowsForExtraction(
  types: readonly string[] | null | undefined,
  scheduleValues: readonly PreviewScheduleValue[],
  eventFacts: PreviewEventFacts = {},
): { event: StoredEventFacts; rows: StoredScheduleFacts[] } {
  const event: StoredEventFacts = {
    types: types ?? null,
    activityType: eventFacts.activityType ?? null,
    prizes: eventFacts.prizes ?? null,
    promos: eventFacts.promos ?? null,
    inclusions: eventFacts.inclusions ?? null,
    isFree: eventFacts.isFree ?? null,
    registrationAudience: eventFacts.registrationAudience ?? null,
    eventTiers: eventFacts.eventTiers ?? null,
  };
  const rows = scheduleValues.flatMap((s, index) =>
    s.eventStartDate
      ? [
          {
            id: String(index).padStart(4, '0'),
            stage: s.stage ?? ('event' as const),
            title: s.title ?? null,
            eventStartDate: s.eventStartDate,
            eventEndDate: s.eventEndDate ?? null,
            eventStartTime: s.eventStartTime ?? null,
            performers: s.performers ?? null,
            ticketPrice: s.ticketPrice ?? null,
          },
        ]
      : [],
  );
  return { event, rows };
}
