import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { userConsents, users } from '@festgrid/database';
import { CONSENT_KINDS, CURRENT_LEGAL_VERSION } from '@festgrid/domain/consent';
import { db } from '../../db/client.js';
import { activatePersonalizationConsent, hasActivePersonalizationConsent, readConsentRows, recordTermsAcceptance, withdrawPersonalizationConsent } from './consent-store.js';

// Story 17.1 (AD-76 rule 3): the one writer of `user_consents`, on the real test database. Each case runs in a transaction that is rolled back.

class Rollback extends Error {}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function inRolledBackTransaction(work: (tx: Tx, userId: string) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ email: `consent-store-${randomUUID()}@example.test`, name: 'Consent store', role: 'user' }).returning();
      await work(tx, user.id);
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
}

const T0 = new Date('2036-05-10T05:00:00Z');
const T1 = new Date('2036-05-10T06:00:00Z');

test('the CHECK of the table lists exactly the kinds of the domain constant', async () => {
  const [row] = (await db.execute(sql`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'user_consents_kind_check'`)) as unknown as { def: string }[];
  const listed = [...row.def.matchAll(/'([A-Z_]+)'/g)].map((match) => match[1]).sort();
  assert.deepEqual(listed, [...CONSENT_KINDS].sort());
});

test('recordTermsAcceptance: one row with the version and the time; the same version again writes nothing and does not fail', async () => {
  await inRolledBackTransaction(async (tx, userId) => {
    assert.equal(await recordTermsAcceptance(tx, userId, CURRENT_LEGAL_VERSION, T0), true);
    assert.equal(await recordTermsAcceptance(tx, userId, CURRENT_LEGAL_VERSION, T1), false, 'idempotent');
    const rows = await tx.select().from(userConsents).where(eq(userConsents.userId, userId));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].kind, 'TERMS');
    assert.equal(rows[0].legalVersion, CURRENT_LEGAL_VERSION);
    assert.equal(rows[0].acceptedAt.getTime(), T0.getTime(), 'the first time is kept');
    assert.equal(rows[0].withdrawnAt, null);
  });
});

test('recordTermsAcceptance: a new version adds a row and the old one stays', async () => {
  await inRolledBackTransaction(async (tx, userId) => {
    await recordTermsAcceptance(tx, userId, 1, T0);
    assert.equal(await recordTermsAcceptance(tx, userId, 2, T1), true);
    const rows = await readConsentRows(tx, userId);
    assert.deepEqual(rows.map((row) => row.legalVersion).sort(), [1, 2]);
  });
});

test('activatePersonalizationConsent: one active row per user whatever the version; withdraw then activate writes a new one and keeps the old', async () => {
  await inRolledBackTransaction(async (tx, userId) => {
    assert.equal(await hasActivePersonalizationConsent(tx, userId), false);
    assert.equal(await activatePersonalizationConsent(tx, userId, 1, T0), true);
    assert.equal(await hasActivePersonalizationConsent(tx, userId), true);
    assert.equal(await activatePersonalizationConsent(tx, userId, 1, T1), false, 'same version: nothing');
    assert.equal(await activatePersonalizationConsent(tx, userId, 2, T1), false, 'another version never makes a second active row');
    assert.equal(await withdrawPersonalizationConsent(tx, userId, T1), true);
    assert.equal(await withdrawPersonalizationConsent(tx, userId, T1), false, 'a repeated withdrawal changes nothing');
    assert.equal(await hasActivePersonalizationConsent(tx, userId), false);
    assert.equal(await activatePersonalizationConsent(tx, userId, 2, T1), true, 'on again writes a new row');
    const rows = await tx.select().from(userConsents).where(eq(userConsents.userId, userId));
    assert.equal(rows.length, 2);
    const withdrawn = rows.find((row) => row.withdrawnAt !== null);
    assert.equal(withdrawn?.withdrawnAt?.getTime(), T1.getTime());
    assert.equal(withdrawn?.legalVersion, 1);
  });
});

test('withdrawPersonalizationConsent never touches a TERMS row or another user', async () => {
  await inRolledBackTransaction(async (tx, userId) => {
    const [other] = await tx.insert(users).values({ email: `consent-store-other-${randomUUID()}@example.test`, name: 'Other', role: 'user' }).returning();
    await recordTermsAcceptance(tx, userId, 1, T0);
    await activatePersonalizationConsent(tx, other.id, 1, T0);
    assert.equal(await withdrawPersonalizationConsent(tx, userId, T1), false);
    assert.equal((await readConsentRows(tx, userId))[0].withdrawnAt, null);
    assert.equal(await hasActivePersonalizationConsent(tx, other.id), true);
  });
});
