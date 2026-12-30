import { and, eq, sql } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { scoutFilters } from '@festgrid/database';
import type { ComingSoonFeatureId, FeatureInterestChange } from '@festgrid/shared-types';
import { setFeatureInterestRow } from '../feature-interests/feature-interest-store.js';
import type { DbTransaction } from '../subscriptions/subscription-cap.js';

/** The one id the bells own (AD-74 rule 5). Written only through `syncScoutNotificationInterest`. */
export const SCOUT_NOTIFICATION_FEATURE_ID: ComingSoonFeatureId = 'scout_filter_notification';

/** The sync's read came back in a shape it does not know. Fixed text; the resolver answers the generic database-error sentence and logs that the sync failed. */
export class ScoutNotificationSyncError extends Error {
  constructor() {
    super('syncScoutNotificationInterest: the bell read returned no boolean row');
    this.name = 'ScoutNotificationSyncError';
  }
}

/**
 * Story 16.11 (AD-74 rule 5, contracts 7.2). Makes the `scout_filter_notification` entry equal the truth: it exists exactly while the user
 * has at least one ACTIVE filter with its bell on. Reads that in ONE statement, then writes through the single writer
 * `setFeatureInterestRow` and returns its answer unchanged (`CREATED`, `REMOVED` or `UNCHANGED`). Never inserts or deletes itself.
 *
 * MUST be called only inside a transaction that already holds `lockUserRow(tx, userId)` for THAT user: the lock is what makes two changes
 * of one user at the same moment agree (AD-73 rule 7). The two statements run one after another.
 * `feature-interest-writers.ratchet.test.ts` pins the callers: only `scout-filter-store.ts` (its two writers, both under the lock) may call this.
 */
export async function syncScoutNotificationInterest(tx: DbTransaction, userId: string): Promise<FeatureInterestChange> {
  // `execute` returns the rows as an array with the postgres.js driver (the pattern of the other raw reads in this app).
  const rows = (await tx.execute(
    sql`select exists (select 1 from ${scoutFilters} where ${and(eq(scoutFilters.userId, userId), eq(scoutFilters.notificationRequested, true), activeOnly(scoutFilters))}) as interested`,
  )) as unknown as Array<{ interested?: unknown }>;
  // An unexpected result shape must never read as "no bell": that would silently remove a valid entry. The message is fixed text.
  const interested = Array.isArray(rows) ? rows[0]?.interested : undefined;
  if (typeof interested !== 'boolean') throw new ScoutNotificationSyncError();
  return setFeatureInterestRow(tx, { userId, featureId: SCOUT_NOTIFICATION_FEATURE_ID, interested });
}
