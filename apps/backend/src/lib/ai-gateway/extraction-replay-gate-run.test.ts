import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REPO_ROOT, buildBaselineVariant, type ReadAtRef } from './gate-baseline-variant.js';
import { loadGateSet } from './gate-files.js';
import { UNAVAILABLE_STREAK_LIMIT, pacificDay, resumeProblem, runReplayGate, startPeakSampler, type GateRunOptions, type GateRunPost } from './extraction-replay-gate-run.js';
import type { CallGemini, EvalRequest } from './extraction-eval-run.js';
import { makeCandidate } from '../ai-processor/extraction-variant.test-support.js';
import { PRODUCTION_EXTRACTION_VARIANT } from '../ai-processor/production-extraction-variant.js';
import { decodeQrCodesSeam, setDecodeQrCodesSeam } from '../ai-processor/decode-qr-codes.js';
import { POST_CALL_S_SYSTEM, POST_CALL_TIER_SYSTEM, POST_CALL_X_SYSTEM } from '../ai-processor/post-extraction-prompts.js';
import type { GateCell, GateRecording } from '@festgrid/domain/extraction-eval';

// Every test here uses a stub `callGemini`: none makes a call. The set is the committed synthetic one (made-up captions, placeholder images).
const SET = resolve(REPO_ROOT, 'apps/backend/scripts/fixtures/extraction-replay-gate-synthetic');
const fromWorkingTree: ReadAtRef = (_ref, repoPath) => readFileSync(resolve(REPO_ROOT, repoPath), 'utf8').replaceAll('\r\n', '\n');

const sched = (date: string) => ({ isMainSchedule: true, eventStartDate: date });
const ev = (name: string, date: string) => ({ eventName: name, types: ['OTHER'], categories: ['OTHER'], schedules: [sched(date)], confidenceScore: 0.9 });
const ANSWERS: Record<number, string> = {
  1: JSON.stringify({ isEvent: true, groupingReason: 'single-event', events: [ev('Event Alpha', '2026-12-10')] }),
  2: JSON.stringify({ isEvent: true, groupingReason: 'separate-events', events: [ev('Event Beta', '2026-12-11'), ev('Event Gamma', '2026-12-13')] }),
  3: JSON.stringify({ isEvent: true, groupingReason: 'single-event', events: [ev('Event Delta', '2026-12-14')] }),
};

function candidate() {
  const validationSchema = JSON.parse(JSON.stringify(PRODUCTION_EXTRACTION_VARIANT.validationSchema)) as { properties: Record<string, unknown> };
  validationSchema.properties.candidateNote = { type: 'string' };
  return { ...makeCandidate(), validationSchema: validationSchema as never };
}

type Kind = 'A' | 'B' | 'second';
interface Call {
  kind: Kind;
  post: number;
  request: EvalRequest;
}
type Respond = (call: Call, nth: number) => { text: string; finishReason?: string } | Error;

