import { like, inArray } from 'drizzle-orm';
import { alertEmailRateLimits } from '@festgrid/database';
import { db } from '../../db/client.js';

// Test-only helper for the row-count ratchet (Story 0.51): a test that spends slots of the registration-contact budget (Story 12.10) removes
// the `ip-limit:registration-contact` rows it created, by "rows created since the snapshot" (a dev database may hold real ones).
// Tier rows are `ip-limit:registration-contact-<minutes>m:<hash>` (part A2); the pattern also covers the one-window rows of part A.
const PREFIX = 'ip-limit:registration-contact%';

export async function snapshotRegistrationContactBudgetKeys(): Promise<Set<string>> {
  const rows = await db.select({ key: alertEmailRateLimits.key }).from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, PREFIX));
  return new Set(rows.map((row) => row.key));
}

export async function deleteRegistrationContactBudgetRowsCreatedSince(before: Set<string>): Promise<void> {
  const rows = await db.select({ key: alertEmailRateLimits.key }).from(alertEmailRateLimits).where(like(alertEmailRateLimits.key, PREFIX));
  const created = rows.map((row) => row.key).filter((key) => !before.has(key));
  if (created.length > 0) {
    await db.delete(alertEmailRateLimits).where(inArray(alertEmailRateLimits.key, created));
  }
}
