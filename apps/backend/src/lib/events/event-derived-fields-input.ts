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
import type { ScheduleStage } from '@festgrid/shared-types';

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
