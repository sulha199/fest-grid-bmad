import { test } from 'node:test';
import assert from 'node:assert';
import {
  formatPublicServiceReport,
  parsePublicServiceLabels,
  publicServiceLimitReadings,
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
  const report = scorePublicService(CELLS, LABELS, SET, 3);
  const b = report.arms.B.both;
  assert.deepStrictEqual(report.labelled.both, { positives: 4, controls: 2, hardNegatives: 2, unsure: 1 });
  assert.deepStrictEqual(b.positives, { posts: 4, withoutAnswer: [10], belowFloor: [10], majorityFlagged: [1], anyFlagged: [1, 2], runs: 9, flaggedRuns: 3 });
  assert.deepStrictEqual(b.controls, { posts: 2, withoutAnswer: [], belowFloor: [], majorityFlagged: [5], anyFlagged: [4, 5], runs: 6, flaggedRuns: 4 });
  assert.deepStrictEqual(b.hardNegatives, { posts: 2, withoutAnswer: [], belowFloor: [], majorityFlagged: [7], anyFlagged: [7], runs: 6, flaggedRuns: 2 });
  assert.deepStrictEqual(b.unsure, { posts: 1, withoutAnswer: [], belowFloor: [], majorityFlagged: [8], anyFlagged: [8], runs: 3, flaggedRuns: 3 });
});

