import { DEFAULT_DISCOVERY_CONFIG, type DiscoveryConfig, type MergeSlot } from './config.js';

/**
 * Interleaves two id lists in `slots` (the letter says which list gives the next id). An id seen
 * before is skipped and the same source gives its next one; an empty source is filled by the
 * other. Ids in `seen` are skipped and every id placed is added to it.
 */
export function interleave(
  slots: readonly MergeSlot[],
  sources: Record<MergeSlot, readonly string[]>,
  seen: Set<string>,
  limit: number,
): string[] {
  const next: Record<MergeSlot, number> = { O: 0, N: 0 };
  const take = (slot: MergeSlot): string | undefined => {
    const list = sources[slot];
    while (next[slot] < list.length) {
      const id = list[next[slot]++];
      if (!seen.has(id)) return id;
    }
    return undefined;
  };
  const out: string[] = [];
  while (out.length < limit) {
    const slot = slots[out.length % slots.length];
    const id = take(slot) ?? take(slot === 'O' ? 'N' : 'O');
    if (id === undefined) break;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Splits `ids` into the ones that are not demoted and the demoted ones, order kept. */
export function splitDemoted(ids: readonly string[], demoted: ReadonlySet<string>): [string[], string[]] {
  return [ids.filter((id) => !demoted.has(id)), ids.filter((id) => demoted.has(id))];
}

/**
 * `mergeBuckets` (AD-64 rule 3, FR151): the user's own list (O) with the anonymous list (N), 4
 * old and 6 anonymous in every 10, a repeat once, demoted (discovered) ids after all others, cut
 * at `maxListSize`. It does no visibility work: the read pipeline filters (AD-64 rule 1).
 */
export function mergeBuckets(input: {
  own: readonly string[];
  anonymous: readonly string[];
  demotedIds?: ReadonlySet<string>;
  config?: DiscoveryConfig;
}): string[] {
  const { own, anonymous, demotedIds = new Set<string>(), config = DEFAULT_DISCOVERY_CONFIG } = input;
  const [ownKept, ownDemoted] = splitDemoted(own, demotedIds);
  const [anonymousKept, anonymousDemoted] = splitDemoted(anonymous, demotedIds);
  const seen = new Set<string>();
  const top = interleave(config.slotsMerge, { O: ownKept, N: anonymousKept }, seen, config.maxListSize);
  const bottom = interleave(
    config.slotsMerge,
    { O: ownDemoted, N: anonymousDemoted },
    seen,
    config.maxListSize - top.length,
  );
  return [...top, ...bottom];
}
