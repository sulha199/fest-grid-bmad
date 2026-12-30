import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DISCOVERY_CONFIG } from './config.js';
import { rotateBySeen, seenKeyOf, selectSoonIds } from './rotate-by-seen.js';

/** Fictional event ids whose first 8 characters differ. */
const id = (prefix: string, n: number) => `${prefix}${String(n).padStart(6, '0')}-0000-4000-8000-000000000000`;
const rest = Array.from({ length: 20 }, (_, i) => id('aa', i));
const soon = Array.from({ length: 6 }, (_, i) => id('bb', i));
const all = [...rest, ...soon];
const soonIds = new Set(soon);

test('the key is the first 8 characters of the id, lower case', () => {
  assert.equal(seenKeyOf('ABCDEF12-3456-4000-8000-000000000000'), 'abcdef12');
});

test('first visit: list order with 3 of every 10 from the events starting soon', () => {
  const out = rotateBySeen({ ids: all, soonIds, seenKeys: [] });
  assert.equal(out.length, all.length);
  assert.equal(new Set(out).size, all.length);
  assert.deepEqual(out.slice(0, 10), [rest[0], rest[1], soon[0], rest[2], rest[3], soon[1], rest[4], soon[2], rest[5], rest[6]]);
  assert.equal(out.slice(10, 20).filter((x) => soonIds.has(x)).length, 3);
});

test('a group with nothing left is filled by the other', () => {
  const out = rotateBySeen({ ids: all, soonIds, seenKeys: [] });
  assert.equal(out.slice(20).filter((x) => soonIds.has(x)).length, 0);
  assert.deepEqual(rotateBySeen({ ids: soon, soonIds, seenKeys: [] }), soon);
  assert.deepEqual(rotateBySeen({ ids: rest, soonIds: new Set(), seenKeys: [] }), rest);
});

test('return visit: seen ids come after all unseen ones of their group', () => {
  const seenKeys = [...rest.slice(0, 5), soon[0]].map((x) => seenKeyOf(x));
  const out = rotateBySeen({ ids: all, soonIds, seenKeys });
  assert.deepEqual(out.slice(0, 3), [rest[5], rest[6], soon[1]]);
  const outRest = out.filter((x) => !soonIds.has(x));
  assert.deepEqual(outRest, [...rest.slice(5), ...rest.slice(0, 5)]);
  assert.deepEqual(out.filter((x) => soonIds.has(x)), [...soon.slice(1), soon[0]]);
});

test('all seen: the least recently shown comes first, nothing is reset', () => {
  // Shown in reverse list order: the last listed was shown longest ago. Keys may arrive upper case.
  const seenKeys = [...rest].reverse().map((x) => seenKeyOf(x).toUpperCase());
  assert.deepEqual(rotateBySeen({ ids: rest, soonIds, seenKeys }), [...rest].reverse());
});

test('ids that share a key keep the list order, and unknown keys are ignored', () => {
  const twins = ['cc000000-aaaa', 'cc000000-bbbb', 'dd000000-cccc'];
  assert.deepEqual(rotateBySeen({ ids: twins, soonIds: new Set(), seenKeys: ['cc000000', 'ffffffff'] }), [twins[2], twins[0], twins[1]]);
});

test('the slot order comes from the config when one is passed', () => {
  const config = { ...DEFAULT_DISCOVERY_CONFIG, rotationSlots: ['S' as const] };
  assert.deepEqual(rotateBySeen({ ids: [rest[0], soon[0]], soonIds, seenKeys: [], config }), [soon[0], rest[0]]);
});

test('soon: day precision, from today to 3 days ahead, each id once', () => {
  const candidate = (name: string, startDate: string | null, datePrecision: 'day' | 'month' = 'day') => ({
    id: name,
    categories: [],
    types: [],
    accountId: null,
    postedAt: null,
    startDate,
    datePrecision,
    venues: [],
  });
  const candidates = [
    candidate('today', '2036-03-10'),
    candidate('third-day', '2036-03-13'),
    candidate('fourth-day', '2036-03-14'),
    candidate('started', '2036-03-09'),
    candidate('month', '2036-03-11', 'month'),
    candidate('none', null),
    candidate('today', '2036-03-10'),
  ];
  assert.deepEqual(selectSoonIds(candidates, '2036-03-10'), ['today', 'third-day']);
});
