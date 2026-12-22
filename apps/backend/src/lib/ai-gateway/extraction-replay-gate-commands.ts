/*
 * Story 11.2 (AD-61): the commands of the replay release gate (`freeze`, `plan`, `run`, `score`, `release`, `memory-compare`) and their
 * argument parsing, as library code so every behaviour is tested offline. `scripts/run-extraction-replay-gate.ts` is only the entry point:
 * it is the one file that imports the gateway client and passes it in (AD-32, Check C scans `apps/backend/src`).
 *
 * Nothing here edits a repository file, reads a database or uses AWS. Every file it writes is outside the checkout, and its log lines
 * carry counts and post numbers only.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  appendRelease,
  comparePeakMemory,
  freshnessProblem,
  frozenSetProblems,
  planGate,
  recordingPredatesFreeze,
  runCountProblem,
  type GateArmFingerprint,
  type GateRecording,
  type MemoryComparison,
} from '@festgrid/domain/extraction-eval';
import type { Schema } from 'ajv';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import { loadGateSet, loadFrozen, loadHistory, loadRecording, postKeyHashes, hashGateSet, refuseInsideCheckout, RECORDING_FILE, MEMORY_RECORDING_FILE, FROZEN_FILE, saveHistory, writeFrozen } from './gate-files.js';
import { FINGERPRINTS_FILE, buildBaselineVariant, proveBaselineIsLastGate, readFileAtGitRef, type BaselineVariant, type ReadAtRef } from './gate-baseline-variant.js';
import { loadCandidateVariant, preflightArms, preflightContext, type ArmsPreflight } from './gate-arms.js';
import { composerHistoryEntry, scoreRecording, type ScoreResult } from './extraction-replay-gate-score.js';
import { prepareEvalEnv, readJsonFile, type CallGemini } from './extraction-eval-run.js';
import { runReplayGate, UNAVAILABLE_STREAK_LIMIT, type GateRunPost } from './extraction-replay-gate-run.js';
import type { ExtractionVariant } from '../ai-processor/extraction-variant.js';

export const GATE_COMMANDS = ['freeze', 'plan', 'run', 'score', 'release', 'memory-compare'] as const;
export type GateCommand = (typeof GATE_COMMANDS)[number];

/** The tool could not run, or refused: the message says what to do. Exit code 1. */
export class GateRefusal extends Error {}
/** A condition the owner must decide (arm A is not the last gate's prompt): exit code 5, `STOP AND ASK`. */
export class GateStop extends Error {}

export interface GateArgs {
  command: GateCommand;
  set?: string;
  out?: string;
  history?: string;
  baselineRef: string;
  candidateModule?: string;
  allowIdenticalArms: boolean;
  runs: number;
  rehearsal: boolean;
  maxRequests?: number;
  intervalMs: number;
  resume: boolean;
  perPostSlack: number;
  stageWrites?: 'on' | 'off';
  memoryLabel?: string;
  noModel: boolean;
  repeats: number;
  record: boolean;
  refreeze: boolean;
  ownerAccepted?: string;
  without?: string;
  with?: string;
  memoryWithout?: string;
  memoryWith?: string;
  maxRatio?: number;
}

const USAGE = `usage: run-extraction-replay-gate <${GATE_COMMANDS.join('|')}> --set <gate set folder> [--out <output folder>] [--history <history file>] ...
  freeze          write frozen.json (labels written first; refuses once a recording exists, when a post was used by an earlier release, or when frozen.json exists unless --refreeze)
  plan            print the request ceiling and the pre-flight checks; no key, no call
  run             --max-requests N [--runs 6] [--resume] [--rehearsal] [--candidate-module <file>] [--baseline-ref origin/master] [--memory-label <text>] [--no-model --repeats N]
  score           offline: the verdict and the reports, from the recording
  release         the fingerprint and gate reference line for Story 11.27 (PASS, or OWNER DECISION with --owner-accepted "<reason>"); --record appends to the history
  memory-compare  --without <recording> --with <recording> [--max-ratio 1.10]`;

