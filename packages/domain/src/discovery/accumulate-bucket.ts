import { DEFAULT_DISCOVERY_CONFIG, type DiscoveryConfig } from './config.js';
import { interleave, splitDemoted } from './merge-buckets.js';
import type { DiscoveryBuildMode } from './types.js';

/**
 * `accumulateBucket` (AD-64 rule 2): a stored list grows, it is never rebuilt from scratch.
 * `previous` is already filtered by the caller (visible, in the window, not Not interested).
 *
 * - `ANONYMOUS`: today's ids that `previous` does not hold, in today's order, then `previous`
 *   in its order, cut at `maxListSize`. `demotedIds` is ignored (the anonymous list has no user).
 * - `USER`: today's ids (N) and the previous ones (O) interleaved in `slotsAccumulateUser`, a
 *   repeat once, an empty side filled by the other, then the demoted (discovered) ids at the
 *   bottom with the same interleave, cut at `maxListSize`.
 */
export function accumulateBucket(input: {
  mode: DiscoveryBuildMode;
  previous: readonly string[];
  today: readonly string[];
  demotedIds?: ReadonlySet<string>;
  config?: DiscoveryConfig;
}): string[] {
  const { mode, previous, today, demotedIds = new Set<string>(), config = DEFAULT_DISCOVERY_CONFIG } = input;
  if (mode === 'ANONYMOUS') {
    const held = new Set(previous);
    const added = [...new Set(today)].filter((id) => !held.has(id));
    return [...new Set([...added, ...previous])].slice(0, config.maxListSize);
  }
  const [todayKept, todayDemoted] = splitDemoted(today, demotedIds);
  const [previousKept, previousDemoted] = splitDemoted(previous, demotedIds);
  const seen = new Set<string>();
  const top = interleave(config.slotsAccumulateUser, { N: todayKept, O: previousKept }, seen, config.maxListSize);
  const bottom = interleave(
    config.slotsAccumulateUser,
    { N: todayDemoted, O: previousDemoted },
    seen,
    config.maxListSize - top.length,
  );
  return [...top, ...bottom];
}
