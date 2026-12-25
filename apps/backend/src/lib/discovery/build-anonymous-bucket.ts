import { DEFAULT_DISCOVERY_CONFIG, accumulateBucket, buildBucket, type DiscoveryCandidate, type DiscoveryLists } from '@festgrid/domain/discovery';
import { DEFAULT_VIEWER_TIMEZONE } from '@festgrid/domain/users';
import { readAnonymousLists } from './anonymous-bucket-store.js';
import { buildPipelineConditions, survivingIds } from './read-pipeline.js';
import type { DiscoveryListName } from './bucket-types.js';

const LISTS: { key: keyof DiscoveryLists<unknown>; name: DiscoveryListName }[] = [
  { key: 'anytime', name: 'ANYTIME' },
  { key: 'today', name: 'TODAY' },
  { key: 'next7', name: 'NEXT_7_DAYS' },
];

/**
 * Story 15.6 AC 2, 3 and 10 (AD-64 rules 1, 2 and 8): the three anonymous lists of one build. `candidates` come in (one array per list, already
 * inside the list's window, loaded with `userId: null`), so the daily run of Story 15.11 loads them once for the tick (AD-67 rule 4). No personal
 * signal is passed: the lists are the same for everyone. The previous stored lists go through the one read pipeline (merge winner, duplicates,
 * visibility with past events out at once, the list's window in the Jakarta zone), then `accumulateBucket` puts today's new ids on top. Writes
 * nothing (`writeAnonymousBucket` does). Statements run in series.
 */
export async function buildAnonymousLists({ now, candidates }: { now: Date; candidates: DiscoveryLists<DiscoveryCandidate[]> }): Promise<DiscoveryLists<string[]>> {
  const today = buildBucket({
    mode: 'ANONYMOUS',
    candidates,
    signals: [],
    notInterested: [],
    discoveredIds: [],
    areas: [],
    browserLocation: null,
    userSeed: 'anonymous',
    now,
    timeZone: DEFAULT_VIEWER_TIMEZONE,
  });
  const previous = await readAnonymousLists();
  const result: DiscoveryLists<string[]> = { anytime: [], today: [], next7: [] };
  for (const { key, name } of LISTS) {
    const conditions = buildPipelineConditions({ userId: null, now, timezone: DEFAULT_VIEWER_TIMEZONE, list: name });
    const survivors = await survivingIds(previous[key].slice(0, DEFAULT_DISCOVERY_CONFIG.maxListSize), conditions);
    result[key] = accumulateBucket({ mode: 'ANONYMOUS', previous: survivors, today: today[key] });
  }
  return result;
}