const wholeNumber = (name: string, raw: string | undefined, fallback: number | undefined, min: number): number => {
  // `Number(' ')` is 0: a blank value must not switch pacing off.
  if (raw !== undefined && raw.trim() === '') throw new GateRefusal(`${name} must be a whole number of at least ${min} (it was blank)`);
  const value = raw === undefined ? fallback : Number(raw);
  if (value === undefined || !Number.isInteger(value) || value < min) throw new GateRefusal(`${name} must be a whole number of at least ${min}${raw === undefined ? ' (it has no default)' : ''}`);
  return value;
};

/** Parses the command line. An argument error says what to pass; nothing is guessed. */
export function parseGateArgs(argv: string[], env: NodeJS.ProcessEnv = process.env): GateArgs {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        set: { type: 'string' },
        out: { type: 'string' },
        history: { type: 'string' },
        'baseline-ref': { type: 'string' },
        'candidate-module': { type: 'string' },
        'allow-identical-arms': { type: 'boolean' },
        runs: { type: 'string' },
        rehearsal: { type: 'boolean' },
        'max-requests': { type: 'string' },
        'interval-ms': { type: 'string' },
        resume: { type: 'boolean' },
        'per-post-slack': { type: 'string' },
        'stage-writes': { type: 'string' },
        'memory-label': { type: 'string' },
        'no-model': { type: 'boolean' },
        repeats: { type: 'string' },
        record: { type: 'boolean' },
        refreeze: { type: 'boolean' },
        'owner-accepted': { type: 'string' },
        without: { type: 'string' },
        with: { type: 'string' },
        'memory-without': { type: 'string' },
        'memory-with': { type: 'string' },
        'max-ratio': { type: 'string' },
      },
    });
  } catch (err) {
    throw new GateRefusal(`${(err as Error).message}\n${USAGE}`);
  }
  const { values, positionals } = parsed;
  const command = positionals[0] as GateCommand | undefined;
  if (command === undefined || !GATE_COMMANDS.includes(command) || positionals.length > 1) throw new GateRefusal(USAGE);
  if (command !== 'memory-compare' && !values.set) throw new GateRefusal(`--set <gate set folder> is required for ${command}\n${USAGE}`);
  if (command === 'memory-compare' && (!values.without || !values.with)) throw new GateRefusal('memory-compare needs --without <recording> and --with <recording>');
  const stage = values['stage-writes'];
  if (stage !== undefined && stage !== 'on' && stage !== 'off') throw new GateRefusal('--stage-writes must be on or off');
  const intervalRaw = values['interval-ms'] ?? (env.EXTRACTION_EVAL_MIN_INTERVAL_MS || undefined);
  const maxRatio = values['max-ratio'] === undefined ? undefined : Number(values['max-ratio']);
  if (maxRatio !== undefined && !(maxRatio >= 1)) throw new GateRefusal('--max-ratio must be a number of at least 1');
  const slack = values['per-post-slack'] === undefined ? 0 : Number(values['per-post-slack']);
  if (!Number.isInteger(slack) || slack < 0) throw new GateRefusal('--per-post-slack must be a whole number, 0 or more (0 is the A4 wording)');
  const rehearsal = values.rehearsal === true;
  const runs = wholeNumber('--runs', values.runs, 6, 1);
  if (command === 'run' || command === 'plan') {
    const problem = runCountProblem(runs, rehearsal);
    if (problem) throw new GateRefusal(problem);
  }
  if (command === 'release' && values.record === true && rehearsal) throw new GateRefusal('a rehearsal never appends to the history');
  return {
    command,
    ...(values.set ? { set: resolve(values.set) } : {}),
    ...(values.out ? { out: resolve(values.out) } : {}),
    ...(values.history ? { history: resolve(values.history) } : {}),
    baselineRef: values['baseline-ref'] ?? 'origin/master',
    ...(values['candidate-module'] ? { candidateModule: resolve(values['candidate-module']) } : {}),
    allowIdenticalArms: values['allow-identical-arms'] === true,
    runs,
    rehearsal,
    ...(values['max-requests'] === undefined ? {} : { maxRequests: wholeNumber('--max-requests', values['max-requests'], undefined, 1) }),
    intervalMs: wholeNumber('--interval-ms / EXTRACTION_EVAL_MIN_INTERVAL_MS', intervalRaw, 5000, 0),
    resume: values.resume === true,
    perPostSlack: slack,
    ...(stage ? { stageWrites: stage } : {}),
    ...(values['memory-label'] ? { memoryLabel: values['memory-label'] } : {}),
    noModel: values['no-model'] === true,
    repeats: wholeNumber('--repeats', values.repeats, 3, 1),
    record: values.record === true,
    refreeze: values.refreeze === true,
    ...(values['owner-accepted'] ? { ownerAccepted: values['owner-accepted'] } : {}),
    ...(values.without ? { without: resolve(values.without) } : {}),
    ...(values.with ? { with: resolve(values.with) } : {}),
    ...(values['memory-without'] ? { memoryWithout: resolve(values['memory-without']) } : {}),
    ...(values['memory-with'] ? { memoryWith: resolve(values['memory-with']) } : {}),
    ...(maxRatio === undefined ? {} : { maxRatio }),
  };
}

