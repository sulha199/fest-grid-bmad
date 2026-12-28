import { inArray } from 'drizzle-orm';
import { userConsents } from '@festgrid/database';
import { db } from '../../db/client.js';

// Test-only helper for the row-count ratchet (Story 17.1): a test that writes a consent row for a SEEDED user (the two fake-auth accounts have a
// TERMS row of the seed) must delete what it made and never a row that already existed, so cleanup is by "rows created since the snapshot".
// A user a test creates itself takes its rows with it (the foreign key cascades).

/** Ids of the rows that exist now. Call before the test acts as a seeded user. */
export async function snapshotUserConsentIds(): Promise<Set<string>> {
  const rows = await db.select({ id: userConsents.id }).from(userConsents);
  return new Set(rows.map((row) => row.id));
}

/** Delete only the rows created since `before` was snapshotted. */
export async function deleteUserConsentsCreatedSince(before: Set<string>): Promise<void> {
  const rows = await db.select({ id: userConsents.id }).from(userConsents);
  const created = rows.map((row) => row.id).filter((id) => !before.has(id));
  if (created.length > 0) await db.delete(userConsents).where(inArray(userConsents.id, created));
}
