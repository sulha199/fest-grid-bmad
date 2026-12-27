import { desc, gt, and } from 'drizzle-orm';
import { events } from '@festgrid/database';
import { buildActiveEventCondition } from '@festgrid/graphql-select';
import { isStale } from '@festgrid/domain/discovery';
import { resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import type { DiscoveryListName, StoredDiscoveryBucket } from './bucket-types.js';
import { mergeOwnWithAnonymous } from './merge-own-with-anonymous.js';
import { rebuildUserBucket } from './rebuild-user-bucket.js';
import { readUserBucketRow, type UserBucketRow } from './user-bucket-store.js';

export type { DiscoveryListName, StoredDiscoveryBucket } from './bucket-types.js';

/** What a read knows about the request (contracts 2.2). `allowBuild: false` skips the inline builds (the refresh mutation, when it answers), not the merge of step 2 (it builds nothing). */
export type OwnBucketContext = {
  now: Date;
  timezone: string;
  location: { latitude: number; longitude: number } | null;
  allowBuild: boolean;
};

const LIST_KEY = { ANYTIME: 'anytime', TODAY: 'today', NEXT_7_DAYS: 'next7' } as const;

/**
 * AD-66 rule 1: is the stored row stale? First with no "new event" input; only when everything else says fresh, one more statement for the
 * newest active event created after `generated_at` (`events.created_at` has no index and this story adds none: measured in AC 13).
 */
export async function isRowStale(row: UserBucketRow, ctx: Pick<OwnBucketContext, 'now' | 'timezone'>): Promise<boolean> {
  const base = { row: row.meta, now: ctx.now, timeZone: ctx.timezone, inputsChangedAt: row.inputsChangedAt };
  if (isStale({ ...base, latestActiveEventCreatedAt: null })) return true;
  const [newest] = await db
    .select({ createdAt: events.createdAt })
    .from(events)
    .where(and(gt(events.createdAt, new Date(row.meta.generatedAt)), buildActiveEventCondition(ctx.now.toISOString(), events)))
    .orderBy(desc(events.createdAt))
    .limit(1);
  return isStale({ ...base, latestActiveEventCreatedAt: newest ? newest.createdAt.toISOString() : null });
}

async function queryOwnBucket(userId: string, list: DiscoveryListName, ctx: OwnBucketContext): Promise<StoredDiscoveryBucket | null> {
  const row = await readUserBucketRow(userId, list);

  // Step 1 (AD-66 rule 2): no row. An inline build when allowed; a refused, revoked or failed build serves `DATE` (`null`).
  if (!row) {
    if (!ctx.allowBuild) return null;
    const built = await rebuildUserBucket({ userId, now: ctx.now, timezone: ctx.timezone, location: ctx.location, builtBy: 'INLINE' });
    return built.status === 'BUILT'
      ? { ids: built.lists[LIST_KEY[list]], generatedAt: built.generatedAt, source: 'OWN', stale: false }
      : null;
  }

  // Step 2 (Story 15.12, AD-66 rule 3): a row older than the anonymous daily run is served merged with the anonymous list, stale, with no build
  // (so `allowBuild: false` does not skip it). A failing merge never fails the read: the own row is served by steps 3 and 4 (error name only).
  try {
    const merged = await mergeOwnWithAnonymous({ userId, list, row, now: ctx.now, timezone: ctx.timezone });
    if (merged) return merged;
  } catch (error) {
    console.error(JSON.stringify({ event: 'discovery_merge_failed', list, message: error instanceof Error ? error.name : 'error' }));
  }

  // Step 3: a day change builds Today and Next 7 days before they are shown (FR151); `ANYTIME` only turns stale (`isStale` below).
  const dayChanged = row.meta.forDay !== resolveTodayISO(ctx.now, ctx.timezone);
  if (dayChanged && list !== 'ANYTIME' && ctx.allowBuild) {
    const built = await rebuildUserBucket({ userId, now: ctx.now, timezone: ctx.timezone, location: ctx.location, builtBy: 'INLINE', dayChanged: true });
    if (built.status === 'BUILT') return { ids: built.lists[LIST_KEY[list]], generatedAt: built.generatedAt, source: 'OWN', stale: false };
    // A revoked build (personalization went off, or `reset_at` is later than the build) serves `DATE`, as the no-row path does (contracts 2.4, AC 6).
    if (built.status === 'REVOKED') return null;
    // Any other outcome (refused, failed) serves the old row, stale because the day differs.
  }

  // Step 4: serve the row; a stale row is not rebuilt by the read (the client asks for it).
  return { ids: row.ids, generatedAt: new Date(row.meta.generatedAt), source: 'OWN', stale: await isRowStale(row, ctx) };
}

let ownBucketQuery = queryOwnBucket;

/** Test seam (the repo's setter convention, as `setEventsAuthProbe`): a failing reader proves that a failed bucket read serves `DATE`. */
export function setOwnBucketQueryForTest(fn: typeof queryOwnBucket | null): void {
  ownBucketQuery = fn ?? queryOwnBucket;
}

/**
 * The signed-in user's stored list (Stories 15.4 and 15.5): the user's `discovery_buckets` row, built inline when there is none (or after a
 * day change for `TODAY` and `NEXT_7_DAYS`), with `stale` from `isStale`. A row older than the anonymous daily run is first served merged with the
 * anonymous list (Story 15.12, step 2: `source: MERGED`, `stale: true`, no build). `null` means "no bucket": the pipeline serves the date order.
 */
export function readOwnBucket(userId: string, list: DiscoveryListName, context: OwnBucketContext): Promise<StoredDiscoveryBucket | null> {
  return ownBucketQuery(userId, list, context);
}