export interface GateDeps {
  /** The production gateway client's generate call: passed in by the script only (AD-32). */
  callGemini?: CallGemini;
  apiKey?: string;
  log: (line: string) => void;
  now: () => Date;
  /** `git show <ref>:<path>`; tests pass a reader of the working tree. */
  readAtRef?: ReadAtRef;
  sleep?: (ms: number) => Promise<void>;
}

export interface GateCommandResult {
  exitCode: number;
}

const outDir = (args: GateArgs): string => args.out ?? join(args.set!, 'gate-output');

function guardPaths(args: GateArgs): void {
  if (args.set) refuseInsideCheckout(args.set, 'the gate set folder');
  if (args.command !== 'memory-compare') refuseInsideCheckout(outDir(args), 'the output folder');
  if (args.history) refuseInsideCheckout(args.history, 'the history file');
  for (const file of [args.without, args.with, args.memoryWithout, args.memoryWith]) if (file) refuseInsideCheckout(file, 'a recording');
}

interface Arms {
  baseline: BaselineVariant;
  armB: ExtractionVariant;
  preflight: ArmsPreflight;
  env: { geminiModel: string; stageWritesEnabled: boolean; maxExtractedEventsPerPost: number; geminiMaxOutputTokens: number };
}

/** Arm A from the fixtures at the ref, proven to be the last gate's prompt; arm B; both through the structure checks. Before any call, no key. */
async function prepareArms(args: GateArgs, deps: GateDeps): Promise<Arms> {
  prepareEvalEnv();
  const { loadBackendEnv } = await import('../../env.js');
  const env = loadBackendEnv();
  const readAtRef = deps.readAtRef ?? readFileAtGitRef;
  const baseline = buildBaselineVariant(readAtRef, args.baselineRef);
  const proof = await proveBaselineIsLastGate(baseline, readAtRef(args.baselineRef, FINGERPRINTS_FILE));
  if (!proof.ok) {
    throw new GateStop(`arm A is not the last passed gate's prompt (the fixtures at ${args.baselineRef} hash to ${proof.actual}, extraction-fingerprints.ts records ${proof.recorded}); nothing was called. Stop and ask the owner.`);
  }
  const armB = args.candidateModule ? await loadCandidateVariant(args.candidateModule) : (await import('../ai-processor/production-extraction-variant.js')).PRODUCTION_EXTRACTION_VARIANT;
  const preflight = preflightArms(baseline, armB, env, args.allowIdenticalArms);
  if (preflight.problems.length > 0) throw new GateRefusal(`the arms were refused before any call:\n${preflight.problems.join('\n')}`);
  return { baseline, armB, preflight, env };
}

