import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { evaluateConsentStatus, type ConsentRow } from './evaluate-consent-status.js';
import { CONSENT_KINDS } from './consent-kinds.js';
import { CURRENT_LEGAL_VERSION } from './legal-version.js';

const WITHDRAWN = new Date('2026-12-27T00:00:00Z');
const row = (kind: ConsentRow['kind'], legalVersion: number, withdrawnAt: Date | null = null): ConsentRow => ({ kind, legalVersion, withdrawnAt });
const status = (rows: ConsentRow[], currentVersion = 3) => evaluateConsentStatus({ rows, currentVersion });

describe('constants', () => {
  it('CURRENT_LEGAL_VERSION is a positive integer', () => {
    assert.ok(Number.isInteger(CURRENT_LEGAL_VERSION) && CURRENT_LEGAL_VERSION >= 1);
  });
  it('CONSENT_KINDS holds the two kinds', () => {
    assert.deepEqual([...CONSENT_KINDS], ['TERMS', 'PERSONALIZATION']);
  });
});

describe('evaluateConsentStatus', () => {
  it('no rows: nothing accepted, the version is echoed', () => {
    assert.deepEqual(status([]), { legalVersion: 3, termsAccepted: false, personalizationConsented: false });
  });
  it('a TERMS row at the current version accepts', () => {
    assert.equal(status([row('TERMS', 3)]).termsAccepted, true);
  });
  it('a TERMS row at a higher version accepts (a rollback of the constant asks nobody again)', () => {
    assert.equal(status([row('TERMS', 4)]).termsAccepted, true);
  });
  it('a TERMS row at a lower version does not accept', () => {
    assert.equal(status([row('TERMS', 2)]).termsAccepted, false);
  });
  it('a withdrawn TERMS row does not accept', () => {
    assert.equal(status([row('TERMS', 3, WITHDRAWN)]).termsAccepted, false);
  });
  it('an old row plus a current row accepts', () => {
    assert.equal(status([row('TERMS', 1), row('TERMS', 3)]).termsAccepted, true);
  });
  it('an active PERSONALIZATION row consents, at any version', () => {
    assert.equal(status([row('PERSONALIZATION', 1)]).personalizationConsented, true);
  });
  it('a withdrawn PERSONALIZATION row does not consent', () => {
    assert.equal(status([row('PERSONALIZATION', 3, WITHDRAWN)]).personalizationConsented, false);
  });
  it('the kinds are independent', () => {
    assert.deepEqual(status([row('PERSONALIZATION', 3)]), { legalVersion: 3, termsAccepted: false, personalizationConsented: true });
    assert.deepEqual(status([row('TERMS', 3)]), { legalVersion: 3, termsAccepted: true, personalizationConsented: false });
    assert.deepEqual(status([row('TERMS', 3), row('PERSONALIZATION', 3)]), { legalVersion: 3, termsAccepted: true, personalizationConsented: true });
  });
});
