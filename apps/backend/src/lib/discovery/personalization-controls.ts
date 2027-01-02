import { eq } from 'drizzle-orm';
import { userSettings } from '@festgrid/database';
import { CURRENT_LEGAL_VERSION } from '@festgrid/domain/consent';
import { db } from '../../db/client.js';
import { activatePersonalizationConsent, hasActivePersonalizationConsent, logConsentRefused, withdrawPersonalizationConsent } from '../consent/consent-store.js';
import { newUserSettingsValues } from '../user-settings/new-user-settings-values.js';
import { readDiscoverySettings, type DiscoverySettings } from '../user-settings/read-discovery-settings.js';
import { deleteAllNotInterested } from './not-interested-writers.js';
import { deleteUserBucket } from './user-bucket-store.js';
import { lockUserDiscoveryState, markDiscoveryInputsChanged, resetDiscoveryState, type Tx } from './user-discovery-state.js';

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
  /** Story 17.1 (AD-76 rule 3): the 18+ confirmation of this call. Never stored on its own. */
  adultConfirmed?: boolean | null;
};

/** Story 17.1 (AD-76 rules 3 and 4): personalization "on" without the 18+ confirmation and without an active consent. Mapped to `CONSENT_REQUIRED`. */
export class ConsentRequiredError extends Error {
  constructor() {
    super('Personalization needs the 18+ confirmation and your consent.');
    this.name = 'ConsentRequiredError';
  }
}

/**
 * Story 17.1 (AD-76 rules 3 and 4): the ONE step that sets `personalization_enabled` and its consent record, used by `updateSettingsWithPersonalization`
 * and by `acceptConsent` (never copied). The caller holds the user's discovery lock (first statement of its transaction) and passes the stored
 * value it read after it. Order: on needs `adultConfirmed: true` or an active consent, else `ConsentRequiredError` BEFORE any write; the update of
 * the fields; on: the PERSONALIZATION row unless one is active; off: the bucket delete (every time) and the consent withdrawal (a repeat withdraws
 * nothing); the "inputs changed" mark only when the value changed. Every statement runs on `tx`.
 */
export async function applyPersonalizationChange(
  tx: Tx,
  args: { userId: string; now: Date; before: DiscoverySettings; personalizationEnabled: boolean; adultConfirmed?: boolean | null; fields?: Omit<PersonalizationSettingsFields, 'personalizationEnabled' | 'adultConfirmed'>; createRowIfMissing?: boolean },
) {
  const { userId, now, before, personalizationEnabled, adultConfirmed } = args;
  const fields = args.fields ?? {};
  // The refusal comes first, inside the transaction after the lock and the read: a refused call leaves nothing to roll back.
  const consentActive = personalizationEnabled ? await hasActivePersonalizationConsent(tx, userId) : false;
  if (personalizationEnabled && adultConfirmed !== true && !consentActive) throw new ConsentRequiredError();
  // `createRowIfMissing`: the row is created here, after the refusal and inside the transaction, so a refused call leaves no row behind.
  // Without it a missing row is an error (the check below).
  if (args.createRowIfMissing) await tx.insert(userSettings).values(newUserSettingsValues(userId)).onConflictDoNothing();
  const updateData: Partial<typeof userSettings.$inferInsert> = { updatedAt: now, personalizationEnabled };
  if (fields.hidePastEventsAfterDays !== undefined && fields.hidePastEventsAfterDays !== null) updateData.hidePastEventsAfterDays = fields.hidePastEventsAfterDays;
  if (fields.pushNotificationsEnabled !== undefined && fields.pushNotificationsEnabled !== null) updateData.pushNotificationsEnabled = fields.pushNotificationsEnabled;
  if (fields.keepViewHistory !== undefined && fields.keepViewHistory !== null) updateData.keepViewHistory = fields.keepViewHistory;
  const [row] = await tx.update(userSettings).set(updateData).where(eq(userSettings.userId, userId)).returning();
  // No settings row to update: throw here so the transaction rolls back (nothing deleted, nothing marked) instead of committing and returning nothing.
  if (!row) throw new Error('personalization: the settings row does not exist');
  if (personalizationEnabled) {
    if (!consentActive) await activatePersonalizationConsent(tx, userId, CURRENT_LEGAL_VERSION, now);
  } else {
    await deleteUserBucket(tx, userId);
    await withdrawPersonalizationConsent(tx, userId, now);
  }
  const changed = before.personalizationEnabled !== personalizationEnabled;
  if (changed) await markDiscoveryInputsChanged(tx, userId, now);
  return { row, changed };
}

/**
 * AC 2: the settings write of a call that carries `personalizationEnabled`. Order: lock, read the stored value, then `applyPersonalizationChange` (the
 * refusal of Story 17.1, the update of the fields the caller sent, the consent row on or the bucket delete and the consent withdrawal off, the
 * `inputs_changed_at` mark when the value changed). Turning it on builds nothing: the next first read builds inline.
 * Returns the stored `user_settings` row. The caller has validated the fields; with `createRowIfMissing` the settings row is created inside the transaction after the refusal check, else a missing row throws.
 */
export async function updateSettingsWithPersonalization(args: { userId: string; now: Date; fields: PersonalizationSettingsFields; createRowIfMissing?: boolean }) {
  const { userId, now, fields, createRowIfMissing } = args;
  const started = Date.now();
  let outcome: { row: Awaited<ReturnType<typeof applyPersonalizationChange>>['row']; action: string };
  try {
    outcome = await db.transaction(async (tx) => {
      await lockUserDiscoveryState(tx, userId);
      const before = await readDiscoverySettings(userId, tx);
      const { row, changed } = await applyPersonalizationChange(tx, { userId, now, before, personalizationEnabled: fields.personalizationEnabled, adultConfirmed: fields.adultConfirmed, fields, createRowIfMissing });
      if (failureForTest === 'SETTINGS_AFTER_MARK') throw new Error('personalization failure injected for a test');
      return { row, action: changed ? (fields.personalizationEnabled ? 'ON' : 'OFF') : 'UNCHANGED' };
    });
  } catch (err) {
    if (err instanceof ConsentRequiredError) logConsentRefused(started);
    throw err;
  }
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
