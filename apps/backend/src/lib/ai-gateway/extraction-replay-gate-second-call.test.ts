import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO_ROOT, buildBaselineVariant } from './gate-baseline-variant.js';
import { loadGateSet } from './gate-files.js';
import { runReplayGate, resumeProblem, type GateRunOptions } from './extraction-replay-gate-run.js';
import type { CallGemini, EvalRequest } from './extraction-eval-run.js';
import { PRODUCTION_EXTRACTION_VARIANT } from '../ai-processor/production-extraction-variant.js';
import { POST_CALL_S_SYSTEM, POST_CALL_TIER_SYSTEM, POST_CALL_X_SYSTEM } from '../ai-processor/post-extraction-prompts.js';
import { fictionalRef, fromWorkingTree } from './gate-second-call.test-support.js';
import { workingTreeSecondCall } from './gate-second-call-baseline.js';
import type { GateCell, GateRecording } from '@festgrid/domain/extraction-eval';

// Story 11.39a. Every call here is a stub: no key, no network. The set is the committed synthetic one (made-up captions, placeholder images).
const SET = resolve(REPO_ROOT, 'apps/backend/scripts/fixtures/extraction-replay-gate-synthetic');
const REF = fictionalRef();

const sched = (date: string) => ({ isMainSchedule: true, eventStartDate: date });
const ev = (name: string, date: string) => ({ eventName: name, types: ['OTHER'], categories: ['OTHER'], schedules: [sched(date)], confidenceScore: 0.9 });
const ANSWERS: Record<number, string> = {
  1: JSON.stringify({ isEvent: true, groupingReason: 'single-event', events: [ev('Event Alpha', '2026-12-10')] }),
  2: JSON.stringify({ isEvent: true, groupingReason: 'separate-events', events: [ev('Event Beta', '2026-12-11'), ev('Event Gamma', '2026-12-13')] }),
  3: JSON.stringify({ isEvent: true, groupingReason: 'single-event', events: [ev('Event Delta', '2026-12-14')] }),
};
const naming = (mode: string) => ({ coreEventName: 'Core', activityType: 'NONE', registrationAudience: 'PUBLIC', participationMode: mode });
const SECOND_S = (mode: string) => JSON.stringify({ locations: [], options: [], ...naming(mode) });
const SECOND_X = (mode: string) => JSON.stringify({ locations: [], events: [{ event: 'Event Beta', ...naming(mode) }, { event: 'Event Gamma', ...naming(mode) }] });

type Kind = 'main' | 'S' | 'X' | 'tier';
interface Call {
  kind: Kind;
  /** The arm a second call belongs to: arm A's carries the ref's text (the tier call follows the X call before it). */
  arm: 'A' | 'B' | null;
  post: number;
  request: EvalRequest;
}
type Respond = (call: Call, nth: number) => { text: string; finishReason?: string } | Error;

const defaultRespond: Respond = (call) => {
  if (call.kind === 'main') return { text: ANSWERS[call.post]!, finishReason: 'STOP' };
  if (call.kind === 'S') return { text: SECOND_S(call.arm === 'B' ? 'move' : 'other'), finishReason: 'STOP' };
  if (call.kind === 'X') return { text: SECOND_X(call.arm === 'B' ? 'move' : 'other'), finishReason: 'STOP' };
  return { text: JSON.stringify({ options: [] }), finishReason: 'STOP' };
};

