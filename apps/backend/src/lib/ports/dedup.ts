/*
 * The dedup port: the only path by which the production pipeline asks whether two events are the same one, and whether the events of one post
 * are tiers of one event.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The in-process implementation is the pure functions of `@festgrid/domain`; the rules themselves live there. The database queries that find
 * the candidates stay with the callers. The pair decisions are asked inside the ingestion transaction, so they take arrays: one call per
 * loop, not one per candidate. Each answer is at the index of its input, and an implementation throws rather than answer only some. Guarded by ports-single-import.ratchet.test.ts.
 */
import {
  applyTierMerge,
  decideTierMerge,
  type EventTier,
  type GeminiEventPayload,
  type TierMergeDecision,
} from '@festgrid/domain';
import {
  decideMatchTierWithCoreName,
  decideMonthPlaceholderMatch,
  evaluateStubRepeat,
  pickMonthPlaceholderCandidate,
  type CoreNameMatchDecision,
  type CoreNameMatchInput,
  type MonthPlaceholderCandidate,
  type MonthPlaceholderDecision,
  type MonthPlaceholderInput,
  type StubRepeatInput,
  type StubRepeatReason,
} from '@festgrid/domain/events';

export interface PostTierMerge {
  decision: TierMergeDecision;
  /** The events after the merge, or `null` when nothing merged (use the input). */
  merged: GeminiEventPayload[] | null;
  /** The tiers of the events the merge built; empty when nothing merged. */
  builtTiers: EventTier[];
}

export interface DedupPort {
  /** The tier of each event pair, with and without the core-name clue. */
  decidePairs(inputs: readonly CoreNameMatchInput[]): Promise<CoreNameMatchDecision[]>;
  /** Rule M for each pair where one side only knows the month. */
  decideMonthPlaceholders(inputs: readonly MonthPlaceholderInput[]): Promise<MonthPlaceholderDecision[]>;
  /** The id of the one candidate rule M reports or uses. */
  pickMonthCandidate(candidates: readonly MonthPlaceholderCandidate[]): Promise<string | null>;
  /** For each pair of stub events, whether they are repeats of one another. */
  decideStubRepeats(inputs: readonly StubRepeatInput[]): Promise<StubRepeatReason[]>;
  /** The tier merge of the events of ONE post. The input is not mutated. */
  mergePostTiers(events: GeminiEventPayload[], caption: string | null | undefined): Promise<PostTierMerge>;
}

export const dedupPort: DedupPort = {
  async decidePairs(inputs) {
    return inputs.map((input) => decideMatchTierWithCoreName(input));
  },
  async decideMonthPlaceholders(inputs) {
    return inputs.map((input) => decideMonthPlaceholderMatch(input));
  },
  async pickMonthCandidate(candidates) {
    return pickMonthPlaceholderCandidate(candidates)?.id ?? null;
  },
  async decideStubRepeats(inputs) {
    return inputs.map((input) => evaluateStubRepeat(input));
  },
  async mergePostTiers(events, caption) {
    const decision = decideTierMerge(events, { caption });
    if (decision.outcome !== 'merge') return { decision, merged: null, builtTiers: [] };
    const merged = applyTierMerge(events, decision, { caption });
    // An input event is returned by reference, a merged one is new.
    const inputs = new Set(events);
    const builtTiers = merged.filter((event) => !inputs.has(event)).flatMap((event) => event.eventTiers ?? []);
    return { decision, merged, builtTiers };
  },
};
