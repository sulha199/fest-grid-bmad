import { test } from 'node:test';
import assert from 'node:assert';
import {
  formatPublicServiceReport,
  parsePublicServiceLabels,
  publicServiceLimits,
  scorePublicService,
  type PublicServiceCell,
  type PublicServiceLabels,
} from './public-service-recording-score.js';

// Fictional recording: ten posts `post-01`..`post-10` (numbered #1..#10 by the sorted ids), three runs each. No real data.
const SET = ['post-10', 'post-01', 'post-02', 'post-03', 'post-04', 'post-05', 'post-06', 'post-07', 'post-08', 'post-09'];

const LABELS = parsePublicServiceLabels(
  {
    'post-01': { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' },
    'post-02': { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' },
    'post-03': { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'fresh' },
    'post-04': { label: 'NOT', group: 'control', set: 'old' },
    'post-05': { label: 'NOT', group: 'control', set: 'fresh' },
    'post-06': { label: 'NOT', group: 'candidate', set: 'old' },
    'post-07': { label: 'NOT', group: 'candidate', set: 'fresh' },
    'post-08': { label: 'UNSURE', group: 'candidate', set: 'fresh' },
    'post-10': { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'fresh' },
    ghost: { label: 'NOT', group: 'control', set: 'old' },
  },
  'labels.json',
);

const ps = (flagged: boolean) => ({ arm: 'S' as const, incomplete: false, events: [{ types: flagged ? ['PROMOTION', 'PUBLIC_SERVICE'] : ['PROMOTION'] }, { types: ['OTHER'] }] });
const cell = (postId: string, arm: 'A' | 'B', runIndex: number, flagged: boolean): PublicServiceCell => ({ postId, arm, runIndex, outcome: 'answered', secondCall: ps(flagged) });
const runsB = (postId: string, flags: boolean[]): PublicServiceCell[] => flags.map((f, i) => cell(postId, 'B', i, f));

const CELLS: PublicServiceCell[] = [
  ...runsB('post-01', [true, true, false]), // 2 of 3: majority
  ...runsB('post-02', [true, false, false]), // 1 of 3: in any run only
  ...runsB('post-03', [false, false, false]),
  ...runsB('post-04', [true, false, false]), // control: in any run only
  ...runsB('post-05', [true, true, true]), // control: majority false positive
  ...runsB('post-06', [false, false, false]),
  ...runsB('post-07', [true, true, false]), // hard negative: majority false positive
  ...runsB('post-08', [true, true, true]), // UNSURE
  ...runsB('post-09', [true, true, true]), // no label: ignored
  ...[false, false, false].map((f, i) => cell('post-01', 'A', i, f)),
  // never usable: a non-answered cell, an answered cell with no second call, an incomplete one and one with no arm
  { postId: 'post-03', arm: 'B', runIndex: 3, outcome: 'unavailable' },
  { postId: 'post-03', arm: 'B', runIndex: 4, outcome: 'answered' },
  { postId: 'post-03', arm: 'B', runIndex: 5, outcome: 'answered', secondCall: { arm: 'S', incomplete: true, events: [{ types: ['PUBLIC_SERVICE'] }] } },
  { postId: 'post-03', arm: 'B', runIndex: 6, outcome: 'answered', secondCall: { arm: null, incomplete: false, events: [{ types: ['PUBLIC_SERVICE'] }] } },
  { postId: 'post-02', arm: 'A', runIndex: 3, outcome: 'answered' },
];

test('the numbers on a hand-calculated recording (arm B, both sets)', () => {
  const report = scorePublicService(CELLS, LABELS, SET);
  const b = report.arms.B.both;
  assert.deepStrictEqual(report.labelled.both, { positives: 4, controls: 2, hardNegatives: 2, unsure: 1 });
  assert.deepStrictEqual(b.positives, { posts: 4, withoutAnswer: [10], majorityFlagged: [1], anyFlagged: [1, 2], runs: 9, flaggedRuns: 3 });
  assert.deepStrictEqual(b.controls, { posts: 2, withoutAnswer: [], majorityFlagged: [5], anyFlagged: [4, 5], runs: 6, flaggedRuns: 4 });
  assert.deepStrictEqual(b.hardNegatives, { posts: 2, withoutAnswer: [], majorityFlagged: [7], anyFlagged: [7], runs: 6, flaggedRuns: 2 });
  assert.deepStrictEqual(b.unsure, { posts: 1, withoutAnswer: [], majorityFlagged: [8], anyFlagged: [8], runs: 3, flaggedRuns: 3 });
});

test('the split by set: old (posts 1, 2, 4, 6) and fresh (3, 5, 7, 8, 10)', () => {
  const report = scorePublicService(CELLS, LABELS, SET);
  assert.deepStrictEqual(report.labelled.old, { positives: 2, controls: 1, hardNegatives: 1, unsure: 0 });
  assert.deepStrictEqual(report.labelled.fresh, { positives: 2, controls: 1, hardNegatives: 1, unsure: 1 });
  const old = report.arms.B.old;
  assert.deepStrictEqual(old.positives, { posts: 2, withoutAnswer: [], majorityFlagged: [1], anyFlagged: [1, 2], runs: 6, flaggedRuns: 3 });
  assert.deepStrictEqual(old.controls, { posts: 1, withoutAnswer: [], majorityFlagged: [], anyFlagged: [4], runs: 3, flaggedRuns: 1 });
  assert.deepStrictEqual(old.hardNegatives, { posts: 1, withoutAnswer: [], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
  const fresh = report.arms.B.fresh;
  assert.deepStrictEqual(fresh.positives, { posts: 2, withoutAnswer: [10], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
  assert.deepStrictEqual(fresh.controls, { posts: 1, withoutAnswer: [], majorityFlagged: [5], anyFlagged: [5], runs: 3, flaggedRuns: 3 });
  assert.deepStrictEqual(fresh.hardNegatives, { posts: 1, withoutAnswer: [], majorityFlagged: [7], anyFlagged: [7], runs: 3, flaggedRuns: 2 });
});

test('the report around the figures: unlabelled posts, unmatched entries, unrecorded posts, unreadable runs, minimums, arm A', () => {
  const report = scorePublicService(CELLS, LABELS, SET);
  assert.strictEqual(report.postsInSet, 10);
  assert.strictEqual(report.postsLabelled, 9);
  assert.deepStrictEqual(report.postsWithoutLabels, [9]);
  assert.deepStrictEqual(report.unmatchedLabelEntries, [10]);
  assert.deepStrictEqual(report.labelledPostsWithoutRecording, [10]);
  assert.deepStrictEqual(report.unreadableRuns, { A: 1, B: 3 });
  assert.deepStrictEqual(report.insufficient, ['positives 4 of at least 10', 'controls 2 of at least 10', 'hard negatives 2 of at least 5']);
  assert.strictEqual(report.armAFlaggedRuns, 0);
  assert.deepStrictEqual(report.arms.A.both.positives, { posts: 4, withoutAnswer: [2, 3, 10], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
});

test('a tie is not a majority; a post with no answered run is not flagged; an empty recording is all zeros', () => {
  const labels: PublicServiceLabels = parsePublicServiceLabels({ a: { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' } }, 'l');
  const tie = scorePublicService([cell('a', 'B', 0, true), cell('a', 'B', 1, false)], labels, ['a']);
  assert.deepStrictEqual(tie.arms.B.both.positives.majorityFlagged, []);
  assert.deepStrictEqual(tie.arms.B.both.positives.anyFlagged, [1]);
  const six = scorePublicService([true, true, true, true, false, false].map((f, i) => cell('a', 'B', i, f)), labels, ['a']);
  assert.deepStrictEqual(six.arms.B.both.positives.majorityFlagged, [1], 'four of six');
  const five = scorePublicService([true, true, true, false, false, false].map((f, i) => cell('a', 'B', i, f)), labels, ['a']);
  assert.deepStrictEqual(five.arms.B.both.positives.majorityFlagged, [], 'three of six');
  const empty = scorePublicService([], labels, ['a']);
  assert.deepStrictEqual(empty.arms.B.both.positives.withoutAnswer, [1]);
  assert.deepStrictEqual(empty.labelledPostsWithoutRecording, [1]);
});

test('an event without a types list does not flag; a cell for a post outside the set is refused', () => {
  const labels = parsePublicServiceLabels({ a: { label: 'NOT', group: 'control', set: 'fresh' } }, 'l');
  const noTypes: PublicServiceCell = { postId: 'a', arm: 'B', runIndex: 0, outcome: 'answered', secondCall: { arm: 'X', incomplete: false, events: [{}, { types: [] }] } };
  assert.deepStrictEqual(scorePublicService([noTypes], labels, ['a']).arms.B.both.controls.anyFlagged, []);
  assert.throws(() => scorePublicService([cell('zzz', 'B', 0, true)], labels, ['a']), /not in the frozen set/);
});

test('a repeated cell is refused with the post number, never the id; a post with fewer usable runs is listed (review 2026-12-28)', () => {
  const labels = parsePublicServiceLabels(
    { a: { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' }, b: { label: 'NOT', group: 'control', set: 'old' } },
    'l',
  );
  assert.throws(() => scorePublicService([cell('b', 'B', 2, true), cell('b', 'B', 2, true)], labels, ['a', 'b']), {
    message: 'the recording holds a repeated cell (same post, arm and run) for post #2',
  });
  // the same run index on the other arm, or another run on the same arm, is not a repeat
  assert.doesNotThrow(() => scorePublicService([cell('a', 'A', 0, false), cell('a', 'B', 0, false), cell('a', 'B', 1, false)], labels, ['a', 'b']));
  const report = scorePublicService([cell('a', 'B', 0, true), cell('b', 'B', 0, false), cell('b', 'B', 1, false), cell('b', 'B', 2, false)], labels, ['a', 'b']);
  assert.deepStrictEqual(report.postsWithFewerRuns, { A: [], B: [1] }, 'post #1 has one usable run where post #2 has three');
  assert.match(formatPublicServiceReport(report).join('\n'), /Arm B: labelled posts with fewer usable runs than the most any post has \(their majority rests on fewer runs\): #1\./);
});

test('an id that looks like an object member is an ordinary id', () => {
  const labels = parsePublicServiceLabels(JSON.parse('{"__proto__": {"label":"NOT","group":"control","set":"old"}}'), 'l');
  const report = scorePublicService([cell('constructor', 'B', 0, true)], labels, ['constructor', '__proto__']);
  assert.deepStrictEqual(report.postsWithoutLabels, [2], '"constructor" (#2) has no label; "__proto__" (#1) has');
  assert.strictEqual(report.postsLabelled, 1);
  assert.deepStrictEqual(report.labelled.both.controls, 1);
});

test('arm A showing the type raises the alarm', () => {
  const alarm = scorePublicService([cell('post-01', 'A', 0, true), cell('post-09', 'A', 0, true)], LABELS, SET);
  assert.strictEqual(alarm.armAFlaggedRuns, 2, 'counts runs on any post, labelled or not');
  assert.ok(formatPublicServiceReport(alarm).some((line) => line.startsWith('ALARM: arm A carries PUBLIC_SERVICE in 2 run(s)')));
  assert.ok(!formatPublicServiceReport(scorePublicService(CELLS, LABELS, SET)).some((line) => line.startsWith('ALARM')));
});

test('the limits: recall at least 80%, controls at most 10%, hard negatives at most 20%, by post; empty kinds judge nothing', () => {
  const figure = (positives: [number, number], controls: [number, number], hard: [number, number]) => {
    const kind = (flagged: number, posts: number) => ({ posts, withoutAnswer: [], majorityFlagged: Array.from({ length: flagged }, (_, i) => i + 1), anyFlagged: [], runs: 0, flaggedRuns: 0 });
    const none = kind(0, 0);
    return { positives: kind(...positives), controls: kind(...controls), hardNegatives: kind(...hard), unsure: none };
  };
  assert.deepStrictEqual(publicServiceLimits(figure([8, 10], [1, 10], [1, 5])), { recall: true, controls: true, hardNegatives: true });
  assert.deepStrictEqual(publicServiceLimits(figure([7, 10], [2, 10], [2, 5])), { recall: false, controls: false, hardNegatives: false });
  assert.deepStrictEqual(publicServiceLimits(figure([0, 0], [0, 0], [0, 0])), { recall: null, controls: null, hardNegatives: null });
});

test('the report prints counts and #n only, the limits, INSUFFICIENT LABELS and the per-set sections', () => {
  const text = formatPublicServiceReport(scorePublicService(CELLS, LABELS, SET)).join('\n');
  assert.match(text, /INSUFFICIENT LABELS: positives 4 of at least 10; controls 2 of at least 10; hard negatives 2 of at least 5 \(both sets together\)/);
  assert.match(text, /## Arm B, both sets/);
  assert.match(text, /## Arm B, old set/);
  assert.match(text, /## Arm A, fresh set/);
  assert.match(text, /- positives: 4 post\(s\); detected by majority 1 \(25\.0%; #1\); in any run 2; runs 3 of 9; no answered run: #10\./);
  assert.match(text, /- controls: 2 post\(s\); flagged by majority 1 \(50\.0%; #5\)/);
  // arm B, both sets: post #10 (a labelled positive) has no answered run, so recall is not read as met or missed
  assert.match(text, /- limits: recall INSUFFICIENT \(1 post\(s\) with no answered run\); controls OUTSIDE the limit; hard negatives OUTSIDE the limit\./);
  assert.match(text, /Arm B: labelled posts with fewer usable runs than the most any post has \(their majority rests on fewer runs\): none\./);
  assert.match(text, /UNSURE \(counted apart, never in a limit\)/);
  assert.match(text, /Labelled posts with no recorded cell: #10\./);
  assert.match(text, /Label entries that match no post of the set: 1 \(entries 10 of the labels file\)\./);
  assert.match(text, /Arm B: answered runs with no usable second call \(counted nowhere below\): 3\./);
  assert.ok(!/post-0|ghost/.test(text), 'no post id appears');
  // an empty kind prints n/a and "no labelled posts"; enough labels print no INSUFFICIENT line
  const empty = formatPublicServiceReport(scorePublicService([], parsePublicServiceLabels({}, 'l'), [])).join('\n');
  assert.match(empty, /n\/a/);
  assert.match(empty, /no labelled posts/);
  assert.match(empty, /Label entries that match no post of the set: none\./);
  assert.match(empty, /INSUFFICIENT LABELS/);
  const labels: PublicServiceLabels = parsePublicServiceLabels(
    Object.fromEntries([
      ...Array.from({ length: 10 }, (_, i) => [`p${i}`, { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' }]),
      ...Array.from({ length: 10 }, (_, i) => [`c${i}`, { label: 'NOT', group: 'control', set: 'fresh' }]),
      ...Array.from({ length: 5 }, (_, i) => [`h${i}`, { label: 'NOT', group: 'candidate', set: 'fresh' }]),
    ]),
    'l',
  );
  const enough = scorePublicService([], labels, Object.keys(labels));
  assert.deepStrictEqual(enough.insufficient, []);
  assert.ok(!formatPublicServiceReport(enough).join('\n').includes('INSUFFICIENT LABELS'));
});

test('parsePublicServiceLabels names the entry and the field, never a value or an id', () => {
  assert.throws(() => parsePublicServiceLabels([], 'f.json'), /must be a JSON object keyed by post id/);
  assert.throws(() => parsePublicServiceLabels({ secretId: 5 }, 'f.json'), (error: Error) => /entry 1 must be an object/.test(error.message) && !/secretId/.test(error.message));
  assert.throws(
    () => parsePublicServiceLabels({ a: { label: 'MAYBE', group: 'x', set: 'later' } }, 'f.json'),
    /entry 1: label must be PUBLIC_SERVICE, NOT or UNSURE; entry 1: group must be control or candidate; entry 1: set must be old or fresh/,
  );
  assert.throws(() => parsePublicServiceLabels({ a: { label: 'PUBLIC_SERVICE', group: 'control', set: 'old' } }, 'f.json'), /entry 1: a control cannot be labelled PUBLIC_SERVICE/);
  assert.throws(() => parsePublicServiceLabels({ a: { label: 5, group: 5, set: 5 } }, 'f.json'), /label must be/);
  const ok = parsePublicServiceLabels({ a: { label: 'UNSURE', group: 'control', set: 'old' } }, 'f.json');
  assert.deepStrictEqual({ ...ok.a }, { label: 'UNSURE', group: 'control', set: 'old' });
});
