import { isCityOnlyPlaceText } from '../geolocation/city-matches-keywords.js';
import { areActivityTypesCompatible, CORE_NAME_MIN_TOKENS } from './core-name-match.js';
import { hasVenueConflict, hasVenueMatch, namesContradict, normalizeEventNameForMatch } from './match-scoring.js';
import { DATE_WINDOW_DAYS, isMonthOnlySchedules } from './match-signals.js';
import type {
  MatchTier,
  MatchVenueLike,
  MonthNameStrength,
  MonthPlaceholderCandidate,
  MonthPlaceholderDecision,
  MonthPlaceholderInput,
  MonthRuleCase,
  MonthRuleGate,
  MonthRuleSchedule,
} from './match-types.js';
import { selectRacePackNameInput } from './race-pack-match.js';
import { venueTextsSamePlace } from './venue-text-match.js';

/**
 * Story 11.35 (AD-30 Rule 7, planned rule M, change proposal CC-261223-j4n section 4.1): the month-placeholder match.
 * A calendar item "May 2027" (a `month` schedule row) and the organizer's later post with the real date are one event.
 * One pure helper returns today's decision unchanged and the rule-M decision; the caller (the switch
 * `DEDUP_MONTH_PLACEHOLDER`) picks which one it acts on. Rule M lifts a pair at most to `mid`, never to `high`, and the
 * mid-to-high promotion and the stub repeat read today's inputs only (they live inside `today`).
 * Matching inputs only: nothing here is displayed (AD-60 Rule 5).
 */

/** Core name similarity (pg_trgm) at or above which two names are "similar" (needs a place anchor to lift). */
export const MONTH_RULE_SIMILAR_NAME_MIN = 0.5;

/** The floor of the AI review refuses a pair whose `mid` came only from rule M until this many moderator accepts (the owner removes the clause; code does not count). */
export const MONTH_RULE_FLOOR_MIN_MODERATOR_ACCEPTS = 10;

const TIER_RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };
const NAME_RANK: Record<MonthNameStrength, number> = { strong: 2, similar: 1, none: 0 };

/** `location_resolution` values that say nothing about where the event is (no settled place). */
const UNSETTLED_RESOLUTIONS = new Set(['online', 'account_default', 'none', 'skipped']);

function monthOf(row: MonthRuleSchedule): string | null {
  return row.eventStartDate ? row.eventStartDate.slice(0, 7) : null;
}

function monthRows(rows: MonthRuleSchedule[]): MonthRuleSchedule[] {
  return rows.filter((row) => row.datePrecision === 'month');
}

function dayRows(rows: MonthRuleSchedule[]): MonthRuleSchedule[] {
  return rows.filter((row) => (row.datePrecision ?? 'day') === 'day');
}

/** The case by the shapes of the two row sets; the three are mutually exclusive. */
export function monthRuleCase(newRows: MonthRuleSchedule[], candidateRows: MonthRuleSchedule[]): MonthRuleCase | null {
  const newMonthOnly = isMonthOnlySchedules(newRows);
  const candidateMonthOnly = isMonthOnlySchedules(candidateRows);
  if (newMonthOnly && candidateMonthOnly) return 'm3';
  if (newMonthOnly && dayRows(candidateRows).length > 0) return 'm2';
  if (candidateMonthOnly && dayRows(newRows).length > 0) return 'm1';
  return null;
}

/** Whether the day date of the day-side rows lies in a month of the month-side rows (M1, M2), or two month-only sides share a month (M3). */
function hasMonthContainment(kind: MonthRuleCase, newRows: MonthRuleSchedule[], candidateRows: MonthRuleSchedule[]): boolean {
  const [monthSide, otherSide] = kind === 'm1' ? [candidateRows, newRows] : [newRows, candidateRows];
  const months = new Set(monthRows(monthSide).map(monthOf).filter((month): month is string => month !== null));
  const others = kind === 'm3' ? monthRows(otherSide) : dayRows(otherSide);
  return others.some((row) => {
    const month = monthOf(row);
    return month !== null && months.has(month);
  });
}