function harness(respond: Respond = defaultRespond) {
  const calls: Call[] = [];
  const counts = new Map<string, number>();
  let lastArm: 'A' | 'B' | null = null;
  const callGemini: CallGemini = async (_key, request) => {
    const system = String(request.systemInstruction);
    let kind: Kind = 'main';
    let arm: Call['arm'] = null;
    if (system === POST_CALL_S_SYSTEM || system === POST_CALL_X_SYSTEM) {
      kind = system === POST_CALL_S_SYSTEM ? 'S' : 'X';
      arm = 'B';
    } else if (system === REF.baseline.systemS || system === REF.baseline.systemX) {
      kind = system === REF.baseline.systemS ? 'S' : 'X';
      arm = 'A';
    } else if (system === POST_CALL_TIER_SYSTEM) {
      kind = 'tier';
      arm = lastArm;
    }
    if (kind !== 'main' && kind !== 'tier') lastArm = arm;
    const text = JSON.stringify(request.contents);
    const post = text.includes('caption one') ? 1 : text.includes('caption two') ? 2 : 3;
    const call = { kind, arm, post, request };
    calls.push(call);
    const nth = (counts.get(`${kind}${arm}${post}`) ?? 0) + 1;
    counts.set(`${kind}${arm}${post}`, nth);
    const answer = respond(call, nth);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { calls, callGemini };
}

function options(dir: string, callGemini: CallGemini, over: Partial<GateRunOptions> = {}): GateRunOptions {
  return {
    posts: loadGateSet(SET),
    runs: 2,
    apiKey: 'test-key',
    recordPath: join(dir, 'rec.json'),
    intervalMs: 0,
    maxRequests: 1000,
    callGemini,
    armA: buildBaselineVariant(fromWorkingTree, 'ref').variant,
    armB: PRODUCTION_EXTRACTION_VARIANT,
    freezeId: 'freeze-1',
    rehearsal: true,
    stageWrites: 'on',
    secondCallProblems: [],
    blurFaces: false,
    sleep: async () => undefined,
    now: () => Date.parse('2026-12-03T08:00:00Z'),
    log: () => undefined,
    secondCallCandidate: { baseline: REF.baseline, fingerprints: REF.record },
    ...over,
  };
}

const withDir = async (body: (dir: string) => Promise<void>): Promise<void> => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-second-'));
  try {
    await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const read = (dir: string): GateRecording => JSON.parse(readFileSync(join(dir, 'rec.json'), 'utf8')) as GateRecording;
const cellOf = (rec: GateRecording, post: string, arm: 'A' | 'B', run: number): GateCell => rec.cells.find((c) => c.postId === post && c.arm === arm && c.runIndex === run)!;

test('one main request per post and run; both cells hold the same text, finish reason and request index; the recording carries the candidate record', async () => {
  await withDir(async (dir) => {
    const h = harness();
    const result = await runReplayGate(options(dir, h.callGemini));
    assert.equal(result.stoppedBy, 'complete');
    assert.equal(h.calls.filter((c) => c.kind === 'main').length, 3 * 2);
    const rec = read(dir);
    assert.deepEqual(rec.secondCallCandidate, REF.record);
    assert.equal(rec.cells.length, 12);
    for (const cell of rec.cells.filter((c) => c.arm === 'A')) {
      const twin = cellOf(rec, cell.postId, 'B', cell.runIndex);
      assert.equal(twin.text, cell.text);
      assert.equal(twin.finishReason, cell.finishReason);
      assert.equal(twin.requestIndex, cell.requestIndex);
      assert.equal(twin.outcome, 'answered');
    }
    assert.equal(rec.promptHashA, rec.promptHashB);
  });
});

test('both second calls run in every run, in the alternating arm order; arm A carries the ref\'s text and schema, arm B the working tree\'s, contents and caps equal', async () => {
  await withDir(async (dir) => {
    const h = harness();
    await runReplayGate(options(dir, h.callGemini, { runs: 2 }));
    const second = h.calls.filter((c) => c.kind === 'S' || c.kind === 'X');
    // 3 posts x 2 runs x 2 arms
    assert.equal(second.length, 12);
    const tree = workingTreeSecondCall();
    for (const post of [1, 2, 3]) {
      const kind = post === 2 ? 'X' : 'S';
      const a = second.filter((c) => c.post === post && c.arm === 'A');
      const b = second.filter((c) => c.post === post && c.arm === 'B');
      assert.equal(a.length, 2, 'two runs');
      assert.equal(b.length, 2);
      for (const call of a) {
        assert.equal(call.request.systemInstruction, kind === 'S' ? REF.baseline.systemS : REF.baseline.systemX);
        assert.deepEqual(call.request.responseSchema, kind === 'S' ? REF.baseline.buildSchemaS() : REF.baseline.buildSchemaX(['Event Beta', 'Event Gamma']));
      }
      for (const call of b) {
        assert.equal(call.request.systemInstruction, kind === 'S' ? tree.systemS : tree.systemX);
        assert.deepEqual(call.request.responseSchema, kind === 'S' ? tree.buildSchemaS() : tree.buildSchemaX(['Event Beta', 'Event Gamma']));
      }
      assert.deepEqual(a[0]!.request.contents, b[0]!.request.contents);
      assert.equal(a[0]!.request.maxOutputTokens, b[0]!.request.maxOutputTokens);
      assert.equal(a[0]!.request.responseMimeType, b[0]!.request.responseMimeType);
    }
    // arm X posts also make the tier call, for both arms, each time after its own X call
    assert.equal(h.calls.filter((c) => c.kind === 'tier').length, 4);
    // the order of the arms follows armOrder(run, post index): run 1 post 1 A first, post 2 B first, post 3 A first
    const order = h.calls.filter((c) => c.kind === 'S' || c.kind === 'X').slice(0, 6).map((c) => `${c.post}${c.arm}`);
    assert.deepEqual(order, ['1A', '1B', '2B', '2A', '3A', '3B']);
  });
});

test('the second-call events are stored per arm per run with their types, and a request count', async () => {
  await withDir(async (dir) => {
    await runReplayGate(options(dir, harness().callGemini, { runs: 2 }));
    const rec = read(dir);
    for (const run of [0, 1]) {
      const a = cellOf(rec, 'synthetic-001', 'A', run).secondCall!;
      const b = cellOf(rec, 'synthetic-001', 'B', run).secondCall!;
      assert.equal(a.arm, 'S');
      assert.equal(a.requests, 1);
      assert.equal(a.incomplete, false);
      assert.deepEqual(a.events[0]!.types, ['OTHER']);
      assert.ok(b.events[0]!.types!.includes('ACTIVITY'), 'arm B\'s answer (mode move) added the type');
      assert.equal(a.capHits, 0);
      assert.equal(b.rejections, 0);
    }
    assert.equal(cellOf(rec, 'synthetic-002', 'A', 1).secondCall!.arm, 'X');
    assert.equal(cellOf(rec, 'synthetic-002', 'A', 1).secondCall!.requests, 2);
  });
});

test('a post whose main answer holds no event gets an empty second call (nothing is waiting for it)', async () => {
  await withDir(async (dir) => {
    const none = JSON.stringify({ isEvent: false, groupingReason: 'single-event', events: [] });
    const h = harness((call, nth) => (call.kind === 'main' && call.post === 3 ? { text: none, finishReason: 'STOP' } : defaultRespond(call, nth)));
    await runReplayGate(options(dir, h.callGemini, { runs: 1 }));
    const cell = cellOf(read(dir), 'synthetic-003', 'A', 0);
    assert.equal(cell.outcome, 'answered');
    assert.deepEqual(cell.secondCall, { arm: null, requests: 0, locations: 'none', naming: 'none', tiers: 'none', incomplete: false, events: [], capHits: 0, rejections: 0 });
    assert.ok(!h.calls.some((c) => c.post === 3 && c.kind !== 'main'));
  });
});

test('the request budget stops before the call that would pass it, and the recording is kept', async () => {
  await withDir(async (dir) => {
    const h = harness();
    const result = await runReplayGate(options(dir, h.callGemini, { maxRequests: 5 }));
    assert.equal(result.stoppedBy, 'budget');
    assert.equal(h.calls.length, 5);
    assert.equal(read(dir).requests.total, 5);
    assert.ok(read(dir).cells.length >= 2);
  });
});

test('a MAX_TOKENS finish on arm B\'s second call is a cap hit of that arm only', async () => {
  await withDir(async (dir) => {
    const h = harness((call, nth) => (call.kind === 'S' && call.arm === 'B' && call.post === 1 && nth === 1 ? { text: '{"locations":[', finishReason: 'MAX_TOKENS' } : defaultRespond(call, nth)));
    await runReplayGate(options(dir, h.callGemini));
    const rec = read(dir);
    const hit = rec.cells.filter((c) => (c.secondCall?.capHits ?? 0) > 0).map((c) => `${c.postId}/${c.arm}/${c.runIndex}`);
    assert.deepEqual(hit, ['synthetic-001/B/0']);
  });
});

test('a 400 on arm B\'s second call after arm A answered is a rejection; the run goes on', async () => {
  await withDir(async (dir) => {
    // post 2 run 1 goes B first: B's 400 is judged only after A's second call of the step
    const h = harness((call, nth) => (call.kind === 'X' && call.arm === 'B' && call.post === 2 && nth === 1 ? new Error('400 INVALID_ARGUMENT bad schema') : defaultRespond(call, nth)));
    const result = await runReplayGate(options(dir, h.callGemini));
    assert.equal(result.stoppedBy, 'complete');
    const rec = read(dir);
    const rejected = rec.cells.filter((c) => (c.secondCall?.rejections ?? 0) > 0).map((c) => `${c.postId}/${c.arm}/${c.runIndex}`);
    assert.deepEqual(rejected, ['synthetic-002/B/0']);
    assert.equal(cellOf(rec, 'synthetic-002', 'B', 0).secondCall!.incomplete, false);
    assert.equal(rec.cells.length, 12);
  });
});

test('a 400 on arm A\'s second call, or on both arms, is a hard error and the recording is kept first', async () => {
  for (const both of [false, true]) {
    await withDir(async (dir) => {
      const h = harness((call, nth) => (call.kind === 'S' && call.post === 1 && (call.arm === 'A' || both) ? new Error('400 INVALID_ARGUMENT') : defaultRespond(call, nth)));
      const logged: unknown[] = [];
      const saved = console.error;
      console.error = (...args: unknown[]) => void logged.push(args);
      try {
        await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /rejected \(400\)/);
      } finally {
        console.error = saved;
      }
      assert.ok(logged.length > 0, 'the abort is named');
      const kept = read(dir);
      assert.equal(kept.cells.length, 2, 'the shared main answer of the step was kept');
      assert.equal(cellOf(kept, 'synthetic-001', 'A', 0).secondCall!.rejections, 1);
    });
  }
});

test('an unavailable second call is incomplete; a resume repeats it from the stored main text and sends no new main request', async () => {
  await withDir(async (dir) => {
    let failing = true;
    const respond: Respond = (call, nth) => (failing && call.kind === 'S' && call.arm === 'B' && call.post === 3 && call.request.maxOutputTokens !== undefined ? new Error('429 RESOURCE_EXHAUSTED Quota exceeded per minute') : defaultRespond(call, nth));
    const first = harness(respond);
    const result = await runReplayGate(options(dir, first.callGemini, { runs: 1 }));
    assert.equal(result.stoppedBy, 'complete');
    const before = read(dir);
    const requestsBefore = before.requests.total; // `before` is continued in place by the resume
    assert.equal(cellOf(before, 'synthetic-003', 'B', 0).secondCall!.incomplete, true);
    assert.equal(cellOf(before, 'synthetic-003', 'A', 0).secondCall!.incomplete, false);

    failing = false;
    const again = harness(respond);
    const resumed = await runReplayGate(options(dir, again.callGemini, { runs: 1, resume: before }));
    assert.equal(resumed.stoppedBy, 'complete');
    assert.equal(again.calls.filter((c) => c.kind === 'main').length, 0, 'no new main request');
    assert.deepEqual(again.calls.map((c) => `${c.kind}${c.arm}${c.post}`), ['SB3']);
    const after = read(dir);
    assert.equal(cellOf(after, 'synthetic-003', 'B', 0).secondCall!.incomplete, false);
    assert.equal(after.requests.total, requestsBefore + 1);
  });
});

test('an unavailable shared main answer makes both cells unavailable, and a resume asks for it once', async () => {
  await withDir(async (dir) => {
    let failing = true;
    const respond: Respond = (call, nth) => (failing && call.kind === 'main' && call.post === 2 ? new Error('429 RESOURCE_EXHAUSTED Quota exceeded per minute') : defaultRespond(call, nth));
    await runReplayGate(options(dir, harness(respond).callGemini, { runs: 1 }));
    const before = read(dir);
    assert.deepEqual([cellOf(before, 'synthetic-002', 'A', 0).outcome, cellOf(before, 'synthetic-002', 'B', 0).outcome], ['unavailable', 'unavailable']);
    failing = false;
    const again = harness(respond);
    await runReplayGate(options(dir, again.callGemini, { runs: 1, resume: before }));
    assert.equal(again.calls.filter((c) => c.kind === 'main').length, 1);
    const after = read(dir);
    assert.equal(cellOf(after, 'synthetic-002', 'B', 0).outcome, 'answered');
    assert.equal(cellOf(after, 'synthetic-002', 'B', 0).text, cellOf(after, 'synthetic-002', 'A', 0).text);
  });
});

test('a 400 on the shared main request is a hard error with the partial recording kept', async () => {
  await withDir(async (dir) => {
    const h = harness((call, nth) => (call.kind === 'main' && call.post === 2 ? new Error('400 INVALID_ARGUMENT') : defaultRespond(call, nth)));
    const saved = console.error;
    console.error = () => undefined;
    try {
      await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /INVALID_ARGUMENT/);
    } finally {
      console.error = saved;
    }
    assert.ok(read(dir).cells.length >= 2);
  });
});