/** What the two arms are now (pre-flight prompt hashes and output-token limits), kept in the recording and checked again by `score` and `release`. */
function armFingerprintOf(arms: Arms): GateArmFingerprint {
  return {
    hashA: arms.preflight.hashA,
    hashB: arms.preflight.hashB,
    maxOutputTokensA: arms.baseline.variant.maxOutputTokens ?? arms.env.geminiMaxOutputTokens,
    maxOutputTokensB: arms.armB.maxOutputTokens ?? arms.env.geminiMaxOutputTokens,
  };
}

/** The production second and tier calls must still be the ones the record names (this tool does not gate a change to them). */
async function secondCallProblems(): Promise<string[]> {
  prepareEvalEnv();
  const { observeExtractionCalls, fingerprintOf } = await import('../ai-processor/extraction-fingerprint-check.js');
  const { EXTRACTION_FINGERPRINTS } = await import('../ai-processor/extraction-fingerprints.js');
  const observed = await observeExtractionCalls();
  const rows = [
    ['second call arm S', fingerprintOf(observed.secondSSystem, observed.secondSSchema), EXTRACTION_FINGERPRINTS.secondS],
    ['second call arm X', fingerprintOf(observed.secondXSystem, observed.secondXSchema), EXTRACTION_FINGERPRINTS.secondX],
    ['tier call', fingerprintOf(observed.tierSystem, observed.tierSchema), EXTRACTION_FINGERPRINTS.tier],
  ] as const;
  return rows.flatMap(([label, actual, recorded]) => (actual === `${recorded.system}+${recorded.schema}` ? [] : [`${label}: ${actual}, recorded ${recorded.system}+${recorded.schema}`]));
}

function loadSet(args: GateArgs): { posts: GateRunPost[]; hashes: ReturnType<typeof hashGateSet> } {
  const posts = loadGateSet(args.set!);
  return { posts, hashes: hashGateSet(posts) };
}

/** `freeze`: labels first. Writes `frozen.json`; refuses once a recording exists and when a post was used by an earlier release. */
async function freeze(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  const { posts } = loadSet(args);
  if (loadRecording(join(outDir(args), RECORDING_FILE))) throw new GateRefusal('a recording already exists for this output folder: the labels cannot change after a recording exists (write a new set folder)');
  // A recording may sit under another --out, which is invisible from here: an existing freeze is replaced only on purpose.
  if (loadFrozen(args.set!) && !args.refreeze) throw new GateRefusal(`${FROZEN_FILE} already exists: freezing again is refused, because a recording made under another --out would not be seen here. Pass --refreeze only if no model output of this set has been read (otherwise write a new set folder)`);
  const problem = freshnessProblem(postKeyHashes(posts), loadHistory(args.history));
  if (problem) throw new GateRefusal(problem);
  const frozen = writeFrozen(args.set!, posts, deps.now());
  deps.log(`frozen ${frozen.postCount} post(s) at ${frozen.frozenAt}; freeze id ${frozen.freezeId.slice(0, 16)}`);
  return { exitCode: 0 };
}

/** `plan`: the ceiling and the pre-flight, no key, no call. */
async function plan(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  const { posts } = loadSet(args);
  const gate = planGate(posts.length, args.runs);
  const existing = loadRecording(join(outDir(args), RECORDING_FILE));
  deps.log(`${posts.length} post(s), ${args.runs} run(s): ${gate.mainRequests} main call(s) + at most ${gate.secondRequestsMax} second-call request(s) = a ceiling of ${gate.ceiling} request(s), before any retry`);
  deps.log(`requests already recorded: ${existing?.requests.total ?? 0}${existing ? ` (per Pacific day: ${JSON.stringify(existing.requests.perDay)})` : ''}`);
  const arms = await prepareArms(args, deps);
  deps.log(`arm A ${arms.baseline.variant.id} proven to be the last gate's prompt; prompt hashes A ${arms.preflight.hashA}, B ${arms.preflight.hashB}${arms.preflight.identical ? ' (identical: an A/A control run)' : ''}`);
  deps.log(arms.preflight.sizeLine + (arms.preflight.larger ? ' (larger than arm A: flagged, never refused; a 400 in the live run is a gate failure)' : ''));
  const problems = await secondCallProblems();
  deps.log(problems.length === 0 ? 'the production second and tier calls match the record' : `STOP AND ASK: the production second or tier call differs from the record:\n${problems.join('\n')}`);
  return { exitCode: problems.length === 0 ? 0 : 5 };
}

