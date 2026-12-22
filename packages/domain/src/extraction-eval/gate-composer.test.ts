import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addComposerTallies,
  composerCriterion,
  composerPrecision,
  composerRecall,
  emptyComposerTally,
  isCorrectCard,
  scoreComposerLines,
  wilsonInterval,
  type CardLine,
  type GateHighlightLabel,
} from './index.js';

// All data is INVENTED.
const prize: GateHighlightLabel = { kinds: ['PRIZE'], mustContain: ['Rp 5.000.000'] };
const line = (kind: CardLine['kind'], text: string): CardLine => ({ kind, text });

test('isCorrectCard needs an acceptable kind and every fragment (normalised, case-insensitive)', () => {
  assert.equal(isCorrectCard(prize, line('PRIZE', 'Hadiah total RP 5.000.000')), true);
  assert.equal(isCorrectCard(prize, line('PROMO', 'Hadiah total Rp 5.000.000')), false);
  assert.equal(isCorrectCard(prize, line('PRIZE', 'Hadiah total Rp 2.000.000')), false); // right kind, wrong fact
  assert.equal(isCorrectCard({ kinds: ['FREE', 'PROMO'] }, line('PROMO', 'anything')), true);
  assert.equal(isCorrectCard('none', line('FREE', 'Gratis')), false);
});

test('scoreComposerLines: precision is correct shown cards over shown cards, recall over labelled highlights (hand-calculated)', () => {
  // 5 labelled events: 4 want a highlight, 1 wants none.
  const labels: GateHighlightLabel[] = [prize, prize, { kinds: ['FREE'] }, { kinds: ['TIERS'] }, 'none'];
  const lines = [line('PRIZE', 'Rp 5.000.000'), line('PRIZE', 'Rp 1.000'), line('FREE', 'Gratis'), null, line('PROMO', 'Diskon')];
  const tally = scoreComposerLines(labels, lines);
  assert.deepEqual(tally, { labelled: 4, shown: 4, correctShown: 2 });
  assert.equal(composerPrecision(tally), 0.5);
  assert.equal(composerRecall(tally), 0.5);
});

test('scoreComposerLines needs one line per label', () => {
  assert.throws(() => scoreComposerLines(['none'], []), /one card line/);
});

test('precision and recall are null when nothing was shown or labelled; tallies add', () => {
  const empty = emptyComposerTally();
  assert.equal(composerPrecision(empty), null);
  assert.equal(composerRecall(empty), null);
  assert.deepEqual(addComposerTallies({ labelled: 1, shown: 2, correctShown: 1 }, { labelled: 3, shown: 4, correctShown: 2 }), { labelled: 4, shown: 6, correctShown: 3 });
});

test('wilsonInterval matches the textbook values', () => {
  const eight = wilsonInterval(8, 10);
  assert.ok(Math.abs(eight.low - 0.4902) < 0.0005, String(eight.low));
  assert.ok(Math.abs(eight.high - 0.9433) < 0.0005, String(eight.high));
  assert.deepEqual(wilsonInterval(0, 0), { low: 0, high: 1 });
  const all = wilsonInterval(10, 10);
  assert.equal(all.high, 1);
  assert.ok(Math.abs(all.low - 0.7225) < 0.0005);
  assert.equal(wilsonInterval(0, 10).low, 0);
});

test('the composer criterion states baseline set, pass, below within noise and fail', () => {
  const eightOfTen = { labelled: 10, shown: 10, correctShown: 8 }; // 0.8, interval 0.4902 to 0.9433
  assert.equal(composerCriterion(eightOfTen, null), 'baseline set');
  assert.equal(composerCriterion(eightOfTen, 0.8), 'pass'); // not below
  assert.equal(composerCriterion(eightOfTen, 0.75), 'pass');
  assert.equal(composerCriterion(eightOfTen, 0.86), 'below, within noise'); // the 0.86 of the POC lies inside the interval
  const sixtyOfSixty = { labelled: 60, shown: 60, correctShown: 30 }; // 0.5, upper bound about 0.62
  assert.equal(composerCriterion(sixtyOfSixty, 0.9), 'fail');
});

test('the boundary: a previous value exactly on the interval edge is within noise, just above it is a fail', () => {
  const tally = { labelled: 10, shown: 10, correctShown: 8 };
  const { high } = wilsonInterval(8, 10);
  assert.equal(composerCriterion(tally, high), 'below, within noise');
  assert.equal(composerCriterion(tally, high + 0.0001), 'fail');
});

test('nothing shown while highlights are labelled is a fail; with none labelled it reads as precision 0 over [0, 1]', () => {
  assert.equal(composerCriterion({ labelled: 4, shown: 0, correctShown: 0 }, 0.8), 'fail');
  assert.equal(composerCriterion(emptyComposerTally(), 0.8), 'below, within noise');
  assert.equal(composerCriterion(emptyComposerTally(), 0), 'pass');
});
