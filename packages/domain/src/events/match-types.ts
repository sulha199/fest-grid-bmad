/** The types of event matching (and the one list a type is derived from). The rules that produce these values live in the decision modules. */
import type { DatePrecision, ParticipationModeValue } from '@festgrid/shared-types';

export type MatchTier = 'high' | 'mid' | 'low';

export interface MatchLinkLike {
  url?: string | null;
}

export interface MatchVenueLike {
  location?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface MatchScheduleLike {
  eventStartDate?: string | null;
  /** Story 11.33: absent means `day`. A `month` row stands for a whole month, not for its first day. */
  datePrecision?: DatePrecision;
}

export interface StubRepeatSchedule extends MatchVenueLike {
  eventStartDate?: string | null;
  /** Story 11.33: absent means `day`; the stub repeat needs equal precision as well as equal start date. */
  datePrecision?: DatePrecision;
  eventStartTime?: string | null;
}

export type StubRepeatReason =
  | 'match'
  | 'not-stub'
  | 'name-differs'
  | 'name-too-short'
  | 'no-same-date'
  | 'times-differ'
  | 'venue-differs'
  | 'venue-unknown-one-side'
  | 'venue-unknown-both';

export interface StubRepeatInput {
  newIsStub: boolean;
  candidateIsStub: boolean;
  newEventName: string;
  candidateEventName: string;
  newSchedules: StubRepeatSchedule[];
  candidateSchedules: StubRepeatSchedule[];
}

export interface MatchDecisionInput {
  organizerMatch: boolean;
  sharedLink: boolean;
  /** 0..1, trigram similarity of the two event names. */
  nameSimilarity: number;
  /** See `minScheduleDayDifference` -- `Infinity` is a valid "no date pair" input. */
  minDayDiff: number;
  newEventName: string;
  candidateEventName: string;
  newVenues: Array<MatchVenueLike & MatchScheduleLike>;
  candidateVenues: Array<MatchVenueLike & MatchScheduleLike>;
  /** The candidate date window (`DATE_WINDOW_DAYS`); outside it a candidate is never promoted. */
  windowDays: number;
  /** Stub-repeat inputs (AD-30 Rule 7, 2026-10-25). Omitted means "not a stub": the rule is off. */
  newIsStub?: boolean;
  candidateIsStub?: boolean;
}

/** Which rule lifted a pair to `high`; `null` when none did (the score decided). */
export type PromotionRule = 'mid-to-high' | 'stub-repeat' | null;

export interface MatchDecision {
  score: number;
  /** The tier the unchanged weights and thresholds give, before promotion and the window cap. */
  scoredTier: MatchTier;
  /** The tier ingestion acts on. */
  tier: MatchTier;
  /** True when `tier` is `high` only because a promotion rule lifted a `low` or `mid`. */
  promotedByRule: boolean;
  /** Which rule did it; `null` when `promotedByRule` is false. */
  promotionRule: PromotionRule;
  /** True when the pair is a stub repeat, whether or not the score alone already reached `high`. The
   * link is then additive (never overwrites or deletes). */
  stubRepeat: boolean;
  venueMatch: boolean;
  venueConflict: boolean;
}

/**
 * Story 11.30 (AD-30 Rule 7, planned rule B, owner decision D1 of 2026-12-23): the core event name as a dedup name clue.
 * One pure helper: it returns today's `decideMatchTier` decision unchanged and the decision with the clue. The caller (the
 * switch `DEDUP_CORE_NAME_CLUE`) picks which one it acts on. The clue lifts a pair at most to `mid`, never to `high`.
 * Matching inputs only: nothing here is displayed (AD-60 Rule 5).
 */

/** The first gate a pair fails before the clue may lift it, in the order they are checked. */
export type CoreNameGate = 'short-core' | 'contradiction' | 'activity-mismatch' | 'no-anchor' | 'outside-window';

export interface CoreNameMatchInput extends MatchDecisionInput {
  /** The stored core names; null, undefined or blank falls back to the raw name (`newEventName`, `candidateEventName`). */
  newCoreName: string | null | undefined;
  candidateCoreName: string | null | undefined;
  newActivityType: string | null | undefined;
  candidateActivityType: string | null | undefined;
  /**
   * The trigram similarity of the two core inputs. `null` means the clue is not evaluated: `withClue` equals `today`.
   * (`nameSimilarity` of the base input stays the raw similarity.)
   */
  coreNameSimilarity: number | null;
}

export interface CoreNameClueDecision {
  tier: MatchTier;
  score: number;
}

export interface CoreNameMatchDecision {
  /** Exactly what `decideMatchTier` returns for the input. */
  today: MatchDecision;
  /** The final tier after the D1 cap. The score is the clue's only when the final tier is above today's; otherwise it is today's score. */
  withClue: CoreNameClueDecision;
  /** The first failing gate, `null` when every gate holds (or the clue is not evaluated). */
  coreGate: CoreNameGate | null;
  /** True when `withClue.tier` is above `today.tier`. */
  coreLift: boolean;
}

/**
 * Story 11.35 (AD-30 Rule 7, planned rule M, change proposal CC-261223-j4n section 4.1): the month-placeholder match.
 * A calendar item "May 2027" (a `month` schedule row) and the organizer's later post with the real date are one event.
 * One pure helper returns today's decision unchanged and the rule-M decision; the caller (the switch
 * `DEDUP_MONTH_PLACEHOLDER`) picks which one it acts on. Rule M lifts a pair at most to `mid`, never to `high`, and the
 * mid-to-high promotion and the stub repeat read today's inputs only (they live inside `today`).
 * Matching inputs only: nothing here is displayed (AD-60 Rule 5).
 */

/** M1: a new day event against a stored month-only event. M2: a new month-only item against a stored event with a day row. M3: two month-only events. */
export type MonthRuleCase = 'm1' | 'm2' | 'm3';

/** The first gate a pair fails before rule M may lift it, in the order they are checked; `name-weak` comes after the gates (not a gate). `shadow-error` is the backend's. */
export type MonthRuleGate =
  | 'short-core'
  | 'contradiction'
  | 'activity-mismatch'
  | 'venue-conflict'
  | 'country-conflict'
  | 'no-containment'
  | 'name-weak';

export type MonthNameStrength = 'strong' | 'similar' | 'none';

/** The parts of the stored `location_details` that rule M reads: the country, the geocoder's own city, province and admin area, and its match type. */
export interface MonthRuleLocationDetails {
  countryCode?: string | null;
  city?: string | null;
  province?: string | null;
  adminArea?: string | null;
  matchType?: string | null;
}

export interface MonthRuleSchedule extends MatchVenueLike, MatchScheduleLike {
  eventEndDate?: string | null;
  datePrecision?: DatePrecision;
  locationDetails?: MonthRuleLocationDetails | null;
  locationResolution?: string | null;
}

export interface MonthRuleSide {
  id: string;
  /** The raw event name and the stored core name (null, undefined or blank falls back to the raw name). */
  eventName: string;
  coreEventName: string | null | undefined;
  activityType: string | null | undefined;
  schedules: MonthRuleSchedule[];
  createdAt: Date | string | number;
}

export interface MonthRuleToday {
  tier: MatchTier;
  score: number;
}

export interface MonthPlaceholderInput {
  /** The decision the matcher uses today (the core-name clue in whatever mode it runs): returned unchanged. */
  today: MonthRuleToday;
  /** The new event (the one being ingested, or the newer of a stored pair). */
  newSide: MonthRuleSide;
  candidate: MonthRuleSide;
  /** The core similarity of the two name inputs; `null` means "not measured": similar-name cannot hold, strong name still can. */
  coreNameSimilarity: number | null;
}

export interface MonthPlaceholderDecision {
  today: MonthRuleToday;
  /** `null` when no month case applies: the result is `today` and nothing else. */
  case: MonthRuleCase | null;
  gate: MonthRuleGate | null;
  nameStrength: MonthNameStrength;
  placeAnchor: boolean;
  /** Lifted without a place anchor (a strong name alone). */
  nameOnly: boolean;
  /** Rule M lifts the pair to `mid` (all gates hold and the name is strong, or similar with a place anchor). */
  lift: boolean;
  /** The tier after the cap: `max(today, min(rule M, mid))`. The score of a pair stays today's. */
  final: MatchTier;
}

export interface MonthPlaceholderCandidate {
  id: string;
  createdAt: Date | string | number;
  decision: MonthPlaceholderDecision;
}

/** The closed list of condition names the shadow log carries, in evaluation order (Story 11.24 reads these names). */
export const TIER_MERGE_CONDITIONS = [
  'fewer_than_two_events',
  'no_shared_umbrella',
  'contest_word',
  'class_token',
  'main_dates',
  'place',
  'half_rule',
  'too_few_mergeable',
] as const;

/**
 * Story 11.23 (AD-62, PRD 3.7 round 4): the tier merge, decided in code after the post-extraction call. Pure and dependency-free (other
 * domain modules only). It sees ONLY the events of the new extraction (existing events are never merged, FR142) and never mutates them.
 * A wrong merge hides an event, so when in doubt it does not merge.
 */

export type TierMergeCondition = (typeof TIER_MERGE_CONDITIONS)[number];

export interface TierMergeGroupDecision {
  umbrella: string;
  /** Indexes (into the events array) of the events sharing this umbrella. */
  memberIndexes: number[];
  /** Indexes that merge, in post order; empty when the group does not merge. */
  mergedIndexes: number[];
  outcome: 'merge' | 'no_merge';
  failed: TierMergeCondition | null;
}

export interface TierMergeDecision {
  outcome: 'merge' | 'no_merge';
  failed: TierMergeCondition | null;
  eventCount: number;
  groups: TierMergeGroupDecision[];
  mergingGroups: number;
  mergedEvents: number;
  half: { counted: number; total: number };
  /** Counts by the mode the half rule saw (`none` for an event with no mode); only modes that occur. */
  modeCounts: Array<{ mode: ParticipationModeValue | 'none'; count: number }>;
}
