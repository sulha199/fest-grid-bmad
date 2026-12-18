import { test } from 'node:test';
import assert from 'node:assert';
import { decideBackfillTiers, splitPriceString } from './split-price-string.js';

const summary = (text: string) => splitPriceString(text).map((t) => [t.label, t.price, t.audience]);

test('two labelled amounts become two VARIANT tiers (label before the amount, label in parentheses)', () => {
  const tiers = splitPriceString('Presale 1 Rp 50.000; Presale 2 Rp 75.000');
  assert.deepStrictEqual(tiers, [
    { label: 'Presale 1', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
    { label: 'Presale 2', kind: 'VARIANT', audience: 'PUBLIC', price: 75000, lowConfidence: false },
  ]);
  assert.deepStrictEqual(summary('Rp 50.000 (Regular) | Rp 80.000 (Premium)'), [['Regular', 50000, 'PUBLIC'], ['Premium', 80000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Regular (Rp 50.000)\nPremium (Rp 80.000)'), [['Regular', 50000, 'PUBLIC'], ['Premium', 80000, 'PUBLIC']]);
  for (const json of splitPriceString('A Rp 1.000; B Rp 2.000')) assert.ok(!('conditions' in json) && !Object.values(json).includes(undefined));
});

test('units and currency words: k, rb, ribu, jt, juta, Rp., IDR, grouped thousands, comma thousands', () => {
  assert.deepStrictEqual(summary('Reguler 35k + VIP 1,5 juta'), [['Reguler', 35000, 'PUBLIC'], ['VIP', 1500000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Biasa 50rb / VIP 2 jt'.replace(' / ', ' / ')), [['Biasa', 50000, 'PUBLIC'], ['VIP', 2000000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Biasa 50 ribu; VIP IDR 100,000'), [['Biasa', 50000, 'PUBLIC'], ['VIP', 100000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Biasa Rp. 50.000, VIP Rp 75000'), [['Biasa', 50000, 'PUBLIC'], ['VIP', 75000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Anak Gratis dan Dewasa Rp 50.000'), [['Anak', 0, 'CHILD'], ['Dewasa', 50000, 'PUBLIC']]);
});

test('audience cues: SPONSOR first, VENDOR, STUDENT, CHILD, default PUBLIC', () => {
  assert.deepStrictEqual(summary('Sponsor Booth Rp 5.000.000; Tenant Rp 1.000.000'), [['Sponsor Booth', 5000000, 'SPONSOR'], ['Tenant', 1000000, 'VENDOR']]);
  assert.deepStrictEqual(summary('UMKM 100k; Pelajar 50k'), [['UMKM', 100000, 'VENDOR'], ['Pelajar', 50000, 'STUDENT']]);
  assert.deepStrictEqual(summary('Mahasiswa 40k; Kids 20k'), [['Mahasiswa', 40000, 'STUDENT'], ['Kids', 20000, 'CHILD']]);
});

test('a range, a single amount, no label, two amounts in a segment, a segment with no amount all give []', () => {
  assert.deepStrictEqual(splitPriceString('Rp 50.000 - 75.000'), []);
  assert.deepStrictEqual(splitPriceString('Rp 50.000'), []);
  assert.deepStrictEqual(splitPriceString('Rp 50.000; VIP Rp 80.000'), []);
  assert.deepStrictEqual(splitPriceString('A Rp 50.000 Rp 60.000; B Rp 80.000'), []);
  assert.deepStrictEqual(splitPriceString('A Rp 50.000; Tergantung lokasi'), []);
  assert.deepStrictEqual(splitPriceString('Gratis; VIP Rp 80.000'), []);
  assert.deepStrictEqual(splitPriceString(''), []);
  assert.deepStrictEqual(splitPriceString(null), []);
  assert.deepStrictEqual(splitPriceString(undefined), []);
});

test('another currency anywhere gives []; a bare small number is not an amount', () => {
  assert.deepStrictEqual(splitPriceString('A $10; B Rp 80.000'), []);
  assert.deepStrictEqual(splitPriceString('A USD 10; B Rp 80.000'), []);
  assert.deepStrictEqual(splitPriceString('Batch 3; Batch 4'), []);
  assert.deepStrictEqual(summary('Batch 3 Rp 50.000; Batch 4 Rp 60.000'), [['Batch 3', 50000, 'PUBLIC'], ['Batch 4', 60000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Corp 50k; Biasa 30k'), [['Corp', 50000, 'PUBLIC'], ['Biasa', 30000, 'PUBLIC']]);
});

test('a comma between digits never splits; duplicate labels collapse to the first, one left gives []', () => {
  assert.deepStrictEqual(splitPriceString('Rp 1,500,000'), []);
  assert.deepStrictEqual(summary('A Rp 1.000; a Rp 1.000; B Rp 3.000'), [['A', 1000, 'PUBLIC'], ['B', 3000, 'PUBLIC']]);
  assert.deepStrictEqual(splitPriceString('A Rp 1.000; a Rp 2.000'), []);
  // One label at two prices is a conflict: no tiers, never a silently dropped price (review 2026-12-18).
  assert.deepStrictEqual(splitPriceString('A Rp 1.000; a Rp 2.000; B Rp 3.000'), []);
});

test('a race distance is not a price; a decimal after grouped thousands stays out of the label (review 2026-12-18)', () => {
  assert.deepStrictEqual(splitPriceString('10K 150000; 5K 100000'), []);
  // A bare "50k" next to a long plain number cannot be told from a distance: no tiers (the safe answer); with "Rp" it is a price.
  assert.deepStrictEqual(splitPriceString('Festival 2026 50k; Biasa 30k'), []);
  assert.deepStrictEqual(summary('Festival 2026 Rp 50k; Biasa Rp 30k'), [['Festival 2026', 50000, 'PUBLIC'], ['Biasa', 30000, 'PUBLIC']]);
  assert.deepStrictEqual(summary('Rp 1.000.000,00 VIP; Rp 500.000,00 Reguler'), [['VIP', 1000000, 'PUBLIC'], ['Reguler', 500000, 'PUBLIC']]);
});

test('an over-long label is cut, and a label of only punctuation is no label', () => {
  const long = 'L'.repeat(100);
  assert.strictEqual(splitPriceString(`${long} Rp 1.000; B Rp 2.000`)[0].label.length, 80);
  assert.deepStrictEqual(splitPriceString('() Rp 1.000; B Rp 2.000'), []);
  assert.deepStrictEqual(splitPriceString('\ud83d Rp 1.000; B Rp 2.000'), []);
});

test('decideBackfillTiers: the same string on many rows is one set; single prices on rows are not tiers', () => {
  const same = 'Presale Rp 50.000; Normal Rp 75.000';
  assert.deepStrictEqual(decideBackfillTiers([same, same, null, '  ']).map((t) => t.label), ['Presale', 'Normal']);
  assert.deepStrictEqual(decideBackfillTiers(['Rp 50.000', 'Rp 75.000', undefined]), []);
  assert.deepStrictEqual(decideBackfillTiers([]), []);
});

test('decideBackfillTiers: strings of different rows are united by label; one label at two prices gives none', () => {
  const tiers = decideBackfillTiers(['A Rp 1.000; B Rp 2.000', 'b Rp 2.000; C Rp 3.000']);
  assert.deepStrictEqual(tiers.map((t) => [t.label, t.price]), [['A', 1000], ['B', 2000], ['C', 3000]]);
  assert.deepStrictEqual(decideBackfillTiers(['A Rp 1.000; B Rp 2.000', 'b Rp 9.000; C Rp 3.000']), []);
  assert.deepStrictEqual(decideBackfillTiers(['A Rp 1.000; a Rp 1.000']), []);
});
