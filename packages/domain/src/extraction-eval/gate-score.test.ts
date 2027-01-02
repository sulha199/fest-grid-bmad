import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decideVerdict,
  failedCriteria,
  lostEventsOrSchedules,
  scoreGate,
  type ComposerState,
  type GateArm,
  type GateCellView,
  type GateOutcome,
  type LabelledPost,
  type ScorableEvent,
} from './index.js';

// All data is INVENTED (the repository is public). Label: "Event A" with one schedule, "Event B" with two.
const label: LabelledPost = {
  postId: 'p-1',
  caption: 'Invented',
  images: [],
  publishedAt: '2026-12-01T00:00:00Z',
  events: [
    { eventName: 'Event A', schedules: [{ eventStartDate: '2026-12-10' }] },
    { eventName: 'Event B', schedules: [{ eventStartDate: '2026-12-11' }, { eventStartDate: '2026-12-12' }] },
  ],
};
const evA: ScorableEvent = { eventName: 'Event A', schedules: [{ eventStartDate: '2026-12-10' }] };
const evB2: ScorableEvent = { eventName: 'Event B', schedules: [{ eventStartDate: '2026-12-11' }, { eventStartDate: '2026-12-12' }] };
const evB1: ScorableEvent = { eventName: 'Event B', schedules: [{ eventStartDate: '2026-12-11' }] };
const evC: ScorableEvent = { eventName: 'Event C', schedules: [{ eventStartDate: '2026-12-20' }] };
const evNoSchedules: ScorableEvent = { eventName: 'Event B' };

const cell = (arm: GateArm, runIndex: number, outcome: GateOutcome, events?: ScorableEvent[]): GateCellView => ({ arm, runIndex, outcome, ...(events ? { events } : {}) });

test('lostEventsOrSchedules: fewer events or fewer schedules lose; extra events do not', () => {
  assert.equal(lostEventsOrSchedules(label, [evA, evB2]), false);
  assert.equal(lostEventsOrSchedules(label, [evA]), true);
  assert.equal(lostEventsOrSchedules(label, [evA, evB1]), true);
  assert.equal(lostEventsOrSchedules(label, [evA, evNoSchedules]), true);
  assert.equal(lostEventsOrSchedules(label, [evA, evB2, evC]), false);
});

test('scoreGate counts lost runs per arm over three runs (hand-calculated)', () => {
  // Arm A: full, full, short -> lost 1. Arm B: full, one schedule short, extra event -> lost 1, extraEvents 1.
  const cells = [
    cell('A', 0, 'answered', [evA, evB2]),
    cell('A', 1, 'answered', [evA, evB2]),
    cell('A', 2, 'answered', [evA]),
    cell('B', 0, 'answered', [evA, evB2]),
    cell('B', 1, 'answered', [evA, evB1]),
    cell('B', 2, 'answered', [evA, evB2, evC]),
  ];
  const score = scoreGate([{ label, cells }], 3);
  assert.equal(score.posts[0]!.A.lost, 1);
  assert.equal(score.posts[0]!.B.lost, 1);
  assert.equal(score.posts[0]!.B.extraEvents, 1);
  assert.equal(score.posts[0]!.worse, false);
  assert.deepEqual(score.criteria, { lossPerPost: true, lossPooled: true, capHits: true, rejections: true });
  assert.equal(score.incomplete, false);
});

test('invalid, capped and rejected runs are lost runs of the arm that produced them; unavailable ones are excluded and make the cell incomplete', () => {
  const cells = [
    cell('A', 0, 'answered', [evA, evB2]),
    cell('A', 1, 'unavailable'),
    cell('B', 0, 'capped'),
    cell('B', 1, 'invalid'),
    cell('B', 2, 'rejected'),
    cell('B', 2, 'answered', [evA, evB2]), // the last cell of an (arm, run) wins
    cell('B', 5, 'invalid'), // beyond the planned runs: ignored
  ];
  const score = scoreGate([{ label, cells }], 3);
  const { A, B } = score.posts[0]!;
  assert.deepEqual([A.lost, A.answered, A.unavailable, A.incomplete], [0, 1, 2, true]);
  assert.deepEqual([B.lost, B.answered, B.capped, B.invalid, B.rejected, B.unavailable, B.incomplete], [2, 3, 1, 1, 0, 0, false]);
  assert.equal(score.incomplete, true);
  assert.equal(score.criteria.capHits, false);
  assert.equal(score.criteria.rejections, true);
});

