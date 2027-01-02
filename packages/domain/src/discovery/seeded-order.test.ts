import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fnv1a32, seededHash } from './seeded-order.js';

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

test('fnv1a32 matches the published FNV-1a 32-bit test vectors', () => {
  assert.equal(fnv1a32(''), 0x811c9dc5);
  assert.equal(fnv1a32('a'), 0xe40c292c);
  assert.equal(fnv1a32('foobar'), 0xbf9cf968);
});

test('seededHash is the FNV-1a of "seed|day|id"', () => {
  assert.equal(seededHash('a', 'b', 'c'), fnv1a32('a|b|c'));
});
