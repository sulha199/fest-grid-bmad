import type { ParticipationModeValue } from '@festgrid/shared-types';
import { computeDisplayFlags } from './compute-display-flags.js';
import { cutText } from './cut-text.js';
import { EVENT_TIER_LABEL_MAX_LENGTH, captionStatesAmount, computeFromPrice, parseTierAmount, type EventTier } from './event-tiers.js';
import { guardScheduleStages, normalizeParticipationMode, normalizeRegistrationAudience } from './extraction-facts.js';
import { normalizeLocationText } from './normalize-location-keywords.js';
import type { GeminiEventPayload } from './types.js';

/**
 * Story 11.23 (AD-62, PRD 3.7 round 4): the tier merge, decided in code after the post-extraction call. Pure and dependency-free (other
 * domain modules only). It sees ONLY the events of the new extraction (existing events are never merged, FR142) and never mutates them.
 * A wrong merge hides an event, so when in doubt it does not merge.
 */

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
export type TierMergeCondition = (typeof TIER_MERGE_CONDITIONS)[number];

/** AD-62 rule 2: an event whose name holds one of these as a whole word never joins a merge. `race` is not one of them. */
export const TIER_MERGE_CONTEST_WORDS = [
  'lomba',
  'kompetisi',
  'competition',
  'contest',
  'tournament',
  'turnamen',
  'championship',
  'kejuaraan',
  'cup',
  'league',
] as const;

// A whole token: not glued to a letter or a digit on either side. Every pattern below is linear (no nested quantifier over whitespace).
const START = '(?<![\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';
const NUMBER = '\\d+(?:[.,]\\d+)?';

/** The closed-class tokens of the variant part (gate item 5, approved as written). The only place to edit the list. */
export const TIER_MERGE_CLASS_TOKENS: ReadonlyArray<{ readonly name: string; readonly pattern: string }> = [
  { name: 'distance', pattern: `${NUMBER}\\s*(?:km|kilometer|miles?|mi|k)` },
  { name: 'laps', pattern: '\\d+\\s*(?:laps?|putaran)' },
  { name: 'marathon', pattern: 'marathon' },
  { name: 'package', pattern: '(?:gold|silver|bronze|platinum|premium|vip|regular|basic|standard|early\\s+bird|presale)' },
  { name: 'package_paket', pattern: 'paket\\s+[\\p{L}\\p{N}]+' },
  { name: 'booth', pattern: `${NUMBER}\\s*x\\s*${NUMBER}(?:\\s*m)?` },
  { name: 'gender', pattern: '(?:putra|putri|men|women|male|female|pria|wanita|boys|girls|laki-laki|perempuan)' },
  { name: 'age', pattern: '(?:u-?\\d{1,2}|junior|senior|kids)' },
  { name: 'age_range', pattern: '\\d{1,2}\\s*-\\s*\\d{1,2}\\s*(?:th|tahun|yo|years)' },
];

const CLASS_TOKEN_RES = TIER_MERGE_CLASS_TOKENS.map(({ pattern }) => new RegExp(`${START}${pattern}${END}`, 'iu'));
const CONTEST_WORD_RE = new RegExp(`${START}(?:${TIER_MERGE_CONTEST_WORDS.join('|')})${END}`, 'iu');

/** True when the text holds one of the closed-class tokens as a whole token, ignoring case. */
export function hasClosedClassToken(variantPart: string): boolean {
  return CLASS_TOKEN_RES.some((re) => re.test(variantPart));
}

/** True when the name holds a contest word as a whole word (letter and digit boundaries), ignoring case. */
export function hasContestWord(name: string): boolean {
  return CONTEST_WORD_RE.test(name);
}

export interface UmbrellaSplit {
  /** The umbrella as written (trimmed). */
  umbrella: string;
  /** The rest of the name after the separator, trimmed. */
  variantPart: string;
}

/** The text before the FIRST ` - ` or `:` (whichever comes first) and the rest. `null` when there is no separator or the umbrella is empty. */
export function splitUmbrella(name: string): UmbrellaSplit | null {
  const dash = name.indexOf(' - ');
  const colon = name.indexOf(':');
  const cuts = [
    dash === -1 ? null : { at: dash, length: 3 },
    colon === -1 ? null : { at: colon, length: 1 },
  ].filter((cut): cut is { at: number; length: number } => cut !== null);
  if (cuts.length === 0) return null;
  const first = cuts.reduce((a, b) => (b.at < a.at ? b : a));
  const umbrella = name.slice(0, first.at).trim();
  if (normalizeLocationText(umbrella) === '') return null;
  return { umbrella, variantPart: name.slice(first.at + first.length).trim() };
}

/** What a caller may add to the decision: per-event geocoded place keys (index = event index) and the caption (for tier price confidence). */
export interface TierMergeContext {
  geocodedPlaceKeys?: ReadonlyArray<string | null | undefined>;
  caption?: string | null;
}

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

type Mode = ParticipationModeValue | null;

