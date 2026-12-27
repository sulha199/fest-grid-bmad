import { eq } from 'drizzle-orm';
import { userSettings } from '@festgrid/database';
import { db } from '../../db/client.js';
import { readDiscoverySettings } from '../user-settings/read-discovery-settings.js';
import { deleteAllNotInterested } from './not-interested-writers.js';
import { deleteUserBucket } from './user-bucket-store.js';
import { lockUserDiscoveryState, markDiscoveryInputsChanged, resetDiscoveryState } from './user-discovery-state.js';

/**
 * Story 15.10 (AD-68 rule 2, AD-64 rule 4, AD-66 rules 1 and 6, contracts 2.5 and 4.5): the two controls over a user's personalization.
 * Each runs in ONE `db.transaction`, every statement on `tx` (the API's `db` is one connection: a read through `db` inside an open transaction
 * waits for it forever), and takes `lockUserDiscoveryState` first: the same lock the bucket writer takes, so a build in flight and a switch or a
 * reset are serialized. Neither reads the server switch or `process.env`: an opt-out and a deletion are accepted whatever the switch says.
 * This file writes no discovery table itself; the deletes and the state write go through their writer files. The logs hold the action and the
 * duration only: no user id, no event id, no count (a count of a user's marks is a profile signal).
 */

export type PersonalizationFailureStep = 'SETTINGS_AFTER_MARK' | 'RESET_AFTER_STATE';
let failureForTest: PersonalizationFailureStep | null = null;
/** Test seam: makes the last statement of one transaction fail (after it ran), to prove that nothing is left half done. `null` removes it. */
export function setPersonalizationFailureForTest(step: PersonalizationFailureStep | null): void {
  failureForTest = step;
}

export type PersonalizationSettingsFields = {
  hidePastEventsAfterDays?: number | null;
  pushNotificationsEnabled?: boolean | null;
  keepViewHistory?: boolean | null;
  personalizationEnabled: boolean;
};

/**
 * AC 2: the settings write of a call that carries `personalizationEnabled`. Order: lock, read the stored value, update the fields the caller sent,
 * and when the new value is `false` delete the user's bucket (every time: a repeated off leaves none); when the value changed (on to off or off to
 * on) set `inputs_changed_at` (a repeat of the same value sets nothing). Turning it on builds nothing: the next first read builds inline.
 * Returns the stored `user_settings` row. The caller has validated the fields and made sure the row exists.
 */
export async function updateSettingsWithPersonalization(args: { userId: string; now: Date; fields: PersonalizationSettingsFields }) {
  const { userId, now, fields } = args;
  const started = Date.now();
  const outcome = await db.transaction(async (tx) => {
    await lockUserDiscoveryState(tx, userId);
    const before = await readDiscoverySettings(userId, tx);
    const updateData: Partial<typeof userSettings.$inferInsert> = { updatedAt: now, personalizationEnabled: fields.personalizationEnabled };
    if (fields.hidePastEventsAfterDays !== undefined && fields.hidePastEventsAfterDays !== null) updateData.hidePastEventsAfterDays = fields.hidePastEventsAfterDays;
    if (fields.pushNotificationsEnabled !== undefined && fields.pushNotificationsEnabled !== null) updateData.pushNotificationsEnabled = fields.pushNotificationsEnabled;
    if (fields.keepViewHistory !== undefined && fields.keepViewHistory !== null) updateData.keepViewHistory = fields.keepViewHistory;
    const [row] = await tx.update(userSettings).set(updateData).where(eq(userSettings.userId, userId)).returning();
    // No settings row to update: throw here so the transaction rolls back (nothing deleted, nothing marked) instead of committing and returning nothing.
    if (!row) throw new Error('personalization: the settings row does not exist');
    if (!fields.personalizationEnabled) await deleteUserBucket(tx, userId);
    const changed = before.personalizationEnabled !== fields.personalizationEnabled;
    if (changed) await markDiscoveryInputsChanged(tx, userId, now);
    if (failureForTest === 'SETTINGS_AFTER_MARK') throw new Error('personalization failure injected for a test');
    return { row, action: changed ? (fields.personalizationEnabled ? 'ON' : 'OFF') : 'UNCHANGED' };
  });
  console.log(JSON.stringify({ event: 'discovery_personalization_changed', action: outcome.action, durationMs: Date.now() - started }));
  return outcome.row;
}

/**
 * AC 5 (FR153): the reset. Lock, delete the bucket, delete the user's Not interested marks, then one state write (`reset_at` and `inputs_changed_at`
 * to `now`, the discovered record emptied). History, favorites, calendar, saved locations, the budget columns, the setting and the anonymous
 * bucket are untouched; it spends no on-demand slot and is idempotent. Returns `true`.
 */
export async function resetPersonalization(args: { userId: string; now: Date }): Promise<boolean> {
  const { userId, now } = args;
  const started = Date.now();
  await db.transaction(async (tx) => {
    await lockUserDiscoveryState(tx, userId);
    await deleteUserBucket(tx, userId);
    await deleteAllNotInterested(tx, userId);
    await resetDiscoveryState(tx, userId, now);
    if (failureForTest === 'RESET_AFTER_STATE') throw new Error('personalization failure injected for a test');
  });
  console.log(JSON.stringify({ event: 'discovery_personalization_reset', durationMs: Date.now() - started }));
  return true;
}
