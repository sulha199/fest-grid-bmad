import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrivateReport,
  buildPublicReport,
  composerVersusArmA,
  decideVerdict,
  failedCriteria,
  parseGateRecording,
  planGate,
  scoreGate,
  secondCallCellView,
  type GateCell,
  type GateCellView,
  type GateReportInput,
  type GateScore,
  type ScorableEvent,
} from './index.js';

// Story 11.39a. All data is INVENTED (the repository is public).

const prints = { secondS: 'aaaaaaaaaaaaaaaa+bbbbbbbbbbbbbbbb', secondX: 'cccccccccccccccc+dddddddddddddddd' };
const validRecording = {
  version: 1,
  freezeId: 'f',
  model: 'm',
  armAId: 'a',
  armBId: 'b',
  promptHashA: 'x',
  promptHashB: 'x',
  runsPlanned: 6,
  rehearsal: false,
  stageWrites: 'off',
  startedAt: '2026-12-27T00:00:00Z',
  recordedAt: '2026-12-27T01:00:00Z',
  requests: { total: 1, perDay: { '2026-12-27': 1 } },
  secondCallProblems: [],
  cells: [{ postId: 'p', arm: 'A', runIndex: 0, outcome: 'answered' }],
};

test('planGate without the flag is the plan of today; with it one shared main request per post and run and both second calls every run', () => {
  const plain = planGate(22, 6);
  assert.deepEqual(planGate(22, 6, false), plain);
  assert.equal(plain.mainRequests, 264);
  assert.equal(plain.secondRequestsMax, 88);
  const shared = planGate(22, 6, true);
  assert.equal(shared.cells.length, plain.cells.length);
  assert.deepEqual(shared.cells, plain.cells);
  assert.equal(shared.mainRequests, 132);
  assert.equal(shared.secondRequestsMax, 528);
  assert.equal(shared.ceiling, 660);
});

test('parseGateRecording: an old recording parses, a valid candidate record parses, a malformed one is named', () => {
  assert.equal(parseGateRecording(validRecording, 'r.json').secondCallCandidate, undefined);
  const withRecord = parseGateRecording({ ...validRecording, secondCallCandidate: { sharedMain: true, A: prints, B: prints } }, 'r.json');
  assert.equal(withRecord.secondCallCandidate?.A.secondS, prints.secondS);
  for (const bad of [null, 'x', { sharedMain: false, A: prints, B: prints }, { sharedMain: true, A: prints }, { sharedMain: true, A: prints, B: { secondS: 'x' } }, { sharedMain: true, A: [], B: prints }]) {
    assert.throws(() => parseGateRecording({ ...validRecording, secondCallCandidate: bad }, 'r.json'), /secondCallCandidate needs sharedMain true/);
  }
});

test('parseGateRecording validates the optional capHits and rejections of a second call when present (review patch)', () => {
  const second = { arm: 'S', requests: 1, locations: 'ok', naming: 'ok', tiers: 'none', incomplete: false, events: [] };
  const withSecond = (secondCall: unknown) => ({ ...validRecording, cells: [{ ...validRecording.cells[0]!, secondCall }] });
  // absent, zero and positive counts parse (an old recording has neither field)
  for (const good of [second, { ...second, capHits: 0, rejections: 0 }, { ...second, capHits: 2, rejections: 1 }]) {
    assert.doesNotThrow(() => parseGateRecording(withSecond(good), 'r.json'));
  }
  for (const bad of [{ capHits: -1 }, { capHits: 1.5 }, { capHits: '1' }, { rejections: -2 }, { rejections: null }, { rejections: 'x' }]) {
    assert.throws(() => parseGateRecording(withSecond({ ...second, ...bad }), 'r.json'), /cells\[0\]\.secondCall: capHits and rejections must be whole numbers/);
  }
  assert.throws(() => parseGateRecording(withSecond('not an object'), 'r.json'), /cells\[0\]\.secondCall needs incomplete \(true or false\) and events \(a list\)/);
});

test('parseGateRecording refuses a second call whose requests is not a finite number or whose events are not objects (review patch)', () => {
  const second = { arm: 'S', requests: 1, locations: 'ok', naming: 'ok', tiers: 'none', incomplete: false, events: [{ eventName: 'x' }] };
  const withSecond = (secondCall: unknown) => ({ ...validRecording, cells: [{ ...validRecording.cells[0]!, secondCall }] });
  assert.doesNotThrow(() => parseGateRecording(withSecond(second), 'r.json'));
  for (const bad of [{ requests: '2' }, { requests: Number.NaN }, { requests: Infinity }, { requests: undefined }, { events: ['x'] }, { events: [null] }]) {
    assert.throws(() => parseGateRecording(withSecond({ ...second, ...bad }), 'r.json'), /requests must be a finite number and every event an object/);
  }
});