function isVendorish(event: GeminiEventPayload): boolean {
  const audience = normalizeRegistrationAudience(event.registrationAudience);
  return audience === 'VENDOR' || audience === 'SPONSOR';
}

/** The mode the half rule sees: a vendor or sponsor package counts as `spend`; `MIXED` converts nothing. */
function effectiveMode(event: GeminiEventPayload): Mode {
  return isVendorish(event) ? 'spend' : normalizeParticipationMode(event.participationMode);
}

function nameOf(event: GeminiEventPayload): string {
  return typeof event.eventName === 'string' ? event.eventName : '';
}

interface MainRow {
  startDate: string;
  endDate: string;
  location: string | undefined;
}

/** The main schedule through the AD-58 rule (`computeDisplayFlags` over the guarded stages); `null` when there is none or it has no start date. */
function mainRowOf(event: GeminiEventPayload): MainRow | null {
  const schedules = Array.isArray(event.schedules) ? event.schedules : [];
  const plain = schedules.map((s) => ({
    title: s.title ?? null,
    startDate: s.eventStartDate ?? '',
    endDate: s.eventEndDate ?? null,
    // Story 11.34: the precision the extraction carried, so rule 0 prefers a dated row over a month row of the same month.
    datePrecision: s.datePrecision ?? undefined,
  }));
  const guarded = guardScheduleStages(plain.map((row, i) => ({ ...row, stage: schedules[i].stage })));
  const flags = computeDisplayFlags({
    rows: plain.map((row, i) => ({ ...row, id: String(i), stage: guarded[i].stage })),
    types: Array.isArray(event.types) ? event.types : [],
    activityType: event.activityType,
    registrationAudience: normalizeRegistrationAudience(event.registrationAudience),
  });
  const index = flags.findIndex((flag) => flag.isMainSchedule);
  if (index === -1 || !schedules[index].eventStartDate) return null;
  const main = schedules[index];
  return { startDate: main.eventStartDate, endDate: main.eventEndDate || main.eventStartDate, location: main.location || event.location };
}

function datesKey(row: MainRow | null): string | null {
  return row ? `${row.startDate}|${row.endDate}` : null;
}

/** The merge decision for the events of ONE post (pure; the input is not mutated). */
export function decideTierMerge(events: readonly GeminiEventPayload[], context: TierMergeContext = {}): TierMergeDecision {
  const total = events.length;
  const modes = events.map(effectiveMode);
  const counted = modes.filter((mode) => mode === 'move' || mode === 'spend').length;
  const modeCounts: TierMergeDecision['modeCounts'] = [];
  for (const mode of ['compete', 'move', 'enjoy', 'learn', 'spend', 'other', 'none'] as const) {
    const count = modes.filter((m) => (m ?? 'none') === mode).length;
    if (count > 0) modeCounts.push({ mode, count });
  }
  const base = { eventCount: total, half: { counted, total }, modeCounts };
  const none = (failed: TierMergeCondition, groups: TierMergeGroupDecision[] = []): TierMergeDecision => ({
    ...base,
    outcome: 'no_merge',
    failed,
    groups,
    mergingGroups: 0,
    mergedEvents: 0,
  });
  if (total < 2) return none('fewer_than_two_events');

  // Groups: the events with one umbrella (compared normalised), in order of first appearance; a lone umbrella is not a group.
  const splits = events.map((event) => splitUmbrella(nameOf(event)));
  const byKey = new Map<string, number[]>();
  splits.forEach((split, i) => {
    if (!split) return;
    const key = normalizeLocationText(split.umbrella);
    byKey.set(key, [...(byKey.get(key) ?? []), i]);
  });
  const groupMembers = [...byKey.values()].filter((members) => members.length >= 2);
  if (groupMembers.length === 0) return none('no_shared_umbrella');

  const rows = events.map(mainRowOf);
  const keys = context.geocodedPlaceKeys ?? [];
  const useKeys = keys.some((key) => typeof key === 'string' && key.trim() !== '');
  const placeOf = (i: number): string => (useKeys ? (keys[i] ?? '').trim() : normalizeLocationText(rows[i]?.location));
  const tokenOf = (i: number): boolean => hasClosedClassToken((splits[i] as UmbrellaSplit).variantPart);
  const halfPasses = 2 * counted >= total;

  const decideGroup = (members: number[]): TierMergeGroupDecision => {
    const umbrella = (splits[members[0]] as UmbrellaSplit).umbrella;
    const result = (failed: TierMergeCondition | null, mergedIndexes: number[] = []): TierMergeGroupDecision => ({
      umbrella,
      memberIndexes: members,
      mergedIndexes,
      outcome: failed === null ? 'merge' : 'no_merge',
      failed,
    });
    const contestFree = members.filter((i) => !hasContestWord(nameOf(events[i])));
    if (contestFree.length < members.length && contestFree.length < 2) return result('contest_word');
    const core = contestFree.filter((i) => {
      const mode = modes[i];
      return mode === 'move' || mode === 'spend';
    });
    if (core.some((i) => !tokenOf(i))) return result('class_token');
    const firstDates = datesKey(rows[core[0]] ?? null);
    if (core.some((i) => datesKey(rows[i]) === null || datesKey(rows[i]) !== firstDates)) return result('main_dates');
    const firstPlace = core.length > 0 ? placeOf(core[0]) : '';
    if (core.some((i) => placeOf(i) === '' || placeOf(i) !== firstPlace)) return result('place');
    if (!halfPasses) return result('half_rule');
    if (core.length === 0) return result('too_few_mergeable');
    const joiners = contestFree.filter(
      (i) => modes[i] === 'compete' && tokenOf(i) && datesKey(rows[i]) === firstDates && placeOf(i) === firstPlace,
    );
    const merged = [...core, ...joiners].sort((a, b) => a - b);
    return merged.length >= 2 ? result(null, merged) : result('too_few_mergeable');
  };

  const groups = groupMembers.map(decideGroup);
  const merging = groups.filter((group) => group.outcome === 'merge');
  if (merging.length === 0) return none((groups[0].failed as TierMergeCondition), groups);
  return {
    ...base,
    outcome: 'merge',
    failed: null,
    groups,
    mergingGroups: merging.length,
    mergedEvents: merging.reduce((sum, group) => sum + group.mergedIndexes.length, 0),
  };
}

