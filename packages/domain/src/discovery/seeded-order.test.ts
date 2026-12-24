import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededHash } from './seeded-order.js';

test('seededHash is a pure function of seed, day and event id', () => {
  const first = seededHash('user-1', '2026-12-24', 'event-a');
  assert.equal(seededHash('user-1', '2026-12-24', 'event-a'), first);
  assert.ok(Number.isInteger(first) && first >= 0 && first <= 0xffffffff);
});

test('seededHash changes with each part of the key', () => {
  const base = seededHash('user-1', '2026-12-24', 'event-a');
  assert.notEqual(seededHash('user-2', '2026-12-24', 'event-a'), base);
  assert.notEqual(seededHash('user-1', '2026-12-25', 'event-a'), base);
  assert.notEqual(seededHash('user-1', '2026-12-24', 'event-b'), base);
});

test('seededHash matches the published FNV-1a value for a known input', () => {
  // FNV-1a 32-bit of "a||" is computed by hand from the published constants.
  let expected = 0x811c9dc5;
  for (const code of Buffer.from('a||')) {
    expected ^= code;
    expected = Math.imul(expected, 0x01000193) >>> 0;
  }
  assert.equal(seededHash('a', '', ''), expected);
});
