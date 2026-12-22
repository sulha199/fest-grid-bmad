import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MAX_MEMORY_RATIO, comparePeakMemory, postPeakRss, type MemoryRecording } from './index.js';

const MB = 1024 * 1024;
const recording = (peaks: Array<[number, number]>, node = 'v24.0.0', platform = 'win32'): MemoryRecording => ({
  label: 'x',
  node,
  platform,
  mode: 'no-model',
  repeats: 3,
  posts: peaks.map(([build, call], i) => ({ postId: `p${i}`, buildRssBytes: build * MB, buildHeapBytes: MB, callRssBytes: call * MB, callHeapBytes: MB })),
});

test('a post peak is the higher of its build and its call', () => {
  assert.equal(postPeakRss(recording([[300, 200]]).posts[0]!), 300 * MB);
  assert.equal(postPeakRss(recording([[100, 250]]).posts[0]!), 250 * MB);
});

test('comparePeakMemory: the ratio of the two highest peaks, within the 1.10 default (hand-calculated)', () => {
  const without = recording([[300, 280], [400, 350]]); // peak 400
  const within = comparePeakMemory(without, recording([[310, 300], [430, 380]], 'v24.1.0', 'linux')); // peak 430, ratio 1.075
  assert.equal(within.withoutPeakRssBytes, 400 * MB);
  assert.equal(within.withPeakRssBytes, 430 * MB);
  assert.equal(within.ratio, 1.075);
  assert.equal(within.within, true);
  assert.equal(within.maxRatio, DEFAULT_MAX_MEMORY_RATIO);
  assert.deepEqual(within.perPostRatios, [310 / 300, 430 / 400]);
  assert.deepEqual(within.node, { without: 'v24.0.0', with: 'v24.1.0' });
  assert.deepEqual(within.platform, { without: 'win32', with: 'linux' });
  const over = comparePeakMemory(without, recording([[300, 280], [450, 350]])); // 450 / 400 = 1.125
  assert.equal(over.within, false);
  assert.equal(comparePeakMemory(without, recording([[300, 280], [450, 350]]), 1.2).within, true);
});

test('comparePeakMemory refuses different or empty sets and a non-positive peak', () => {
  assert.throws(() => comparePeakMemory(recording([[1, 1]]), recording([[1, 1], [1, 1]])), /same, non-empty set/);
  assert.throws(() => comparePeakMemory(recording([]), recording([])), /same, non-empty set/);
  assert.throws(() => comparePeakMemory(recording([[0, 0]]), recording([[1, 1]])), /positive/);
});
