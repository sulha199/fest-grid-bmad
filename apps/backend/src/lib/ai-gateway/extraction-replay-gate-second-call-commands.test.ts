import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FINGERPRINTS_FILE, REPO_ROOT, buildBaselineVariant, proveBaselineIsLastGate, type ReadAtRef } from './gate-baseline-variant.js';
import { GateRefusal, buildSecondCallReference, executeGateCommand, parseGateArgs, secondCallEditedMessage, secondCallRecordDifferences, type GateArgs, type GateDeps } from './extraction-replay-gate-commands.js';
import { POST_EXTRACTION_PROMPTS_FILE, loadBaselineSecondCall, secondCallPrintsOf } from './gate-second-call-baseline.js';
import { REF_EDITS, fictionalRef, fromWorkingTree, readWorkingTree, rewriteFingerprintEntry, withRefEdits } from './gate-second-call.test-support.js';
import { loadGateSet, postKeyHashes } from './gate-files.js';
import { EXTRACTION_FINGERPRINT_GATE_REFERENCE } from '../ai-processor/extraction-fingerprints.js';
import { POST_CALL_S_SYSTEM, POST_CALL_TIER_SYSTEM, POST_CALL_X_SYSTEM } from '../ai-processor/post-extraction-prompts.js';
import type { CallGemini } from './extraction-eval-run.js';
import type { GateCell, GateHistory, GateRecording } from '@festgrid/domain/extraction-eval';

// Story 11.39a. Offline, over the committed synthetic set: no call is made (`callGemini` is a stub or absent), no key, no network.
const FIXTURES = resolve(REPO_ROOT, 'apps/backend/scripts/fixtures/extraction-replay-gate-synthetic');
const FROZEN_AT = new Date('2026-12-01T00:00:00Z');
const REF = fictionalRef();

interface Env {
  root: string;
  set: string;
  out: string;
  history: string;
  lines: string[];
}

