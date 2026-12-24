import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDisplayFromPrice } from './event-from-price.js';
import { computeFromPrice } from './event-tiers.js';

const TODAY = '2026-12-24';

test('the lowest positive price among every audience except VENDOR and SPONSOR', () => {
  const tiers = [
    { audience: 'PUBLIC' as const, price: 100000 },
    { audience: 'STUDENT' as const, price: 50000 },
    { audience: 'CHILD' as const, price: 30000 },
    { audience: 'VENDOR' as const, price: 1000 },
    { audience: 'SPONSOR' as const, price: 500 },
  ];
  assert.equal(computeDisplayFromPrice(tiers, TODAY), 30000);
});

test('free, unpriced and non-positive tiers never set it', () => {
  assert.equal(computeDisplayFromPrice([{ audience: 'PUBLIC', price: 0 }, { audience: 'PUBLIC' }, { audience: 'PUBLIC', price: -5 }], TODAY), null);
  assert.equal(computeDisplayFromPrice([{ audience: 'PUBLIC', price: 0 }, { audience: 'PUBLIC', price: 75000 }], TODAY), 75000);
});

test('an ended tier is skipped, a tier ending today counts, no end date counts', () => {
  assert.equal(computeDisplayFromPrice([{ audience: 'PUBLIC', price: 10000, endDate: '2026-12-23' }, { audience: 'PUBLIC', price: 20000 }], TODAY), 20000);
  assert.equal(computeDisplayFromPrice([{ audience: 'PUBLIC', price: 10000, endDate: TODAY }, { audience: 'PUBLIC', price: 20000 }], TODAY), 10000);
  assert.equal(computeDisplayFromPrice([{ audience: 'PUBLIC', price: 10000, endDate: '2026-12-31' }], TODAY), 10000);
});

test('null when there are no tiers or none qualifies', () => {
  assert.equal(computeDisplayFromPrice(null, TODAY), null);
  assert.equal(computeDisplayFromPrice(undefined, TODAY), null);
  assert.equal(computeDisplayFromPrice([], TODAY), null);
  assert.equal(computeDisplayFromPrice([{ audience: 'VENDOR', price: 5 }], TODAY), null);
});

test('computeFromPrice keeps its PUBLIC-only behaviour (the extraction merge still uses it)', () => {
  assert.equal(computeFromPrice([{ audience: 'STUDENT', price: 1 }, { audience: 'PUBLIC', price: 9 }]), 9);
});
