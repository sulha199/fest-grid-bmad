import { DEFAULT_DISCOVERY_CONFIG, mergeBuckets, selectDemotedIds } from '@festgrid/domain/discovery';
import { resolveTodayISO } from '@festgrid/domain/events';
import { readAnonymousDailyRunAt, readAnonymousRow } from './anonymous-bucket-store.js';
import { loadUserBuildInputs } from './build-user-bucket.js';
import type { DiscoveryListName, StoredDiscoveryBucket } from './bucket-types.js';
import { loadDiscoveryCandidates } from './load-candidates.js';
import { buildPipelineConditions, survivingIds } from './read-pipeline.js';
import type { UserBucketRow } from './user-bucket-store.js';

/**
 * Story 15.12 (AD-66 rule 3, AD-64 rules 1, 3 and 6, FR151, contracts 2.8): a returning user's row older than the anonymous daily run is
 * served merged with the anonymous list, 4 old and 6 anonymous in every 10, without a build. `null` when the anonymous Today or Next 7 days row is of an earlier day, when nothing survives on either side, when the user's `generatedAt` is not a valid date, when the anonymous row was never built by
 * the daily run, when the user's row is not older than that run (equal is not older), or when there is no anonymous row. The anonymous list is
 * read with `readAnonymousRow`, never `readAnonymousBucket` (that one can build). Both sides go through the one read pipeline (merge winner,
 * duplicates, the user's Not interested, past and hidden events out at once, the list's window), then `mergeBuckets` puts the events the user
 * already discovered below the others, with the exemptions of a build (`selectDemotedIds`). Writes nothing; the statements run in series.
 * `stale` is always true: the client must ask for a rebuild. `generatedAt` is the user's row's.
 */
export async function mergeOwnWithAnonymous({ userId, list, row, now, timezone }: {
  userId: string;
  list: DiscoveryListName;
  row: UserBucketRow;
  now: Date;
  timezone: string;
}): Promise<StoredDiscoveryBucket | null> {
  const anonymousRunAt = await readAnonymousDailyRunAt();
  const generatedAt = new Date(row.meta.generatedAt);
  // A row whose `generatedAt` does not parse is not trusted: `NaN >= x` is false and would merge it and serve an Invalid Date.
  if (Number.isNaN(generatedAt.getTime())) return null;
  if (anonymousRunAt === null || generatedAt.getTime() >= anonymousRunAt.getTime()) return null;
  const anonymousRow = await readAnonymousRow(list);
  if (!anonymousRow) return null;
  // Review 1 of C18: an anonymous Today or Next 7 days row of an earlier day holds yesterday's windows (the daily run is at about 11:30 to 12:55 in
  // Jakarta), so it is not merged: steps 3 and 4 of `readOwnBucket` run (the day-change build, FR151). `readAnonymousBucket` refuses such a row too.
  if (list !== 'ANYTIME' && anonymousRow.forDay < resolveTodayISO(now, timezone)) return null;

  const max = DEFAULT_DISCOVERY_CONFIG.maxListSize;
  const conditions = buildPipelineConditions({ userId, now, timezone, list });
  const own = await survivingIds(row.ids.slice(0, max), conditions);
  const anonymous = await survivingIds(anonymousRow.ids.slice(0, max), conditions);

  // AD-64 rule 6 (decided from the spine by the root session, 2026-12-26): discovered events rank below the rest in a merged read too.
  const inputs = await loadUserBuildInputs({ userId, now });
  const inMerged = new Set([...own, ...anonymous]);
  const discoveredHere = inputs.discoveredIds.filter((id) => inMerged.has(id));
  let demotedIds = new Set<string>();
  if (discoveredHere.length > 0) {
    // The start dates of the discovered ids only, in the list's window, to find the ones that start within 3 days.
    const discovered = await loadDiscoveryCandidates({ userId, now, timezone, list, ids: discoveredHere });
    const signalEventIds = [
      ...inputs.signals.filter((s) => s.kind === 'FAVORITE' || s.kind === 'CALENDAR').map((s) => s.eventId),
      ...inputs.openedIds,
    ];
    demotedIds = selectDemotedIds({
      discoveredIds: discoveredHere,
      candidates: discovered,
      signalEventIds,
      today: resolveTodayISO(now, timezone),
      config: DEFAULT_DISCOVERY_CONFIG,
    });
  }

  const ids = mergeBuckets({ own, anonymous, demotedIds });
  // Review 1 of C18: nothing survives on either side (all ended or hidden): not a result, so the own row or a build serves the user.
  if (ids.length === 0) return null;
  return {
    ids,
    generatedAt,
    source: 'MERGED',
    stale: true,
  };
}