test('a resume is refused for the other mode, other second-call fingerprints and another number of runs', async () => {
  await withDir(async (dir) => {
    await runReplayGate(options(dir, harness().callGemini, { runs: 1 }));
    const recording = read(dir);
    const resumeWith = (over: Partial<GateRunOptions>) => runReplayGate(options(dir, harness().callGemini, { resume: recording, ...over }));
    await assert.rejects(() => resumeWith({ secondCallCandidate: undefined as never }), /--second-call-candidate/);
    await assert.rejects(() => resumeWith({ secondCallCandidate: { baseline: REF.baseline, fingerprints: { ...REF.record, B: { ...REF.record.B, secondX: 'other+print' } } } }), /second-call fingerprints/);
    await assert.rejects(() => resumeWith({ runs: 2 }), /runsPlanned/);
  });
  // the other direction: a recording made without the option is not continued with it
  await withDir(async (dir) => {
    const plain = harness((call, nth) => defaultRespond(call, nth));
    await runReplayGate(options(dir, plain.callGemini, { runs: 1, secondCallCandidate: undefined as never, armB: { ...PRODUCTION_EXTRACTION_VARIANT, id: 'other-id' } }));
    await assert.rejects(() => runReplayGate(options(dir, harness().callGemini, { runs: 1, resume: read(dir) })), /--second-call-candidate/);
  });
});

