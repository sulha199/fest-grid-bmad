import { cutText } from './cut-text.js';
import { ACTIVITY_TYPE_NONE } from './extraction-facts.js';
import { organizersMatch, seriesKeysLink, type SeriesKeyLink } from './series-key.js';
import { venuePlaceTokens, venueTextsSamePlace } from './venue-text-match.js';

/**
 * Story 13.1 part A (AD-63 Rules 2 to 5, constants measured 2026-12-28): the pure half of event-group detection. The SQL (candidate
 * queries, `pg_trgm` similarity, the writer, the lock, the daily cap) stays in `apps/backend`; this file only decides, from facts it is
 * given, whether an event joins a group, opens one or is left alone. No model call, no database, no clock.
 *
 * Names kept apart (AD-63 Rule 14): the group kind `ACTIVITY` is not `EventType.ACTIVITY` nor `events.activity_type`.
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
export const EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY = 0.8;
export const EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY_SAME_ORGANIZER = 0.75;
export const EVENT_GROUP_SERIES_GAP_DAYS_SAME_ACCOUNT = 120;
export const EVENT_GROUP_SERIES_GAP_DAYS_CROSS_ACCOUNT = 30;
export const EVENT_GROUP_ACTIVITY_WINDOW_DAYS_BEFORE = 28;
export const EVENT_GROUP_DAILY_CAP = 20;
export const EVENT_GROUP_NAME_MAX_LENGTH = 120;
/** `[ASSUMPTION]` (story file): it only orders the review queue; no rule reads it. */
export const EVENT_GROUP_CONTAINMENT_CONFIDENCE = 0.5;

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

export interface EventGroupDetectorInstants {
  activity: Date | null;
  programmeTitle: Date | null;
  seriesSameAccount: Date | null;
  seriesCrossAccount: Date | null;
}

/** True when the detector is on and the event was created at or after its instant (owner, 2026-12-29: only new events become members). */
export function createdAfterSwitch(createdAt: string, instant: Date | null): boolean {
  return instant !== null && new Date(createdAt).getTime() >= instant.getTime();
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Small rules
// ---------------------------------------------------------------------------------------------------------------------------------

const DASH_SEPARATOR_RE = /\s[-–—]\s/;

/** The umbrella of a title of the form "Umbrella – Activity" (a dash with spaces around it; an umbrella of two words or more), else `null`. */
export function parseUmbrellaTitle(title: string): string | null {
  const parts = title.split(DASH_SEPARATOR_RE);
  if (parts.length < 2) return null;
  const umbrella = parts[0].trim().replace(/\s+/g, ' ');
  if (umbrella.split(' ').length < 2 || parts.slice(1).join(' ').trim() === '') return null;
  return umbrella;
}

function umbrellaKey(umbrella: string): string {
  return umbrella.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

/** "Settled" (AD-63 Rule 4, Q2): a country code from geocoding, and a resolution that is neither `online` nor `account_default`. */
export function isSettledCountry(input: { locationResolution: string | null | undefined; countryCode: string | null | undefined }): boolean {
  if (!input.countryCode?.trim()) return false;
  return input.locationResolution !== 'online' && input.locationResolution !== 'account_default';
}

const MS_PER_DAY = 86_400_000;

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY);
}

/** True when `date` is from 28 days before the main event's first day up to its last day (inclusive). Dates are `YYYY-MM-DD`. */
export function activityWindowContains(input: { mainFirstDate: string; mainLastDate: string; date: string }): boolean {
  const day = dayNumber(input.date);
  return day >= dayNumber(input.mainFirstDate) - EVENT_GROUP_ACTIVITY_WINDOW_DAYS_BEFORE && day <= dayNumber(input.mainLastDate);
}

/** The series roll gap in days: 120 for one account, 30 across accounts. */
export function seriesRollGapDays(sameAccount: boolean): number {
  return sameAccount ? EVENT_GROUP_SERIES_GAP_DAYS_SAME_ACCOUNT : EVENT_GROUP_SERIES_GAP_DAYS_CROSS_ACCOUNT;
}