const withEnv = async (body: (env: Env) => Promise<void>): Promise<void> => {
  const root = mkdtempSync(join(tmpdir(), 'gate-cmd2-'));
  const env: Env = { root, set: join(root, 'set'), out: join(root, 'out'), history: join(root, 'history.json'), lines: [] };
  try {
    cpSync(FIXTURES, env.set, { recursive: true, filter: (src) => !/recording-.*\.json$/.test(src) });
    await body(env);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const args = (env: Env, command: GateArgs['command'], over: string[] = []): GateArgs => parseGateArgs([command, '--set', env.set, '--out', env.out, '--history', env.history, '--interval-ms', '0', ...over], {});
const deps = (env: Env, over: Partial<GateDeps> = {}): GateDeps => ({ log: (l) => env.lines.push(l), now: () => FROZEN_AT, readAtRef: REF.readAtRef, ...over });
const run = (env: Env, command: GateArgs['command'], over: string[] = [], d: Partial<GateDeps> = {}) => executeGateCommand(args(env, command, over), deps(env, d));
const OPTION = '--second-call-candidate';
const output = (env: Env): string => env.lines.join('\n');

/** A candidate recording built from the clean fixture: one shared main text per post and run, a second call on every run of both arms. */
function placeCandidate(env: Env, change: (cells: GateCell[], recording: GateRecording) => void = () => undefined): GateRecording {
  const frozen = JSON.parse(readFileSync(join(env.set, 'frozen.json'), 'utf8')) as { freezeId: string };
  const base = JSON.parse(readFileSync(join(FIXTURES, 'recording-clean.json'), 'utf8')) as GateRecording;
  const cells: GateCell[] = [];
  for (const a of base.cells.filter((c) => c.arm === 'A')) {
    const first = base.cells.find((c) => c.postId === a.postId && c.arm === 'A' && c.runIndex === 0)!;
    for (const arm of ['A', 'B'] as const) {
      const { secondCall: _unused, ...rest } = a;
      cells.push({ ...rest, arm, secondCall: { ...structuredClone(first.secondCall!), capHits: 0, rejections: 0 } });
    }
  }
  const recording: GateRecording = { ...base, freezeId: frozen.freezeId, promptHashB: base.promptHashA, secondCallCandidate: structuredClone(REF.record), cells };
  change(cells, recording);
  mkdirSync(env.out, { recursive: true });
  writeFileSync(join(env.out, 'gate-recording.json'), JSON.stringify(recording));
  return recording;
}
const cellAt = (cells: GateCell[], post: string, arm: 'A' | 'B', run: number): GateCell => cells.find((c) => c.postId === post && c.arm === arm && c.runIndex === run)!;
const history = (env: Env): GateHistory => JSON.parse(readFileSync(env.history, 'utf8')) as GateHistory;

// Hand-made weaknesses of arm B's run-1 composer cards (the first-look cards read run 1): see the README of the synthetic set for the labels.
function weakenB(cells: GateCell[]): void {
  const one = cellAt(cells, 'synthetic-001', 'B', 0).secondCall!.events[0] as { prizes: Array<{ value: string }> };
  one.prizes[0]!.value = 'Rp 2.000.000'; // right kind, wrong fact: a wrong card
  const beta = cellAt(cells, 'synthetic-002', 'B', 0).secondCall!.events[0] as { eventTiers?: unknown };
  delete beta.eventTiers; // no TIERS card
  delete (cellAt(cells, 'synthetic-003', 'B', 0).secondCall!.events[0] as { isFree?: boolean }).isFree; // no FREE card
}
// Arm B keeps its TIERS card and loses only the prize fact and the FREE card: one correct card of two.
function weakenBLite(cells: GateCell[]): void {
  const one = cellAt(cells, 'synthetic-001', 'B', 0).secondCall!.events[0] as { prizes: Array<{ value: string }> };
  one.prizes[0]!.value = 'Rp 2.000.000';
  delete (cellAt(cells, 'synthetic-003', 'B', 0).secondCall!.events[0] as { isFree?: boolean }).isFree;
}
function weakenA(cells: GateCell[]): void {
  const one = cellAt(cells, 'synthetic-001', 'A', 0).secondCall!.events[0] as { prizes: Array<{ value: string }> };
  one.prizes[0]!.value = 'Rp 2.000.000';
}

/** A ref that differs from the fictional one in one more way; the ref's own record is rebuilt so arm A still proves to be its last gate. */
function refWith(editPrompts: (text: string) => string): ReadAtRef {
  const prompts = editPrompts(REF.readAtRef('ref', POST_EXTRACTION_PROMPTS_FILE));
  assert.notEqual(prompts, REF.readAtRef('ref', POST_EXTRACTION_PROMPTS_FILE), 'the test edit applied');
  const prints = secondCallPrintsOf(loadBaselineSecondCall((_r, p) => (p === POST_EXTRACTION_PROMPTS_FILE ? prompts : REF.readAtRef('ref', p)), 'ref'));
  const fingerprints = (['secondS', 'secondX', 'tier'] as const).reduce((text, name) => rewriteFingerprintEntry(text, name, prints[name]), REF.readAtRef('ref', FINGERPRINTS_FILE));
  return (ref, path) => (path === POST_EXTRACTION_PROMPTS_FILE ? prompts : path === FINGERPRINTS_FILE ? fingerprints : REF.readAtRef(ref, path));
}

test('parseGateArgs: the option is false by default and is refused with --candidate-module, --no-model, freeze and memory-compare', () => {
  const base = ['plan', '--set', 'x'];
  assert.equal(parseGateArgs(base, {}).secondCallCandidate, false);
  for (const command of ['plan', 'run', 'score', 'release']) assert.equal(parseGateArgs([command, '--set', 'x', OPTION], {}).secondCallCandidate, true);
  const refuses = (argv: string[], pattern: RegExp): void => assert.throws(() => parseGateArgs(argv, {}), (err: Error) => err instanceof GateRefusal && pattern.test(err.message));
  refuses(['run', '--set', 'x', OPTION, '--candidate-module', 'c.ts'], /cannot be combined with --candidate-module/);
  refuses(['run', '--set', 'x', OPTION, '--no-model', '--memory-label', 'm'], /cannot be combined with --no-model/);
  refuses(['freeze', '--set', 'x', OPTION], /declares nothing for freeze/);
  refuses(['memory-compare', '--without', 'a', '--with', 'b', OPTION], /declares nothing for memory-compare/);
  // --allow-identical-arms stays valid with it
  assert.equal(parseGateArgs(['plan', '--set', 'x', OPTION, '--allow-identical-arms'], {}).allowIdenticalArms, true);
});

test('plan with the option prints the shared-main ceiling and the four fingerprints and exits 0; without it the plan is the one of today', async () => {
  await withEnv(async (env) => {
    const outcome = await run(env, 'plan', [OPTION]);
    assert.equal(outcome.exitCode, 0, output(env));
    // 3 posts, 6 runs: 18 shared main + at most 4 x 18 second-call requests = 90
    assert.match(output(env), /3 post\(s\), 6 run\(s\), second-call candidate: 18 shared main call\(s\) \(one per post and run\) \+ at most 72 second-call request\(s\) of both arms, every run = a ceiling of 90 request\(s\)/);
    for (const [arm, prints] of [['A', REF.record.A], ['B', REF.record.B]] as const) {
      assert.ok(output(env).includes(`arm ${arm} secondS ${prints.secondS}, secondX ${prints.secondX}`), `arm ${arm} prints both secondS and secondX`);
    }
    assert.ok(!output(env).includes('identical: an A/A control'));
  });
  await withEnv(async (env) => {
    const outcome = await executeGateCommand(args(env, 'plan', ['--allow-identical-arms']), deps(env, { readAtRef: fromWorkingTree }));
    assert.equal(outcome.exitCode, 0, output(env));
    assert.match(output(env), /3 post\(s\), 6 run\(s\): 36 main call\(s\) \+ at most 12 second-call request\(s\) = a ceiling of 48 request\(s\)/);
  });
});

test('the one released refusal: a second call that differs from the ref does not stop plan with the option', async () => {
  await withEnv(async (env) => {
    // The ref's second call differs from the working tree's (the working tree matches its own record), and the option accepts that.
    assert.notEqual(REF.record.A.secondS, REF.record.B.secondS);
    assert.notEqual(REF.record.A.secondX, REF.record.B.secondX);
    const outcome = await run(env, 'plan', [OPTION]);
    assert.equal(outcome.exitCode, 0, output(env));
    assert.doesNotMatch(output(env), /STOP AND ASK/);
  });
});

test('both pairs equal is refused unless --allow-identical-arms, and an A/A control can never release', async () => {
  await withEnv(async (env) => {
    const same = (e: Env) => deps(e, { readAtRef: fromWorkingTree });
    const refused = await executeGateCommand(args(env, 'plan', [OPTION]), same(env));
    assert.equal(refused.exitCode, 1);
    assert.match(output(env), /same second call \(secondS and secondX are equal\)/);
    env.lines.length = 0;
    const allowed = await executeGateCommand(args(env, 'plan', [OPTION, '--allow-identical-arms']), same(env));
    assert.equal(allowed.exitCode, 0, output(env));
    assert.match(output(env), /identical: an A\/A control of the second call/);
  });
  await withEnv(async (env) => {
    await run(env, 'freeze');
    const control = { sharedMain: true as const, A: REF.record.B, B: REF.record.B };
    placeCandidate(env, (_cells, recording) => void (recording.secondCallCandidate = control));
    env.lines.length = 0;
    const outcome = await executeGateCommand(args(env, 'release', [OPTION, '--allow-identical-arms']), deps(env, { readAtRef: fromWorkingTree }));
    assert.equal(outcome.exitCode, 1);
    assert.match(output(env), /same second call \(an A\/A noise control\): it can never produce release output/);
  });
});

test('arm A of the second call that is not the last gate stops the tool (exit 5) before anything is called', async () => {
  await withEnv(async (env) => {
    // the ref's prompts changed (REF) but its fingerprints file is the working tree's: the proof fails
    const stale: ReadAtRef = (ref, path) => (path === FINGERPRINTS_FILE ? readWorkingTree(path) : REF.readAtRef(ref, path));
    const called: string[] = [];
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: stale, callGemini: async () => (called.push('x'), { text: '' }) }));
    assert.equal(outcome.exitCode, 5);
    assert.match(output(env), /STOP AND ASK: arm A of the second call is not the last passed gate's/);
    assert.equal(called.length, 0);
  });
});

