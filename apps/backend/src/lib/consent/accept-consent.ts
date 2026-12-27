import { CURRENT_LEGAL_VERSION, evaluateConsentStatus, type ConsentStatus } from '@festgrid/domain/consent';
import { db } from '../../db/client.js';
import { applyPersonalizationChange, ConsentRequiredError } from '../discovery/personalization-controls.js';
import { lockUserDiscoveryState } from '../discovery/user-discovery-state.js';
import { readDiscoverySettings } from '../user-settings/read-discovery-settings.js';
import { logConsentRefused, readConsentRows, recordTermsAcceptance } from './consent-store.js';

/**
 * Story 17.1 (AD-76 rules 1 to 4): the one transaction of `Mutation.acceptConsent`, and the read of `Query.myConsentStatus`.
 * Every statement runs on `tx`. An answer about personalization (`true` or `false`) takes the user's discovery lock first (the rule of Story 15.10:
 * the lock is the first statement wherever `personalization_enabled` can change) and goes through the same step as `updateUserSettings`; terms only
 * (`null`) takes no lock and creates no `user_discovery_state` row. The server switch and `process.env` are not read. The logs hold the action
 * and the duration only: no user id, no version history, no count.
 */

/** The version the user accepted is not the current one: the web reloads the status. */
export class LegalVersionMismatchError extends Error {
  constructor() {
    super('The legal documents changed. Reload and accept the current version.');
    this.name = 'LegalVersionMismatchError';
  }
}

export type ConsentFailureStep = 'ACCEPT_AFTER_TERMS';
let failureForTest: ConsentFailureStep | null = null;
/** Test seam: makes the last statement of the accept transaction fail (after it ran), to prove that nothing is left half done. `null` removes it. */
export function setConsentFailureForTest(step: ConsentFailureStep | null): void {
  failureForTest = step;
}

/** `Query.myConsentStatus`: one read, evaluated by the pure function of `packages/domain`. */
export async function readConsentStatus(userId: string): Promise<ConsentStatus> {
  const rows = await readConsentRows(db, userId);
  return evaluateConsentStatus({ rows, currentVersion: CURRENT_LEGAL_VERSION });
}

export type AcceptConsentArgs = {
  userId: string;
  now: Date;
  legalVersion: number;
  personalization: boolean | null | undefined;
  adultConfirmed: boolean | null | undefined;
};

/**
 * AC 3 and 4: accept the current terms and, when the answer says so, turn personalization on or off, in ONE transaction. The call fails with
 * `LegalVersionMismatch` before any statement when `legalVersion` is not the current one. Returns the new status.
 */
export async function acceptConsent(args: AcceptConsentArgs): Promise<ConsentStatus> {
  const { userId, now, legalVersion, personalization, adultConfirmed } = args;
  const started = Date.now();
  if (legalVersion !== CURRENT_LEGAL_VERSION) {
    logConsentRefused(started);
    throw new LegalVersionMismatchError();
  }
  let outcome: { action: string; status: ConsentStatus };
  try {
    outcome = await db.transaction(async (tx) => {
      let action = 'ACCEPTED';
      if (personalization !== null && personalization !== undefined) {
        await lockUserDiscoveryState(tx, userId);
        const before = await readDiscoverySettings(userId, tx);
        const change = await applyPersonalizationChange(tx, { userId, now, before, personalizationEnabled: personalization, adultConfirmed, createRowIfMissing: true });
        if (change.changed) action = personalization ? 'PERSONALIZATION_ON' : 'PERSONALIZATION_OFF';
      }
      await recordTermsAcceptance(tx, userId, legalVersion, now);
      if (failureForTest === 'ACCEPT_AFTER_TERMS') throw new Error('consent failure injected for a test');
      const rows = await readConsentRows(tx, userId);
      return { action, status: evaluateConsentStatus({ rows, currentVersion: CURRENT_LEGAL_VERSION }) };
    });
  } catch (err) {
    if (err instanceof ConsentRequiredError) logConsentRefused(started);
    throw err;
  }
  console.log(JSON.stringify({ event: 'consent_changed', action: outcome.action, durationMs: Date.now() - started }));
  return outcome.status;
}