/**
 * The settled country of a row set (AC 15, AD-63 open Q2 not decided here): the upper-case ISO-2 `location_details.countryCode` of the
 * rows whose `location_resolution` is not `online`, `account_default`, `none`, `skipped` or null; settled when there is at least one
 * such row and every such row gives the same code. Otherwise `null`.
 */
export function settledCountry(rows: MonthRuleSchedule[]): string | null {
  const counted = rows.filter((row) => row.locationResolution != null && !UNSETTLED_RESOLUTIONS.has(row.locationResolution));
  if (counted.length === 0) return null;
  const codes = new Set(counted.map((row) => (row.locationDetails?.countryCode ?? '').trim().toUpperCase()));
  const [code] = [...codes];
  return codes.size === 1 && code !== '' ? code : null;
}

function tokensOf(input: string): string[] {
  return normalizeEventNameForMatch(input).split(' ').filter(Boolean);
}

function containsWholeTokens(longer: string[], shorter: string[]): boolean {
  for (let start = 0; start + shorter.length <= longer.length; start++) {
    if (shorter.every((token, offset) => longer[start + offset] === token)) return true;
  }
  return false;
}

/** Strong name: equal normalised inputs with at least 2 tokens, or one contains the other as whole tokens with the shorter at least 2 tokens. */
function isStrongName(a: string[], b: string[]): boolean {
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (shorter.length < CORE_NAME_MIN_TOKENS) return false;
  return containsWholeTokens(longer, shorter);
}

/** Geoapify `match_type` values that name a city, district, state or country: the pin is a centroid, not a place (the values of `select-best-candidate.ts`). */
const AREA_LEVEL_MATCH_TYPES = new Set(['match_by_city_or_district', 'match_by_country_or_state']);

/**
 * A row as the place anchor sees it: a text that is only a city, and a pin that is only an area centroid, say nothing about WHERE in the city,
 * so each is removed (`hasVenueMatch` itself is unchanged for its other callers). Detected: a text that is a listed city or the row's own
 * geocoded city, province or admin area; a pin whose stored match type is a city, district, state or country level. Not detected: a city that
 * is on no list and that the geocoder did not name, and a centroid pin from before the match type was stored.
 */
function anchorView(row: MonthRuleSchedule): MatchVenueLike {
  const details = row.locationDetails;
  const cityText = isCityOnlyPlaceText(row.location, [details?.city, details?.province, details?.adminArea]);
  const areaPin = details?.matchType != null && AREA_LEVEL_MATCH_TYPES.has(details.matchType);
  return {
    location: cityText ? null : row.location,
    latitude: areaPin ? null : row.latitude,
    longitude: areaPin ? null : row.longitude,
  };
}

function hasPlaceAnchor(newRows: MonthRuleSchedule[], candidateRows: MonthRuleSchedule[]): boolean {
  const newViews = newRows.map(anchorView);
  const candidateViews = candidateRows.map(anchorView);
  if (hasVenueMatch(newViews, candidateViews)) return true;
  return newViews.some((a) => candidateViews.some((b) => venueTextsSamePlace(a.location, b.location)));
}

function firstFailingGate(
  kind: MonthRuleCase,
  input: MonthPlaceholderInput,
  newInput: string,
  candidateInput: string,
  newTokens: string[],
  candidateTokens: string[]
): MonthRuleGate | null {
  const { newSide, candidate } = input;
  if (newTokens.length < CORE_NAME_MIN_TOKENS || candidateTokens.length < CORE_NAME_MIN_TOKENS) return 'short-core';
  if (namesContradict(newSide.eventName, candidate.eventName) || namesContradict(newInput, candidateInput)) return 'contradiction';
  if (!areActivityTypesCompatible(newSide.activityType, candidate.activityType)) return 'activity-mismatch';
  if (hasVenueConflict(newSide.schedules, candidate.schedules, DATE_WINDOW_DAYS)) return 'venue-conflict';
  const newCountry = settledCountry(newSide.schedules);
  const candidateCountry = settledCountry(candidate.schedules);
  if (newCountry !== null && candidateCountry !== null && newCountry !== candidateCountry) return 'country-conflict';
  if (!hasMonthContainment(kind, newSide.schedules, candidate.schedules)) return 'no-containment';
  return null;
}