test('a difference in the main prompt, the tier call or the output caps still stops the tool (exit 5)', async () => {
  await withEnv(async (env) => {
    // main: the fixtures and the record at the ref agree with each other (arm A proves) but not with the working tree
    const fixture = (name: string, ref: string): string => REF.readAtRef(ref, `apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/${name}`);
    const altered: ReadAtRef = (ref, path) => (path.endsWith('instruction-default.txt') || path.endsWith('instruction-L2.txt') ? `${fixture(path.split('/').pop()!, ref)}\nEXTRA RULE.` : path === FINGERPRINTS_FILE ? 'PLACEHOLDER' : REF.readAtRef(ref, path));
    const proven = await proveBaselineIsLastGate(buildBaselineVariant(altered, 'ref'), REF.fingerprints);
    const mainSystem = proven.actual.split('+')[0]!;
    const withMain: ReadAtRef = (ref, path) => (path === FINGERPRINTS_FILE ? REF.fingerprints.replace(/main:\s*\{\s*system:\s*'[0-9a-f]+'/, `main: { system: '${mainSystem}'`) : altered(ref, path));
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: withMain }));
    assert.equal(outcome.exitCode, 5, output(env));
    assert.match(output(env), /gates the second call only: the main prompt of the working tree/);
  });
  await withEnv(async (env) => {
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: refWith((t) => withRefEdits(t, REF_EDITS.systemTier)) }));
    assert.equal(outcome.exitCode, 5, output(env));
    assert.match(output(env), /the tier call is not gated by --second-call-candidate/);
  });
  await withEnv(async (env) => {
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: refWith((t) => withRefEdits(t, REF_EDITS.outputCap)) }));
    assert.equal(outcome.exitCode, 5, output(env));
    assert.match(output(env), /output caps is outside --second-call-candidate/);
  });
  await withEnv(async (env) => {
    // The same caps with the keys in another order are the same caps (review patch): not a stop.
    const reordered = 'exports.POST_CALL_OUTPUT_CAP = Object.fromEntries(Object.entries(exports.POST_CALL_OUTPUT_CAP).reverse());';
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: refWith((t) => withRefEdits(t, reordered)) }));
    assert.equal(outcome.exitCode, 0, output(env));
  });
  await withEnv(async (env) => {
    // An arm X schema builder with no readable names list stops plan before any main request is spent (review patch).
    const blind = 'exports.buildPostCallSchemaX = () => ({ type: "OBJECT" });';
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: refWith((t) => withRefEdits(t, blind)) }));
    assert.equal(outcome.exitCode, 5, output(env));
    assert.match(output(env), /no readable list of event names/);
  });
});

