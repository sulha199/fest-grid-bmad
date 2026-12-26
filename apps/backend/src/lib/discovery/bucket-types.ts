/** The three lists of a bucket (AD-64: one stored order per list). */
export type DiscoveryListName = 'ANYTIME' | 'TODAY' | 'NEXT_7_DAYS';

/**
 * Story 15.4 AC 11: what a stored-ids reader returns to the read pipeline. `null` means "no bucket": the pipeline then serves the date order.
 * Both `read-own-bucket.ts` (Story 15.5 builds and refreshes the signed-in bucket) and `read-anonymous-bucket.ts` (Story 15.6 fills the
 * anonymous one) return this shape, so the pipeline does not change when either story fills its bucket.
 *
 * Story 15.5 (contracts 2.2) adds `stale` (absent means false) and the `MERGED` source (first returned by Story 15.12).
 */
export type StoredDiscoveryBucket = {
  ids: string[];
  generatedAt: Date;
  source: 'OWN' | 'MERGED' | 'ANONYMOUS';
  stale?: boolean;
};
