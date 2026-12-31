/**
 * What the callers of event grouping need without the planner: kinds, sources, switches, query constants, caps and the name rules.
 * This file must not import a decision module.
 */

export const EVENT_GROUP_KINDS = ['SERIES', 'PROGRAMME', 'ACTIVITY'] as const;

export type EventGroupKind = (typeof EVENT_GROUP_KINDS)[number];

export const EVENT_GROUP_STATUSES = ['ACTIVE', 'DISSOLVED'] as const;

export type EventGroupStatus = (typeof EVENT_GROUP_STATUSES)[number];

/** Plain text in the database, so Story 13.3 can add `SPLIT` without a migration. */
export const EVENT_GROUP_SOURCES = ['SERIES_EXACT', 'SERIES_CONTAINMENT', 'SERIES_CROSS_ACCOUNT', 'PROGRAMME_TITLE', 'ACTIVITY_TYPE'] as const;

export type EventGroupSource = (typeof EVENT_GROUP_SOURCES)[number];

/** `events.group_detection_state`: `EVALUATED` (a detector looked at the event) or `DETACHED` (a moderator removed it: never recruited again). */
export const EVENT_GROUP_DETECTION_STATES = ['EVALUATED', 'DETACHED'] as const;

export type EventGroupDetectionState = (typeof EVENT_GROUP_DETECTION_STATES)[number];

/** Measured 2026-12-28 (AD-63). Do not change without the owner. */
export const EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY_SAME_ORGANIZER = 0.75;

export const EVENT_GROUP_SERIES_GAP_DAYS_SAME_ACCOUNT = 120;

export const EVENT_GROUP_SERIES_GAP_DAYS_CROSS_ACCOUNT = 30;

export const EVENT_GROUP_ACTIVITY_WINDOW_DAYS_BEFORE = 28;

export const EVENT_GROUP_DAILY_CAP = 20;

export const EVENT_GROUP_NAME_MAX_LENGTH = 120;

/** The less certain sources: the moderator review queue lists their groups until reviewed (AD-63 Q3). */
export const EVENT_GROUP_REVIEW_SOURCES: readonly string[] = ['SERIES_CROSS_ACCOUNT', 'SERIES_CONTAINMENT'];

export function groupNeedsReview(source: string): boolean {
  return EVENT_GROUP_REVIEW_SOURCES.includes(source);
}

/** A group name as the writer stores it: trimmed, 1 to `EVENT_GROUP_NAME_MAX_LENGTH` characters; `null` when it is not acceptable. */
export function normalizeEventGroupName(name: string | null | undefined): string | null {
  const trimmed = (name ?? '').trim();
  return trimmed.length === 0 || trimmed.length > EVENT_GROUP_NAME_MAX_LENGTH ? null : trimmed;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Switches
// ---------------------------------------------------------------------------------------------------------------------------------

// Every field is range-checked here: `Date` reads hour 24 as the next day 00:00 and would switch a detector on a day later than written.
const SWITCH_INSTANT_RE =
  /^\d{4}-(?:0[1-9]|1[0-2])-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/**
 * A detector's switch is the instant it was switched on (ISO 8601 with a time and a zone). Unset, empty, a date without a time or
 * anything unparsable is off (`null`).
 */
export function parseDetectorSwitch(value: string | null | undefined): Date | null {
  const text = value?.trim();
  if (!text || !SWITCH_INSTANT_RE.test(text)) return null;
  const instant = new Date(text);
  // `Date` rolls an impossible day over ("02-30" becomes March 2): the day must come back as written.
  const [year, month, day] = text.slice(0, 10).split('-').map(Number);
  if (Number.isNaN(instant.getTime()) || new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day) return null;
  return instant;
}

/** True when the detector is on and the event was created at or after its instant (owner, 2026-12-29: only new events become members). */
export function createdAfterSwitch(createdAt: string, instant: Date | null): boolean {
  return instant !== null && new Date(createdAt).getTime() >= instant.getTime();
}