test('a rejected cell that stays the last cell fails the rejection criterion', () => {
  const score = scoreGate([{ label, cells: [cell('B', 0, 'rejected')] }], 1);
  assert.equal(score.criteria.rejections, false);
  assert.equal(score.posts[0]!.B.rejected, 1);
});

test('the per-post slack is the A4 default 0, and a slack of 1 forgives one more lost run (printed by the verdict)', () => {
  const cells = [cell('A', 0, 'answered', [evA, evB2]), cell('B', 0, 'answered', [evA])];
  const strict = scoreGate([{ label, cells }], 1);
  assert.equal(strict.criteria.lossPerPost, false);
  assert.equal(strict.criteria.lossPooled, false);
  const slack = scoreGate([{ label, cells }], 1, 1);
  assert.equal(slack.criteria.lossPerPost, true);
  assert.equal(slack.criteria.lossPooled, false); // pooled has no slack
  assert.match(failedCriteria(strict, 'pass').join('\n'), /on 1 post\(s\) \(slack 0\)/);
});

test('pooled: one post where B is worse and another where B is better can still fail per post but pass pooled', () => {
  const worseB = [cell('A', 0, 'answered', [evA, evB2]), cell('A', 1, 'answered', [evA, evB2]), cell('B', 0, 'answered', [evA]), cell('B', 1, 'answered', [evA, evB2])];
  const betterB = [cell('A', 0, 'answered', [evA]), cell('A', 1, 'answered', [evA]), cell('B', 0, 'answered', [evA, evB2]), cell('B', 1, 'answered', [evA, evB2])];
  const score = scoreGate([{ label, cells: worseB }, { label, cells: betterB }], 2);
  assert.equal(score.pooled.A.lost, 2);
  assert.equal(score.pooled.B.lost, 1);
  assert.equal(score.criteria.lossPerPost, false);
  assert.equal(score.criteria.lossPooled, true);
});

test('a non-event post (no labelled events) never loses a run', () => {
  const none: LabelledPost = { ...label, events: [] };
  const score = scoreGate([{ label: none, cells: [cell('A', 0, 'answered', []), cell('B', 0, 'answered', [evA])] }], 1);
  assert.equal(score.pooled.A.lost + score.pooled.B.lost, 0);
  assert.equal(score.pooled.B.extraEvents, 1);
});

test('a cell with no events list scores as no events', () => {
  const score = scoreGate([{ label, cells: [cell('A', 0, 'answered'), cell('B', 0, 'answered', [evA, evB2])] }], 1);
  assert.equal(score.pooled.A.lost, 1);
});

const passing = (): ReturnType<typeof scoreGate> => scoreGate([{ label, cells: [cell('A', 0, 'answered', [evA, evB2]), cell('B', 0, 'answered', [evA, evB2])] }], 1);
const verdictOf = (over: Partial<Parameters<typeof decideVerdict>[0]> = {}, composer: ComposerState = 'pass') =>
  decideVerdict({ rehearsal: false, runs: 6, stopReasons: [], score: passing(), composer, ...over });

