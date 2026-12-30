import type { DiscoverySourceName } from './read-pipeline.js';
import { DISCOVERY_STORED_LIST_MAX, buildPipelineConditions, excludedWithWinners, survivingIds } from './read-pipeline.js';
import { isPersonalizationOnFor } from './personalization-access.js';
import { isRowStale, readOwnBucket } from './read-own-bucket.js';
import { rebuildUserBucket } from './rebuild-user-bucket.js';
import { resolveTodayISO } from '@festgrid/domain/events';
import { readUserBucketRow } from './user-bucket-store.js';
import { readDiscoveredIds } from './user-discovery-state.js';
import type { DiscoveryListName } from './bucket-types.js';

type Location = { latitude: number; longitude: number };

/** The answer shape of `DiscoveryInfo` (GraphQL): the surviving ordered ids, when the row was built, whether to ask for a rebuild, and which order. */
export type DiscoveryInfoResult = { ids: string[]; generatedAt: string | null; stale: boolean; source: DiscoverySourceName };

/** What `Mutation.refreshDiscoveryBucket` hands to `DiscoveryRefresh.bucket`: the request facts and one in-request serial queue. */
export type DiscoveryRefreshHandle = {
  userId: string;
  now: Date;
  timezone: string;
  /** False when the server switch or the user's setting is off: `bucket` then answers `DATE` with no statement. */
  available: boolean;
  /** The tail of the in-request queue (see `readDiscoveryInfo`). */
  tail: Promise<unknown>;
};

/**
 * A list is used up when every visible event of its stored `ANYTIME` list is in the user's discovered record (FR151; a list with nothing
 * visible left counts too). A recorded event that was merged since counts for its winner, as in a build. Up to three statements, in series.
 */
async function isListUsedUp(args: { userId: string; ids: string[]; now: Date; timezone: string }): Promise<boolean> {
  const { userId, ids, now, timezone } = args;
  const survivors = await survivingIds(ids.slice(0, DISCOVERY_STORED_LIST_MAX), buildPipelineConditions({ userId, now, timezone, list: 'ANYTIME' }));
  if (survivors.length === 0) return true;
  const discovered = await readDiscoveredIds(userId);
  if (discovered.length === 0) return false;
  const seen = new Set(await excludedWithWinners(discovered));
  return survivors.every((id) => seen.has(id));
}

/**
 * Story 15.5 (AD-66 rule 5, contracts section 3): rechecks the stored row and, only when it is stale, missing or used up (`isListUsedUp`), claims
 * a slot and builds once (`ON_DEMAND`, the request's location for that build only). A used-up row gets no exemption from the 30 minutes. A
 * refused or failed build leaves the old row. With the switch or personalization off nothing is built and no bucket statement runs.
 */
export async function refreshDiscoveryBucket(args: { userId: string; now: Date; timezone: string; location: Location | null }): Promise<DiscoveryRefreshHandle> {
  const { userId, now, timezone, location } = args;
  const handle: DiscoveryRefreshHandle = { userId, now, timezone, available: await isPersonalizationOnFor(userId), tail: Promise.resolve() };
  if (!handle.available) return handle;
  const row = await readUserBucketRow(userId, 'ANYTIME');
  const stale = row === null || (await isRowStale(row, { now, timezone }));
  // A row stale only because its day differs is exempt from the 30 minutes, as on the read path (AC 3); the cap still holds.
  const dayChanged = row !== null && row.meta.forDay !== resolveTodayISO(now, timezone);
  const usedUp = row !== null && !stale && (await isListUsedUp({ userId, ids: row.ids, now, timezone }));
  if (stale || usedUp) {
    const built = await rebuildUserBucket({ userId, now, timezone, location, builtBy: 'ON_DEMAND', dayChanged, exemption: usedUp ? 'NONE' : 'ALLOWED' });
    // A revoked build (contracts 2.4, AC 6): `DiscoveryRefresh.bucket` answers `DATE`, not the old stored row.
    if (built.status === 'REVOKED') handle.available = false;
  }
  return handle;
}

async function readInfo(handle: DiscoveryRefreshHandle, list: DiscoveryListName): Promise<DiscoveryInfoResult> {
  const none: DiscoveryInfoResult = { ids: [], generatedAt: null, stale: false, source: 'DATE' };
  if (!handle.available) return none;
  const { userId, now, timezone } = handle;
  let bucket;
  try {
    bucket = await readOwnBucket(userId, list, { now, timezone, location: null, allowBuild: false });
  } catch (error) {
    console.error(JSON.stringify({ event: 'discovery_read_bucket_failed', source: 'OWN', list, message: error instanceof Error ? error.name : 'error' }));
    return none;
  }
  if (!bucket) return none;
  const survivors = await survivingIds(bucket.ids.slice(0, DISCOVERY_STORED_LIST_MAX), buildPipelineConditions({ userId, now, timezone, list }));
  // As a first read: no survivor left means the date order, and the stale flag stays so the client still asks for a rebuild.
  if (survivors.length === 0) return { ...none, stale: bucket.stale ?? false };
  return { ids: survivors, generatedAt: bucket.generatedAt.toISOString(), stale: bucket.stale ?? false, source: bucket.source };
}

/**
 * `DiscoveryRefresh.bucket(list)`: answers like a first read with `allowBuild: false`. Sibling fields of a GraphQL selection run at the same
 * time and the API has one connection (three in flight is the edge, four never return), so each call waits for the previous one on the
 * handle's queue.
 */
export function readDiscoveryInfo(handle: DiscoveryRefreshHandle, list: DiscoveryListName): Promise<DiscoveryInfoResult> {
  const run = handle.tail.catch(() => undefined).then(() => readInfo(handle, list));
  handle.tail = run.catch(() => undefined);
  return run;
}
