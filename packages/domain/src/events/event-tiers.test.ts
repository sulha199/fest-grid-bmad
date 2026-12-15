import { test } from 'node:test';
import assert from 'node:assert';
import {
  captionStatesAmount,
  computeFromPrice,
  decideEventTiers,
  parseTierAmount,
  readStoredEventTiers,
  unionEventTiers,
  type EventTier,
  type TierCallOption,
} from './event-tiers.js';

const opt = (o: Partial<TierCallOption> & { label: string }): TierCallOption => ({ event: 'Event A', kind: 'VARIANT', audience: 'PUBLIC', ...o });
const NAMES = ['Event A', 'Event B'];

test('parseTierAmount reads rupiah forms, free, and refuses other currencies', () => {
  assert.strictEqual(parseTierAmount('Rp 200.000'), 200000);
  assert.strictEqual(parseTierAmount('IDR 35K'), 35000);
  assert.strictEqual(parseTierAmount('Rp 1,5 juta'), 1500000);
  assert.strictEqual(parseTierAmount('2jt'), 2000000);
  assert.strictEqual(parseTierAmount('150 ribu'), 150000);
  assert.strictEqual(parseTierAmount('75rb'), 75000);
  assert.strictEqual(parseTierAmount('50000'), 50000);
  assert.strictEqual(parseTierAmount('Gratis'), 0);
  assert.strictEqual(parseTierAmount('free'), 0);
  assert.strictEqual(parseTierAmount('Rp 0'), 0);
  assert.strictEqual(parseTierAmount('0'), 0);
  assert.strictEqual(parseTierAmount('Rp 30.000t'), 30000);
  assert.strictEqual(parseTierAmount('$20'), null);
  assert.strictEqual(parseTierAmount('USD 20'), null);
  assert.strictEqual(parseTierAmount('RM 20'), null);
  assert.strictEqual(parseTierAmount('abc'), null);
  assert.strictEqual(parseTierAmount(''), null);
  assert.strictEqual(parseTierAmount(null), null);
  assert.strictEqual(parseTierAmount(undefined), null);
});

test('captionStatesAmount finds the amount in the written forms', () => {
  assert.ok(captionStatesAmount('Tiket Rp 200.000 saja', 200000));
  assert.ok(captionStatesAmount('harga 200,000', 200000));
  assert.ok(captionStatesAmount('harga 200000', 200000));
  assert.ok(captionStatesAmount('cuma 200rb', 200000));
  assert.ok(captionStatesAmount('cuma 200k!', 200000));
  assert.ok(captionStatesAmount('2 juta', 2000000));
  assert.ok(!captionStatesAmount('tiket 150rb', 200000));
  assert.ok(!captionStatesAmount('', 200000));
  assert.ok(!captionStatesAmount(null, 200000));
});

test('decideEventTiers keeps two or more tiers, with price, confidence and clean fields', () => {
  const tiers = decideEventTiers(
    [
      opt({ label: '5K', price: 'Rp 200.000', conditions: 'per orang' }),
      opt({ label: '10K', price: 'IDR 300K', opensOn: '2026-12-01', closesOn: '2026-12-20' }),
    ],
    'Event A',
    NAMES,
    'Daftar 5K Rp 200.000',
  );
  assert.deepStrictEqual(tiers, [
    { label: '5K', kind: 'VARIANT', audience: 'PUBLIC', conditions: 'per orang', price: 200000, lowConfidence: false },
    { label: '10K', kind: 'VARIANT', audience: 'PUBLIC', price: 300000, startDate: '2026-12-01', endDate: '2026-12-20', lowConfidence: true },
  ]);
});

test('decideEventTiers writes nothing for one tier, and none for none', () => {
  assert.deepStrictEqual(decideEventTiers([opt({ label: '5K', price: 'Rp 1' })], 'Event A', NAMES, ''), []);
  assert.deepStrictEqual(decideEventTiers([], 'Event A', NAMES, ''), []);
});

test('price text over 20 characters is rejected, exactly 20 is kept', () => {
  const twenty = 'Rp 100.000 - 200.000'; // 20 chars
  assert.strictEqual(twenty.length, 20);
  const long = 'Rp 100.000 - Rp 200.000'; // 23 chars
  const kept = decideEventTiers([opt({ label: 'A', price: twenty }), opt({ label: 'B', price: 'Rp 5.000' })], 'Event A', NAMES, '');
  assert.deepStrictEqual(kept.map((t) => t.label), ['A', 'B']);
  const rejected = decideEventTiers([opt({ label: 'A', price: long }), opt({ label: 'B', price: 'Rp 5.000' })], 'Event A', NAMES, '');
  assert.deepStrictEqual(rejected, []);
});