const answerOf = (post: number): string => {
  const cell = (JSON.parse(readFileSync(join(FIXTURES, 'recording-clean.json'), 'utf8')) as GateRecording).cells.find((c) => c.postId === `synthetic-00${post}` && c.arm === 'A' && c.runIndex === 0)!;
  return cell.text!;
};

function stub(calls: string[]): CallGemini {
  return async (_key, request) => {
    const system = String(request.systemInstruction);
    const text = JSON.stringify(request.contents);
    const post = text.includes('caption one') ? 1 : text.includes('caption two') ? 2 : 3;
    const naming = { coreEventName: 'Core', activityType: 'NONE', registrationAudience: 'PUBLIC', participationMode: 'other' };
    if (system === POST_CALL_TIER_SYSTEM) return (calls.push('tier'), { text: JSON.stringify({ options: [] }), finishReason: 'STOP' });
    if (system === POST_CALL_S_SYSTEM || system === REF.baseline.systemS) return (calls.push('S'), { text: JSON.stringify({ locations: [], options: [], ...naming }), finishReason: 'STOP' });
    if (system === POST_CALL_X_SYSTEM || system === REF.baseline.systemX) return (calls.push('X'), { text: JSON.stringify({ locations: [], events: [{ event: 'Event Beta', ...naming }, { event: 'Event Gamma', ...naming }] }), finishReason: 'STOP' });
    calls.push('main');
    return { text: answerOf(post), finishReason: 'STOP' };
  };
}

