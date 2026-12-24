import { ACTIVITY_TYPE_NONE } from './extraction-facts.js';
import { selectRacePackNameInput } from './race-pack-match.js';
import {
  computeMatchScore,
  decideMatchTier,
  namesContradict,
  normalizeEventNameForMatch,
  type MatchDecision,
  type MatchDecisionInput,
  type MatchTier,
} from './match-scoring.js';

/**
 * Story 11.30 (AD-30 Rule 7, planned rule B, owner decision D1 of 2026-12-23): the core event name as a dedup name clue.
 * One pure helper: it returns today's `decideMatchTier` decision unchanged and the decision with the clue. The caller (the
 * switch `DEDUP_CORE_NAME_CLUE`) picks which one it acts on. The clue lifts a pair at most to `mid`, never to `high`.
 * Matching inputs only: nothing here is displayed (AD-60 Rule 5).
 */

/** The first gate a pair fails before the clue may lift it, in the order they are checked. */
export type CoreNameGate = 'short-core' | 'contradiction' | 'activity-mismatch' | 'no-anchor' | 'outside-window';

/** A core name needs this many tokens (after normalising) on both sides, or it is too generic to say anything. */
export const CORE_NAME_MIN_TOKENS = 2;

const TIER_RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };

function normalizeActivityType(type: string | null | undefined): string {
  const normalized = (type ?? '').trim().toUpperCase();
  return normalized === '' ? ACTIVITY_TYPE_NONE : normalized;
}

/**
 * Whether two stored activity types may describe one event: null, undefined, blank and `NONE` are one class (a main event),
 * and any other value must equal the other after trim and upper case (a stored model value may be in any case).
 */
export function areActivityTypesCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  return normalizeActivityType(a) === normalizeActivityType(b);
}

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

function coreTokenCount(core: string): number {
  return normalizeEventNameForMatch(core).split(' ').filter(Boolean).length;
}

function firstFailingGate(input: CoreNameMatchInput, today: MatchDecision, newCore: string, candidateCore: string): CoreNameGate | null {
  if (coreTokenCount(newCore) < CORE_NAME_MIN_TOKENS || coreTokenCount(candidateCore) < CORE_NAME_MIN_TOKENS) return 'short-core';
  if (namesContradict(input.newEventName, input.candidateEventName) || namesContradict(newCore, candidateCore)) return 'contradiction';
  if (!areActivityTypesCompatible(input.newActivityType, input.candidateActivityType)) return 'activity-mismatch';
  if (!(input.organizerMatch || input.sharedLink || today.venueMatch)) return 'no-anchor';
  if (!(input.minDayDiff <= input.windowDays)) return 'outside-window';
  return null;
}

/**
 * The tier decision with the core-name clue (the one helper every reader calls; never derive a tier a second way).
 *
 * Gates, in order, the first failing one returned as `coreGate`: `short-core`, `contradiction`, `activity-mismatch`,
 * `no-anchor` (organizer, shared link or venue), `outside-window`. When all hold, the score is recomputed with the greater
 * of the raw and the core similarity, and `final tier = max(today, min(clueTier, mid))`; the clue's score is kept only when it lifts. Promotion and the stub repeat are
 * today's (they ran on the raw names and the raw similarity inside `today`). Weights and thresholds are not changed.
 */
export function decideMatchTierWithCoreName(input: CoreNameMatchInput): CoreNameMatchDecision {
  const today = decideMatchTier(input);
  const unchanged: CoreNameClueDecision = { tier: today.tier, score: today.score };
  if (input.coreNameSimilarity === null) return { today, withClue: unchanged, coreGate: null, coreLift: false };

  const newCore = selectRacePackNameInput({ coreEventName: input.newCoreName, eventName: input.newEventName });
  const candidateCore = selectRacePackNameInput({ coreEventName: input.candidateCoreName, eventName: input.candidateEventName });
  const coreGate = firstFailingGate(input, today, newCore, candidateCore);
  if (coreGate !== null) return { today, withClue: unchanged, coreGate, coreLift: false };

  const { score, tier: clueTier } = computeMatchScore({
    organizerMatch: input.organizerMatch,
    sharedLink: input.sharedLink,
    nameSimilarity: Math.max(input.nameSimilarity, input.coreNameSimilarity),
    minDayDiff: input.minDayDiff,
    venueMatch: today.venueMatch,
  });
  const capped: MatchTier = clueTier === 'high' ? 'mid' : clueTier;
  const lifted = TIER_RANK[capped] > TIER_RANK[today.tier];
  const finalTier = lifted ? capped : today.tier;
  // The clue only lifts (AC 1, 13): a pair whose tier does not change keeps today's score, so the in-tier tie-break and the stored score are today's.
  return {
    today,
    withClue: { tier: finalTier, score: lifted ? score : today.score },
    coreGate: null,
    coreLift: lifted,
  };
}
