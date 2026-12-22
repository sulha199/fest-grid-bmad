import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  appendRelease,
  buildFrozenSet,
  countUsedPosts,
  emptyGateHistory,
  freshnessProblem,
  frozenSetProblems,
  gatePostKey,
  parseFrozenSet,
  parseGateHistory,
  previousComposerPrecision,
  recordingPredatesFreeze,
  type GateHistoryRelease,
} from './index.js';

const release = (over: Partial<GateHistoryRelease> = {}): GateHistoryRelease => ({
  releaseId: 'r1',
  freezeId: 'freeze-r1',
  date: '2026-12-01',
  postCount: 2,
  runs: 6,
  verdict: 'PASS',
  model: 'm',
  promptHashB: 'abc',
  postKeyHashes: ['h1', 'h2'],
  composer: { shown: 10, correct: 8, precision: 0.8 },
  ...over,
});

test('gatePostKey joins the id and the normalised caption', () => {
  assert.equal(gatePostKey('p1', '  Hello,   WORLD! '), 'p1\nhello world');
  assert.equal(gatePostKey('p1', 'hello world'), gatePostKey('p1', 'Hello World'));
});

test('parseGateHistory accepts a history and refuses a malformed one', () => {
  assert.deepEqual(parseGateHistory(emptyGateHistory(), 'h.json'), { version: 1, releases: [] });
  assert.equal(parseGateHistory({ version: 1, releases: [release()] }, 'h.json').releases.length, 1);
  assert.throws(() => parseGateHistory({ version: 2, releases: [] }, 'h.json'), /h\.json: a gate history needs/);
  assert.throws(() => parseGateHistory(null, 'h.json'), /needs version 1/);
  assert.throws(() => parseGateHistory({ version: 1, releases: [{}] }, 'h.json'), /releases\[0\] needs/);
});

test('freshness: used posts are counted, the message gives the count and never a post', () => {
  const history = appendRelease(emptyGateHistory(), release());
  assert.equal(countUsedPosts(['h1', 'x', 'h2'], history), 2);
  assert.equal(freshnessProblem(['x', 'y'], history), null);
  assert.equal(freshnessProblem(['h1', 'x'], history), '1 of 2 posts of this set were used by an earlier release (a gate set must be fresh: write a new set)');
  assert.equal(freshnessProblem(['h1'], emptyGateHistory()), null);
  // the set of that very release is not an earlier release
  assert.equal(freshnessProblem(['h1', 'h2'], history, 'freeze-r1'), null);
  assert.equal(countUsedPosts(['h1'], history, 'another-freeze'), 1);
});

test('appendRelease does not change its input', () => {
  const history = emptyGateHistory();
  const next = appendRelease(history, release());
  assert.equal(history.releases.length, 0);
  assert.equal(next.releases.length, 1);
});

test('previousComposerPrecision is the latest recorded precision, or null for the first release', () => {
  assert.equal(previousComposerPrecision(emptyGateHistory()), null);
  const history = appendRelease(appendRelease(emptyGateHistory(), release({ composer: { shown: 10, correct: 9, precision: 0.9 } })), release({ composer: { shown: 0, correct: 0, precision: null } }));
  assert.equal(previousComposerPrecision(history), 0.9);
});

test('a frozen set: built, parsed, and checked against the files now', () => {
  const frozen = buildFrozenSet({ a: 'h1', b: 'h2' }, 'freeze-1', '2026-12-02T10:00:00Z');
  assert.equal(frozen.postCount, 2);
  assert.deepEqual(parseFrozenSet(frozen, 'frozen.json'), frozen);
  assert.throws(() => parseFrozenSet({ version: 1 }, 'frozen.json'), /frozen\.json needs/);
  assert.throws(() => parseFrozenSet(null, 'frozen.json'), /needs version 1/);
  assert.deepEqual(frozenSetProblems(frozen, { a: 'h1', b: 'h2' }), []);
  assert.deepEqual(frozenSetProblems(frozen, { a: 'CHANGED', c: 'h3' }), [
    '1 post label file(s) changed after the freeze',
    '1 frozen post(s) are missing from the set folder',
    '1 post(s) were added to the set folder after the freeze',
  ]);
});

test('a recording that predates the freeze is detected; an empty recording does not', () => {
  assert.equal(recordingPredatesFreeze('2026-12-02T10:00:00Z', '2026-12-02T09:59:59Z'), true);
  assert.equal(recordingPredatesFreeze('2026-12-02T10:00:00Z', '2026-12-02T10:00:00Z'), false);
  assert.equal(recordingPredatesFreeze('2026-12-02T10:00:00Z', null), false);
});
