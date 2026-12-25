import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';

/** The one connection, or a transaction opened on it (`markDiscoveryInputsChanged` runs in either). */
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * Story 15.3 (AD-66 rule 1, AD-67 rule 7, contracts section 2.5): the one writer of `user_discovery_state` for the "inputs changed" mark.
 * It upserts the row (a missing row is inserted, so a later reader sees the mark after the bucket's `generated_at`) and sets
 * `inputs_changed_at` to `at`, keeping a later stored value. Called by clear history (this story), the saved-location writers (15.5) and
 * the personalization switch and reset (15.10); never by the `keepViewHistory` switch, a favorite, a calendar addition, a read or Not
 * interested. Pass a transaction to make the mark atomic with the change that caused it.
 */
export async function markDiscoveryInputsChanged(executor: Db | Tx, userId: string, at: Date): Promise<void> {
  const atIso = at.toISOString();
  await executor.execute(sql`
    INSERT INTO user_discovery_state (user_id, inputs_changed_at, created_at, updated_at)
    VALUES (${userId}::uuid, ${atIso}::timestamptz, ${atIso}::timestamptz, ${atIso}::timestamptz)
    ON CONFLICT (user_id) DO UPDATE SET
      inputs_changed_at = GREATEST(user_discovery_state.inputs_changed_at, excluded.inputs_changed_at),
      updated_at = excluded.updated_at
  `);
}