test('run needs the labels frozen and unedited (the same refusals as today); a rehearsal run records the candidate record and scores as a rehearsal', async () => {
  await withEnv(async (env) => {
    const calls: string[] = [];
    const call = (over: string[] = []) => run(env, 'run', [OPTION, '--max-requests', '200', '--rehearsal', '--runs', '1', ...over], { apiKey: 'test-key', callGemini: stub(calls), now: () => new Date('2026-12-03T08:00:00Z') });
    assert.equal((await call()).exitCode, 1);
    assert.match(output(env), /the labels are not frozen/);
    await run(env, 'freeze');
    // a label edited after the freeze
    const labelFile = join(env.set, 'synthetic-001', 'label.json');
    const original = readFileSync(labelFile, 'utf8');
    writeFileSync(labelFile, original.replace('Alpha', 'Alfa'));
    env.lines.length = 0;
    assert.equal((await call()).exitCode, 1);
    assert.match(output(env), /the set changed after the freeze/);
    writeFileSync(labelFile, original);
    env.lines.length = 0;
    assert.equal((await call()).exitCode, 0, output(env));
    // one shared main request per post (1 run x 3 posts); second calls: S, S for post 1; X, tier, X, tier for post 2; S, S for post 3
    assert.equal(calls.filter((c) => c === 'main').length, 3);
    assert.equal(calls.filter((c) => c === 'S').length, 4);
    assert.equal(calls.filter((c) => c === 'X').length, 2);
    const rec = JSON.parse(readFileSync(join(env.out, 'gate-recording.json'), 'utf8')) as GateRecording;
    assert.deepEqual(rec.secondCallCandidate, REF.record);
    assert.equal(rec.cells.length, 6);
    // --resume with a recording of the other mode is refused, and the reverse
    env.lines.length = 0;
    assert.equal((await run(env, 'run', ['--max-requests', '200', '--rehearsal', '--runs', '1', '--resume', '--allow-identical-arms'], { apiKey: 'k', callGemini: stub([]), readAtRef: fromWorkingTree })).exitCode, 1);
    assert.match(output(env), /--resume refused: the recording was made with --second-call-candidate and this run has not it/);
    // score without the option is refused; with it, a rehearsal
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [], { now: () => new Date('2026-12-03T09:00:00Z') })).exitCode, 1);
    assert.match(output(env), /made with --second-call-candidate/);
    env.lines.length = 0;
    const scored = await run(env, 'score', [OPTION, '--rehearsal']);
    assert.equal(scored.exitCode, 0, output(env));
    assert.match(output(env), /REHEARSAL, not a gate/);
    assert.match(output(env), /## Second call \(declared second-call candidate\)/);
  });
});

test('score and release of a candidate recording refuse a recording of the other mode and a second call edited since the run', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    const frozen = JSON.parse(readFileSync(join(env.set, 'frozen.json'), 'utf8')) as { freezeId: string };
    const plain = JSON.parse(readFileSync(join(FIXTURES, 'recording-clean.json'), 'utf8')) as GateRecording;
    plain.freezeId = frozen.freezeId;
    mkdirSync(env.out, { recursive: true });
    writeFileSync(join(env.out, 'gate-recording.json'), JSON.stringify(plain));
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 1);
    assert.match(output(env), /was not made with --second-call-candidate/);
    env.lines.length = 0;
    placeCandidate(env, (_cells, recording) => void (recording.secondCallCandidate = { ...structuredClone(REF.record), B: { ...REF.record.B, secondS: 'edited+edited' } }));
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 1);
    assert.match(output(env), /second call is not the one this recording was made with/);
    // it names the print that differs, with both values, and says which side moved (review patch)
    assert.ok(output(env).includes(`arm B secondS: recorded edited+edited, now ${REF.record.B.secondS}`), output(env));
    assert.match(output(env), /Arm B differs: the second call in the working tree was edited since the run/);
    env.lines.length = 0;
    assert.equal((await run(env, 'release', [OPTION])).exitCode, 1);
    env.lines.length = 0;
    placeCandidate(env, (_cells, recording) => void (recording.secondCallCandidate = { ...structuredClone(REF.record), A: { ...REF.record.A, secondX: 'moved+moved' } }));
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 1);
    assert.ok(output(env).includes(`arm A secondX: recorded moved+moved, now ${REF.record.A.secondX}`), output(env));
    assert.match(output(env), /Only arm A differs: origin\/master has moved since the run/);
  });
});