function maxTier(a: MatchTier, b: MatchTier): MatchTier {
  return TIER_RANK[a] >= TIER_RANK[b] ? a : b;
}

/**
 * The month-placeholder decision (the one helper every reader calls; never derive rule M a second way).
 *
 * Case (M1, M2, M3) from the two row sets, `null` when none holds. Gates, the first failing one returned as `gate`: `short-core`,
 * `contradiction`, `activity-mismatch` (rule B gate c), `venue-conflict`, `country-conflict`, `no-containment`. When all hold, the
 * name must be strong, or similar (core similarity at least 0.5) with a place anchor (`hasVenueMatch` or `venueTextsSamePlace`; a
 * city alone is not an anchor: see `anchorView` for what is and is not detected), else `gate: 'name-weak'`. `final = max(today, min(rule M, mid))`: never `high`, never below today.
 */
export function decideMonthPlaceholderMatch(input: MonthPlaceholderInput): MonthPlaceholderDecision {
  const { today, newSide, candidate } = input;
  const kind = monthRuleCase(newSide.schedules, candidate.schedules);
  if (kind === null) {
    return { today, case: null, gate: null, nameStrength: 'none', placeAnchor: false, nameOnly: false, lift: false, final: today.tier };
  }

  const newInput = selectRacePackNameInput({ coreEventName: newSide.coreEventName, eventName: newSide.eventName });
  const candidateInput = selectRacePackNameInput({ coreEventName: candidate.coreEventName, eventName: candidate.eventName });
  const newTokens = tokensOf(newInput);
  const candidateTokens = tokensOf(candidateInput);

  let nameStrength: MonthNameStrength = 'none';
  if (isStrongName(newTokens, candidateTokens)) nameStrength = 'strong';
  else if (input.coreNameSimilarity !== null && input.coreNameSimilarity >= MONTH_RULE_SIMILAR_NAME_MIN) nameStrength = 'similar';
  const placeAnchor = hasPlaceAnchor(newSide.schedules, candidate.schedules);

  const failing = firstFailingGate(kind, input, newInput, candidateInput, newTokens, candidateTokens);
  if (failing !== null) {
    return { today, case: kind, gate: failing, nameStrength, placeAnchor, nameOnly: false, lift: false, final: today.tier };
  }
  const lift = nameStrength === 'strong' || (nameStrength === 'similar' && placeAnchor);
  return {
    today,
    case: kind,
    gate: lift ? null : 'name-weak',
    nameStrength,
    placeAnchor,
    nameOnly: lift && !placeAnchor,
    lift,
    final: maxTier(today.tier, lift ? 'mid' : 'low'),
  };
}

function timeOf(value: Date | string | number): number {
  return new Date(value).getTime();
}

function compareCandidates(a: MonthPlaceholderCandidate, b: MonthPlaceholderCandidate): number {
  const byTier = TIER_RANK[b.decision.final] - TIER_RANK[a.decision.final];
  if (byTier !== 0) return byTier;
  const byName = NAME_RANK[b.decision.nameStrength] - NAME_RANK[a.decision.nameStrength];
  if (byName !== 0) return byName;
  const byAnchor = Number(b.decision.placeAnchor) - Number(a.decision.placeAnchor);
  if (byAnchor !== 0) return byAnchor;
  const byAge = timeOf(a.createdAt) - timeOf(b.createdAt);
  if (byAge !== 0) return byAge;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The candidate choice of section 4.1: by tier, then strong over similar name, then the place anchor, then the oldest `created_at`, then `id`. `null` for an empty list. */
export function pickMonthPlaceholderCandidate<T extends MonthPlaceholderCandidate>(candidates: readonly T[]): T | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort(compareCandidates)[0];
}
