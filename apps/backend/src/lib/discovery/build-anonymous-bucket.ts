import { DEFAULT_DISCOVERY_CONFIG, accumulateBucket, buildBucket, type DiscoveryCandidate, type DiscoveryLists } from '@festgrid/domain/discovery';
import { DEFAULT_VIEWER_TIMEZONE } from '@festgrid/domain/users';
import { resolveTodayISO } from '@festgrid/domain/events';
import type { DiscoveryBucketBuiltBy } from '@festgrid/shared-types';
import { readAnonymousLists } from './anonymous-bucket-store.js';
import { loadDiscoveryCandidatesByList } from './load-candidates.js';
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

let candidatesLoader = loadDiscoveryCandidatesByList;

/** The one test seam of the anonymous build (read build and daily tick): a loader that throws proves that a bad build leaves the row as it was. */
export function setAnonymousCandidatesLoaderForTest(fn: typeof loadDiscoveryCandidatesByList | null): void {
  candidatesLoader = fn ?? loadDiscoveryCandidatesByList;
}

/**
 * Story 15.6 AC 10 (review of slice C16): the load and build of the anonymous row, shared by the read build and the daily tick of Story 15.11.
 * `forDay` is the Jakarta day of `now`. Writes nothing: each caller writes with `writeAnonymousBucket`, so only the daily run can mark a
 * write as its own (AD-67 rule 3, the ratchet of Story 15.6 AC 12).
 */
export async function loadAndBuildAnonymousLists({ now }: { now: Date }): Promise<{
  forDay: string;
  candidates: DiscoveryLists<DiscoveryCandidate[]>;
  lists: DiscoveryLists<string[]>;
}> {
  const candidates = await candidatesLoader({ userId: null, now, timezone: DEFAULT_VIEWER_TIMEZONE });
  const lists = await buildAnonymousLists({ now, candidates });
  return { forDay: resolveTodayISO(now, DEFAULT_VIEWER_TIMEZONE), candidates, lists };
}

/**
 * The `discovery_anonymous_build` line, with the same fields for both builds, so the 2 s budget of AD-69 rule 4 is read on one line name.
 * Counts and durations only.
 */
export function logAnonymousBuild({ builtBy, candidates, lists, written, startedAt }: {
  builtBy: DiscoveryBucketBuiltBy;
  candidates: DiscoveryLists<DiscoveryCandidate[]>;
  lists: DiscoveryLists<string[]>;
  written: boolean;
  startedAt: number;
}): void {
  console.log(JSON.stringify({
    event: 'discovery_anonymous_build',
    builtBy,
    candidates: { anytime: candidates.anytime.length, today: candidates.today.length, next7: candidates.next7.length },
    lists: { anytime: lists.anytime.length, today: lists.today.length, next7: lists.next7.length },
    written,
    durationMs: Date.now() - startedAt,
  }));
}