test('resumeProblem names which part differs', () => {
  const base = { freezeId: 'f', model: 'm', promptHashA: 'a', promptHashB: 'a', secondCallCandidate: REF.record };
  const recording = { ...base, secondCallCandidate: REF.record } as unknown as GateRecording;
  assert.equal(resumeProblem(recording, base), null);
  assert.match(resumeProblem(recording, { ...base, secondCallCandidate: null }) ?? '', /not of the same mode/);
  assert.match(resumeProblem(recording, { ...base, secondCallCandidate: { ...REF.record, A: { ...REF.record.A, secondS: 'x' } } }) ?? '', /second-call fingerprints/);
  assert.equal(resumeProblem({ ...recording, secondCallCandidate: undefined } as unknown as GateRecording, { ...base, secondCallCandidate: null }), null);
});

test('the main arms must be one request: a candidate with another main prompt is refused before any call', async () => {
  await withDir(async (dir) => {
    const h = harness();
    await assert.rejects(() => runReplayGate(options(dir, h.callGemini, { armB: { ...PRODUCTION_EXTRACTION_VARIANT, buildSystemInstruction: (c) => `${PRODUCTION_EXTRACTION_VARIANT.buildSystemInstruction(c)} CHANGED` } })), /gates the second call only/);
    assert.equal(h.calls.length, 0);
  });
});

