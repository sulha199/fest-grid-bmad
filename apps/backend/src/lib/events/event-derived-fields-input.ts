import {
  computeDisplayFlags,
  type DisplayFlagInput,
  type DisplayFlagRow,
  type HighlightFacts,
  type PrizeFact,
  type PromoFact,
} from '@festgrid/domain';
import type { ScheduleStage } from '@festgrid/shared-types';

/**
 * Story 11.13 (AD-58 Rule 2, AD-59): the stored-row readers of `refreshEventDerivedFields`. They turn the STORED event and schedule rows
 * into the pure functions' inputs, never the in-flight message, so every write path and the recompute step agree. No jsonb is read here
 * (Story 11.4 converts `prizes` and `promos` to jsonb and replaces `stringsToPrizeFacts` / `stringsToPromoFacts`; until then a stored
 * string is an `OTHER` fact, so it is never promoted to a kind nobody stated). `price_tiers` is never read (Story 11.4 wires tiers in).
 */

export interface StoredEventFacts {
  types: readonly string[] | null;
  activityType: string | null;
  prizes: readonly string[] | null;
  promos: readonly string[] | null;
  inclusions: readonly string[] | null;
  isFree: boolean | null;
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

/** NULL and an empty array are the same: none. */
export function stringsToPrizeFacts(values: readonly string[] | null): PrizeFact[] {
  return (values ?? []).map((value) => ({ kind: 'OTHER', value }));
}

export function stringsToPromoFacts(values: readonly string[] | null): PromoFact[] {
  return (values ?? []).map((value) => ({ kind: 'OTHER', value }));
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

/** The flag function's input from stored rows, in the same order as the facts (code review 2026-12-13: one ordering for both). `registrationAudience` is `undefined` until Story 11.4 adds the column. */
export function buildDisplayFlagInput(event: StoredEventFacts, scheduleRows: readonly StoredScheduleFacts[]): DisplayFlagInput {
  const rows: DisplayFlagRow[] = sortStoredSchedules(scheduleRows).map((s) => ({
    id: s.id,
    stage: s.stage,
    title: s.title,
    startDate: s.eventStartDate,
    endDate: s.eventEndDate,
  }));
  return { rows, types: event.types ?? [], activityType: event.activityType, registrationAudience: undefined };
}

/**
 * The composer's facts from stored rows. Programme items are the named rows that count (flagged by `computeDisplayFlags`); performers
 * and ticket prices come from all rows. Tiers are empty until Story 11.4 wires them in.
 */
export function buildHighlightFacts(event: StoredEventFacts, scheduleRows: readonly StoredScheduleFacts[]): HighlightFacts {
  const sorted = sortStoredSchedules(scheduleRows);
  const flags = computeDisplayFlags(buildDisplayFlagInput(event, sorted));
  const counting = new Set(flags.filter((f) => f.isDisplay).map((f) => f.id));
  return {
    types: event.types ?? [],
    prizes: stringsToPrizeFacts(event.prizes),
    promos: stringsToPromoFacts(event.promos),
    inclusions: event.inclusions ?? [],
    isFree: event.isFree,
    performers: [...new Set(sorted.flatMap((s) => s.performers ?? []).map((name) => name.trim()).filter(Boolean))],
    ticketPrices: sorted.map((s) => s.ticketPrice).filter((price): price is string => price !== null && price.trim() !== ''),
    tiers: [],
    programmeItems: sorted
      .filter((s) => counting.has(s.id) && s.title !== null && s.title.trim() !== '')
      .map((s) => ({ title: s.title as string, startDate: s.eventStartDate, hasSpeakers: (s.performers ?? []).length > 0 })),
  };
}