test('score of a candidate recording: lost runs come from the second call, and the verdicts follow arm A on the same posts', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    // identical cards in both arms: PASS
    placeCandidate(env);
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 0, output(env));
    assert.match(output(env), /\*\*Verdict: PASS\*\*/);
    assert.match(output(env), /arm A precision 100\.0%, the same posts and runs/);
    // arm B's second call loses an event of the two-event post in one run: the lost run is arm B's, and fails the gate
    placeCandidate(env, (cells) => void cellAt(cells, 'synthetic-002', 'B', 3).secondCall!.events.pop());
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 2);
    assert.match(output(env), /Failed: losing events or schedules/);
    // a cap hit and a 400 of arm B are gated at zero
    placeCandidate(env, (cells) => void (cellAt(cells, 'synthetic-001', 'B', 2).secondCall!.capHits = 1));
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 2);
    assert.match(output(env), /output cap: arm B had 1 MAX_TOKENS/);
    placeCandidate(env, (cells) => void (cellAt(cells, 'synthetic-001', 'B', 2).secondCall!.rejections = 1));
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 2);
    assert.match(output(env), /rejections: arm B had 1 rejected/);
    // an unfinished second call is incomplete, never zero
    placeCandidate(env, (cells) => void (cellAt(cells, 'synthetic-003', 'A', 1).secondCall!.incomplete = true));
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 4);
    // composer: B far below A fails; B below A within the noise is an owner decision
    placeCandidate(env, (cells) => weakenB(cells));
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 2);
    assert.match(output(env), /below arm A on the same posts and runs beyond the sampling noise/);
    placeCandidate(env, (cells) => {
      weakenA(cells);
      weakenBLite(cells);
    });
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 3, output(env));
    assert.match(output(env), /below arm A on the same posts and runs but within the sampling noise/);
  });
});

test('release of a candidate: prints secondS, secondX, the main line and the reference line for a PASS and an accepted OWNER DECISION; --record refuses everything else', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeCandidate(env);
    const outcome = await run(env, 'release', [OPTION]);
    assert.equal(outcome.exitCode, 0, output(env));
    const text = output(env);
    const pair = (print: string) => `{ system: '${print.split('+')[0]}', schema: '${print.split('+')[1]}' }`;
    assert.match(text, /Paste these things into extraction-fingerprints\.ts/);
    assert.doesNotMatch(text, /Story 11\.\d+ pastes/);
    assert.match(text, /main: \{ system: '[0-9a-f]{16}', schema: '[0-9a-f]{16}' \}/);
    assert.ok(text.includes(`secondS: ${pair(REF.record.B.secondS)},`));
    assert.ok(text.includes(`secondX: ${pair(REF.record.B.secondX)},`));
    assert.ok(text.includes(`(was ${REF.record.A.secondS})`));
    // The reference line: the live main clause and the live tier clause stay, the second-call clause names this gate (built from the live
    // reference, so a later main-prompt gate or tier record does not break this test).
    const [mainClause, ...others] = EXTRACTION_FINGERPRINT_GATE_REFERENCE.split('; ');
    const tierClause = others.join('; ').slice(others.join('; ').indexOf('tier call'));
    assert.ok(
      text.includes(`EXTRACTION_FINGERPRINT_GATE_REFERENCE =\n  '${mainClause}; second call arms S and X: Story 11.2 replay gate 2026-12-01, 6 runs of 3 posts, verdict PASS, ${tierClause}';`),
      text
    );
    assert.match(text, /Attach gate-report\.md \(counts only\)/);
    assert.ok(!existsSync(env.history), 'without --record nothing is written');

    // --record: PASS appends one entry with no composer precision
    env.lines.length = 0;
    assert.equal((await run(env, 'release', [OPTION, '--record'])).exitCode, 0);
    const entry = history(env).releases[0]!;
    assert.equal(entry.composer.precision, null);
    assert.equal(entry.composer.shown, 3);
    assert.equal(entry.verdict, 'PASS');
    assert.match(entry.releaseId, /-second-/);
    assert.equal(entry.postKeyHashes.length, 3);
  });
});

