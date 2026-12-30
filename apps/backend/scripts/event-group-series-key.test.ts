import test from 'node:test';
import * as assert from 'node:assert';
import { seriesKey, seriesKeysLinked } from './event-group-series-key.js';

// Epic 13 local POC, step 1: pure tests with fictional names.

test('lower case, no accents, no punctuation', () => {
  assert.strictEqual(seriesKey("Féstival Kópi: Zorbel's Night!"), 'festival kopi zorbels night');
});

test('the year goes, also when glued to the word', () => {
  assert.strictEqual(seriesKey('Zorbel Fair 2026'), 'zorbel fair');
  assert.strictEqual(seriesKey('ZFAIR2026 Zorbel'), 'zfair zorbel');
});

test('episode and edition numbers go', () => {
  for (const name of ['Zorbel Talk Vol. 3', 'Zorbel Talk #12', 'Zorbel Talk Episode 4', 'Zorbel Talk ke-7', 'Zorbel Talk 3rd Edition', 'Zorbel Talk vol3', 'Zorbel Talk Season V', 'Zorbel Talk Edisi III']) {
    assert.strictEqual(seriesKey(name), 'zorbel talk', name);
  }
});

test('a distance and a bare number stay', () => {
  assert.strictEqual(seriesKey('Zorbel Run 5K'), 'zorbel run 5k');
  assert.strictEqual(seriesKey('Zorbel Study 101'), 'zorbel study 101');
});

test('a Roman numeral equals its digit; a single x and xl are words', () => {
  assert.strictEqual(seriesKey('Zorbel Run IV'), seriesKey('Zorbel Run 4'));
  assert.strictEqual(seriesKey('Zorbel x Quillon'), 'zorbel x quillon');
  assert.strictEqual(seriesKey('Zorbel XL Night'), 'zorbel xl night');
});

test('the venue name stays, so two brands at one mall keep two keys', () => {
  assert.strictEqual(seriesKey('Zorbel Promo at Quillon Mall'), 'zorbel promo at quillon mall');
  assert.strictEqual(seriesKeysLinked(seriesKey('Zorbel Store Buy 1 Get 1'), seriesKey('Quillon Store Buy 1 Get 1')), false);
});

test('a number word equals its digit, also before the edition rule', () => {
  assert.strictEqual(seriesKey('Zorbel Buy One Get One'), seriesKey('Zorbel Buy 1 Get 1'));
  assert.strictEqual(seriesKey('Zorbel Beli Satu Gratis Satu'), seriesKey('Zorbel Beli 1 Gratis 1'));
  assert.strictEqual(seriesKey('Zorbel Talk Volume Two'), 'zorbel talk');
  assert.strictEqual(seriesKey('Zorbel Bersatu Tone'), 'zorbel bersatu tone');
});

test('an empty or number-only name gives an empty key that links nothing', () => {
  assert.strictEqual(seriesKey('Episode 5 2026'), '');
  assert.strictEqual(seriesKey(null), '');
  assert.strictEqual(seriesKeysLinked('', ''), false);
});

test('containment needs two words, equality does not', () => {
  assert.strictEqual(seriesKeysLinked('zorbel', 'zorbel'), true);
  assert.strictEqual(seriesKeysLinked('zorbel', 'zorbel fair'), false);
  assert.strictEqual(seriesKeysLinked('zorbel fair', 'zorbel fair vandor'), true);
  assert.strictEqual(seriesKeysLinked('zorbel fair', 'quillon fair'), false);
});

test('letters and digits split by a hyphen are one word; a year and the edition rules still apply', () => {
  assert.strictEqual(seriesKey('Z-24 Zorbel Run'), seriesKey('Z24 Zorbel Run'));
  assert.strictEqual(seriesKey('Zorbel Run 5-K'), 'zorbel run 5k');
  assert.strictEqual(seriesKey('Zorbel Fair-2026'), 'zorbel fair');
  for (const name of ['Zorbel Talk ke-7', 'Zorbel Talk vol-3', 'Zorbel Talk edisi-4', 'Zorbel Talk Season-IV']) {
    assert.strictEqual(seriesKey(name), 'zorbel talk', name);
  }
});