function ownPrice(event: GeminiEventPayload): { price: number; lowConfidence: boolean } | null {
  const own = Array.isArray(event.eventTiers) ? event.eventTiers : [];
  const lowest = computeFromPrice(own);
  if (lowest !== null) {
    const option = own.find((tier) => tier.audience === 'PUBLIC' && tier.price === lowest) as EventTier;
    return { price: lowest, lowConfidence: option.lowConfidence };
  }
  let found: number | null = null;
  for (const schedule of Array.isArray(event.schedules) ? event.schedules : []) {
    const amount = parseTierAmount(schedule.ticketPrice);
    if (amount !== null && amount > 0 && (found === null || amount < found)) found = amount;
  }
  return found === null ? null : { price: found, lowConfidence: false };
}

function tierOf(event: GeminiEventPayload, variantPart: string, caption: string | null | undefined): EventTier {
  const tier: EventTier = {
    label: cutText(variantPart, EVENT_TIER_LABEL_MAX_LENGTH),
    kind: 'VARIANT',
    audience: isVendorish(event) ? (normalizeRegistrationAudience(event.registrationAudience) as 'VENDOR' | 'SPONSOR') : 'PUBLIC',
    lowConfidence: false,
  };
  const own = ownPrice(event);
  if (own) {
    tier.price = own.price;
    // The own option's flag when the price came from an option; a price read from `ticketPrice` is checked against the caption.
    const fromOption = computeFromPrice(Array.isArray(event.eventTiers) ? event.eventTiers : []) !== null;
    tier.lowConfidence = fromOption ? own.lowConfidence : !captionStatesAmount(caption, own.price);
  }
  return tier;
}

function majorityMode(members: readonly GeminiEventPayload[]): ParticipationModeValue | null {
  const counts = new Map<ParticipationModeValue, number>();
  for (const member of members) {
    const mode = normalizeParticipationMode(member.participationMode);
    if (mode !== null) counts.set(mode, (counts.get(mode) ?? 0) + 1);
  }
  if (counts.size === 0) return null;
  const best = Math.max(...counts.values());
  const leaders = [...counts.entries()].filter(([, count]) => count === best).map(([mode]) => mode);
  return leaders.length === 1 ? leaders[0] : 'move';
}

/**
 * The events after the merge: each merging group becomes one event in the place of its first member (its other members leave), with every
 * schedule row of every member in member order and one `VARIANT` tier per member. Returns a NEW array; the input is never mutated. A
 * decision that does not merge returns a copy of the input.
 */
export function applyTierMerge(
  events: readonly GeminiEventPayload[],
  decision: TierMergeDecision,
  context: TierMergeContext = {},
): GeminiEventPayload[] {
  const replacements = new Map<number, GeminiEventPayload>();
  const removed = new Set<number>();
  for (const group of decision.groups) {
    if (group.outcome !== 'merge') continue;
    const members = group.mergedIndexes.map((i) => events[i]);
    const base = members.find((member) => !isVendorish(member)) ?? members[0];
    const merged: GeminiEventPayload = {
      ...base,
      eventName: group.umbrella,
      schedules: members.flatMap((member) => (Array.isArray(member.schedules) ? member.schedules : [])),
      eventTiers: group.mergedIndexes.map((i) => tierOf(events[i], (splitUmbrella(nameOf(events[i])) as UmbrellaSplit).variantPart, context.caption)),
    };
    const mode = majorityMode(members);
    if (mode === null) delete merged.participationMode;
    else merged.participationMode = mode;
    replacements.set(group.mergedIndexes[0], merged);
    group.mergedIndexes.slice(1).forEach((i) => removed.add(i));
  }
  const result: GeminiEventPayload[] = [];
  events.forEach((event, i) => {
    if (removed.has(i)) return;
    result.push(replacements.get(i) ?? event);
  });
  return result;
}
