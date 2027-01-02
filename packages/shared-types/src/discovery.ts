/**
 * Story 15.2 (AD-64, AD-67): who built a `discovery_buckets` row. The closed list of the `discovery_buckets.built_by` CHECK
 * (plain `text`, not a Postgres enum, so a later value is a CHECK change and not an enum migration).
 * `DAILY` = the daily run, `ON_DEMAND` = a rebuild a user asked for, `INLINE` = built inside the read that needed it.
 */
export const DISCOVERY_BUCKET_BUILT_BY = ['DAILY', 'ON_DEMAND', 'INLINE'] as const;
export type DiscoveryBucketBuiltBy = (typeof DISCOVERY_BUCKET_BUILT_BY)[number];
