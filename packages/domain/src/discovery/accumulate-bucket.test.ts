import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accumulateBucket } from './accumulate-bucket.js';
import { DEFAULT_DISCOVERY_CONFIG } from './config.js';

const letters = (text: string) => text.split(' ');

const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i}`);
const small = (capacity: number, perDay: number) => ({
  ...DEFAULT_DISCOVERY_CONFIG,
  maxListSize: capacity,
  maxSharedListSize: capacity,
  maxNewIdsPerDayWhenFull: perDay,
});

test('example 11, anonymous: new ids on top in today\'s order, then the earlier list without ended events', () => {
  // Yesterday A B C D; A has ended, so the caller passes B C D. Today's build is E C F B.
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous: letters('B C D'), today: letters('E C F B') });
  assert.deepEqual(list, { ids: letters('E F B C D'), added: 0 });
});

test('anonymous: a repeat inside today\'s build counts once, demoted ids are ignored', () => {
  const list = accumulateBucket({
    mode: 'ANONYMOUS',
    previous: ['b'],
    today: ['e', 'e', 'b', 'f'],
    demotedIds: new Set(['e']),
  });
  assert.deepEqual(list.ids, ['e', 'f', 'b']);
});

test('the shared list has room for 2,000 ids: the free room is filled, then the day\'s 200 on top of it', () => {
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous: ids('p', 600), today: ids('t', 3000) });
  assert.equal(list.ids.length, 2000);
  assert.equal(list.added, 200, 'the 1,400 that filled the room are not counted');
  assert.equal(list.ids.filter((id) => id.startsWith('t')).length, 1600);
  assert.equal(list.ids.at(-1), 'p399', 'one held id left for each id without room');
});

test('a full shared list takes 200 of 500 new ids and the oldest listed leave', () => {
  const previous = ids('p', 2000);
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous, today: ids('t', 500) });
  assert.equal(list.ids.length, 2000);
  assert.equal(list.added, 200);
  assert.deepEqual(list.ids, [...ids('t', 200), ...previous.slice(0, 1800)]);
});

test('the daily limit counts over all builds of the day', () => {
  const config = small(10, 4);
  let list = ids('p', 10);
  let dayAdded = 0;
  const batches = [ids('a', 3), ids('b', 3), ids('c', 3)];
  const taken: number[] = [];
  for (const batch of batches) {
    const result = accumulateBucket({ mode: 'ANONYMOUS', previous: list, today: batch, dayAdded, config });
    list = result.ids;
    dayAdded += result.added;
    taken.push(result.added);
  }
  assert.deepEqual(taken, [3, 1, 0]);
  assert.equal(list.length, 10);
  assert.equal(list.filter((id) => id.startsWith('p')).length, 6);
});

test('free room is filled even when the day\'s limit is used up, and uses none of it', () => {
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous: ['p0'], today: ids('t', 8), dayAdded: 4, config: small(5, 4) });
  assert.deepEqual(list, { ids: ['t0', 't1', 't2', 't3', 'p0'], added: 0 });
});

test('user: 200 discovered in a full list; the first build fills that room, a later one the same day still takes 200', () => {
  const previous = ids('p', 600);
  const discovered = new Set(previous.slice(0, 200));
  const first = accumulateBucket({ mode: 'USER', previous, today: ids('a', 200), demotedIds: discovered });
  assert.equal(first.added, 0);
  assert.equal(first.ids.filter((id) => id.startsWith('a')).length, 200);
  const second = accumulateBucket({ mode: 'USER', previous: first.ids, today: ids('b', 500), demotedIds: discovered, dayAdded: first.added });
  assert.equal(second.added, 200);
  assert.equal(second.ids.filter((id) => id.startsWith('b')).length, 200);
  assert.equal(second.ids.length, 600);
});

test('user: a used-up list is filled with new ids even when the day\'s limit is spent; exempt ids stay, discovered ones fill what is left', () => {
  const previous = ids('p', 600);
  const discovered = new Set(previous.slice(2)); // p0 and p1 are exempt from demotion (soon or signalled)
  const filled = accumulateBucket({ mode: 'USER', previous, today: ids('a', 600), demotedIds: discovered, dayAdded: 200 });
  assert.equal(filled.ids.filter((id) => id.startsWith('a')).length, 598);
  assert.ok(filled.ids.includes('p0') && filled.ids.includes('p1'));
  assert.equal(filled.added, 0);
  const few = accumulateBucket({ mode: 'USER', previous, today: ids('a', 50), demotedIds: discovered, dayAdded: 200 });
  assert.equal(few.ids.length, 600);
  assert.equal(few.ids.slice(0, 52).filter((id) => discovered.has(id)).length, 0, 'new and exempt ids are on top');
});

test('a held list above the capacity whose ids are all protected takes no new id', () => {
  const list = accumulateBucket({
    mode: 'ANONYMOUS',
    previous: ['a', 'b', 'c'],
    today: ['n', 'm', 'o'],
    protectedIds: new Set(['a', 'b', 'c']),
    config: small(2, 3),
  });
  assert.deepEqual(list, { ids: ['a', 'b', 'c'], added: 0 });
});

test('an id that starts soon is not pushed out; the one above it leaves instead', () => {
  const list = accumulateBucket({
    mode: 'ANONYMOUS',
    previous: ['a', 'b', 'c'],
    today: ['n'],
    protectedIds: new Set(['c']),
    config: small(3, 2),
  });
  assert.deepEqual(list.ids, ['n', 'a', 'c']);
});

test('when every held id is protected, the new ids without room are left out', () => {
  const list = accumulateBucket({
    mode: 'ANONYMOUS',
    previous: ['a', 'b'],
    today: ['n', 'm'],
    protectedIds: new Set(['a', 'b']),
    config: small(2, 2),
  });
  assert.deepEqual(list, { ids: ['a', 'b'], added: 0 });
});

test('a held list above the capacity is cut from the bottom', () => {
  const list = accumulateBucket({ mode: 'ANONYMOUS', previous: ids('p', 4), today: [], config: small(2, 2) });
  assert.deepEqual(list.ids, ['p0', 'p1']);
});

test('example 11, user: today E F G H I J K L, previous M B N gives E F M G H B I J N K L', () => {
  const list = accumulateBucket({ mode: 'USER', today: letters('E F G H I J K L'), previous: letters('M B N') });
  assert.deepEqual(list, { ids: letters('E F M G H B I J N K L'), added: 0 });
});

test('example 11, user: F was discovered (more than 3 days away) so it goes last', () => {
  const list = accumulateBucket({
    mode: 'USER',
    today: letters('E F G H I J K L'),
    previous: letters('M B N'),
    demotedIds: new Set(['F']),
  });
  assert.deepEqual(list.ids, letters('E G M H I B J K N L F'));
});

test('user: a repeat appears once and an empty side is filled by the other', () => {
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: ['a', 'b'], previous: ['b', 'c'] }).ids, ['a', 'b', 'c']);
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: [], previous: ['a', 'b'] }).ids, ['a', 'b']);
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: ['a', 'b'], previous: [] }).ids, ['a', 'b']);
});

test('user: demoted ids of both sides share the bottom with the same interleave, cut at 600', () => {
  const list = accumulateBucket({ mode: 'USER', today: ids('t', 700), previous: ['d1', 'p1'], demotedIds: new Set(['d1', 't0']) });
  assert.equal(list.ids.length, 600);
  assert.equal(list.ids.includes('d1'), false);
  assert.equal(list.ids.includes('t0'), false, 'both demoted ids are beyond the cut');
  const short = accumulateBucket({
    mode: 'USER',
    today: ['t0', 'x'],
    previous: ['d1', 'p1'],
    demotedIds: new Set(['d1', 't0']),
  });
  assert.deepEqual(short.ids, ['x', 'p1', 't0', 'd1']);
});

test('user: the room of discovered ids counts as free and the daily limit comes on top of it', () => {
  const previous = ids('p', 10);
  const today = ids('t', 10);
  const config = small(10, 2);
  const discovered = accumulateBucket({ mode: 'USER', previous, today, demotedIds: new Set(previous.slice(0, 7)), config });
  assert.equal(discovered.added, 2, 'seven filled the room of the discovered ids, two are counted');
  assert.equal(discovered.ids.filter((id) => id.startsWith('p')).length, 1);
  const full = accumulateBucket({ mode: 'USER', previous, today, config });
  assert.equal(full.added, 2);
  assert.deepEqual(full.ids.filter((id) => id.startsWith('t')), ['t0', 't1']);
  assert.equal(full.ids.filter((id) => id.startsWith('p')).length, 8);
});

test('the capacity comes from the config when one is passed', () => {
  const config = small(2, 200);
  assert.deepEqual(accumulateBucket({ mode: 'USER', today: ['a', 'b', 'c'], previous: ['z'], config }).ids.length, 2);
  assert.deepEqual(accumulateBucket({ mode: 'ANONYMOUS', today: ['a', 'b', 'c'], previous: ['z'], config }).ids.length, 2);
});
