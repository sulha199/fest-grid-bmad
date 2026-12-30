import { DEFAULT_DISCOVERY_CONFIG, type DiscoveryConfig, type RotationSlot } from './config.js';
import { startsWithin } from './dates.js';
import type { DiscoveryCandidate } from './types.js';

/** The key a device keeps for a shown event: the first characters of its id, lower case. */
export function seenKeyOf(id: string, config: DiscoveryConfig = DEFAULT_DISCOVERY_CONFIG): string {
  return id.slice(0, config.seenKeyLength).toLowerCase();
}

/** The ids of the candidates that start within `imminentDays` of `today` (day precision, not yet started). */
export function selectSoonIds(
  candidates: readonly DiscoveryCandidate[],
  today: string,
  config: DiscoveryConfig = DEFAULT_DISCOVERY_CONFIG,
): string[] {
  const soon = candidates.filter((candidate) => startsWithin(candidate, today, config.imminentDays));
  return [...new Set(soon.map((candidate) => candidate.id))];
}

/**
 * The order one visit gets from the shared list (FR154). `ids` is split into the events starting
 * soon (`soonIds`) and the rest, and both are merged back in `rotationSlots` (3 soon in every 10);
 * a group with nothing left is filled by the other. Inside a group the ids the device has not seen
 * come first, in list order, then the seen ones, least recently seen first. `seenKeys` is oldest
 * first. Nothing is dropped and nothing is added.
 */
export function rotateBySeen(input: {
  ids: readonly string[];
  soonIds: ReadonlySet<string>;
  seenKeys: readonly string[];
  config?: DiscoveryConfig;
}): string[] {
  const { ids, soonIds, seenKeys, config = DEFAULT_DISCOVERY_CONFIG } = input;
  // A later position means shown more recently.
  const shownAt = new Map(seenKeys.map((key, position) => [key.toLowerCase(), position]));
  const rotate = (pool: string[]): string[] => {
    const unseen: string[] = [];
    const seen: { id: string; at: number }[] = [];
    for (const id of pool) {
      const at = shownAt.get(seenKeyOf(id, config));
      if (at === undefined) unseen.push(id);
      else seen.push({ id, at });
    }
    return [...unseen, ...seen.sort((a, b) => a.at - b.at).map((entry) => entry.id)];
  };

  const pools: Record<RotationSlot, string[]> = {
    S: rotate(ids.filter((id) => soonIds.has(id))),
    R: rotate(ids.filter((id) => !soonIds.has(id))),
  };
  const next: Record<RotationSlot, number> = { S: 0, R: 0 };
  const take = (slot: RotationSlot): string | undefined => pools[slot][next[slot]++];
  const out: string[] = [];
  // The two pools hold `ids.length` ids together, so one of them always has a next one.
  while (out.length < ids.length) {
    const slot = config.rotationSlots[out.length % config.rotationSlots.length];
    out.push((take(slot) ?? take(slot === 'S' ? 'R' : 'S')) as string);
  }
  return out;
}