/** The frozen set must exist and match the files now (AC 12); fresh against the history (AC 13). */
function requireFrozen(args: GateArgs, posts: GateRunPost[], hashes: ReturnType<typeof hashGateSet>) {
  const frozen = loadFrozen(args.set!);
  if (!frozen) throw new GateRefusal('the labels are not frozen: run freeze first (labels are written before any model output is read)');
  const problems = frozenSetProblems(frozen, hashes.perPost);
  if (problems.length > 0) throw new GateRefusal(`the set changed after the freeze: ${problems.join('; ')}. Write a new set folder.`);
  const stale = freshnessProblem(postKeyHashes(posts), loadHistory(args.history), frozen.freezeId);
  if (stale) throw new GateRefusal(stale);
  return frozen;
}

/** `run`: the interleaved replay, or (`--no-model`) only the request builds with their memory peaks. */
async function run(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  const { posts, hashes } = loadSet(args);
  const frozen = requireFrozen(args, posts, hashes);
  if (!args.noModel) {
    if (!deps.apiKey) throw new GateRefusal('no Gemini key: set EXTRACTION_EVAL_GEMINI_API_KEY in your shell (a gate run is the owner\'s, nothing is run live without it)');
    if (args.maxRequests === undefined) throw new GateRefusal('--max-requests is required for a live run (it has no default); `plan` prints the ceiling to size it from');
  }
  if (!deps.callGemini && !args.noModel) throw new GateRefusal('internal: no gateway call was passed in');
  if (args.noModel && !args.memoryLabel) throw new GateRefusal('--no-model records memory peaks only: pass --memory-label <text>');
  const arms = await prepareArms(args, deps);
  const problems = await secondCallProblems();
  // A memory-only recording has no cells: it never shares the gate recording's file, so it can neither block a live run nor be scored.
  const recordPath = join(outDir(args), args.noModel ? MEMORY_RECORDING_FILE : RECORDING_FILE);
  mkdirSync(outDir(args), { recursive: true });
  const existing = loadRecording(recordPath);
  if (existing && !args.resume) throw new GateRefusal('a recording exists: --resume continues it, or pass a new --out');
  if (!existing && args.resume) throw new GateRefusal('--resume: there is no recording to continue');
  if (existing && existing.freezeId !== frozen.freezeId) throw new GateRefusal('--resume refused: the recording belongs to another frozen set');
  const gate = planGate(posts.length, args.runs);
  deps.log(`${args.rehearsal ? 'REHEARSAL, not a gate. ' : ''}ceiling ${gate.ceiling} request(s); ${existing?.requests.total ?? 0} already recorded${args.maxRequests === undefined ? '' : `; this run may send ${args.maxRequests}`}`);
  const result = await runReplayGate({
    posts,
    runs: args.runs,
    ...(deps.apiKey ? { apiKey: deps.apiKey } : {}),
    recordPath,
    intervalMs: args.intervalMs,
    maxRequests: args.maxRequests ?? 0,
    callGemini: deps.callGemini ?? (async () => ({ text: '' })),
    armA: arms.baseline.variant,
    armB: arms.armB,
    freezeId: frozen.freezeId,
    rehearsal: args.rehearsal,
    stageWrites: args.stageWrites ?? (arms.env.stageWritesEnabled ? 'on' : 'off'),
    secondCallProblems: problems,
    sizeLine: arms.preflight.sizeLine,
    armFingerprint: armFingerprintOf(arms),
    ...(existing ? { resume: existing } : {}),
    ...(args.memoryLabel ? { memoryLabel: args.memoryLabel } : {}),
    noModel: args.noModel,
    repeats: args.repeats,
    ...(deps.sleep ? { sleep: deps.sleep } : {}),
    now: () => deps.now().getTime(),
    log: deps.log,
  });
  const { recording } = result;
  deps.log(`recorded ${recording.cells.length} cell(s); ${recording.requests.total} request(s) in all; per Pacific day ${JSON.stringify(recording.requests.perDay)}`);
  if (problems.length > 0) deps.log(`STOP AND ASK: the production second or tier call differs from the record:\n${problems.join('\n')}`);
  if (result.stoppedBy !== 'complete') {
    deps.log(`stopped by the ${result.stoppedBy === 'budget' ? '--max-requests budget' : result.stoppedBy === 'unavailable' ? `${UNAVAILABLE_STREAK_LIMIT} unanswered calls in a row (429/503; wait, then --resume)` : 'spent daily quota'}; the recording is kept: --resume continues it (unavailable cells are retried, never scored as zero events)`);
    return { exitCode: 4 };
  }
  return { exitCode: 0 };
}