const tally = (labelled: number, shown: number, correctShown: number) => ({ labelled, shown, correctShown });

test('composerVersusArmA: arm B not below arm A passes', () => {
  assert.equal(composerVersusArmA(tally(10, 10, 8), tally(10, 10, 8)), 'pass');
  assert.equal(composerVersusArmA(tally(10, 10, 8), tally(10, 10, 10)), 'pass');
});

test('composerVersusArmA: below arm A but arm A lies inside the interval is within noise; far below is a fail', () => {
  // A: 10 of 10 shown correct (1.0). B: 8 of 10: interval 0.49 to 0.94, so 1.0 lies above it: fail.
  assert.equal(composerVersusArmA(tally(10, 10, 10), tally(10, 10, 8)), 'fail');
  // A: 8 of 10 (0.8). B: 7 of 10 (0.7): interval 0.40 to 0.89 holds 0.8: within noise.
  assert.equal(composerVersusArmA(tally(10, 10, 8), tally(10, 10, 7)), 'below, within noise');
});

test('composerVersusArmA: arm B showing nothing while highlights are labelled is a fail', () => {
  assert.equal(composerVersusArmA(tally(10, 10, 8), tally(10, 0, 0)), 'fail');
});

test('composerVersusArmA: arm A shows no card: B showing none with highlights labelled fails, anything else passes', () => {
  assert.equal(composerVersusArmA(tally(10, 0, 0), tally(10, 0, 0)), 'fail');
  assert.equal(composerVersusArmA(tally(10, 0, 0), tally(10, 3, 1)), 'pass');
  assert.equal(composerVersusArmA(tally(0, 0, 0), tally(0, 0, 0)), 'pass');
});

const label = { postId: 'p-1', caption: 'Invented', images: [], publishedAt: '2026-12-01T00:00:00Z', events: [{ eventName: 'Event A', schedules: [{ eventStartDate: '2026-12-10' }] }] };
const evA: ScorableEvent = { eventName: 'Event A', schedules: [{ eventStartDate: '2026-12-10' }] };
const cleanScore = (): GateScore =>
  scoreGate([{ label, cells: [{ arm: 'A', runIndex: 0, outcome: 'answered', events: [evA] }, { arm: 'B', runIndex: 0, outcome: 'answered', events: [evA] }] }], 1);

test('the verdict with the flag says "arm A on the same posts and runs"; without it the strings are unchanged', () => {
  const score = cleanScore();
  assert.deepEqual(failedCriteria(score, 'fail'), ['first-look composer precision of arm B is below the previous release beyond the sampling noise']);
  assert.deepEqual(failedCriteria(score, 'fail', true), ['first-look composer precision of arm B is below arm A on the same posts and runs beyond the sampling noise']);
  const base = { rehearsal: false, runs: 6, stopReasons: [], score };
  assert.equal(decideVerdict({ ...base, composer: 'below, within noise' }).note, 'composer precision is below the previous release but within the sampling noise: the owner decides');
  const flagged = decideVerdict({ ...base, composer: 'below, within noise', secondCallCandidate: true });
  assert.equal(flagged.verdict, 'OWNER DECISION');
  assert.equal(flagged.note, 'composer precision is below arm A on the same posts and runs but within the sampling noise: the owner decides');
  assert.equal(decideVerdict({ ...base, composer: 'fail', secondCallCandidate: true }).verdict, 'FAIL');
  assert.equal(decideVerdict({ ...base, composer: 'pass', secondCallCandidate: true }).verdict, 'PASS');
});

const second = (over: Partial<NonNullable<GateCell['secondCall']>> = {}): NonNullable<GateCell['secondCall']> => ({
  arm: 'S',
  requests: 1,
  locations: 'ok',
  naming: 'ok',
  tiers: 'none',
  incomplete: false,
  events: [{ eventName: 'Event A', types: ['PUBLIC_SERVICE'] } as never],
  ...over,
});
const gateCell = (secondCall?: GateCell['secondCall']): GateCell => ({
  postId: 'p-1',
  arm: 'B',
  runIndex: 2,
  requestIndex: 1,
  pacificDay: '2026-12-27',
  at: '2026-12-27T00:00:00Z',
  outcome: 'answered',
  ...(secondCall ? { secondCall } : {}),
});
const mainView = (over: Partial<GateCellView> = {}): GateCellView => ({ arm: 'B', runIndex: 2, outcome: 'answered', events: [evA], ...over });

test('secondCallCellView: events come from the second call', () => {
  const view = secondCallCellView(gateCell(second()), mainView());
  assert.equal(view.outcome, 'answered');
  assert.equal(view.arm, 'B');
  assert.equal(view.runIndex, 2);
  assert.deepEqual(view.events, second().events);
});