/** Whole days between two date ranges: 0 when they overlap or touch. */
export function dateRangeGapDays(a: { start: string; end: string }, b: { start: string; end: string }): number {
  const before = dayNumber(b.start) - dayNumber(a.end);
  const after = dayNumber(a.start) - dayNumber(b.end);
  return Math.max(0, before, after);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The planner
// ---------------------------------------------------------------------------------------------------------------------------------

export interface GroupEventFacts {
  id: string;
  /** The account of the primary post. */
  accountId: string | null;
  eventName: string;
  coreEventName: string | null;
  seriesKey: string | null;
  activityType: string | null;
  organizerName: string | null;
  /** `'stub'` or anything else. */
  detailLevel: string | null;
  /** ISO instant. */
  createdAt: string;
  /** First and last date of the `day`-precision rows, `YYYY-MM-DD`; `null` when the event has no such row. */
  firstDate: string | null;
  lastDate: string | null;
  placeText: string | null;
  locationResolution: string | null;
  countryCode: string | null;
}

export interface GroupCandidate extends GroupEventFacts {
  detectionState: string | null;
  /** The ACTIVE group the candidate is a member of. */
  group: { id: string; kind: EventGroupKind; windowStartDate: string | null; windowEndDate: string | null } | null;
  /** The id of the ACTIVE ACTIVITY group anchored at this candidate, if any. */
  activityGroupId: string | null;
  /** `pg_trgm` `similarity` of the two series keys (cross-account fetch only). */
  similarity: number | null;
}

export type GroupPlanNoneReason =
  | 'stub'
  | 'no-day-schedule'
  | 'unsettled-country'
  | 'detector-off'
  | 'no-main-event'
  | 'no-link'
  | 'linked-group-other-kind'
  | 'older-events-wait-for-backfill';

export type GroupPlan =
  | { action: 'none'; reason: GroupPlanNoneReason }
  | { action: 'attach'; groupId: string; source: EventGroupSource }
  | {
      action: 'create';
      kind: EventGroupKind;
      source: EventGroupSource;
      confidence: number;
      name: string;
      anchorEventId: string | null;
      memberEventIds: string[];
    };

function none(reason: GroupPlanNoneReason): GroupPlan {
  return { action: 'none', reason };
}

function groupName(source: { coreEventName: string | null; eventName: string }): string {
  // The same fallback as the series key (`core_event_name?.trim() || event_name`): a blank core name must not give an empty group name.
  return cutText((source.coreEventName?.trim() || source.eventName).trim(), EVENT_GROUP_NAME_MAX_LENGTH).trim();
}

function sameCountry(a: GroupEventFacts, b: GroupEventFacts): boolean {
  return isSettledCountry(b) && a.countryCode!.trim().toUpperCase() === b.countryCode!.trim().toUpperCase();
}

function rangeOf(facts: { firstDate: string | null; lastDate: string | null }): { start: string; end: string } {
  return { start: facts.firstDate!, end: facts.lastDate ?? facts.firstDate! };
}

function sameDates(a: GroupEventFacts, b: GroupEventFacts): boolean {
  const rangeA = rangeOf(a);
  const rangeB = rangeOf(b);
  return rangeA.start === rangeB.start && rangeA.end === rangeB.end;
}

function samePlace(a: GroupEventFacts, b: GroupEventFacts): boolean {
  return venueTextsSamePlace(a.placeText, b.placeText);
}

/** True when neither event has a place token: nothing tells the two places apart, so "the place differs" cannot be claimed. */
function bothPlacesMissing(a: GroupEventFacts, b: GroupEventFacts): boolean {
  return venuePlaceTokens(a.placeText).size === 0 && venuePlaceTokens(b.placeText).size === 0;
}

function sameAccount(a: GroupEventFacts, b: GroupEventFacts): boolean {
  return a.accountId !== null && a.accountId === b.accountId;
}

/** A candidate that may BECOME a member: created at or after the detector's instant and not removed by a moderator. */
function memberEligible(candidate: GroupCandidate, instant: Date | null): boolean {
  return candidate.group === null && candidate.detectionState !== 'DETACHED' && createdAfterSwitch(candidate.createdAt, instant);
}

function planActivity(event: GroupEventFacts, linkable: GroupCandidate[]): GroupPlan {
  const mains = linkable
    .filter(
      (c) =>
        sameAccount(event, c) &&
        (c.activityType === null || c.activityType === ACTIVITY_TYPE_NONE) &&
        seriesKeysLink(event.seriesKey, c.seriesKey) !== 'none' &&
        activityWindowContains({ mainFirstDate: c.firstDate!, mainLastDate: rangeOf(c).end, date: event.firstDate! }),
    )
    .map((c) => ({ c, distance: Math.abs(dayNumber(c.firstDate!) - dayNumber(event.firstDate!)) }))
    .sort((x, y) => x.distance - y.distance || x.c.id.localeCompare(y.c.id));
  if (mains.length === 0) return none('no-main-event');
  const main = mains[0].c;
  if (main.activityGroupId !== null) return { action: 'attach', groupId: main.activityGroupId, source: 'ACTIVITY_TYPE' };
  return {
    action: 'create',
    kind: 'ACTIVITY',
    source: 'ACTIVITY_TYPE',
    confidence: 1,
    name: groupName(main),
    anchorEventId: main.id,
    memberEventIds: [event.id],
  };
}

function planProgramme(event: GroupEventFacts, umbrella: string, linkable: GroupCandidate[], instant: Date | null): GroupPlan {
  const key = umbrellaKey(umbrella);
  const peers = linkable.filter((c) => {
    const theirs = parseUmbrellaTitle(c.eventName);
    return (
      sameAccount(event, c) &&
      theirs !== null &&
      umbrellaKey(theirs) === key &&
      dateRangeGapDays(rangeOf(event), rangeOf(c)) === 0 &&
      samePlace(event, c)
    );
  });
  const inProgramme = peers.find((c) => c.group?.kind === 'PROGRAMME');
  if (inProgramme) return { action: 'attach', groupId: inProgramme.group!.id, source: 'PROGRAMME_TITLE' };
  const free = peers.filter((c) => memberEligible(c, instant));
  if (free.length === 0) return none('no-link');
  return {
    action: 'create',
    kind: 'PROGRAMME',
    source: 'PROGRAMME_TITLE',
    confidence: 1,
    name: cutText(umbrella, EVENT_GROUP_NAME_MAX_LENGTH).trim(),
    anchorEventId: null,
    memberEventIds: [event.id, ...free.map((c) => c.id)],
  };
}

interface SeriesLink {
  candidate: GroupCandidate;
  gap: number;
  source: EventGroupSource;
  confidence: number;
}

function planSeries(event: GroupEventFacts, links: SeriesLink[], maxGap: number, instant: Date | null): GroupPlan {
  const within = links.filter((l) => l.gap <= maxGap).sort((x, y) => x.gap - y.gap || x.candidate.id.localeCompare(y.candidate.id));
  if (within.length === 0) return none('no-link');
  const best = within[0];
  if (best.candidate.group !== null) {
    return best.candidate.group.kind === 'SERIES'
      ? { action: 'attach', groupId: best.candidate.group.id, source: best.source }
      : none('linked-group-other-kind');
  }
  const free = within.filter((l) => memberEligible(l.candidate, instant));
  if (free.length === 0) return none('older-events-wait-for-backfill');
  const source = free.every((l) => l.source === free[0].source) ? free[0].source : 'SERIES_CONTAINMENT';
  return {
    action: 'create',
    kind: 'SERIES',
    source,
    confidence: Math.min(...free.map((l) => l.confidence)),
    name: groupName(free[0].candidate),
    anchorEventId: null,
    memberEventIds: [event.id, ...free.map((l) => l.candidate.id)],
  };
}

/**
 * The gap in days between the event and what a candidate stands for. A member of a group stands for its series, and the roll is measured
 * from the series' LATEST date (AC 6: the window end), in both directions: an event far before the end of a long window is not within
 * the gap and opens a series of its own. A candidate with no group (or a group with no window end) stands for its own dates.
 */
function linkGap(event: GroupEventFacts, candidate: GroupCandidate): number {
  const latest = candidate.group?.windowEndDate;
  if (latest) return Math.abs(dayNumber(event.firstDate!) - dayNumber(latest));
  return dateRangeGapDays(rangeOf(event), rangeOf(candidate));
}

function planSeriesSameAccount(event: GroupEventFacts, linkable: GroupCandidate[], instant: Date | null): GroupPlan {
  const links: SeriesLink[] = [];
  for (const candidate of linkable) {
    const relation: SeriesKeyLink = sameAccount(event, candidate) ? seriesKeysLink(event.seriesKey, candidate.seriesKey) : 'none';
    // Same title, date and place is a possible duplicate, not a series. With no place on both sides nothing tells the places apart, so
    // the same date is enough to call it a possible duplicate.
    if (relation === 'none' || (sameDates(event, candidate) && (samePlace(event, candidate) || bothPlacesMissing(event, candidate)))) continue;
    links.push({
      candidate,
      gap: linkGap(event, candidate),
      source: relation === 'equal' ? 'SERIES_EXACT' : 'SERIES_CONTAINMENT',
      confidence: relation === 'equal' ? 1 : EVENT_GROUP_CONTAINMENT_CONFIDENCE,
    });
  }
  return planSeries(event, links, seriesRollGapDays(true), instant);
}

function planSeriesCrossAccount(event: GroupEventFacts, linkable: GroupCandidate[], instant: Date | null): GroupPlan {
  const links: SeriesLink[] = [];
  for (const candidate of linkable) {
    const score = candidate.similarity;
    const needed = organizersMatch(event.organizerName, candidate.organizerName)
      ? EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY_SAME_ORGANIZER
      : EVENT_GROUP_CROSS_ACCOUNT_SIMILARITY;
    if (sameAccount(event, candidate) || score === null || score < needed || samePlace(event, candidate)) continue;
    // Same cause as the same-account guard: with no place on both sides the places cannot be said to differ, so equal dates are not a link.
    if (sameDates(event, candidate) && bothPlacesMissing(event, candidate)) continue;
    links.push({ candidate, gap: linkGap(event, candidate), source: 'SERIES_CROSS_ACCOUNT', confidence: score });
  }
  return planSeries(event, links, seriesRollGapDays(false), instant);
}

/**
 * The whole decision for one event (AD-63 Rules 2 to 4, in the fixed order of the story: ACTIVITY, PROGRAMME by title, SERIES within
 * one account, SERIES across accounts; the first that applies wins and a detector never moves an event later). The caller fetches the
 * candidates with bounded SQL; this function never reaches the database.
 *
 * - A stub, an event with no `day` row and an event whose country is not settled are never grouped (Rule 4). A candidate that is a stub,
 *   has no `day` row or has another or an unsettled country is never linked.
 * - A detector that is off, or whose instant is after the event's `created_at`, does not run (owner 2026-12-29: only new events become
 *   members). The anchor of an ACTIVITY group may be older.
 * - An event with an activity type other than `NONE` goes to the ACTIVITY group of its main event only (Q1), or is left alone.
 * - The daily cap and the lock are the writer's; a `create` here is a request.
 */
export function planGroupAssignment(
  event: GroupEventFacts,
  candidates: readonly GroupCandidate[],
  instants: EventGroupDetectorInstants,
): GroupPlan {
  if (event.detailLevel === 'stub') return none('stub');
  if (event.firstDate === null) return none('no-day-schedule');
  if (!isSettledCountry(event)) return none('unsettled-country');

  const linkable = candidates.filter((c) => c.id !== event.id && c.detailLevel !== 'stub' && c.firstDate !== null && sameCountry(event, c));
  // PROGRAMME and SERIES never recruit an ungrouped event that has an activity type of its own (a race pack pickup belongs to its main
  // event's ACTIVITY group, AC 6): it would then be kept out of that group. A candidate already in a group stays, so that "the best link
  // is a member of another group" still stops the event.
  const linkableForSeries = linkable.filter((c) => c.group !== null || c.activityType === null || c.activityType === ACTIVITY_TYPE_NONE);

  if (event.activityType !== null && event.activityType !== ACTIVITY_TYPE_NONE) {
    return createdAfterSwitch(event.createdAt, instants.activity) ? planActivity(event, linkable) : none('detector-off');
  }

  let last: GroupPlan = none('detector-off');

  if (createdAfterSwitch(event.createdAt, instants.programmeTitle)) {
    const umbrella = parseUmbrellaTitle(event.eventName);
    if (umbrella !== null) {
      last = planProgramme(event, umbrella, linkableForSeries, instants.programmeTitle);
      if (last.action !== 'none') return last;
    }
  }

  if (createdAfterSwitch(event.createdAt, instants.seriesSameAccount)) {
    last = planSeriesSameAccount(event, linkableForSeries, instants.seriesSameAccount);
    // The best link is a member of a PROGRAMME or ACTIVITY group: one group per event, so the event is not grouped at all.
    if (last.action !== 'none' || last.reason === 'linked-group-other-kind') return last;
  }

  if (createdAfterSwitch(event.createdAt, instants.seriesCrossAccount)) {
    const cross = planSeriesCrossAccount(event, linkableForSeries, instants.seriesCrossAccount);
    // Keep the more telling reason when an earlier detector ran and found nothing.
    last = cross.action === 'none' && last.action === 'none' && last.reason !== 'detector-off' ? last : cross;
  }

  return last;
}
