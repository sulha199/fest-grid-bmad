import { and, eq, isNull, sql } from 'drizzle-orm';
import { userConsents } from '@festgrid/database';
import type { ConsentRow } from '@festgrid/domain/consent';
import type { db } from '../../db/client.js';
import type { Tx } from '../discovery/user-discovery-state.js';

/**
 * Story 17.1 (AD-76 rule 3, AD-69 rule 1): the ONE writer of `user_consents` (insert and update), and its reads. A source-scan ratchet
 * (`user-consents-single-writer.ratchet.test.ts`) fails if another production file writes the table. Every function takes the transaction
 * (`tx`) of its caller: the API's `db` is one connection, so a statement through `db` inside an open transaction waits for it forever.
 * The time is a parameter (the request time), never `now()` in SQL. Nothing here logs: a log line never carries a user id or a history.
 */

/** Reads every row of one user (active and withdrawn): the input of `evaluateConsentStatus`. One statement, served by `idx_user_consents_user_id`. Never creates a row. */
export async function readConsentRows(executor: Pick<typeof db, 'select'>, userId: string): Promise<ConsentRow[]> {
  return executor
    .select({ kind: userConsents.kind, legalVersion: userConsents.legalVersion, withdrawnAt: userConsents.withdrawnAt })
    .from(userConsents)
    .where(eq(userConsents.userId, userId));
}

/**
 * One `TERMS` row for `legalVersion` at `now`. Idempotent: the partial unique index (one active row per user, kind and version) turns a second
 * call for the same version into no write and no error. An older version's row stays (history is kept). Returns whether a row was written.
 */
export async function recordTermsAcceptance(tx: Tx, userId: string, legalVersion: number, now: Date): Promise<boolean> {
  const inserted = await tx
    .insert(userConsents)
    .values({ userId, kind: 'TERMS', legalVersion, acceptedAt: now })
    .onConflictDoNothing({ target: [userConsents.userId, userConsents.kind, userConsents.legalVersion], where: sql`withdrawn_at IS NULL` })
    .returning({ id: userConsents.id });
  return inserted.length > 0;
}

/** True when the user has an ACTIVE `PERSONALIZATION` row (any version). */
export async function hasActivePersonalizationConsent(tx: Tx, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: userConsents.id })
    .from(userConsents)
    .where(and(eq(userConsents.userId, userId), eq(userConsents.kind, 'PERSONALIZATION'), isNull(userConsents.withdrawnAt)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Writes the `PERSONALIZATION` row (`legalVersion`, `now`) unless an active one already exists, whatever its version (one active row per user:
 * a different version never makes a second one). The caller holds the user's discovery lock, which serializes two calls of one user; the
 * unique index is the net under it. Returns whether a row was written.
 */
export async function activatePersonalizationConsent(tx: Tx, userId: string, legalVersion: number, now: Date): Promise<boolean> {
  // One statement: the NOT EXISTS is the cross-version rule, the conflict clause is the net of the partial unique index.
  const inserted = (await tx.execute(sql`
    INSERT INTO user_consents (user_id, kind, legal_version, accepted_at)
    SELECT ${userId}::uuid, 'PERSONALIZATION', ${legalVersion}::integer, ${now.toISOString()}::timestamptz
    WHERE NOT EXISTS (SELECT 1 FROM user_consents WHERE user_id = ${userId}::uuid AND kind = 'PERSONALIZATION' AND withdrawn_at IS NULL)
    ON CONFLICT (user_id, kind, legal_version) WHERE withdrawn_at IS NULL DO NOTHING
    RETURNING id
  `)) as unknown as unknown[];
  return inserted.length > 0;
}

/** Sets `withdrawn_at` (`now`) on the user's active `PERSONALIZATION` row. A repeat finds none and writes nothing. Returns whether a row changed. */
export async function withdrawPersonalizationConsent(tx: Tx, userId: string, now: Date): Promise<boolean> {
  const updated = await tx
    .update(userConsents)
    .set({ withdrawnAt: now })
    .where(and(eq(userConsents.userId, userId), eq(userConsents.kind, 'PERSONALIZATION'), isNull(userConsents.withdrawnAt)))
    .returning({ id: userConsents.id });
  return updated.length > 0;
}

/** AC 13: the log line of a refused call (`CONSENT_REQUIRED` or `LEGAL_VERSION_MISMATCH`): the action and the duration only, no user id, no version. */
export function logConsentRefused(started: number): void {
  console.log(JSON.stringify({ event: 'consent_changed', action: 'REFUSED', durationMs: Date.now() - started }));
}