test('release of a candidate: an accepted OWNER DECISION releases; FAIL, an unaccepted OWNER DECISION and INCOMPLETE print nothing and --record exits 1 with the reason and writes no history', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    const ownerDecision = (cells: GateCell[]) => {
      weakenA(cells);
      weakenBLite(cells);
    };
    placeCandidate(env, ownerDecision);
    // not accepted: exit 3 without --record, no output; with --record a refusal
    assert.equal((await run(env, 'release', [OPTION])).exitCode, 3);
    assert.match(output(env), /no release output: the verdict is OWNER DECISION/);
    assert.ok(!output(env).includes('secondS:'));
    env.lines.length = 0;
    assert.equal((await run(env, 'release', [OPTION, '--record'])).exitCode, 1);
    assert.match(output(env), /--record refused: the verdict of a second-call candidate is OWNER DECISION/);
    assert.ok(!existsSync(env.history));
    // accepted
    env.lines.length = 0;
    assert.equal((await run(env, 'release', [OPTION, '--record', '--owner-accepted', 'noise only'])).exitCode, 0, output(env));
    assert.ok(output(env).includes('secondS:'));
    assert.match(output(env), /verdict OWNER DECISION \(owner accepted\)/);
    assert.equal(history(env).releases[0]!.composer.precision, null);
    assert.equal(history(env).releases[0]!.verdict, 'OWNER DECISION (accepted)');
  });
  for (const [verdict, change, code] of [
    ['FAIL', (cells: GateCell[]) => weakenB(cells), 2],
    ['INCOMPLETE', (cells: GateCell[]) => void (cellAt(cells, 'synthetic-003', 'A', 1).secondCall!.incomplete = true), 4],
  ] as const) {
    await withEnv(async (env) => {
      await run(env, 'freeze');
      placeCandidate(env, change);
      assert.equal((await run(env, 'release', [OPTION])).exitCode, code);
      assert.ok(!output(env).includes('secondS:'));
      env.lines.length = 0;
      assert.equal((await run(env, 'release', [OPTION, '--record', '--owner-accepted', 'because'])).exitCode, 1);
      assert.match(output(env), new RegExp(`--record refused: the verdict of a second-call candidate is ${verdict}`));
      assert.ok(!existsSync(env.history), 'no history');
    });
  }
});

test('a rehearsal never releases, with or without the option', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeCandidate(env, (_cells, recording) => void (recording.rehearsal = true));
    assert.equal((await run(env, 'release', [OPTION])).exitCode, 1);
    assert.match(output(env), /a rehearsal is not a gate/);
  });
});

test('buildSecondCallReference keeps the main and tier clauses and refuses a reference of another shape (review patch)', () => {
  const gate = 'Story 11.2 replay gate 2026-12-01, 6 runs of 3 posts, verdict PASS';
  assert.equal(
    buildSecondCallReference('main x: old gate; second call v4 arms S and X, tier call v3: findings', gate),
    `main x: old gate; second call arms S and X: ${gate}, tier call v3: findings`
  );
  // a tier clause that itself holds a "; " stays whole
  assert.equal(buildSecondCallReference('main x: g; second call v4, tier call v3: a; b', gate), `main x: g; second call arms S and X: ${gate}, tier call v3: a; b`);
  for (const odd of ['main x: gate; second call v4 arms S and X', 'second call v4, tier call v3: x; main y: z', 'production: gate; second call v4, tier call v3: x', '']) {
    assert.throws(() => buildSecondCallReference(odd, gate), (error: Error) => error instanceof GateRefusal && /is not in the shape/.test(error.message));
  }
});

test('secondCallRecordDifferences names each differing print, arm and call, and nothing when equal (review patch)', () => {
  const record = { sharedMain: true as const, A: { secondS: 'a1+a2', secondX: 'b1+b2' }, B: { secondS: 'c1+c2', secondX: 'd1+d2' } };
  assert.deepEqual(secondCallRecordDifferences(record, structuredClone(record)), []);
  const now = { ...structuredClone(record), A: { secondS: 'a1+zz', secondX: 'b1+b2' }, B: { secondS: 'c1+c2', secondX: 'yy+d2' } };
  assert.deepEqual(secondCallRecordDifferences(record, now), ['arm A secondS: recorded a1+a2, now a1+zz', 'arm B secondX: recorded d1+d2, now yy+d2']);
});