/** What `score` and `release` share: the checks, the scoring and the report files. */
async function scoreFromFiles(args: GateArgs, deps: GateDeps): Promise<{ result: ScoreResult; recording: GateRecording; posts: GateRunPost[]; freezeId: string | null; arms: { validators: Record<'A' | 'B', Schema>; armB: ExtractionVariant | null } }> {
  const { posts, hashes } = loadSet(args);
  const recording = loadRecording(join(outDir(args), RECORDING_FILE));
  if (!recording) throw new GateRefusal('there is no recording to score (run first)');
  const frozen = loadFrozen(args.set!);
  const stopReasons: string[] = [];
  if (!frozen) stopReasons.push('the labels are not frozen');
  else {
    const changed = frozenSetProblems(frozen, hashes.perPost);
    stopReasons.push(...changed.map((p) => `the set changed after the freeze: ${p}`));
    if (recording.freezeId !== frozen.freezeId) throw new GateRefusal('the recording was made against another frozen set (its freeze id differs)');
    const first = recording.cells.map((c) => c.at).sort()[0] ?? null;
    if (recordingPredatesFreeze(frozen.frozenAt, first)) throw new GateRefusal('the recording is older than the freeze: the labels were not written first, so it cannot be scored');
  }
  const history = loadHistory(args.history);
  const stale = freshnessProblem(postKeyHashes(posts), history, frozen?.freezeId);
  if (stale) stopReasons.push(stale);
  if (recording.promptHashA === '' || recording.cells.length === 0) throw new GateRefusal('this recording holds no replay cells (a --no-model memory recording is not a gate recording)');
  // The arms must be the ones the recording was made with: otherwise the answers are validated by another validator and `release` would
  // print the fingerprint of a prompt that was never replayed. (An A/A control is scored with the same refusal-free preflight.)
  const arms = await prepareArms({ ...args, allowIdenticalArms: true }, deps);
  const armB = arms.armB;
  if (recording.armFingerprint) {
    const now = armFingerprintOf(arms);
    if (JSON.stringify(now) !== JSON.stringify(recording.armFingerprint) || armB.id !== recording.armBId || arms.baseline.variant.id !== recording.armAId) {
      throw new GateRefusal('the arms are not the ones this recording was made with (arm ids, prompt hashes or maxOutputTokens differ): pass the same --candidate-module and --baseline-ref, and do not edit the candidate between the run and the score');
    }
  }
  const validators = { A: extractedEventSchema as Schema, B: armB.validationSchema };
  let memory: MemoryComparison | null = null;
  if (args.memoryWithout && args.memoryWith) memory = compareMemoryFiles(args.memoryWithout, args.memoryWith, args.maxRatio);
  const result = scoreRecording({
    posts,
    recording,
    validators,
    history,
    perPostSlack: args.perPostSlack,
    identicalArms: recording.promptHashA === recording.promptHashB,
    sizeLine: recording.sizeLine ?? null,
    memory,
    stopReasons,
  });
  const dir = outDir(args);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'gate-report.md'), `${result.publicReport.markdown}\n`);
  writeFileSync(join(dir, 'gate-report.json'), `${JSON.stringify(result.publicReport.json, null, 2)}\n`);
  writeFileSync(join(dir, 'gate-report-private.md'), result.privateReport);
  deps.log(result.publicReport.markdown);
  deps.log(`public report: ${join(dir, 'gate-report.md')} (counts only). The private detailed report ${join(dir, 'gate-report-private.md')} holds post ids and URLs: never commit or attach it.`);
  return { result, recording, posts, freezeId: frozen?.freezeId ?? null, arms: { validators, armB } };
}