test('a second-call request the gate cannot classify stops the run instead of being swallowed as a failed part', async () => {
  await withDir(async (dir) => {
    const h = harness();
    const wrongTree = { ...workingTreeSecondCall(), systemS: 'not the text the request carries' };
    const saved = console.error;
    console.error = () => undefined;
    try {
      await assert.rejects(() => runReplayGate(options(dir, h.callGemini, { secondCallCandidate: { baseline: REF.baseline, workingTree: wrongTree, fingerprints: REF.record } })), /system text the gate does not know/);
    } finally {
      console.error = saved;
    }
    assert.ok(!h.calls.some((c) => c.arm === 'A'), 'nothing was sent for arm A');
  });
});

test('a resume after a 400 on arm A meets the same hard error again and sends nothing (review patch)', async () => {
  await withDir(async (dir) => {
    const respond: Respond = (call, nth) => (call.kind === 'S' && call.post === 1 && call.arm === 'A' ? new Error('400 INVALID_ARGUMENT') : defaultRespond(call, nth));
    const saved = console.error;
    console.error = () => undefined;
    try {
      await assert.rejects(() => runReplayGate(options(dir, harness(respond).callGemini)), /rejected \(400\)/);
      const kept = read(dir);
      // arm A's cell is stored complete with its rejection, and arm B's second call of the step is complete too: nothing is "left to do" in that step
      assert.equal(cellOf(kept, 'synthetic-001', 'A', 0).secondCall!.incomplete, false);
      const again = harness(respond);
      await assert.rejects(() => runReplayGate(options(dir, again.callGemini, { resume: kept })), /rejected \(400\)/);
      assert.equal(again.calls.length, 0, 'the resume stops at the stored 400, it sends no request');
    } finally {
      console.error = saved;
    }
  });
});

