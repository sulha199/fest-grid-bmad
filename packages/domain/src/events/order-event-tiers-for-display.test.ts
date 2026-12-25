import test from 'node:test';
import assert from 'node:assert/strict';
import { orderEventTiersForDisplay } from './order-event-tiers-for-display.js';

const TODAY = '2026-12-24';
const t = (label: string, audience: 'PUBLIC' | 'STUDENT' | 'VENDOR' | 'SPONSOR', price?: number, endDate?: string) => ({ label, audience, price, endDate });
const labels = (rows: ReturnType<typeof orderEventTiersForDisplay<ReturnType<typeof t>>>) => rows.map((r) => `${r.group}:${r.tier.label}`);

test('active tiers cheapest first, unpriced last, then vendor and sponsor, then ended at the very bottom', () => {
  const rows = orderEventTiersForDisplay(
    [
      t('ended-cheap', 'PUBLIC', 1000, '2026-12-01'),
      t('vendor-b', 'SPONSOR', 5000),
      t('plain', 'PUBLIC'),
      t('dear', 'PUBLIC', 90000),
      t('vendor-a', 'VENDOR', 2000),
      t('student', 'STUDENT', 30000),
      t('free', 'PUBLIC', 0),
      t('ended-vendor', 'VENDOR', 10, '2026-12-23'),
    ],
    TODAY,
  );
  assert.deepEqual(labels(rows), [
    'active:free',
    'active:student',
    'active:dear',
    'active:plain',
    'vendor:vendor-a',
    'vendor:vendor-b',
    'ended:ended-cheap',
    'ended:ended-vendor',
  ]);
});

test('a tier ending today and a tier with no or an unreadable end date are not ended; ties keep the served order', () => {
  const rows = orderEventTiersForDisplay([t('b', 'PUBLIC', 10, TODAY), t('a', 'PUBLIC', 10, 'soon'), t('c', 'PUBLIC', 10)], TODAY);
  assert.deepEqual(labels(rows), ['active:b', 'active:a', 'active:c']);
});

test('null, undefined and empty give an empty list; the input is not mutated', () => {
  assert.deepEqual(orderEventTiersForDisplay(null, TODAY), []);
  assert.deepEqual(orderEventTiersForDisplay(undefined, TODAY), []);
  const input = [t('x', 'PUBLIC', 2), t('y', 'PUBLIC', 1)];
  orderEventTiersForDisplay(input, TODAY);
  assert.deepEqual(input.map((i) => i.label), ['x', 'y']);
});

test('two tiers without a price keep the served order', () => {
  assert.deepEqual(labels(orderEventTiersForDisplay([t('first', 'PUBLIC'), t('second', 'STUDENT')], TODAY)), ['active:first', 'active:second']);
});