async function score(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  const { result } = await scoreFromFiles(args, deps);
  return { exitCode: result.verdict.exitCode };
}

/** `release`: prints what Story 11.27 pastes; only for a PASS, or an OWNER DECISION the owner accepted. Edits no repository file. */
async function release(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  const { result, recording, posts, freezeId, arms } = await scoreFromFiles(args, deps);
  const { verdict } = result.verdict;
  if (recording.rehearsal || verdict === 'REHEARSAL') throw new GateRefusal('a rehearsal is not a gate: it can never produce release output');
  if (recording.promptHashA === recording.promptHashB) throw new GateRefusal('the two arms had the same prompt (an A/A noise control): it can never produce release output');
  if (args.record && !args.history) throw new GateRefusal('--record needs --history <file> (outside the checkout)');
  const accepted = verdict === 'OWNER DECISION' && args.ownerAccepted !== undefined;
  if (verdict !== 'PASS' && !accepted) {
    deps.log(`no release output: the verdict is ${verdict}${verdict === 'OWNER DECISION' ? ' (the owner accepts it with --owner-accepted "<reason>")' : ''}`);
    return { exitCode: result.verdict.exitCode };
  }
  prepareEvalEnv();
  const { fingerprintOf } = await import('../ai-processor/extraction-fingerprint-check.js');
  const { FINGERPRINT_PUBLISH_DATE, FINGERPRINT_MAX_EVENTS } = await import('./gate-baseline-variant.js');
  const { loadBackendEnv } = await import('../../env.js');
  const armB = arms.armB!;
  // The ratchet's conventions: publish date 2026-12-10, 10 events, the compact schema JSON.
  const context = { ...preflightContext(FINGERPRINT_MAX_EVENTS), publishDate: FINGERPRINT_PUBLISH_DATE };
  const [system, schema] = fingerprintOf(armB.buildSystemInstruction(context), JSON.stringify(armB.buildResponseSchema())).split('+') as [string, string];
  const maxOutputTokens = armB.maxOutputTokens ?? loadBackendEnv().geminiMaxOutputTokens;
  const date = deps.now().toISOString().slice(0, 10);
  // The second-call part is the current reference's own text (the tool does not gate those prompts; `secondCallProblems` stops a drift).
  const { EXTRACTION_FINGERPRINT_GATE_REFERENCE } = await import('../ai-processor/extraction-fingerprints.js');
  const secondCallPart = EXTRACTION_FINGERPRINT_GATE_REFERENCE.split('; ').slice(1).join('; ');
  const reference = `main ${armB.id}: Story 11.2 replay gate ${date}, ${recording.runsPlanned} runs of ${posts.length} posts, verdict ${verdict}${accepted ? ' (owner accepted)' : ''}; ${secondCallPart}`;
  deps.log('');
  deps.log('Story 11.27 pastes these two things (this tool edits no repository file):');
  deps.log(`main: { system: '${system}', schema: '${schema}' },   // ${system}+${schema}; model ${recording.model}; maxOutputTokens ${maxOutputTokens}`);
  deps.log(`export const EXTRACTION_FINGERPRINT_GATE_REFERENCE =\n  '${reference}';`);
  deps.log('Attach gate-report.md (counts only) to the pull request.');
  if (args.record) {
    const entry = {
      releaseId: `${date}-${recording.promptHashB}`,
      freezeId: freezeId ?? '',
      date,
      postCount: posts.length,
      runs: recording.runsPlanned,
      verdict: accepted ? 'OWNER DECISION (accepted)' : verdict,
      model: recording.model,
      promptHashB: recording.promptHashB,
      postKeyHashes: postKeyHashes(posts),
      composer: composerHistoryEntry(result.composer.B),
    };
    const earlier = loadHistory(args.history);
    if (earlier.releases.some((r) => r.releaseId === entry.releaseId && r.freezeId === entry.freezeId)) {
      deps.log('this release is already in the history: nothing appended');
    } else {
      saveHistory(args.history!, appendRelease(earlier, entry));
      deps.log(`recorded this release in the history (${args.history}): counts and hashes only`);
    }
  }
  return { exitCode: 0 };
}

