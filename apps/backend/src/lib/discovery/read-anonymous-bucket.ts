import type { DiscoveryListName, StoredDiscoveryBucket } from './read-own-bucket.js';

/**
 * Story 15.4 AC 11: the anonymous bucket reader. No anonymous row is built before Story 15.6, so it returns `null` always, which gives
 * signed-out callers the date order (`DATE`). Story 15.6 replaces the body of this file only (and nothing in `read-pipeline.ts`).
 */
export async function readAnonymousBucket(list: DiscoveryListName): Promise<StoredDiscoveryBucket | null> {
  void list; // Story 15.6 reads the anonymous row's list column here.
  return null;
}
