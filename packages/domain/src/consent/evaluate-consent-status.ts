import type { ConsentKind } from './consent-kinds.js';

export type ConsentRow = { kind: ConsentKind; legalVersion: number; withdrawnAt: Date | null };

export type ConsentStatus = { legalVersion: number; termsAccepted: boolean; personalizationConsented: boolean };

/**
 * Story 17.1 (AD-76 rule 1): what the API says about a user's consent. `termsAccepted` needs an active `TERMS` row whose version is at least the
 * current one (so a rollback of the constant never asks users again); `personalizationConsented` needs an active `PERSONALIZATION` row of any version.
 */
export function evaluateConsentStatus(args: { rows: readonly ConsentRow[]; currentVersion: number }): ConsentStatus {
  const { rows, currentVersion } = args;
  const active = rows.filter((row) => row.withdrawnAt === null);
  return {
    legalVersion: currentVersion,
    termsAccepted: active.some((row) => row.kind === 'TERMS' && row.legalVersion >= currentVersion),
    personalizationConsented: active.some((row) => row.kind === 'PERSONALIZATION'),
  };
}
