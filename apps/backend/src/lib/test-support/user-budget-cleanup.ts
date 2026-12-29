import { like, inArray } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';

// Test-only helper for the row-count ratchet (Story 0.51): a test that spends slots of a per-user budget (Story 17.3, `user-limit:` keys)
// removes the rows it created, by "rows created since the snapshot" (a dev database may hold real ones).
const PREFIX = 'user-limit:%';

export async function snapshotUserBudgetKeys(): Promise<Set<string>> {
  const rows = await db.select({ key: alertEmailRateLimits.key }).from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, PREFIX));
  return new Set(rows.map((row) => row.key));
}

export async function deleteUserBudgetRowsCreatedSince(before: Set<string>): Promise<void> {
  const rows = await db.select({ key: alertEmailRateLimits.key }).from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, PREFIX));
  const created = rows.map((row) => row.key).filter((key) => !before.has(key));
  if (created.length > 0) {
    await db.delete(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, created));
  }
}
