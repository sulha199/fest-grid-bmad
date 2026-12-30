import { DISCOVERY_ALGO_VERSION } from '@festgrid/domain/discovery';
import { DEFAULT_VIEWER_TIMEZONE } from '@festgrid/domain/users';
import { resolveTodayISO } from '@festgrid/domain/events';
import type { DiscoveryListName, StoredDiscoveryBucket } from './bucket-types.js';
import { claimAnonymousBuild, readAnonymousRow, writeAnonymousBucket, type AnonymousRow } from './anonymous-bucket-store.js';
import { loadAndBuildAnonymousLists, logAnonymousBuild } from './build-anonymous-bucket.js';

export { setAnonymousCandidatesLoaderForTest } from './build-anonymous-bucket.js';

const LIST_KEY = { ANYTIME: 'anytime', TODAY: 'today', NEXT_7_DAYS: 'next7' } as const;

function asBucket(row: AnonymousRow | null): StoredDiscoveryBucket | null {
  return row ? { ids: row.ids, generatedAt: row.generatedAt, source: 'ANONYMOUS', soonIds: row.soonIds } : null;
}

/**
 * Story 15.6 (AD-66 rules 2 and 4, AD-69 rule 1): the anonymous row's list, rebuilt by the one read that claims it.
 * A row for today's Jakarta day with the current `algo_version` is served with one `SELECT`. Otherwise the read tries to claim the build
 * (`claimAnonymousBuild`): the reader that wins builds and writes the row (`built_by: 'INLINE'`, never `daily_run_at`) and serves the list from
 * memory; every other reader serves the old row, or `null` (date order) when there is none. A failed build serves the old row, else `null`,
 * never an error; the claim's lease runs out and a later read retries. Logs counts and durations only.
 */
async function queryAnonymousBucket(list: DiscoveryListName, { now }: { now: Date }): Promise<StoredDiscoveryBucket | null> {
  let old: AnonymousRow | null = null;
  try {
    const today = resolveTodayISO(now, DEFAULT_VIEWER_TIMEZONE);
    old = await readAnonymousRow(list);
    if (old && old.forDay >= today && old.algoVersion === DISCOVERY_ALGO_VERSION) return asBucket(old);
    const claim = await claimAnonymousBuild({ today });
    if (!claim.claimed) return asBucket(old);

    const startedAt = Date.now();
    const { forDay, candidates, lists, soonIds, dayAdded } = await loadAndBuildAnonymousLists({ now });
    const written = await writeAnonymousBucket({ lists, soonIds, dayAdded, forDay, generatedAt: now, builtBy: 'INLINE' });
    logAnonymousBuild({ builtBy: 'INLINE', candidates, lists, written, startedAt });
    return { ids: lists[LIST_KEY[list]], generatedAt: now, source: 'ANONYMOUS', soonIds };
  } catch (error) {
    console.error(JSON.stringify({ event: 'discovery_anonymous_build_failed', list, message: error instanceof Error ? error.name : 'error' }));
    return asBucket(old);
  }
}

let anonymousBucketQuery = queryAnonymousBucket;

/** Test seam (as `setOwnBucketQueryForTest`): a reader that returns a bucket (or `null`) replaces the whole reader, claim and build included. */
export function setAnonymousBucketQueryForTest(fn: typeof queryAnonymousBucket | null): void {
  anonymousBucketQuery = fn ?? queryAnonymousBucket;
}

/** The anonymous bucket's stored list, built on read when it is missing or stale (see `queryAnonymousBucket`); `null` serves the date order. */
export function readAnonymousBucket(list: DiscoveryListName, options: { now: Date }): Promise<StoredDiscoveryBucket | null> {
  return anonymousBucketQuery(list, options);
}