test('the split by set: old (posts 1, 2, 4, 6) and fresh (3, 5, 7, 8, 10)', () => {
  const report = scorePublicService(CELLS, LABELS, SET, 3);
  assert.deepStrictEqual(report.labelled.old, { positives: 2, controls: 1, hardNegatives: 1, unsure: 0 });
  assert.deepStrictEqual(report.labelled.fresh, { positives: 2, controls: 1, hardNegatives: 1, unsure: 1 });
  const old = report.arms.B.old;
  assert.deepStrictEqual(old.positives, { posts: 2, withoutAnswer: [], belowFloor: [], majorityFlagged: [1], anyFlagged: [1, 2], runs: 6, flaggedRuns: 3 });
  assert.deepStrictEqual(old.controls, { posts: 1, withoutAnswer: [], belowFloor: [], majorityFlagged: [], anyFlagged: [4], runs: 3, flaggedRuns: 1 });
  assert.deepStrictEqual(old.hardNegatives, { posts: 1, withoutAnswer: [], belowFloor: [], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
  const fresh = report.arms.B.fresh;
  assert.deepStrictEqual(fresh.positives, { posts: 2, withoutAnswer: [10], belowFloor: [10], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
  assert.deepStrictEqual(fresh.controls, { posts: 1, withoutAnswer: [], belowFloor: [], majorityFlagged: [5], anyFlagged: [5], runs: 3, flaggedRuns: 3 });
  assert.deepStrictEqual(fresh.hardNegatives, { posts: 1, withoutAnswer: [], belowFloor: [], majorityFlagged: [7], anyFlagged: [7], runs: 3, flaggedRuns: 2 });
});

test('the report around the figures: unlabelled posts, unmatched entries, unrecorded posts, unreadable runs, minimums, arm A', () => {
  const report = scorePublicService(CELLS, LABELS, SET, 3);
  assert.strictEqual(report.postsInSet, 10);
  assert.strictEqual(report.postsLabelled, 9);
  assert.deepStrictEqual(report.postsWithoutLabels, [9]);
  assert.deepStrictEqual(report.unmatchedLabelEntries, [10]);
  assert.deepStrictEqual(report.labelledPostsWithoutRecording, [10]);
  assert.deepStrictEqual(report.unreadableRuns, { A: 1, B: 3 });
  assert.deepStrictEqual(report.insufficient, ['positives 4 of at least 10', 'controls 2 of at least 10', 'hard negatives 2 of at least 5']);
  assert.strictEqual(report.armAFlaggedRuns, 0);
  assert.deepStrictEqual(report.arms.A.both.positives, { posts: 4, withoutAnswer: [2, 3, 10], belowFloor: [2, 3, 10], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
});

test('a tie is not a majority; a post with no answered run is not flagged; an empty recording is all zeros', () => {
  const labels: PublicServiceLabels = parsePublicServiceLabels({ a: { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' } }, 'l');
  const tie = scorePublicService([cell('a', 'B', 0, true), cell('a', 'B', 1, false)], labels, ['a'], 6);
  assert.deepStrictEqual(tie.arms.B.both.positives.majorityFlagged, []);
  assert.deepStrictEqual(tie.arms.B.both.positives.anyFlagged, [1]);
  const six = scorePublicService([true, true, true, true, false, false].map((f, i) => cell('a', 'B', i, f)), labels, ['a'], 6);
  assert.deepStrictEqual(six.arms.B.both.positives.majorityFlagged, [1], 'four of six');
  const five = scorePublicService([true, true, true, false, false, false].map((f, i) => cell('a', 'B', i, f)), labels, ['a'], 6);
  assert.deepStrictEqual(five.arms.B.both.positives.majorityFlagged, [], 'three of six');
  const empty = scorePublicService([], labels, ['a'], 6);
  assert.deepStrictEqual(empty.arms.B.both.positives.withoutAnswer, [1]);
  assert.deepStrictEqual(empty.labelledPostsWithoutRecording, [1]);
});

test('an event without a types list does not flag; a cell for a post outside the set is refused', () => {
  const labels = parsePublicServiceLabels({ a: { label: 'NOT', group: 'control', set: 'fresh' } }, 'l');
  const noTypes: PublicServiceCell = { postId: 'a', arm: 'B', runIndex: 0, outcome: 'answered', secondCall: { arm: 'X', incomplete: false, events: [{}, { types: [] }] } };
  assert.deepStrictEqual(scorePublicService([noTypes], labels, ['a'], 3).arms.B.both.controls.anyFlagged, []);
  assert.throws(() => scorePublicService([cell('zzz', 'B', 0, true)], labels, ['a'], 3), /not in the frozen set/);
});

test('a repeated cell is refused with the post number, never the id; a post with fewer usable runs is listed (review 2026-12-28)', () => {
  const labels = parsePublicServiceLabels(
    { a: { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' }, b: { label: 'NOT', group: 'control', set: 'old' } },
    'l',
  );
  assert.throws(() => scorePublicService([cell('b', 'B', 2, true), cell('b', 'B', 2, true)], labels, ['a', 'b'], 3), {
    message: 'the recording holds a repeated cell (same post, arm and run) for post #2',
  });
  // the same run index on the other arm, or another run on the same arm, is not a repeat
  assert.doesNotThrow(() => scorePublicService([cell('a', 'A', 0, false), cell('a', 'B', 0, false), cell('a', 'B', 1, false)], labels, ['a', 'b'], 3));
  const report = scorePublicService([cell('a', 'B', 0, true), cell('b', 'B', 0, false), cell('b', 'B', 1, false), cell('b', 'B', 2, false)], labels, ['a', 'b'], 3);
  assert.deepStrictEqual(report.postsWithFewerRuns, { A: [], B: [1] }, 'post #1 has one usable run where post #2 has three');
  assert.match(formatPublicServiceReport(report).join('\n'), /Arm B: labelled posts with fewer usable runs than the 3 planned \(their majority rests on fewer runs\): #1\./);
});

test('an id that looks like an object member is an ordinary id', () => {
  const labels = parsePublicServiceLabels(JSON.parse('{"__proto__": {"label":"NOT","group":"control","set":"old"}}'), 'l');
  const report = scorePublicService([cell('constructor', 'B', 0, true)], labels, ['constructor', '__proto__'], 3);
  assert.deepStrictEqual(report.postsWithoutLabels, [2], '"constructor" (#2) has no label; "__proto__" (#1) has');
  assert.strictEqual(report.postsLabelled, 1);
  assert.deepStrictEqual(report.labelled.both.controls, 1);
});

test('arm A showing the type raises the alarm', () => {
  const alarm = scorePublicService([cell('post-01', 'A', 0, true), cell('post-09', 'A', 0, true)], LABELS, SET, 3);
  assert.strictEqual(alarm.armAFlaggedRuns, 2, 'counts runs on any post, labelled or not');
  assert.ok(formatPublicServiceReport(alarm).some((line) => line.startsWith('ALARM: arm A carries PUBLIC_SERVICE in 2 run(s)')));
  assert.ok(!formatPublicServiceReport(scorePublicService(CELLS, LABELS, SET, 3)).some((line) => line.startsWith('ALARM')));
});

test('the limit readings: recall at least 80%, controls at most 10%, hard negatives at most 20%, by post; posts below the run floor can move them', () => {
  const figure = (positives: [number, number, number], controls: [number, number, number], hard: [number, number, number]) => {
    // [majority-flagged posts, labelled posts, posts below the run floor]; the below-floor posts are the LAST numbers and are not flagged unless counted
    const kind = (flagged: number, posts: number, below: number) => ({
      posts,
      withoutAnswer: [],
      belowFloor: Array.from({ length: below }, (_, i) => 100 + i),
      majorityFlagged: [...Array.from({ length: flagged }, (_, i) => i + 1)],
      anyFlagged: [],
      runs: 0,
      flaggedRuns: 0,
    });
    return { positives: kind(...positives), controls: kind(...controls), hardNegatives: kind(...hard), unsure: kind(0, 0, 0) };
  };
  assert.deepStrictEqual(publicServiceLimitReadings(figure([8, 10, 0], [1, 10, 0], [1, 5, 0])), { recall: 'within', controls: 'within', hardNegatives: 'within' });
  assert.deepStrictEqual(publicServiceLimitReadings(figure([7, 10, 0], [2, 10, 0], [2, 5, 0])), { recall: 'outside', controls: 'outside', hardNegatives: 'outside' });
  assert.deepStrictEqual(publicServiceLimitReadings(figure([0, 0, 0], [0, 0, 0], [0, 0, 0])), { recall: 'none', controls: 'none', hardNegatives: 'none' });
  // below-floor posts: a limit that holds whichever way they end keeps its verdict (recall 8 of 10 already met; 2 controls flagged already over 10%)
  assert.deepStrictEqual(publicServiceLimitReadings(figure([8, 10, 1], [2, 10, 1], [0, 5, 0])), { recall: 'within', controls: 'outside', hardNegatives: 'within' });
  // ... and one that could still change reads insufficient (7 sure + 2 open could reach 9 or stay 7; 1 sure control + 1 open could reach 2)
  assert.deepStrictEqual(publicServiceLimitReadings(figure([7, 10, 2], [1, 10, 1], [0, 5, 2])), { recall: 'insufficient', controls: 'insufficient', hardNegatives: 'insufficient' });
  // recall that cannot be met even if every open post is detected stays outside
  assert.strictEqual(publicServiceLimitReadings(figure([5, 10, 2], [0, 10, 0], [0, 5, 0])).recall, 'outside');
});

test('a labelled run with no event (second call with no arm and no events) is a usable run that does not flag; an incomplete one or one with events and no arm is not', () => {
  const labels = parsePublicServiceLabels({ a: { label: 'NOT', group: 'control', set: 'old' } }, 'l');
  const noEvent = (runIndex: number): PublicServiceCell => ({ postId: 'a', arm: 'B', runIndex, outcome: 'answered', secondCall: { arm: null, incomplete: false, events: [] } });
  const report = scorePublicService([noEvent(0), noEvent(1), noEvent(2)], labels, ['a'], 3);
  assert.deepStrictEqual(report.arms.B.both.controls, { posts: 1, withoutAnswer: [], belowFloor: [], majorityFlagged: [], anyFlagged: [], runs: 3, flaggedRuns: 0 });
  assert.deepStrictEqual(report.unreadableRuns, { A: 0, B: 0 });
  const unusable: PublicServiceCell[] = [
    { postId: 'a', arm: 'B', runIndex: 0, outcome: 'answered', secondCall: { arm: null, incomplete: true, events: [] } },
    { postId: 'a', arm: 'B', runIndex: 1, outcome: 'answered', secondCall: { arm: null, incomplete: false, events: [{ types: ['OTHER'] }] } },
  ];
  assert.deepStrictEqual(scorePublicService(unusable, labels, ['a'], 3).unreadableRuns, { A: 0, B: 2 });
});

test('the planned number of runs must be a whole number of at least 1; the floor is a strict majority of it', () => {
  const labels = parsePublicServiceLabels({}, 'l');
  for (const bad of [0, -1, 2.5, Number.NaN]) assert.throws(() => scorePublicService([], labels, [], bad), /whole number of at least 1/);
  assert.strictEqual(scorePublicService([], labels, [], 6).minUsableRuns, 4);
  assert.strictEqual(scorePublicService([], labels, [], 5).minUsableRuns, 3);
  assert.strictEqual(scorePublicService([], labels, [], 1).minUsableRuns, 1);
});

test('the limit lines keep a certain verdict and name the posts below the run floor; INSUFFICIENT only where the result could still change (owner 2026-12-28)', () => {
  const entries: Array<[string, object]> = [
    ...Array.from({ length: 10 }, (_, i): [string, object] => [`c${i}`, { label: 'NOT', group: 'control', set: 'old' }]),
    ...Array.from({ length: 5 }, (_, i): [string, object] => [`h${i}`, { label: 'NOT', group: 'candidate', set: 'fresh' }]),
    ...Array.from({ length: 10 }, (_, i): [string, object] => [`p${i}`, { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'fresh' }]),
  ];
  const labels = parsePublicServiceLabels(Object.fromEntries(entries), 'l');
  const ids = entries.map(([id]) => id); // sorted: c0..c9 = #1-#10, h0..h4 = #11-#15, p0..p9 = #16-#25
  const sixRuns = (id: string, flagged: boolean): PublicServiceCell[] => [0, 1, 2, 3, 4, 5].map((i) => cell(id, 'B', i, flagged));
  const cells: PublicServiceCell[] = [
    ...['c0', 'c1'].flatMap((id) => sixRuns(id, true)), // two controls flagged by majority
    ...['c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9'].flatMap((id) => sixRuns(id, false)), // c2: no cell at all
    ...['h0', 'h1', 'h2'].flatMap((id) => sixRuns(id, false)),
    ...[0, 1].map((i) => cell('h3', 'B', i, true)), // two runs of six, both flag: below the floor of four
    ...[0, 1].map((i) => cell('h4', 'B', i, true)),
    ...['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'].flatMap((id) => sixRuns(id, true)), // eight positives detected
    ...sixRuns('p8', false), // p9: no cell at all
  ];
  const report = scorePublicService(cells, labels, ids, 6);
  assert.deepStrictEqual(report.insufficient, []);
  assert.deepStrictEqual(report.postsWithFewerRuns, { A: [], B: [14, 15] });
  assert.strictEqual(report.minUsableRuns, 4);
  const lines = formatPublicServiceReport(report);
  const armB = lines[lines.indexOf('## Arm B, both sets') + 5];
  assert.ok(armB.startsWith('- limits:'), 'the limits line of arm B, both sets');
  assert.strictEqual(
    armB,
    '- limits: recall within the limit (1 post(s) with fewer than 4 usable run(s)); controls OUTSIDE the limit (1 post(s) with fewer than 4 usable run(s)); hard negatives INSUFFICIENT (2 post(s) with fewer than 4 usable run(s)).',
  );
  // a scope with no labelled post of a kind (all controls are in the old set) judges nothing
  assert.ok(lines.some((line) => line === '- limits: recall within the limit (1 post(s) with fewer than 4 usable run(s)); controls no labelled posts; hard negatives INSUFFICIENT (2 post(s) with fewer than 4 usable run(s)).'));
  assert.ok(lines.includes('Arm B: labelled posts with fewer usable runs than the 6 planned (their majority rests on fewer runs): #14, #15.'));
});

test('with every run answered the limit lines carry no note: within and OUTSIDE read as the strict-majority figures', () => {
  const entries: Array<[string, object]> = [
    ...Array.from({ length: 10 }, (_, i): [string, object] => [`c${i}`, { label: 'NOT', group: 'control', set: 'old' }]),
    ...Array.from({ length: 5 }, (_, i): [string, object] => [`h${i}`, { label: 'NOT', group: 'candidate', set: 'old' }]),
    ...Array.from({ length: 10 }, (_, i): [string, object] => [`p${i}`, { label: 'PUBLIC_SERVICE', group: 'candidate', set: 'old' }]),
  ];
  const labels = parsePublicServiceLabels(Object.fromEntries(entries), 'l');
  const flaggedIds = new Set(['c0', 'c1', ...Array.from({ length: 10 }, (_, i) => `p${i}`)]);
  const cells = entries.flatMap(([id]) => [0, 1, 2, 3, 4, 5].map((i) => cell(id, 'B', i, flaggedIds.has(id))));
  const lines = formatPublicServiceReport(scorePublicService(cells, labels, entries.map(([id]) => id), 6));
  assert.strictEqual(lines[lines.indexOf('## Arm B, both sets') + 5], '- limits: recall within the limit; controls OUTSIDE the limit; hard negatives within the limit.');
});

test('when the labels are insufficient no limit line reads a verdict', () => {
  const lines = formatPublicServiceReport(scorePublicService([cell('post-01', 'B', 0, true)], LABELS, SET, 1));
  const limitLines = lines.filter((line) => line.startsWith('- limits:'));
  assert.strictEqual(limitLines.length, 6, 'two arms, three scopes');
  assert.ok(limitLines.every((line) => line === '- limits: no verdict (labels insufficient).'));
});

test('the report prints counts and #n only, the limits, INSUFFICIENT LABELS and the per-set sections', () => {
  const text = formatPublicServiceReport(scorePublicService(CELLS, LABELS, SET, 3)).join('\n');
  assert.match(text, /INSUFFICIENT LABELS: positives 4 of at least 10; controls 2 of at least 10; hard negatives 2 of at least 5 \(both sets together\)/);
  assert.match(text, /## Arm B, both sets/);
  assert.match(text, /## Arm B, old set/);
  assert.match(text, /## Arm A, fresh set/);
  assert.match(text, /- positives: 4 post\(s\); detected by majority 1 \(25\.0%; #1\); in any run 2; runs 3 of 9; no answered run: #10\./);
  assert.match(text, /- controls: 2 post\(s\); flagged by majority 1 \(50\.0%; #5\)/);
  // these labels do not reach the minimums of Story 11.38: no verdict is read from any limit line
  assert.match(text, /- limits: no verdict \(labels insufficient\)\./);
  assert.ok(!/recall within|OUTSIDE the limit/.test(text));
  assert.match(text, /Arm B: labelled posts with fewer usable runs than the 3 planned \(their majority rests on fewer runs\): none\./);
  assert.match(text, /UNSURE \(counted apart, never in a limit\)/);
  assert.match(text, /Labelled posts with no recorded cell: #10\./);
  assert.match(text, /Label entries that match no post of the set: 1 \(entries 10 of the labels file\)\./);
  assert.match(text, /Arm B: answered runs with no usable second call \(counted nowhere below\): 3\./);
  assert.ok(!/post-0|ghost/.test(text), 'no post id appears');
  // an empty kind prints n/a and "no labelled posts"; enough labels print no INSUFFICIENT line
  const empty = formatPublicServiceReport(scorePublicService([], parsePublicServiceLabels({}, 'l'), [], 3)).join('\n');
  assert.match(empty, /n\/a/);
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
  const enough = scorePublicService([], labels, Object.keys(labels), 6);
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
