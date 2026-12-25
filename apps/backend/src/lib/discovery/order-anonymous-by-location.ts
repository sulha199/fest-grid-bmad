import { orderByProximity } from '@festgrid/domain/discovery';
import { loadDiscoveryCandidates } from './load-candidates.js';
import type { DiscoveryListName } from './bucket-types.js';

let candidatesLoader = loadDiscoveryCandidates;

/** Test seam: a loader that throws proves that a failed reorder serves the stored order (review of Story 15.6). */
export function setLocationCandidatesLoaderForTest(fn: typeof loadDiscoveryCandidates | null): void {
  candidatesLoader = fn ?? loadDiscoveryCandidates;
}

/**
 * Story 15.6 AC 7 (AD-65 rule 6, FR154): the first call of a signed-out caller with a location reorders the survivors of the anonymous list
 * before the first response: within each ISO week the events within 30 km first, then the rest of that week, then the original position.
 * Loads the candidate fields of those ids only (one statement) and calls `orderByProximity`; an id the loader did not return keeps its place
 * after the others. The location is used for this request only: never stored, never logged. Call it only when a location is sent (without one
 * `orderByProximity` would still sort by week and defeat the accumulated order).
 */
export async function orderAnonymousByLocation({ ids, location, now, timezone, list }: {
  ids: string[];
  location: { latitude: number; longitude: number };
  now: Date;
  timezone: string;
  list: DiscoveryListName;
}): Promise<string[]> {
  if (ids.length === 0) return ids;
  const rows = await candidatesLoader({ userId: null, now, timezone, list, ids });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items = ids.map((id) => byId.get(id)).filter((row): row is NonNullable<typeof row> => row !== undefined);
  const missing = ids.filter((id) => !byId.has(id));
  return [...orderByProximity({ items, location }), ...missing];
}
