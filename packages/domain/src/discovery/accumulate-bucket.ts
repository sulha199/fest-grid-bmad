import { DEFAULT_DISCOVERY_CONFIG, type DiscoveryConfig } from './config.js';
import { interleave, splitDemoted } from './merge-buckets.js';
import type { DiscoveryBuildMode } from './types.js';

/**
 * `accumulateBucket` (AD-64 rule 2): a stored list grows, it is never rebuilt from scratch.
 * `previous` is already filtered by the caller (visible, in the window, not Not interested). The
 * capacity is `maxSharedListSize` for `ANONYMOUS` and `maxListSize` for `USER`.
 *
 * How many ids enter: free room is filled completely (for a user, the room of discovered ids
 * counts as free), and filling it uses none of the day's allowance. Beyond the free room, the list
 * takes at most `maxNewIdsPerDayWhenFull` ids it does not hold per day; `dayAdded` is what earlier
 * builds of the same day already took beyond free room. So one build admits at most free room plus
 * the allowance left. For every new id without room, one held id leaves from the bottom; an id in
 * `protectedIds` (starting soon) stays.
 *
 * - `ANONYMOUS`: the new ids in today's order, then the held ones in their order. `demotedIds` is
 *   ignored (the shared list has no user).
 * - `USER`: today's ids (N) and the held ones (O) interleaved in `slotsAccumulateUser`, a repeat
 *   once, an empty side filled by the other, then the demoted (discovered) ids at the bottom with
 *   the same interleave, as far as there is room.
 *
 * `added` is the number of ids that entered beyond free room, so the number counted against the day.
 */
export function accumulateBucket(input: {
  mode: DiscoveryBuildMode;
  previous: readonly string[];
  today: readonly string[];
  demotedIds?: ReadonlySet<string>;
  protectedIds?: ReadonlySet<string>;
  dayAdded?: number;
  config?: DiscoveryConfig;
}): { ids: string[]; added: number } {
  const { mode, previous, today, protectedIds = new Set<string>(), dayAdded = 0, config = DEFAULT_DISCOVERY_CONFIG } = input;
  const anonymous = mode === 'ANONYMOUS';
  const demotedIds = anonymous ? new Set<string>() : (input.demotedIds ?? new Set<string>());
  const capacity = anonymous ? config.maxSharedListSize : config.maxListSize;

  const held = new Set(previous);
  const [previousKept, previousDemoted] = splitDemoted([...held], demotedIds);
  const [todayKept, todayDemoted] = splitDemoted([...new Set(today)], demotedIds);

  const free = Math.max(0, capacity - previousKept.length);
  const allowance = Math.max(0, config.maxNewIdsPerDayWhenFull - dayAdded);
  const fresh = todayKept.filter((id) => !held.has(id)).slice(0, free + allowance);

  // Make room from the bottom of the held ids; a protected id is skipped.
  let excess = Math.max(0, previousKept.length + fresh.length - capacity);
  const leaving = new Set<string>();
  for (let i = previousKept.length - 1; i >= 0 && excess > 0; i--) {
    if (protectedIds.has(previousKept[i])) continue;
    leaving.add(previousKept[i]);
    excess--;
  }
  // More can be left without room than there are new ids (a held list above the capacity, all protected): none enters then.
  const entering = fresh.slice(0, Math.max(0, fresh.length - excess));
  const added = Math.max(0, entering.length - free);
  const staying = previousKept.filter((id) => !leaving.has(id));

  if (anonymous) return { ids: [...entering, ...staying], added };

  const admitted = new Set([...entering, ...staying]);
  const seen = new Set<string>();
  const top = interleave(
    config.slotsAccumulateUser,
    { N: todayKept.filter((id) => admitted.has(id)), O: staying },
    seen,
    capacity,
  );
  const bottom = interleave(
    config.slotsAccumulateUser,
    { N: todayDemoted, O: previousDemoted },
    seen,
    capacity - top.length,
  );
  return { ids: [...top, ...bottom], added };
}
