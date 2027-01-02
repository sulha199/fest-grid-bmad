import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interleave, mergeBuckets, splitDemoted } from './merge-buckets.js';
import { DEFAULT_DISCOVERY_CONFIG } from './config.js';

const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

test('example 7: 4 old (O) and 6 anonymous (N) in every 10, slot order O N O N N O N O N N', () => {
  const merged = mergeBuckets({ own: ids('o', 6), anonymous: ids('n', 12) });
  assert.deepEqual(merged.slice(0, 10), ['o1', 'n1', 'o2', 'n2', 'n3', 'o3', 'n4', 'o4', 'n5', 'n6']);
  assert.deepEqual(merged.slice(10, 14), ['o5', 'n7', 'o6', 'n8']);
});

test('example 7: a repeat is skipped and the same source gives its next id', () => {
  const merged = mergeBuckets({ own: ['a', 'b', 'c'], anonymous: ['a', 'x', 'y', 'z'] });
  // slots: O=a, N=a repeat -> x, O=b, N=y, N=z, O=c
  assert.deepEqual(merged, ['a', 'x', 'b', 'y', 'z', 'c']);
});

test('an empty side is filled by the other side', () => {
  assert.deepEqual(mergeBuckets({ own: [], anonymous: ['a', 'b', 'c'] }), ['a', 'b', 'c']);
  assert.deepEqual(mergeBuckets({ own: ['a', 'b', 'c'], anonymous: [] }), ['a', 'b', 'c']);
  assert.deepEqual(mergeBuckets({ own: [], anonymous: [] }), []);
});

test('demoted (discovered) ids go after all others, in the same interleave', () => {
  const merged = mergeBuckets({
    own: ['o1', 'd1', 'o2'],
    anonymous: ['n1', 'd2', 'n2'],
    demotedIds: new Set(['d1', 'd2']),
  });
  assert.deepEqual(merged, ['o1', 'n1', 'o2', 'n2', 'd1', 'd2']);
});

test('a demoted id seen on both sides appears once', () => {
  const merged = mergeBuckets({ own: ['d1'], anonymous: ['d1'], demotedIds: new Set(['d1']) });
  assert.deepEqual(merged, ['d1']);
});

test('the result is cut at 600, demoted ids included', () => {
  const merged = mergeBuckets({
    own: ids('o', 400),
    anonymous: [...ids('n', 400), ...ids('d', 10)],
    demotedIds: new Set(ids('d', 10)),
  });
  assert.equal(merged.length, 600);
  assert.equal(new Set(merged).size, 600);
  assert.equal(merged.some((id) => id.startsWith('d')), false, '800 undiscovered ids fill the 600 first');
});

test('a smaller limit comes from the config', () => {
  const config = { ...DEFAULT_DISCOVERY_CONFIG, maxListSize: 3 };
  assert.deepEqual(mergeBuckets({ own: ids('o', 5), anonymous: ids('n', 5), config }), ['o1', 'n1', 'o2']);
});

test('interleave and splitDemoted work on plain lists', () => {
  const seen = new Set(['skip']);
  assert.deepEqual(interleave(['O', 'N'], { O: ['skip', 'a'], N: ['b'] }, seen, 10), ['a', 'b']);
  assert.deepEqual([...seen].sort(), ['a', 'b', 'skip']);
  assert.deepEqual(splitDemoted(['a', 'b', 'c'], new Set(['b'])), [['a', 'c'], ['b']]);
});
