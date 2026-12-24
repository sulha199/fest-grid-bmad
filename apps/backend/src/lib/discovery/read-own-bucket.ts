import { eq } from 'drizzle-orm';
import { discoveryBuckets } from '@festgrid/database';
import { db } from '../../db/client.js';

/** The three lists of a bucket (AD-64: one stored order per list). */
export type DiscoveryListName = 'ANYTIME' | 'TODAY' | 'NEXT_7_DAYS';

/**
 * Story 15.4 AC 11: what a stored-ids reader returns to the read pipeline. `null` means "no bucket": the pipeline then serves the date order.
 * Both `read-own-bucket.ts` (Story 15.5 builds and refreshes the signed-in bucket) and `read-anonymous-bucket.ts` (Story 15.6 fills the
 * anonymous one) return this shape, so the pipeline does not change when either story fills its bucket.
 */
export type StoredDiscoveryBucket = {
  ids: string[];
  generatedAt: Date;
  source: 'OWN' | 'ANONYMOUS';
};

const LIST_COLUMNS = {
  ANYTIME: discoveryBuckets.anytimeIds,
  TODAY: discoveryBuckets.todayIds,
  NEXT_7_DAYS: discoveryBuckets.next7Ids,
} as const;

async function queryOwnBucket(userId: string, list: DiscoveryListName): Promise<StoredDiscoveryBucket | null> {
  // One SELECT of the one list column and `generated_at` (never the other two lists).
  const [row] = await db
    .select({ ids: LIST_COLUMNS[list], generatedAt: discoveryBuckets.generatedAt })
    .from(discoveryBuckets)
    .where(eq(discoveryBuckets.userId, userId))
    .limit(1);
  return row ? { ids: row.ids, generatedAt: row.generatedAt, source: 'OWN' } : null;
}

let ownBucketQuery = queryOwnBucket;

/** Test seam (the repo's setter convention, as `setEventsAuthProbe`): a failing reader proves that a failed bucket read serves `DATE`. */
export function setOwnBucketQueryForTest(fn: typeof queryOwnBucket | null): void {
  ownBucketQuery = fn ?? queryOwnBucket;
}

/**
 * The signed-in user's stored list: the user's `discovery_buckets` row, the ids of `list`, or `null` when there is no row (Story 15.5 builds it).
 * Read-only: it never creates a row.
 */
export function readOwnBucket(userId: string, list: DiscoveryListName): Promise<StoredDiscoveryBucket | null> {
  return ownBucketQuery(userId, list);
}
