import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LocationDetails } from '@festgrid/shared-types';
import { decidePinRepair, type PinRepairInput } from './decide-pin-repair.js';

// Made-up points only.
const OLD = { latitude: -7.0, longitude: 110.0 };
const NEW_DETAILS: LocationDetails = { coordinates: { latitude: -6.5, longitude: 109.5 }, city: 'Kota Contohan', confidence: 1, matchType: 'full_match' };
const DEFAULT_DETAILS: LocationDetails = { coordinates: { latitude: -5.5, longitude: 108.5 }, city: 'Kota Standar' };

function input(overrides: Partial<PinRepairInput> = {}): PinRepairInput {
  return {
    protectedByCorrection: false,
    source: { text: 'Gedung Fiktif, Kota Contohan', keywords: ['Gedung Fiktif', 'Kota Contohan'] },
    storedCoordinates: OLD,
    ladder: { resolution: 'kw1', details: NEW_DETAILS },
    decidingAccount: null,
    ...overrides,
  };
}

describe('decidePinRepair: a text', () => {
  it('replaces the pin when the ladder found another point, all four columns together', () => {
    const decision = decidePinRepair(input());
    assert.equal(decision.outcome, 'replaced');
    assert.deepEqual(decision.after, { locationDetails: NEW_DETAILS, latitude: -6.5, longitude: 109.5, locationResolution: 'kw1' });
  });

  for (const step of ['kw1', 'kw2', 'fb1', 'fb2'] as const) {
    it(`records the step ${step} as the resolution`, () => {
      assert.equal(decidePinRepair(input({ ladder: { resolution: step, details: NEW_DETAILS } })).after?.locationResolution, step);
    });
  }

  it('calls it unchanged (still written) when the point is the same to five decimals', () => {
    const near = { latitude: -6.500004, longitude: 109.500004 };
    const decision = decidePinRepair(input({ storedCoordinates: near }));
    assert.equal(decision.outcome, 'unchanged');
    assert.equal(decision.after?.locationDetails, NEW_DETAILS);
    assert.equal(decision.after?.locationResolution, 'kw1');
  });

  it('compares by difference, not by text: a tiny negative value and zero are the same point (review round 2)', () => {
    const origin: LocationDetails = { coordinates: { latitude: 0, longitude: 0 }, city: 'Kota Contohan', confidence: 1, matchType: 'full_match' };
    const decision = decidePinRepair(input({ ladder: { resolution: 'kw1', details: origin }, storedCoordinates: { latitude: -0.000001, longitude: 0.000001 } }));
    assert.equal(decision.outcome, 'unchanged');
  });

  it('calls a point that differs at the fifth decimal replaced', () => {
    assert.equal(decidePinRepair(input({ storedCoordinates: { latitude: -6.50002, longitude: 109.5 } })).outcome, 'replaced');
  });

  it('replaces when no point is stored', () => {
    assert.equal(decidePinRepair(input({ storedCoordinates: null })).outcome, 'replaced');
  });

  it('clears the pin with resolution none when the ladder ran to the end and found nothing', () => {
    const decision = decidePinRepair(input({ ladder: { resolution: 'none' } }));
    assert.equal(decision.outcome, 'cleared');
    assert.deepEqual(decision.after, { locationDetails: null, latitude: null, longitude: null, locationResolution: 'none' });
  });

  it('treats a found step without details as nothing found', () => {
    assert.equal(decidePinRepair(input({ ladder: { resolution: 'kw1' } })).outcome, 'cleared');
  });

  it('writes nothing when the lookup was skipped (an outage or a spent cap is not "found nothing")', () => {
    const decision = decidePinRepair(input({ ladder: { resolution: 'skipped' } }));
    assert.deepEqual(decision, { outcome: 'unresolved', after: null });
  });

  it('writes nothing when no answer exists yet', () => {
    assert.deepEqual(decidePinRepair(input({ ladder: null })), { outcome: 'unresolved', after: null });
  });

  it('leaves an online-only text to part 2, whatever the answer', () => {
    assert.deepEqual(decidePinRepair(input({ source: { text: 'Zoom Meeting' } })), { outcome: 'online-left-to-part-2', after: null });
    assert.equal(decidePinRepair(input({ source: { text: 'Channel Fiktif', keywords: ['YouTube'] }, ladder: null })).outcome, 'online-left-to-part-2');
  });

  it('keeps a hybrid text with a venue in the geocoding path', () => {
    assert.equal(decidePinRepair(input({ source: { text: 'Online dan di Gedung Fiktif' } })).outcome, 'replaced');
  });
});

describe('decidePinRepair: protection', () => {
  it('never touches a protected schedule, with or without a text', () => {
    assert.deepEqual(decidePinRepair(input({ protectedByCorrection: true })), { outcome: 'protected', after: null });
    assert.equal(decidePinRepair(input({ protectedByCorrection: true, source: null })).outcome, 'protected');
  });
});

describe('decidePinRepair: no text (Story 11.19 rule)', () => {
  const organizer = { accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED', defaultLocation: DEFAULT_DETAILS } as const;

  it('inherits the stored default of a confirmed organizer, with resolution account_default', () => {
    const decision = decidePinRepair(input({ source: null, ladder: null, decidingAccount: organizer }));
    assert.equal(decision.outcome, 'inherited');
    assert.deepEqual(decision.after, { locationDetails: DEFAULT_DETAILS, latitude: -5.5, longitude: 108.5, locationResolution: 'account_default' });
  });

  it('clears the pin and keeps the resolution null for every account that does not qualify', () => {
    const others = [
      { accountType: 'CURATOR_GUIDE', accountTypeStatus: 'CONFIRMED' },
      { accountType: 'PERSONAL', accountTypeStatus: 'CONFIRMED' },
      { accountType: null, accountTypeStatus: null },
      { accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'AWAITING_APPROVAL' },
    ] as const;
    for (const account of others) {
      const decision = decidePinRepair(input({ source: null, ladder: null, decidingAccount: { ...account, defaultLocation: DEFAULT_DETAILS } }));
      assert.equal(decision.outcome, 'cleared');
      assert.deepEqual(decision.after, { locationDetails: null, latitude: null, longitude: null, locationResolution: null });
    }
  });

  it('clears the pin when the organizer has no default with coordinates', () => {
    assert.equal(decidePinRepair(input({ source: null, decidingAccount: { ...organizer, defaultLocation: null } })).outcome, 'cleared');
    assert.equal(decidePinRepair(input({ source: null, decidingAccount: { accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' } })).outcome, 'cleared');
  });

  it('clears the pin when the deciding account cannot be found', () => {
    assert.equal(decidePinRepair(input({ source: null, decidingAccount: null })).outcome, 'cleared');
  });
});

describe('decidePinRepair: purity', () => {
  it('does not change its input', () => {
    const given = input();
    const copy = structuredClone(given);
    decidePinRepair(given);
    assert.deepEqual(given, copy);
  });
});
