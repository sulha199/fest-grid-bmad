import type { DiscoveryListName, StoredDiscoveryBucket } from './bucket-types.js';

async function queryAnonymousBucket(list: DiscoveryListName): Promise<StoredDiscoveryBucket | null> {
  void list; // Story 15.6 reads the anonymous row's list column here.
  return null;
}

let anonymousBucketQuery = queryAnonymousBucket;

/** Test seam (as `setOwnBucketQueryForTest`): a reader that returns a bucket proves a signed-out caller is served it while the server switch is off. */
export function setAnonymousBucketQueryForTest(fn: typeof queryAnonymousBucket | null): void {
  anonymousBucketQuery = fn ?? queryAnonymousBucket;
}

/**
 * Story 15.4 AC 11: the anonymous bucket reader. No anonymous row is built before Story 15.6, so it returns `null` always, which gives
 * signed-out callers the date order (`DATE`). Story 15.6 replaces the body of `queryAnonymousBucket` (and nothing in `read-pipeline.ts`).
 */
export function readAnonymousBucket(list: DiscoveryListName): Promise<StoredDiscoveryBucket | null> {
  return anonymousBucketQuery(list);
}