test('an arm whose second call finished is stored even when the other arm of the step ends in a hard error (review patch)', async () => {
  await withDir(async (dir) => {
    // post 2 run 1 goes B first; arm A's X request then cannot be classified (the working tree's X text is another one) and stops the run
    const wrongTree = { ...workingTreeSecondCall(), systemX: 'not the text the request carries' };
    const saved = console.error;
    console.error = () => undefined;
    try {
      await assert.rejects(
        () => runReplayGate(options(dir, harness().callGemini, { secondCallCandidate: { baseline: REF.baseline, workingTree: wrongTree, fingerprints: REF.record } })),
        /system text the gate does not know/
      );
    } finally {
      console.error = saved;
    }
    const kept = read(dir);
    const b = cellOf(kept, 'synthetic-002', 'B', 0).secondCall;
    assert.ok(b, 'arm B\'s finished second call is in the recording');
    assert.equal(b.incomplete, false);
    assert.ok(b.requests > 0);
  });
});

test('second calls that all come back unavailable stop the run on the unavailable streak, not only the main call (review patch)', async () => {
  await withDir(async (dir) => {
    const respond: Respond = (call, nth) => (call.kind === 'main' ? defaultRespond(call, nth) : new Error('429 RESOURCE_EXHAUSTED Quota exceeded per minute'));
    const h = harness(respond);
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 6 }));
    assert.equal(result.stoppedBy, 'unavailable');
    assert.ok(h.calls.filter((c) => c.kind === 'main').length < 18, 'it did not go on through every post and run');
  });
});

// Review round 2 (Story 11.39a): the patches below each fail without their fix.

const quietly = async (body: () => Promise<void>): Promise<void> => {
  const saved = console.error;
  console.error = () => undefined;
  try {
    await body();
  } finally {
    console.error = saved;
  }
};

test('a failure that is not a counted 400 (a revoked key, a 404) of a second-call request is a hard error for either arm and is never stored as a finished second call', async () => {
  for (const [failing, error] of [['A', '401 UNAUTHENTICATED bad key'], ['B', '401 UNAUTHENTICATED bad key'], ['A', '403 PERMISSION_DENIED API key revoked'], ['B', '404 NOT_FOUND model']] as const) {
    await withDir(async (dir) => {
      const h = harness((call, nth) => (call.kind === 'S' && call.post === 1 && call.arm === failing ? new Error(error) : defaultRespond(call, nth)));
      await quietly(async () => {
        await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), new RegExp(error.split(' ')[0]!));
      });
      const kept = read(dir);
      const cell = cellOf(kept, 'synthetic-001', failing, 0);
      assert.equal(cell.outcome, 'answered', 'the shared main answer is kept');
      assert.equal(cell.secondCall, undefined, `arm ${failing}'s second call is not stored as finished, so a resume repeats it`);
    });
  }
});

test('after a hard error of a second-call request no further request of that call is sent (no tier call after a failed X call)', async () => {
  await withDir(async (dir) => {
    // post 2 is the arm X post; arm B goes first in run 1: its X call fails with a 403, and the tier call that follows must not be sent
    const h = harness((call, nth) => (call.kind === 'X' && call.post === 2 && call.arm === 'B' ? new Error('403 PERMISSION_DENIED API key revoked') : defaultRespond(call, nth)));
    await quietly(async () => {
      await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /PERMISSION_DENIED/);
    });
    assert.equal(h.calls.filter((c) => c.kind === 'tier' && c.post === 2).length, 0);
  });
  await withDir(async (dir) => {
    // an unclassifiable arm A X request: arm B (first in this step) made its own tier call, arm A's must not follow
    const wrongTree = { ...workingTreeSecondCall(), systemX: 'not the text the request carries' };
    const h = harness();
    await quietly(async () => {
      await assert.rejects(() => runReplayGate(options(dir, h.callGemini, { secondCallCandidate: { baseline: REF.baseline, workingTree: wrongTree, fingerprints: REF.record } })), /system text the gate does not know/);
    });
    assert.equal(h.calls.filter((c) => c.kind === 'tier' && c.post === 2).length, 1, 'only arm B\'s tier call');
  });
});

