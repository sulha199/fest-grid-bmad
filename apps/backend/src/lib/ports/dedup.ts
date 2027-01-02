/*
 * The dedup port: the only path by which the production pipeline asks whether two events are the same one, and whether the events of one post
 * are tiers of one event.
 *
 * Data in, data out, and async, so another implementation can be put behind it (also one across a network) without touching the callers.
 * The in-process implementation is the pure functions of `@festgrid/domain`; the rules themselves live there. The database queries that find
 * the candidates stay with the callers. The pair decisions are asked inside the ingestion transaction, so they take arrays: one call per
 * loop, not one per candidate. Each answer is at the index of its input, and an implementation throws rather than answer only some. Guarded by ports-single-import.ratchet.test.ts.
 * `PORTS_MODE` can ask a remote function instead, or as well (remote.ts).
 */
import { applyTierMerge, decideTierMerge } from '@festgrid/domain';
import {
  decideMatchTierWithCoreName,
  decideMonthPlaceholderMatch,
  evaluateStubRepeat,
  pickMonthPlaceholderCandidate,
} from '@festgrid/domain/events';
import type { DedupPort } from '@festgrid/domain/port-contract';
import { wrapPort } from './remote.js';

export type { DedupPort, PostTierMerge } from '@festgrid/domain/port-contract';

export const dedupPort: DedupPort = wrapPort<DedupPort>('dedup', {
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
});