function compareMemoryFiles(without: string, withFile: string, maxRatio?: number): MemoryComparison {
  const read = (file: string) => {
    const recording = loadRecordingFile(file);
    if (!recording.memory) throw new GateRefusal(`${file}: no memory samples (record them with --memory-label)`);
    return recording.memory;
  };
  return comparePeakMemory(read(without), read(withFile), maxRatio);
}

function loadRecordingFile(file: string): GateRecording {
  const recording = loadRecording(file);
  if (!recording) throw new GateRefusal(`${file}: no such recording`);
  return recording;
}

/** `memory-compare`: the ratio of the two recordings' peak RSS and whether it is within the limit (the pair of Story 12.2 is run in slice L2b). */
async function memoryCompare(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  const comparison = compareMemoryFiles(args.without!, args.with!, args.maxRatio);
  deps.log(
    `peak RSS without ${(comparison.withoutPeakRssBytes / 1048576).toFixed(0)} MB, with ${(comparison.withPeakRssBytes / 1048576).toFixed(0)} MB: ratio ${comparison.ratio.toFixed(3)} against the limit ${comparison.maxRatio.toFixed(2)}: ${comparison.within ? 'within the limit' : 'OVER the limit'} (Node ${comparison.node.without} / ${comparison.node.with}, ${comparison.platform.without} / ${comparison.platform.with})`
  );
  return { exitCode: comparison.within ? 0 : 2 };
}

/** A file path in a message names a post folder (its id): the log shows `<set>/<post>` instead (counts and post numbers only). */
export function maskPostFolders(message: string, setDir: string | undefined): string {
  if (!setDir) return message;
  const escaped = setDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return message.replace(new RegExp(`${escaped}[\\\\/][^\\\\/\\s:]+`, 'g'), '<set>/<post>');
}

/** Runs one command. A refusal exits 1 with its message, a stop exits 5; everything else returns its own code. */
export async function executeGateCommand(args: GateArgs, deps: GateDeps): Promise<GateCommandResult> {
  try {
    guardPaths(args);
    const table: Record<GateCommand, (a: GateArgs, d: GateDeps) => Promise<GateCommandResult>> = { freeze, plan, run, score, release, 'memory-compare': memoryCompare };
    return await table[args.command](args, deps);
  } catch (err) {
    if (err instanceof GateStop) {
      deps.log(`STOP AND ASK: ${err.message}`);
      return { exitCode: 5 };
    }
    const message = maskPostFolders(err instanceof Error ? err.message : String(err), args.set);
    deps.log(`${err instanceof GateRefusal ? 'refused' : 'the gate could not run'}: ${message}`);
    return { exitCode: 1 };
  }
}

// Re-exported for the entry point's own JSON reads.
export { readJsonFile };