test('each arm\'s finished second call is in the recording FILE before the next arm\'s request is sent', async () => {
  await withDir(async (dir) => {
    let seen: GateCell | undefined;
    // post 2 run 1 goes B first; when arm A's X request goes out, arm B's second call must already be on disk
    const h = harness((call, nth) => {
      if (call.kind === 'X' && call.post === 2 && call.arm === 'A' && seen === undefined) seen = cellOf(read(dir), 'synthetic-002', 'B', 0);
      return defaultRespond(call, nth);
    });
    await runReplayGate(options(dir, h.callGemini, { runs: 1 }));
    assert.ok(seen?.secondCall, 'arm B\'s second call was saved before arm A\'s request');
    assert.equal(seen.secondCall.incomplete, false);
  });
});

test('a stored main answer whose images cannot all be sent still gets its incomplete second call repeated on resume', async () => {
  await withDir(async (dir) => {
    let failing = true;
    const respond: Respond = (call, nth) => (failing && call.kind === 'S' && call.arm === 'B' && call.post === 3 ? new Error('429 RESOURCE_EXHAUSTED Quota exceeded per minute') : defaultRespond(call, nth));
    await runReplayGate(options(dir, harness(respond).callGemini, { runs: 1 }));
    const before = read(dir);
    assert.equal(cellOf(before, 'synthetic-003', 'B', 0).secondCall!.incomplete, true);
    failing = false;
    const posts = loadGateSet(SET).map((entry) => (entry.post.postId === 'synthetic-003' ? { ...entry, post: { ...entry.post, images: [...entry.post.images, 'not-a-file.png'] } } : entry));
    const again = harness(respond);
    await runReplayGate(options(dir, again.callGemini, { runs: 1, resume: before, posts }));
    assert.deepEqual(again.calls.map((c) => `${c.kind}${c.arm}${c.post}`), ['SB3'], 'no main request, the second call is repeated');
    assert.equal(cellOf(read(dir), 'synthetic-003', 'B', 0).secondCall!.incomplete, false);
    assert.equal(cellOf(read(dir), 'synthetic-003', 'B', 0).outcome, 'answered', 'the stored main answer is not overwritten as unavailable');
  });
});

test('the shared main answer is classified by each arm\'s own validator (arm B stricter than arm A: its cell is invalid, no second call is stored for it)', async () => {
  await withDir(async (dir) => {
    const strict = { ...PRODUCTION_EXTRACTION_VARIANT, validationSchema: { type: 'object', required: ['aKeyNoAnswerHas'] } } as unknown as GateRunOptions['armB'];
    const h = harness();
    await runReplayGate(options(dir, h.callGemini, { runs: 1, armB: strict }));
    const rec = read(dir);
    for (const post of ['synthetic-001', 'synthetic-002', 'synthetic-003']) {
      assert.equal(cellOf(rec, post, 'A', 0).outcome, 'answered');
      assert.equal(cellOf(rec, post, 'B', 0).outcome, 'invalid');
      assert.equal(cellOf(rec, post, 'B', 0).secondCall, undefined);
    }
    assert.ok(!h.calls.some((c) => c.arm === 'B'), 'no second call was spent for the invalid arm');
  });
});

test('a 400 on arm B\'s second call is counted at once when arm A has no second call to wait for (its cell is invalid); it is not held for ever (review patch)', async () => {
  await withDir(async (dir) => {
    const strict = { ...buildBaselineVariant(fromWorkingTree, 'ref').variant, validationSchema: { type: 'object', required: ['aKeyNoAnswerHas'] } } as unknown as GateRunOptions['armA'];
    const h = harness((call, nth) => (call.kind === 'S' && call.arm === 'B' && call.post === 1 ? new Error('400 INVALID_ARGUMENT bad schema') : defaultRespond(call, nth)));
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 1, armA: strict }));
    assert.equal(result.stoppedBy, 'complete');
    const cell = cellOf(read(dir), 'synthetic-001', 'B', 0);
    assert.equal(cell.secondCall!.rejections, 1);
    assert.equal(cell.secondCall!.incomplete, false, 'settled, so a resume does not pay for it again');
    assert.equal(cellOf(read(dir), 'synthetic-001', 'A', 0).outcome, 'invalid');
  });
});
