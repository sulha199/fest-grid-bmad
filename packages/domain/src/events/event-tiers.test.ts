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

// Story 11.4 review round 3, patch 1: `AMOUNT_RE` had two `\s*` around an optional `.`, so a long whitespace run that no digit follows made
// every start position backtrack over the run (about cubic in total: 2,000 spaces took about 1 s and the cost grows with the cube of the run).
// A caption is up to about 2,200 characters. The bound is generous on purpose (the fixed scan takes a few ms): it only has to tell a stall from a scan.
const SCAN_BUDGET_MS = 250;

function elapsedMs(run: () => void): number {
  const startedAt = performance.now();
  run();
  return performance.now() - startedAt;
}

test('captionStatesAmount scans a long whitespace run fast: 2,000 spaces, 2,000 newlines, and spaces that end in something that is not an amount', () => {
  const captions = {
    spaces: ' '.repeat(2000),
    newlines: '\n'.repeat(2000),
    mixedBlankLines: ' \n'.repeat(1000),
    spacesThenLetter: `${' '.repeat(2000)}x`,
    // Dots and "rp" between runs keep the optional parts of the pattern in play.
    spacesAndDots: `${' '.repeat(1000)}.${' '.repeat(1000)}.`,
    spacesAfterRp: `Rp${' '.repeat(2000)}`,
  };
  for (const [name, caption] of Object.entries(captions)) {
    const took = elapsedMs(() => assert.strictEqual(captionStatesAmount(caption, 200000), false));
    assert.ok(took < SCAN_BUDGET_MS, `${name}: ${Math.round(took)} ms for ${caption.length} characters`);
  }
});

test('captionStatesAmount still finds the amount after a long whitespace run, and in the price path of decideEventTiers', () => {
  const run = ' '.repeat(2000);
  let found = false;
  const took = elapsedMs(() => {
    found = captionStatesAmount(`${run}5`, 5) && captionStatesAmount(`Tiket${run}Rp${run}200.000`, 200000) && captionStatesAmount(`${run}Rp.${run}35K`, 35000);
  });
  assert.ok(found, 'the amount after the run is found');
  assert.ok(took < SCAN_BUDGET_MS, `${Math.round(took)} ms`);
  // The production path: an option with a price runs the caption scan.
  const caption = `${run}\n${run}\nDaftar 5K Rp 200.000`;
  let tiers: EventTier[] = [];
  const pathTook = elapsedMs(() => {
    tiers = decideEventTiers([opt({ label: '5K', price: 'Rp 200.000' }), opt({ label: '10K', price: 'IDR 300K' })], 'Event A', NAMES, `${run}${run}`);
  });
  assert.ok(pathTook < SCAN_BUDGET_MS, `${Math.round(pathTook)} ms`);
  assert.deepStrictEqual(tiers.map((t) => t.lowConfidence), [true, true]); // no amount in an all-blank caption
  assert.strictEqual(decideEventTiers([opt({ label: '5K', price: 'Rp 200.000' }), opt({ label: '10K', price: 'IDR 300K' })], 'Event A', NAMES, caption)[0].lowConfidence, false);
});

test('captionStatesAmount reads the same amounts with whitespace and a dot between the currency word and the number', () => {
  // Every shape the pattern accepted before the fix: whitespace, an optional dot, whitespace.
  for (const caption of ['Rp200.000', 'Rp 200.000', 'Rp. 200.000', 'Rp .200.000', 'Rp  .  200.000', 'Rp\n200.000', 'Rp.\t200.000', 'IDR 200.000', 'IDR. 200.000', 'idr200.000']) {
    assert.ok(captionStatesAmount(caption, 200000), caption);
  }
  assert.ok(captionStatesAmount('IDR 35K', 35000));
  assert.ok(captionStatesAmount('Rp. 200.000', 200000));
  assert.strictEqual(parseTierAmount('Rp  .  200.000'), 200000);
  assert.strictEqual(parseTierAmount('Rp. 200.000'), 200000);
  assert.strictEqual(parseTierAmount('IDR 35K'), 35000);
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

// V8's own check is the oracle for the tests (the project's TypeScript `lib` predates the method).
const wellFormed = (text: string): boolean => (text as unknown as { isWellFormed(): boolean }).isWellFormed();
// Story 11.4 review round 3, patch 2: the tier label gets the same cap as the tier conditions (80, whole characters), and a lone surrogate
// from the model is stripped from the label and the conditions before the cut and before the empty check.
const HIGH = '\ud83d';
const LOW = '\ude00';

test('a tier label is cut at 80 characters, never in the middle of an emoji', () => {
  const tiers = decideEventTiers(
    [
      opt({ label: 'a'.repeat(5000) }),
      opt({ label: `${'b'.repeat(79)}😀 tail` }),
      opt({ label: `${'c'.repeat(78)}😀 tail` }),
      opt({ label: 'Early Bird 🎟️' }),
    ],
    'Event A',
    NAMES,
    ''
  );
  assert.deepStrictEqual(tiers.map((t) => t.label), ['a'.repeat(80), 'b'.repeat(79), `${'c'.repeat(78)}😀`, 'Early Bird 🎟️']);
  assert.ok(tiers.every((t) => wellFormed(t.label)));
});

test('a tier label with a lone surrogate loses it; a label that is only one is dropped like an empty label', () => {
  const tiers = decideEventTiers(
    [
      opt({ label: `Early${HIGH} Bird` }),
      opt({ label: `${LOW}Regular` }),
      opt({ label: `${HIGH}`, price: 'Rp 5.000' }),
      opt({ label: ` ${LOW}${HIGH} ` }),
    ],
    'Event A',
    NAMES,
    ''
  );
  assert.deepStrictEqual(tiers.map((t) => t.label), ['Early Bird', 'Regular']);
});

test('a lone surrogate in the label does not hide a repeated label, and the label is checked for repeats after the strip and the cut', () => {
  const tiers = decideEventTiers([opt({ label: `Early${HIGH}` }), opt({ label: 'early' }), opt({ label: 'Regular' })], 'Event A', NAMES, '');
  assert.deepStrictEqual(tiers.map((t) => t.label), ['Early', 'Regular']);
});

test('tier conditions lose a lone surrogate; conditions that are only one write no conditions key', () => {
  const tiers = decideEventTiers(
    [
      opt({ label: 'A', conditions: `per${HIGH} orang${LOW}` }),
      opt({ label: 'B', conditions: `${HIGH}` }),
      opt({ label: 'C', conditions: `${LOW}${'x'.repeat(100)}` }),
    ],
    'Event A',
    NAMES,
    ''
  );
  assert.strictEqual(tiers[0].conditions, 'per orang');
  assert.ok(!('conditions' in tiers[1]));
  assert.strictEqual(tiers[2].conditions, 'x'.repeat(80));
});

test('what decideEventTiers writes survives JSON.stringify without a lone surrogate escape, for every text it carries', () => {
  const tiers = decideEventTiers(
    [opt({ label: `A${HIGH}B`, conditions: `${LOW}c` }), opt({ label: `${LOW}C`, conditions: `d${HIGH}` })],
    'Event A',
    NAMES,
    ''
  );
  assert.strictEqual(tiers.length, 2);
  assert.ok(!/\\ud[89a-f][0-9a-f]{2}/i.test(JSON.stringify(tiers)));
});