test('secondCallEditedMessage names the differing field when the four prints agree, and the tier words inside another clause are not the tier clause (review patch)', () => {
  const record = { sharedMain: true as const, A: { secondS: 'a', secondX: 'b' }, B: { secondS: 'c', secondX: 'd' } };
  const other = { ...structuredClone(record), sharedMain: false } as unknown as typeof record;
  const message = secondCallEditedMessage(record, other, 'origin/master', 'lead');
  assert.match(message, /^lead: the four second-call fingerprints agree but the record's shape differs \(field "sharedMain"\)/);
  assert.ok(!/Only arm A differs/.test(message));
  // "tier call" inside the second-call clause is not the tier clause: the real one (after the boundary) is kept
  assert.equal(
    buildSecondCallReference('main x: g; second call v4 (no tier call here) arms S and X, tier call v3: f', 'GATE'),
    'main x: g; second call arms S and X: GATE, tier call v3: f'
  );
});

// Review round 2 (Story 11.39a): refusals of the option that had no test.

test('the working tree\'s observed main fingerprint differing from the one recorded stops the tool (exit 5), not only a different main prompt hash', async () => {
  await withEnv(async (env) => {
    // The first read of the record (the proof of arm A's main prompt) is true; the candidate checks read a record whose main system print has moved.
    let reads = 0;
    const moved: ReadAtRef = (ref, path) => {
      const text = REF.readAtRef(ref, path);
      if (path !== FINGERPRINTS_FILE) return text;
      reads += 1;
      return reads === 1 ? text : text.replace(/^([ \t]*main:\s*\{\s*system:\s*')([0-9a-f])/m, (_m, lead: string, first: string) => `${lead}${first === '0' ? '1' : '0'}`);
    };
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: moved }));
    assert.equal(outcome.exitCode, 5, output(env));
    assert.match(output(env), /gates the second call only: the main fingerprint of the working tree is/);
  });
});

test('a different main maxOutputTokens between the last gate and the working tree stops the tool (exit 5) before any call', async () => {
  await withEnv(async (env) => {
    const called: string[] = [];
    const other: ReadAtRef = (ref, path) => (path.endsWith('request-L1.json') ? REF.readAtRef(ref, path).replace(/("maxOutputTokens"\s*:\s*)(\d+)/, (_m, lead: string, n: string) => `${lead}${Number(n) + 1}`) : REF.readAtRef(ref, path));
    assert.notEqual(other('ref', 'apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/request-L1.json'), REF.readAtRef('ref', 'apps/backend/src/lib/ai-processor/__fixtures__/extraction-request-lock/request-L1.json'), 'the test edit applied');
    const outcome = await executeGateCommand(args(env, 'plan', [OPTION]), deps(env, { readAtRef: other, callGemini: async () => (called.push('x'), { text: '' }) }));
    assert.equal(outcome.exitCode, 5, output(env));
    assert.match(output(env), /the main call's maxOutputTokens is \d+ in the working tree and \d+ at origin\/master/);
    assert.equal(called.length, 0);
  });
});

test('a stale post still stops the tool under the option: score exits 5 with the count, run is refused before any request', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeCandidate(env);
    const release = { releaseId: 'old', freezeId: 'another-freeze', date: '2026-11-01', postCount: 3, runs: 6, verdict: 'PASS', model: 'm', promptHashB: 'x', postKeyHashes: postKeyHashes(loadGateSet(env.set)), composer: { shown: 50, correct: 43, precision: 0.86 } };
    writeFileSync(env.history, JSON.stringify({ version: 1, releases: [release] }));
    env.lines.length = 0;
    assert.equal((await run(env, 'score', [OPTION])).exitCode, 5, output(env));
    assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), /3 of 3 posts of this set were used by an earlier release/);
    env.lines.length = 0;
    const calls: string[] = [];
    const result = await run(env, 'run', [OPTION, '--max-requests', '200'], { apiKey: 'test-key', callGemini: stub(calls) });
    assert.equal(result.exitCode, 1, output(env));
    assert.match(output(env), /3 of 3 posts of this set were used by an earlier release/);
    assert.equal(calls.length, 0);
  });
});
