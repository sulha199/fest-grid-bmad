import { and, asc, eq } from 'drizzle-orm';
import { featureInterests } from '@festgrid/database';
import { isComingSoonFeatureId, type ComingSoonFeatureId, type FeatureInterestChange } from '@festgrid/shared-types';
import type { db } from '../../db/client.js';
import type { DbTransaction } from '../subscriptions/subscription-cap.js';

/** `db` or a transaction: the bell sync (Story 16.11) calls the writer inside its own transaction. */
export type FeatureInterestExecutor = typeof db | DbTransaction;

/**
 * Story 16.5 (AD-74 rule 4, contracts 7.2). The ONLY writer of `feature_interests`. One atomic statement, so two requests of one user
 * at the same moment cannot double-create or error, and no lock is needed. `change` describes the stored entry, not the tap.
 * The store does not check the id: the resolver does (`assertSettableFeatureId`), and refuses the bell id there, not here, because
 * `syncScoutNotificationInterest` (Story 16.11) calls this function with it. Hard delete: no `deleted_at`.
 */
export async function setFeatureInterestRow(
  executor: FeatureInterestExecutor,
  { userId, featureId, interested }: { userId: string; featureId: string; interested: boolean },
): Promise<FeatureInterestChange> {
  if (interested) {
    // `returning()` is empty on a conflict: that is the UNCHANGED case.
    const created = await executor.insert(featureInterests).values({ userId, featureId }).onConflictDoNothing().returning({ featureId: featureInterests.featureId });
    return created.length > 0 ? 'CREATED' : 'UNCHANGED';
  }
  const removed = await executor
    .delete(featureInterests)
    .where(and(eq(featureInterests.userId, userId), eq(featureInterests.featureId, featureId)))
    .returning({ featureId: featureInterests.featureId });
  return removed.length > 0 ? 'REMOVED' : 'UNCHANGED';
}

/** The caller's entries: one SELECT, ordered, known ids only (an id this version does not know is skipped). */
export async function listFeatureInterestIds(executor: FeatureInterestExecutor, userId: string): Promise<ComingSoonFeatureId[]> {
  const rows = await executor
    .select({ featureId: featureInterests.featureId })
    .from(featureInterests)
    .where(eq(featureInterests.userId, userId))
    .orderBy(asc(featureInterests.createdAt), asc(featureInterests.featureId));
  return rows.map((row) => row.featureId).filter(isComingSoonFeatureId);
}