test('secondCallCellView: a cap hit is capped, a rejection is rejected, cap first', () => {
  assert.equal(secondCallCellView(gateCell(second({ capHits: 1 })), mainView()).outcome, 'capped');
  assert.equal(secondCallCellView(gateCell(second({ rejections: 1 })), mainView()).outcome, 'rejected');
  assert.equal(secondCallCellView(gateCell(second({ capHits: 1, rejections: 1 })), mainView()).outcome, 'capped');
  // an unfinished second call is repeated by a resume: nothing of it is scored yet, whatever it counted so far
  assert.equal(secondCallCellView(gateCell(second({ capHits: 1, incomplete: true })), mainView()).outcome, 'unavailable');
  assert.equal(secondCallCellView(gateCell(second({ rejections: 1, incomplete: true })), mainView()).outcome, 'unavailable');
  assert.equal(secondCallCellView(gateCell(second({ capHits: 0, rejections: 0 })), mainView()).outcome, 'answered');
});

test('secondCallCellView: an incomplete or missing second call is unavailable (a resume repeats it)', () => {
  assert.equal(secondCallCellView(gateCell(second({ incomplete: true })), mainView()).outcome, 'unavailable');
  assert.equal(secondCallCellView(gateCell(), mainView()).outcome, 'unavailable');
});

test('secondCallCellView: a main call that did not answer, or answered with no event, keeps its main view', () => {
  const unavailable = mainView({ outcome: 'unavailable' });
  assert.equal(secondCallCellView(gateCell(), unavailable), unavailable);
  const noEvents = mainView({ events: [] });
  assert.equal(secondCallCellView(gateCell(), noEvents), noEvents);
  const noList = mainView();
  delete (noList as { events?: unknown }).events;
  assert.equal(secondCallCellView(gateCell(), noList), noList);
});

function reportInput(over: Partial<GateReportInput> = {}): GateReportInput {
  const score = cleanScore();
  return {
    rehearsal: false,
    verdict: decideVerdict({ rehearsal: false, runs: 6, stopReasons: [], score, composer: 'pass', secondCallCandidate: true }),
    model: 'test-model',
    armAId: 'baseline@origin/master',
    armBId: 'production',
    promptHashA: 'aaaaaaaaaaaa',
    promptHashB: 'aaaaaaaaaaaa',
    sizeLine: null,
    stageWrites: 'on',
    identicalArms: false,
    score,
    composer: { A: tally(4, 4, 3), B: tally(4, 4, 4) },
    composerState: 'pass',
    previousPrecision: null,
    requests: { total: 30, perDay: { '2026-12-27': 30 } },
    items: {
      A: { ticketPrices: [], tiers: [], firstLookEvents: 0, withCoreEventName: 0, withActivityType: 0, performersVarying: 0, prizeKindsVarying: 0 },
      B: { ticketPrices: [], tiers: [], firstLookEvents: 0, withCoreEventName: 0, withActivityType: 0, performersVarying: 0, prizeKindsVarying: 0 },
    },
    memory: null,
    secondCallProblems: [],
    ...over,
  };
}

test('the report names the second-call section and arm A precision only for a declared candidate, and adds no key otherwise', () => {
  const plain = buildPublicReport(reportInput());
  assert.ok(!plain.markdown.includes('Second call (declared second-call candidate)'));
  assert.match(plain.markdown, /previous release precision n\/a/);
  assert.ok(!('secondCall' in (plain.json as object)));

  const secondCall = { A: { requests: 20, capHits: 0, rejections: 0, ...prints }, B: { requests: 21, capHits: 1, rejections: 2, ...prints } };
  const flagged = buildPublicReport(reportInput({ secondCall }));
  assert.match(flagged.markdown, /## Second call \(declared second-call candidate\)/);
  assert.match(flagged.markdown, /\| A \| 20 \| 0 \| 0 \|/);
  assert.match(flagged.markdown, /\| B \| 21 \| 1 \| 2 \|/);
  assert.match(flagged.markdown, /Requests in all, main and second calls, retries included: 30\./);
  assert.match(flagged.markdown, /arm A precision 75\.0%, the same posts and runs/);
  assert.ok(!flagged.markdown.includes('previous release precision'));
  assert.deepEqual((flagged.json as { secondCall: unknown }).secondCall, secondCall);
  assert.match(buildPrivateReport(reportInput({ secondCall }), [{ postId: 'p-1' }]), /Second call \(declared second-call candidate\)/);
});

test('secondCallCellView: a cut-off main answer is marked as shared by both arms; a second-call cap is not', () => {
  const capped = { ...mainView(), outcome: 'capped' as const, events: undefined };
  assert.equal(secondCallCellView(gateCell(), capped).sharedMainCap, true);
  assert.equal(secondCallCellView(gateCell(second({ capHits: 1 })), mainView()).sharedMainCap, undefined);
});
