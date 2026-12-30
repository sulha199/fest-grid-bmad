import test from 'node:test';
import * as assert from 'node:assert';
import { PROMO_PATTERNS, promoPatterns } from './search-event-group-promos.js';

// Epic 13 local POC: the promo patterns, with fictional names.
test('matches the spellings of the offer and not other numbers', () => {
  for (const name of ['Zorbel Buy 1 Get 1', 'Quillon BUY ONE GET ONE', 'Zorbel B1G1 Day', 'Beli 1 Gratis 1 Zorbel', 'Zorbel Buy 1 Free 1']) {
    assert.ok(PROMO_PATTERNS['buy 1 get 1'].test(name), name);
  }
  for (const name of ['Zorbel Buy 1 Get 10% Off', 'Quillon Buy 2 Get 1']) assert.strictEqual(PROMO_PATTERNS['buy 1 get 1'].test(name), false, name);
});

test('a brand term is matched as plain text and listed before the offer', () => {
  const patterns = promoPatterns(['Zorbel (ID)']);
  assert.deepStrictEqual(Object.keys(patterns), ['Zorbel (ID)', 'buy 1 get 1']);
  assert.ok(patterns['Zorbel (ID)'].test('ZORBEL (id) Sale'));
  assert.strictEqual(patterns['Zorbel (ID)'].test('Zorbel ID Sale'), false);
});
