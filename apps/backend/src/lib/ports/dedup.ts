/*
 * The dedup port: the only path by which the production pipeline asks whether two events are the same one, and whether the events of one post
 * are tiers of one event.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The in-process implementation is the pure functions of `@festgrid/domain`; the rules themselves live there. The database queries that find
 * the candidates stay with the callers. The pair decisions are called once per candidate inside the ingestion transaction, so a remote
 * implementation needs them batched first. Guarded by ports-single-import.ratchet.test.ts.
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
  /** The tier of one event pair, with and without the core-name clue. */
  decidePair(input: CoreNameMatchInput): Promise<CoreNameMatchDecision>;
  /** Rule M: a pair where one side only knows the month. */
  decideMonthPlaceholder(input: MonthPlaceholderInput): Promise<MonthPlaceholderDecision>;
  /** The id of the one candidate rule M reports or uses. */
  pickMonthCandidate(candidates: readonly MonthPlaceholderCandidate[]): Promise<string | null>;
  /** Whether two stub events are repeats of one another. */
  decideStubRepeat(input: StubRepeatInput): Promise<StubRepeatReason>;
  /** The tier merge of the events of ONE post. The input is not mutated. */
  mergePostTiers(events: GeminiEventPayload[], caption: string | null | undefined): Promise<PostTierMerge>;
}

export const dedupPort: DedupPort = {
  async decidePair(input) {
    return decideMatchTierWithCoreName(input);
  },
  async decideMonthPlaceholder(input) {
    return decideMonthPlaceholderMatch(input);
  },
  async pickMonthCandidate(candidates) {
    return pickMonthPlaceholderCandidate(candidates)?.id ?? null;
  },
  async decideStubRepeat(input) {
    return evaluateStubRepeat(input);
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
