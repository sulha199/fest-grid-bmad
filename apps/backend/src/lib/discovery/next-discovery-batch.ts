import { buildBucket, DEFAULT_DISCOVERY_CONFIG, type DiscoveryCandidate, type DiscoveryLists } from '@festgrid/domain/discovery';
import { lookupViewerTimezone } from './discovery-request.js';
import { isPersonalizationOnFor } from './personalization-access.js';
import { loadUserBuildInputs } from './build-user-bucket.js';
import { loadDiscoveryCandidates } from './load-candidates.js';
import { buildPipelineConditions, survivingIds } from './read-pipeline.js';
import { claimOnDemandBuild } from './user-discovery-state.js';
import type { DiscoveryListName } from './bucket-types.js';

type Location = { latitude: number; longitude: number };
type CandidatesLoader = typeof loadDiscoveryCandidates;
let candidatesLoader: CandidatesLoader = loadDiscoveryCandidates;

/** Test seam (the repo's setter convention): a loader that throws proves that a failed batch answers `[]`, never an error. */
export function setBatchCandidatesLoaderForTest(fn: CandidatesLoader | null): void {
  candidatesLoader = fn ?? loadDiscoveryCandidates;
}

const EMPTY_LISTS: DiscoveryLists<DiscoveryCandidate[]> = { anytime: [], today: [], next7: [] };
const SLOT: Record<DiscoveryListName, keyof DiscoveryLists<unknown>> = { ANYTIME: 'anytime', TODAY: 'today', NEXT_7_DAYS: 'next7' };

/**
 * Story 15.9 (AD-66 rule 8, contracts section 3): the next batch of one list. Up to `maxNewIdsPerList` (200) further ids, ranked by
 * `buildBucket` for the user's inputs, with `excludeIds` (and their merge winners) and the caller's Not interested events removed BEFORE ranking
 * (so events from beyond the first 200 candidates can enter), discovered events below undiscovered ones. Returned, never stored: no bucket row, no
 * `discovered_ids`, no `inputs_changed_at`; the only write is the budget claim (`exemption: 'NONE'`, 30 minutes and 6 per day, shared with the
 * inline build and the refresh). Not available (switch or the user's setting off), refused, used up and failed all answer `[]`.
 * It never throws after its first statement. Statements run one after another (one connection per Lambda). The location is for this call only
 * and never logged; no id, coordinate or category is logged.
 */
export async function nextDiscoveryBatch(args: {
  userId: string;
  list: DiscoveryListName;
  now: Date;
  requestedTimezone?: string | null;
  excludeIds: string[];
  location: Location | null;
}): Promise<string[]> {
  const { userId, list, now, excludeIds, location } = args;
  const startedAt = Date.now();
  const log = (fields: Record<string, unknown>, error = false) =>
    (error ? console.error : console.log)(JSON.stringify({ event: 'discovery_next_batch', list, ...fields, durationMs: Date.now() - startedAt }));
  try {
    if (!(await isPersonalizationOnFor(userId))) return [];
    const timezone = await lookupViewerTimezone({ userId, requested: args.requestedTimezone });
    const claimed = await claimOnDemandBuild({ userId, now, exemption: 'NONE' });
    if (!claimed) {
      log({ outcome: 'REFUSED' });
      return [];
    }
    const claimedAt = Date.now();
    const candidates = await candidatesLoader({ userId, now, timezone, list });
    const loadedAt = Date.now();
    let excluded = new Set(excludeIds);
    if (excludeIds.length > 0) {
      const winners = await survivingIds(excludeIds, buildPipelineConditions({ userId, now, timezone, list }));
      excluded = new Set([...excludeIds, ...winners]);
    }
    const inputs = await loadUserBuildInputs({ userId, now });
    const inputsAt = Date.now();
    const refused = new Set(inputs.notInterested.map((mark) => mark.eventId));
    const remaining = candidates.filter((candidate) => !excluded.has(candidate.id) && !refused.has(candidate.id));
    const slot = SLOT[list];
    const built = buildBucket({
      mode: 'USER',
      candidates: { ...EMPTY_LISTS, [slot]: remaining },
      signals: inputs.signals,
      notInterested: inputs.notInterested,
      discoveredIds: inputs.discoveredIds,
      openedIds: inputs.openedIds,
      areas: inputs.areas,
      browserLocation: location,
      userSeed: userId,
      now,
      timeZone: timezone,
    });
    const ids = [...new Set(built[slot])].slice(0, DEFAULT_DISCOVERY_CONFIG.maxNewIdsPerList);
    const doneAt = Date.now();
    log({
      outcome: ids.length > 0 ? 'OK' : 'EMPTY',
      candidates: remaining.length,
      returned: ids.length,
      parts: { claimMs: claimedAt - startedAt, candidatesMs: loadedAt - claimedAt, inputsMs: inputsAt - loadedAt, rankingMs: doneAt - inputsAt },
    });
    return ids;
  } catch (error) {
    // The slot stays spent (a failing batch cannot repeat on every call). Error name only.
    log({ outcome: 'FAILED', message: error instanceof Error ? error.name : 'error' }, true);
    return [];
  }
}