function harness(respond: Respond = (call) => ({ text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' })) {
  const calls: Call[] = [];
  const counts = new Map<string, number>();
  const callGemini: CallGemini = async (_key, request) => {
    const system = String(request.systemInstruction);
    const kind: Kind = [POST_CALL_S_SYSTEM, POST_CALL_X_SYSTEM, POST_CALL_TIER_SYSTEM].includes(system) ? 'second' : system.endsWith('CANDIDATE LINE') ? 'B' : 'A';
    const text = JSON.stringify(request.contents);
    const post = text.includes('caption one') ? 1 : text.includes('caption two') ? 2 : 3;
    const call = { kind, post, request };
    calls.push(call);
    const nth = (counts.get(`${kind}${post}`) ?? 0) + 1;
    counts.set(`${kind}${post}`, nth);
    const answer = respond(call, nth);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { calls, callGemini };
}

function options(dir: string, callGemini: CallGemini, over: Partial<GateRunOptions> = {}, posts?: GateRunPost[]): GateRunOptions {
  return {
    posts: posts ?? loadGateSet(SET),
    runs: 2,
    apiKey: 'test-key',
    recordPath: join(dir, 'rec.json'),
    intervalMs: 0,
    maxRequests: 1000,
    callGemini,
    armA: buildBaselineVariant(fromWorkingTree, 'ref').variant,
    armB: candidate(),
    freezeId: 'freeze-1',
    rehearsal: true,
    stageWrites: 'on',
    secondCallProblems: [],
    blurFaces: false,
    sleep: async () => undefined,
    now: () => Date.parse('2026-12-03T08:00:00Z'),
    log: () => undefined,
    ...over,
  };
}

const withDir = async (body: (dir: string) => Promise<void>): Promise<void> => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-run-'));
  try {
    await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const read = (dir: string): GateRecording => JSON.parse(readFileSync(join(dir, 'rec.json'), 'utf8')) as GateRecording;

test('the plan is run-major with the arm order alternating, and each arm goes first equally often (AC 6)', async () => {
  await withDir(async (dir) => {
    const h = harness();
    await runReplayGate(options(dir, h.callGemini, { runs: 2 }));
    const main = h.calls.filter((c) => c.kind !== 'second').map((c) => `${c.post}${c.kind}`);
    // run 1: post 1 A,B; post 2 B,A; post 3 A,B. run 2: post 1 B,A; post 2 A,B; post 3 B,A.
    assert.deepEqual(main, ['1A', '1B', '2B', '2A', '3A', '3B', '1B', '1A', '2A', '2B', '3B', '3A']);
    const first = main.filter((_, i) => i % 2 === 0);
    assert.equal(first.filter((m) => m.endsWith('A')).length, 3);
  });
});

test('both arms see the same contents, mime type and images; only the three variant fields differ; schemas are fresh copies (AC 5)', async () => {
  await withDir(async (dir) => {
    const h = harness();
    await runReplayGate(options(dir, h.callGemini, { runs: 1 }));
    for (const post of [1, 2, 3]) {
      const a = h.calls.find((c) => c.kind === 'A' && c.post === post)!.request;
      const b = h.calls.find((c) => c.kind === 'B' && c.post === post)!.request;
      assert.deepEqual(a.contents, b.contents);
      assert.equal(a.responseMimeType, b.responseMimeType);
      const images = (request: EvalRequest): unknown[] => (Array.isArray(request.contents) ? request.contents.filter((part: { inlineData?: unknown }) => part.inlineData !== undefined) : []);
      assert.deepEqual(images(a), images(b));
      assert.equal(images(a).length, post === 2 ? 2 : 1);
      assert.notEqual(a.systemInstruction, b.systemInstruction);
      assert.ok(String(b.systemInstruction).endsWith('CANDIDATE LINE'));
      assert.equal(b.maxOutputTokens, 1234);
      assert.equal(a.maxOutputTokens, 8192);
      // the publish date comes from the builder's own derivation, for both arms
      const date = post === 3 ? '2026-12-02' : '2026-12-01';
      assert.ok(String(a.systemInstruction).includes(`published on ${date}.`));
      assert.ok(String(b.systemInstruction).includes(`published on ${date}.`));
    }
    const schemas = h.calls.filter((c) => c.kind === 'B').map((c) => c.request.responseSchema);
    assert.equal(new Set(schemas).size, schemas.length);
  });
});

test('a candidate cannot change a shared schema object in place: every request carries a deep copy', async () => {
  await withDir(async (dir) => {
    const shared = JSON.parse(JSON.stringify(PRODUCTION_EXTRACTION_VARIANT.buildResponseSchema())) as { properties: Record<string, unknown> };
    const armB = { ...candidate(), buildResponseSchema: () => shared };
    const before = JSON.stringify(shared);
    const h = harness((call) => {
      if (call.kind === 'B') (call.request.responseSchema as { properties: Record<string, unknown> }).properties.mutatedByTheCall = {};
      return { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' };
    });
    await runReplayGate(options(dir, h.callGemini, { runs: 2, armB }));
    assert.equal(JSON.stringify(shared), before);
  });
});

test('outcomes: MAX_TOKENS is a cap hit, an unparseable answer is invalid, a 429 after the retries is unavailable (AC 8)', async () => {
  await withDir(async (dir) => {
    const h = harness((call, nth) => {
      if (call.kind === 'second') return { text: '{}' };
      if (call.kind === 'B' && call.post === 1 && nth === 1) return { text: ANSWERS[1]!.slice(0, 50), finishReason: 'MAX_TOKENS' };
      if (call.kind === 'A' && call.post === 1 && nth === 2) return { text: 'not json', finishReason: 'STOP' };
      if (call.kind === 'A' && call.post === 3) return new Error('429 RESOURCE_EXHAUSTED Quota exceeded per minute');
      return { text: ANSWERS[call.post]!, finishReason: 'STOP' };
    });
    const sleeps: number[] = [];
    await runReplayGate(options(dir, h.callGemini, { sleep: async (ms) => void sleeps.push(ms) }));
    const cells = read(dir).cells;
    const cell = (post: string, arm: string, run: number): GateCell => cells.find((c) => c.postId === post && c.arm === arm && c.runIndex === run)!;
    assert.equal(cell('synthetic-001', 'B', 0).outcome, 'capped');
    assert.equal(cell('synthetic-001', 'A', 1).outcome, 'invalid');
    assert.equal(cell('synthetic-003', 'A', 0).outcome, 'unavailable');
    assert.equal(cell('synthetic-003', 'A', 0).reason, 'rate-limit');
    assert.equal(cell('synthetic-001', 'A', 0).outcome, 'answered');
    assert.ok(sleeps.length > 0, 'a 429 is retried with a pause before it is given up');
  });
});

test('a 400 on arm B after arm A answered the same post is rejected and the run goes on; the second arm order defers the decision (AC 8)', async () => {
  await withDir(async (dir) => {
    // post 2 run 1 goes B first: B's 400 is decided only after A answered. Post 1 B is rejected on run 2 (A answered it on run 1 and 2).
    const h = harness((call, nth) => {
      if (call.kind === 'B' && call.post === 2 && nth === 1) return new Error('400 INVALID_ARGUMENT bad schema');
      if (call.kind === 'B' && call.post === 1 && nth === 2) return new Error('400 INVALID_ARGUMENT bad schema');
      return { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' };
    });
    await runReplayGate(options(dir, h.callGemini));
    const cells = read(dir).cells;
    const rejected = cells.filter((c) => c.outcome === 'rejected').map((c) => `${c.postId}/${c.runIndex}`);
    assert.deepEqual(rejected.sort(), ['synthetic-001/1', 'synthetic-002/0']);
    assert.equal(cells.length, 12);
  });
});

test('without --second-call-candidate a thrown failure of a second-call request (a 400 included) is swallowed as a failed part and the run goes on, as on origin/master (review patch, AC 2)', async () => {
  for (const error of ['400 INVALID_ARGUMENT bad schema', '401 UNAUTHENTICATED bad key']) {
    await withDir(async (dir) => {
      const h = harness((call) => (call.kind === 'second' ? new Error(error) : { text: ANSWERS[call.post]!, finishReason: 'STOP' }));
      const result = await runReplayGate(options(dir, h.callGemini));
      assert.equal(result.stoppedBy, 'complete');
      assert.ok(h.calls.some((c) => c.kind === 'second'), 'second calls were attempted');
      assert.ok(read(dir).cells.every((c) => c.outcome === 'answered' || c.outcome === 'invalid'), 'no cell became a rejection or a hard stop');
    });
  }
});

test('a 400 on arm A, or on arm B before arm A answered, aborts with the partial recording kept (a bad key too)', async () => {
  await withDir(async (dir) => {
    const h = harness((call) => (call.kind === 'A' && call.post === 2 ? new Error('400 INVALID_ARGUMENT') : { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' }));
    await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /INVALID_ARGUMENT/);
    const kept = read(dir);
    assert.ok(kept.cells.length >= 2, 'what was answered before the abort is kept');
    assert.ok(!kept.cells.some((c) => c.postId === 'synthetic-002' && c.arm === 'A'));
  });
  await withDir(async (dir) => {
    // arm B first on post 2, run 1, and arm A then fails as well: B's 400 is never decided as a rejection
    const h = harness((call) => (call.post === 2 && call.kind !== 'second' ? new Error('400 INVALID_ARGUMENT') : { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' }));
    await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /INVALID_ARGUMENT/);
  });
  await withDir(async (dir) => {
    const h = harness(() => new Error('403 API key not valid'));
    await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /API key not valid/);
  });
  await withDir(async (dir) => {
    // B first, 400, and A is unavailable: not "A answered", so it aborts
    const h = harness((call) => (call.post === 2 && call.kind === 'B' ? new Error('400 INVALID_ARGUMENT') : call.post === 2 && call.kind === 'A' ? new Error('503 UNAVAILABLE') : { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' }));
    await assert.rejects(() => runReplayGate(options(dir, h.callGemini)), /INVALID_ARGUMENT/);
  });
});

test('second calls run once per arm per post, on run 1 only, on a copy, and are recorded (AC 9, D3)', async () => {
  await withDir(async (dir) => {
    const h = harness();
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 3 }));
    const cells = result.recording.cells;
    const withSecond = cells.filter((c) => c.secondCall !== undefined);
    assert.equal(withSecond.length, 6, 'three posts, two arms');
    assert.ok(withSecond.every((c) => c.runIndex === 0));
    const second = h.calls.filter((c) => c.kind === 'second');
    // posts 1 and 3 have one event (arm S: 1 request per arm), post 2 has two (arm X, then the tier call: 2 per arm)
    assert.equal(second.length, (1 + 2 + 1) * 2);
    assert.deepEqual(withSecond.filter((c) => c.postId === 'synthetic-002').map((c) => [c.secondCall!.arm, c.secondCall!.requests]), [['X', 2], ['X', 2]]);
    assert.deepEqual(withSecond.filter((c) => c.postId === 'synthetic-001').map((c) => c.secondCall!.arm), ['S', 'S']);
    assert.ok(withSecond.every((c) => c.secondCall!.incomplete === false && c.secondCall!.events.length > 0));
    // the main answer itself is not touched by the second call (it ran on a copy)
    assert.equal(cells.find((c) => c.postId === 'synthetic-001' && c.arm === 'A' && c.runIndex === 0)!.text, ANSWERS[1]);
  });
});

test('requests are counted per Pacific day with the retries, and the log carries post numbers, never an id or a caption', async () => {
  await withDir(async (dir) => {
    const lines: string[] = [];
    let attempt = 0;
    const h = harness((call) => {
      attempt += 1;
      if (attempt === 1) return new Error('503 UNAVAILABLE');
      return { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' };
    });
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 1, log: (l) => lines.push(l) }));
    assert.equal(result.recording.requests.total, h.calls.length);
    assert.deepEqual(result.recording.requests.perDay, { '2026-12-03': h.calls.length });
    const text = lines.join('\n');
    assert.match(text, /#1 run 1 arm/);
    assert.ok(!/synthetic-00\d/.test(text) && !text.includes('caption'));
  });
});

test('the request budget stops before the call that would pass it, and --resume finishes the same recording with no cell twice (AC 7, 10)', async () => {
  await withDir(async (dir) => {
    const h = harness();
    const first = await runReplayGate(options(dir, h.callGemini, { maxRequests: 5 }));
    assert.equal(first.stoppedBy, 'budget');
    assert.equal(h.calls.length, 5);
    assert.ok(read(dir).requests.total === 5);
    const h2 = harness();
    const second = await runReplayGate(options(dir, h2.callGemini, { resume: read(dir) }));
    assert.equal(second.stoppedBy, 'complete');
    const keys = second.recording.cells.map((c) => `${c.postId}|${c.arm}|${c.runIndex}`);
    assert.equal(keys.length, 12);
    assert.equal(new Set(keys).size, 12);
    assert.equal(second.recording.requests.total, 5 + h2.calls.length);
    // everything answered: no second call was left out (the budget stop marked it incomplete and the resume repeated it)
    assert.equal(second.recording.cells.filter((c) => c.secondCall !== undefined).length, 6);
    assert.ok(second.recording.cells.every((c) => c.secondCall === undefined || c.secondCall.incomplete === false));
  });
});

test('a spent daily quota stops the run and keeps the recording; unavailable cells are retried on resume, never scored as zero events', async () => {
  await withDir(async (dir) => {
    const h = harness((call, nth) => (call.kind === 'B' && call.post === 1 && nth === 1 ? new Error('429 RESOURCE_EXHAUSTED PerDay quota') : { text: call.kind === 'second' ? '{}' : ANSWERS[call.post]!, finishReason: 'STOP' }));
    const first = await runReplayGate(options(dir, h.callGemini, { runs: 1 }));
    assert.equal(first.stoppedBy, 'quota');
    const stopped = read(dir).cells.find((c) => c.arm === 'B' && c.postId === 'synthetic-001')!;
    assert.deepEqual([stopped.outcome, stopped.reason], ['unavailable', 'quota']);
    const second = await runReplayGate(options(dir, harness().callGemini, { runs: 1, resume: read(dir) }));
    assert.equal(second.stoppedBy, 'complete');
    assert.equal(second.recording.cells.find((c) => c.arm === 'B' && c.postId === 'synthetic-001')!.outcome, 'answered');
  });
});

test('--resume refuses when the freeze id, the model or a prompt hash differs from the recording', async () => {
  assert.equal(resumeProblem({ freezeId: 'f', model: 'm', promptHashA: 'a', promptHashB: 'b' } as GateRecording, { freezeId: 'f', model: 'm', promptHashA: 'a', promptHashB: 'b' }), null);
  assert.match(resumeProblem({ freezeId: 'f', model: 'm', promptHashA: 'a', promptHashB: 'b' } as GateRecording, { freezeId: 'g', model: 'm', promptHashA: 'a', promptHashB: 'c' })!, /freezeId, promptHashB differ/);
  await withDir(async (dir) => {
    await runReplayGate(options(dir, harness().callGemini, { runs: 1, maxRequests: 2 }));
    const other = { ...candidate(), buildSystemInstruction: () => 'a different prompt that still says published on 2026-01-01.' };
    await assert.rejects(() => runReplayGate(options(dir, harness().callGemini, { runs: 1, resume: read(dir), armB: other })), /--resume refused: promptHashB differ/);
  });
});

test('a post whose images were not all sent makes no call for either arm and its cells are incomplete (AC 5)', async () => {
  await withDir(async (dir) => {
    const copy = join(dir, 'set');
    cpSync(SET, copy, { recursive: true, filter: (src) => !src.endsWith('.json') || /label\.json|gate\.json/.test(src) });
    renameSync(join(copy, 'synthetic-003', 'cover.png'), join(copy, 'synthetic-003', 'cover.bin'));
    const label = JSON.parse(readFileSync(join(copy, 'synthetic-003', 'label.json'), 'utf8')) as { images: string[] };
    label.images = ['cover.bin'];
    writeFileSync(join(copy, 'synthetic-003', 'label.json'), JSON.stringify(label));
    const h = harness();
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 1 }, loadGateSet(copy)));
    assert.equal(h.calls.filter((c) => c.post === 3).length, 0);
    const unsent = result.recording.cells.filter((c) => c.postId === 'synthetic-003');
    assert.deepEqual(unsent.map((c) => [c.outcome, c.reason]), [['unavailable', 'images-not-sent'], ['unavailable', 'images-not-sent']]);
  });
});

test('--no-model builds every post\'s request and records the peaks with no key and no call (AC 20)', async () => {
  await withDir(async (dir) => {
    let rss = 100;
    const reader = { rss: () => (rss += 10), heap: () => rss / 2 };
    const h = harness(() => new Error('no call may be made'));
    const full = options(dir, h.callGemini, { noModel: true, repeats: 2, memoryLabel: 'without decoder', memoryReader: reader });
    delete full.apiKey;
    const result = await runReplayGate(full);
    assert.equal(h.calls.length, 0);
    assert.equal(result.recording.cells.length, 0);
    const memory = result.recording.memory!;
    assert.deepEqual([memory.label, memory.mode, memory.repeats, memory.node, memory.platform], ['without decoder', 'no-model', 2, process.version, process.platform]);
    assert.equal(memory.posts.length, 3);
    assert.ok(memory.posts.every((p) => p.buildRssBytes > 100 && p.buildHeapBytes > 0 && p.callRssBytes === 0));
  });
});

// Story 12.2 (AC 14): the builder gets the decode option only when the switch is on, so the paired memory measurement sees the decoder in one arm.
test('the request build decodes QR codes only when the switch is on (option or QR_DECODE_ENABLED), and the requests are the same either way', async () => {
  await withDir(async (dir) => {
    const originalSeam = decodeQrCodesSeam;
    const originalEnv = process.env.QR_DECODE_ENABLED;
    let decoded = 0;
    setDecodeQrCodesSeam(async () => {
      decoded += 1;
      return { payloads: [], status: 'ok' };
    });
    try {
      const run = async (over: Partial<GateRunOptions>) => {
        decoded = 0;
        const h = harness();
        await runReplayGate(options(dir, h.callGemini, { runs: 1, ...over }));
        return { decoded, requests: h.calls.map((c) => JSON.stringify(c.request)) };
      };
      delete process.env.QR_DECODE_ENABLED;
      const off = await run({});
      assert.equal(off.decoded, 0, 'off by default');
      const on = await run({ qrDecode: true });
      assert.ok(on.decoded > 0, 'the option turns it on');
      assert.deepEqual(on.requests, off.requests, 'the requests do not change');
      process.env.QR_DECODE_ENABLED = 'true';
      assert.ok((await run({})).decoded > 0, 'the environment switch turns it on');
      assert.equal((await run({ qrDecode: false })).decoded, 0, 'an explicit false wins');
    } finally {
      setDecodeQrCodesSeam(originalSeam);
      if (originalEnv === undefined) delete process.env.QR_DECODE_ENABLED;
      else process.env.QR_DECODE_ENABLED = originalEnv;
    }
  });
});

test('a live run with --memory-label stores per post peaks for the build and the calls', async () => {
  await withDir(async (dir) => {
    let rss = 1000;
    const reader = { rss: () => (rss += 1), heap: () => 5 };
    const result = await runReplayGate(options(dir, harness().callGemini, { runs: 1, memoryLabel: 'with decoder', memoryReader: reader }));
    const memory = result.recording.memory!;
    assert.equal(memory.mode, 'live');
    assert.ok(memory.posts.every((p) => p.buildRssBytes > 1000 && p.callRssBytes > 1000));
  });
});

test('a live run needs the key; the sampler reports the highest reading; the Pacific day is the quota day', async () => {
  await withDir(async (dir) => {
    const noKey = options(dir, harness().callGemini);
    delete noKey.apiKey;
    await assert.rejects(() => runReplayGate(noKey), /needs the Gemini key/);
  });
  const readings = [5, 9, 7];
  let i = 0;
  // A long interval: only the first reading and the one `stop()` takes count, so no timer decides the result.
  const sampler = startPeakSampler({ rss: () => readings[Math.min(i++, 2)]!, heap: () => 1 }, 60_000);
  assert.deepEqual(sampler.stop(), { rssBytes: 9, heapBytes: 1 });
  assert.equal(pacificDay(new Date('2026-12-03T07:59:00Z')), '2026-12-02'); // 23:59 Pacific on the 2nd
  assert.equal(pacificDay(new Date('2026-12-03T08:01:00Z')), '2026-12-03');
});

test('review of Story 11.2: --resume refuses another number of runs, rehearsal flag, stage-writes or arm fingerprint', async () => {
  const base = { freezeId: 'f', model: 'm', promptHashA: 'a', promptHashB: 'b', runsPlanned: 6, rehearsal: false, stageWrites: 'on', armAId: 'A', armBId: 'B' } as GateRecording;
  const same = { freezeId: 'f', model: 'm', promptHashA: 'a', promptHashB: 'b', runsPlanned: 6, rehearsal: false, stageWrites: 'on' as const, armAId: 'A', armBId: 'B' };
  assert.equal(resumeProblem(base, same), null);
  assert.match(resumeProblem(base, { ...same, runsPlanned: 8, stageWrites: 'off' })!, /runsPlanned, stageWrites differ/);
  const fingerprint = { hashA: 'a', hashB: 'b', maxOutputTokensA: 1, maxOutputTokensB: 2 };
  assert.equal(resumeProblem({ ...base, armFingerprint: fingerprint } as GateRecording, { ...same, armFingerprint: fingerprint }), null);
  assert.match(resumeProblem({ ...base, armFingerprint: fingerprint } as GateRecording, { ...same, armFingerprint: { ...fingerprint, maxOutputTokensB: 3 } })!, /arm fingerprint/);
  await withDir(async (dir) => {
    await runReplayGate(options(dir, harness().callGemini, { runs: 1, maxRequests: 2 }));
    await assert.rejects(() => runReplayGate(options(dir, harness().callGemini, { runs: 2, resume: read(dir) })), /--resume refused: runsPlanned differ/);
  });
});

test('review of Story 11.2: a run-1 answer with no second call at all (a crash between the two writes) gets its second call on resume', async () => {
  await withDir(async (dir) => {
    await runReplayGate(options(dir, harness().callGemini, { runs: 1 }));
    const recording = read(dir);
    const lost = recording.cells.find((c) => c.arm === 'A' && c.postId === 'synthetic-001')!;
    assert.ok(lost.secondCall !== undefined);
    delete lost.secondCall;
    writeFileSync(join(dir, 'rec.json'), JSON.stringify(recording));
    const h = harness();
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 1, resume: read(dir) }));
    assert.equal(result.stoppedBy, 'complete');
    assert.ok(result.recording.cells.find((c) => c.arm === 'A' && c.postId === 'synthetic-001')!.secondCall !== undefined);
  });
});

test('review of Story 11.2: a streak of unanswered calls stops the session before the whole budget is spent', async () => {
  await withDir(async (dir) => {
    const h = harness(() => new Error('503 UNAVAILABLE: the model is overloaded, high demand'));
    const result = await runReplayGate(options(dir, h.callGemini, { runs: 1, maxRequests: 500 }));
    assert.equal(result.stoppedBy, 'unavailable');
    assert.equal(result.recording.cells.filter((c) => c.outcome === 'unavailable').length, UNAVAILABLE_STREAK_LIMIT);
    assert.ok(result.recording.requests.total < 500);
  });
});
