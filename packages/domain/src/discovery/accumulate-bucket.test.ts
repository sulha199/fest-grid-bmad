import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accumulateBucket } from './accumulate-bucket.js';
import { DEFAULT_DISCOVERY_CONFIG } from './config.js';

const letters = (text: string) => text.split(' ');

test('example 11, anonymous: new ids on top in today\'s order, then the earlier list without ended events', () => {
  // Yesterday A B C D; A has ended, so the caller passes B C D. Today's build is E C F B.
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous: letters('B C D'), today: letters('E C F B') });
  assert.deepEqual(list, letters('E F B C D'));
});

test('anonymous: a repeat inside today\'s build counts once, demoted ids are ignored', () => {
  const list = accumulateBucket({
    mode: 'ANONYMOUS',
    previous: ['b'],
    today: ['e', 'e', 'b', 'f'],
    demotedIds: new Set(['e']),
  });
  assert.deepEqual(list, ['e', 'f', 'b']);
});

test('anonymous: cut at 600 keeps the new ids on top', () => {
  const previous = Array.from({ length: 600 }, (_, i) => `p${i}`);
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous, today: ['new1', 'new2'] });
  assert.equal(list.length, 600);
  assert.deepEqual(list.slice(0, 3), ['new1', 'new2', 'p0']);
  assert.equal(list.at(-1), 'p597');
});

test('example 11, user: today E F G H I J K L, previous M B N gives E F M G H B I J N K L', () => {
  const list = accumulateBucket({ mode: 'USER', today: letters('E F G H I J K L'), previous: letters('M B N') });
  assert.deepEqual(list, letters('E F M G H B I J N K L'));
});

test('example 11, user: F was discovered (more than 3 days away) so it goes last', () => {
  const list = accumulateBucket({
    mode: 'USER',
    today: letters('E F G H I J K L'),
    previous: letters('M B N'),
    demotedIds: new Set(['F']),
  });
  assert.deepEqual(list, letters('E G M H I B J K N L F'));
});

test('user: a repeat appears once and an empty side is filled by the other', () => {
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: ['a', 'b'], previous: ['b', 'c'] }), ['a', 'b', 'c']);
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: [], previous: ['a', 'b'] }), ['a', 'b']);
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: ['a', 'b'], previous: [] }), ['a', 'b']);
});

test('user: demoted ids of both sides share the bottom with the same interleave, cut at 600', () => {
  const today = Array.from({ length: 700 }, (_, i) => `t${i}`);
  const list = accumulateBucket({ mode: 'USER', today, previous: ['d1', 'p1'], demotedIds: new Set(['d1', 't0']) });
  assert.equal(list.length, 600);
  assert.equal(list.includes('d1'), false);
  assert.equal(list.includes('t0'), false, 'both demoted ids are beyond the cut');
  const small = accumulateBucket({
    mode: 'USER',
    today: ['t0', 'x'],
    previous: ['d1', 'p1'],
    demotedIds: new Set(['d1', 't0']),
  });
  assert.deepEqual(small, ['x', 'p1', 't0', 'd1']);
});

test('the limit comes from the config when one is passed', () => {
  const config = { ...DEFAULT_DISCOVERY_CONFIG, maxListSize: 2 };
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: ['a', 'b', 'c'], previous: ['z'], config }), ['a', 'b']);
  assert.deepEqual(accumulateBucket({ mode: 'ANONYMOUS', today: ['a', 'b', 'c'], previous: ['z'], config }), ['a', 'b']);
});