test('repeated labels collapse, empty labels and unknown fields are handled', () => {
  const tiers = decideEventTiers(
    [
      opt({ label: 'Early Bird', price: 'Rp 10.000' }),
      opt({ label: ' early bird ', price: 'Rp 99.000' }),
      opt({ label: '  ' }),
      { event: 'Event A', label: 'Free pass', kind: 'WRONG', audience: 'WRONG', price: 'Gratis', opensOn: 'soon', closesOn: 5 },
      { event: 'Event A', label: 'No price', conditions: 'x'.repeat(100) },
      { event: 'Event A', label: 7 },
    ],
    'Event A',
    NAMES,
    'gratis',
  );
  assert.deepStrictEqual(tiers.map((t) => t.label), ['Early Bird', 'Free pass', 'No price']);
  assert.strictEqual(tiers[0].price, 10000);
  assert.deepStrictEqual(tiers[1], { label: 'Free pass', kind: 'OTHER', audience: 'OTHER', price: 0, lowConfidence: false });
  assert.strictEqual(tiers[2].conditions?.length, 80);
  // A cut in the middle of an emoji drops the half (jsonb would refuse a lone surrogate).
  const emojiTiers = decideEventTiers(
    [opt({ label: 'A', conditions: `${'c'.repeat(79)}😀 tail` }), opt({ label: 'B' })],
    'Event A',
    NAMES,
    ''
  );
  assert.strictEqual(emojiTiers[0].conditions, 'c'.repeat(79));
  assert.strictEqual(tiers[2].price, undefined);
  assert.strictEqual(tiers[2].lowConfidence, false);
});

test('GENERAL and stray event names count for every event, another event does not', () => {
  const options: TierCallOption[] = [
    { event: 'GENERAL', label: 'Early', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 'Rp 10.000' },
    { event: 'Event B', label: 'B only', kind: 'VARIANT', audience: 'PUBLIC' },
    { event: 'Event A', label: 'A only', kind: 'VARIANT', audience: 'PUBLIC' },
    { event: 'Unknown name', label: 'Stray', kind: 'OTHER', audience: 'OTHER' },
    { label: 'No event', kind: 'OTHER', audience: 'OTHER' },
  ];
  assert.deepStrictEqual(decideEventTiers(options, 'Event A', NAMES, '').map((t) => t.label), ['Early', 'A only', 'Stray', 'No event']);
  assert.deepStrictEqual(decideEventTiers(options, 'Event B', NAMES, '').map((t) => t.label), ['Early', 'B only', 'Stray', 'No event']);
});

test('computeFromPrice is the lowest positive PUBLIC amount', () => {
  assert.strictEqual(
    computeFromPrice([
      { audience: 'VENDOR', price: 1 },
      { audience: 'SPONSOR', price: 2 },
      { audience: 'PUBLIC' },
      { audience: 'PUBLIC', price: 0 },
      { audience: 'PUBLIC', price: -5 },
      { audience: 'STUDENT', price: 3 },
      { audience: 'PUBLIC', price: 500 },
      { audience: 'PUBLIC', price: 300 },
      { audience: 'PUBLIC', price: 900 },
    ]),
    300,
  );
  assert.strictEqual(computeFromPrice([{ audience: 'VENDOR', price: 5 }]), null);
  assert.strictEqual(computeFromPrice(null), null);
  assert.strictEqual(computeFromPrice(undefined), null);
});

test('readStoredEventTiers accepts an array or a jsonb string and drops junk', () => {
  const tiers: EventTier[] = [{ label: 'A', kind: 'VARIANT', audience: 'PUBLIC', price: 5, lowConfidence: true }];
  assert.deepStrictEqual(readStoredEventTiers(tiers), tiers);
  assert.deepStrictEqual(readStoredEventTiers(JSON.stringify(tiers)), tiers);
  assert.deepStrictEqual(readStoredEventTiers('not json'), []);
  assert.deepStrictEqual(readStoredEventTiers(null), []);
  assert.deepStrictEqual(readStoredEventTiers({}), []);
  assert.deepStrictEqual(
    readStoredEventTiers([
      null,
      'x',
      { label: '' },
      { label: 'B', kind: 'X', audience: 'X', conditions: 'c', startDate: '2026-01-01', endDate: '2026-01-02', price: Number.NaN },
      { label: 'C', conditions: '', price: 1 },
    ]),
    [
      { label: 'B', kind: 'OTHER', audience: 'OTHER', conditions: 'c', startDate: '2026-01-01', endDate: '2026-01-02', lowConfidence: false },
      { label: 'C', kind: 'OTHER', audience: 'OTHER', price: 1, lowConfidence: false },
    ],
  );
});

test('unionEventTiers: stored wins on a label collision, new labels are appended, fewer than two writes nothing', () => {
  const a: EventTier = { label: 'A', kind: 'VARIANT', audience: 'PUBLIC', price: 100, lowConfidence: false };
  const aNew: EventTier = { ...a, label: 'a', price: 999 };
  const b: EventTier = { label: 'B', kind: 'VARIANT', audience: 'PUBLIC', price: 200, lowConfidence: false };
  assert.deepStrictEqual(unionEventTiers([a], [aNew, b, b]), [a, b]);
  assert.deepStrictEqual(unionEventTiers([a, b], []), [a, b]);
  assert.strictEqual(unionEventTiers([a], [aNew]), null);
  assert.strictEqual(unionEventTiers([], []), null);
});