test('the verdict has one state and one exit code for each situation (AC 17)', () => {
  assert.deepEqual([verdictOf().verdict, verdictOf().exitCode], ['PASS', 0]);
  assert.match(verdictOf({}, 'baseline set').note, /new baseline/);
  assert.deepEqual([verdictOf({}, 'below, within noise').verdict, verdictOf({}, 'below, within noise').exitCode], ['OWNER DECISION', 3]);
  assert.deepEqual([verdictOf({}, 'fail').verdict, verdictOf({}, 'fail').exitCode], ['FAIL', 2]);
  assert.match(verdictOf({}, 'fail').failures.join('\n'), /composer precision/);
  const failing = scoreGate([{ label, cells: [cell('A', 0, 'answered', [evA, evB2]), cell('B', 0, 'capped')] }], 1);
  const fail = verdictOf({ score: failing });
  assert.deepEqual([fail.verdict, fail.exitCode], ['FAIL', 2]);
  assert.equal(fail.failures.length, 3); // per post, pooled, cap hit
  const incomplete = verdictOf({ score: scoreGate([{ label, cells: [cell('A', 0, 'unavailable'), cell('B', 0, 'answered', [evA, evB2])] }], 1) });
  assert.deepEqual([incomplete.verdict, incomplete.exitCode], ['INCOMPLETE', 4]);
  const stop = verdictOf({ stopReasons: ['arm A is not the last gate'] });
  assert.deepEqual([stop.verdict, stop.exitCode], ['STOP AND ASK', 5]);
  assert.deepEqual(stop.reasons, ['arm A is not the last gate']);
});

test('fewer than six runs outside a rehearsal is a stop; a rehearsal is never a gate (exit 0) and never a pass', () => {
  const few = verdictOf({ runs: 5 });
  assert.equal(few.verdict, 'STOP AND ASK');
  assert.match(few.reasons.join(), /needs 6/);
  const rehearsal = verdictOf({ rehearsal: true, runs: 2, stopReasons: ['x'] });
  assert.deepEqual([rehearsal.verdict, rehearsal.exitCode], ['REHEARSAL', 0]);
  assert.match(rehearsal.note, /not a gate/);
  assert.deepEqual(rehearsal.reasons, ['x']);
});

test('a lost-run failure outranks an OWNER DECISION composer state', () => {
  const failing = scoreGate([{ label, cells: [cell('A', 0, 'answered', [evA, evB2]), cell('B', 0, 'answered', [evA])] }], 1);
  assert.equal(verdictOf({ score: failing }, 'below, within noise').verdict, 'FAIL');
});

test('a rejection fails the gate on its own', () => {
  const score = scoreGate([{ label, cells: [cell('A', 0, 'answered', [evA, evB2]), cell('B', 0, 'rejected')] }], 1);
  assert.match(failedCriteria(score, 'pass').join('\n'), /rejections: arm B had 1 rejected/);
});

test('a cut-off shared main answer (both arms of the run) is a lost run for both and is not held against arm B', () => {
  const shared = (arm: 'A' | 'B', run: number): GateCellView => ({ ...cell(arm, run, 'capped'), sharedMainCap: true });
  const fine = (arm: 'A' | 'B', run: number): GateCellView => cell(arm, run, 'answered', [evA, evB2]);
  const score = scoreGate([{ label, cells: [shared('A', 0), shared('B', 0), fine('A', 1), fine('B', 1)] }], 2);
  assert.equal(score.sharedMainCaps, 1);
  assert.deepEqual([score.pooled.A.capped, score.pooled.B.capped, score.pooled.A.lost, score.pooled.B.lost], [1, 1, 1, 1]);
  assert.equal(score.criteria.capHits, true);
  assert.deepEqual(failedCriteria(score, 'pass', true), []);
});

test('arm B still fails on a cap hit of its own, and the message counts only those', () => {
  const shared = (arm: 'A' | 'B'): GateCellView => ({ ...cell(arm, 0, 'capped'), sharedMainCap: true });
  const score = scoreGate([{ label, cells: [shared('A'), shared('B'), cell('A', 1, 'answered', [evA, evB2]), cell('B', 1, 'capped')] }], 2);
  assert.equal(score.criteria.capHits, false);
  assert.match(failedCriteria(score, 'pass', true).join('\n'), /arm B had 1 MAX_TOKENS finish/);
});

test('a flag on one arm alone excuses nothing', () => {
  const score = scoreGate([{ label, cells: [cell('A', 0, 'answered', [evA, evB2]), { ...cell('B', 0, 'capped'), sharedMainCap: true }] }], 1);
  assert.equal(score.sharedMainCaps, undefined);
  assert.equal(score.criteria.capHits, false);
});
