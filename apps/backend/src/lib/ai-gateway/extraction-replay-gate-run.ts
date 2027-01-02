/*
 * Story 11.2 (AD-61): the replay loop of the release gate. Arm A (the released prompt) and arm B (the candidate) answer the same posts,
 * interleaved run-major, from one request per post (images fetched and blurred once). Built on `extraction-eval-run.ts` (the paced call,
 * the validator, the image server), not a second harness.
 *
 * AD-32: this file never names the gateway client. The script passes `callGemini` in; tests pass a stub, so no test makes a real call.
 * Logs carry post NUMBERS (#1..#n), never a post id, caption or URL.
 */
import { writeFileSync } from 'node:fs';
import {
  armOrder,
  planGate,
  remainingCells,
  type GateArm,
  type GateArmFingerprint,
  type GateCell,
  type GateLabel,
  type GateOutcome,
  type GatePlanCell,
  type GateRecording,
  type GateSecondCall,
  type LabelledPost,
  type MemoryPostPeaks,
  type MemoryRecording,
  type SecondCallCandidateRecord,
} from '@festgrid/domain/extraction-eval';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { classifyGeminiMessage } from './gemini-situation.js';
import { createPacedCaller, hashPrompt, parseLikePipeline, prepareEvalEnv, serveImages, type CallGemini, type EvalRequest, type PacedResult } from './extraction-eval-run.js';
import type { ExtractionPromptContext, ExtractionVariant } from '../ai-processor/extraction-variant.js';
import type { PostExtractionGeminiCall } from '../ai-processor/post-extraction-call.js';
import { armARequest, workingTreeSecondCall, type SecondCallPrompts } from './gate-second-call-baseline.js';

export interface GateRunPost {
  post: LabelledPost;
  folder: string;
  gate: GateLabel;
}

export interface GateRunOptions {
  posts: GateRunPost[];
  runs: number;
  /** Absent for a `--no-model` run (no key is read, no call is made). */
  apiKey?: string;
  recordPath: string;
  intervalMs: number;
  /** The most requests THIS invocation may send (retries and second calls included): it stops before the call that would pass it. */
  maxRequests: number;
  callGemini: CallGemini;
  /** Arm A: the released prompt (`buildBaselineVariant(...).variant`). */
  armA: ExtractionVariant;
  armB: ExtractionVariant;
  freezeId: string;
  rehearsal: boolean;
  stageWrites: 'on' | 'off';
  /** The Story 11.4 fingerprint differences of the production second and tier calls (empty: unchanged). */
  secondCallProblems: string[];
  /** The Story 11.1 schema size line of arm B against arm A, stored in the recording for the report. */
  sizeLine?: string;
  /** Blur faces before the images go to the model; default the production switch (`BLUR_FACES_BEFORE_AI`, on unless false). */
  blurFaces?: boolean;
  /**
   * Story 12.2: decode the QR codes of each post's images inside the request build, as production does. Absent: follows `QR_DECODE_ENABLED`
   * (`env.qrDecodeEnabled`, off by default). It adds nothing to the requests (the arms, prompts and recording format are unchanged); it only
   * makes the build, and so the memory peaks of `--no-model --memory-label`, include the decoder. Run each arm of the paired measurement in its own process.
   */
  qrDecode?: boolean;
  /** A recording to continue (`--resume`). */
  resume?: GateRecording;
  /** What the two arms are now; stored in a new recording and compared on `--resume`. */
  armFingerprint?: GateArmFingerprint;
  /**
   * Story 11.39a (`--second-call-candidate`): one shared main request per post and run; arm A and arm B each run their second call (in every
   * run) on a copy of that one answer, arm A with the system text and schema of `baseline` (the ref's). Absent: the loop is the one of Story 11.2.
   */
  secondCallCandidate?: { baseline: SecondCallPrompts; workingTree?: SecondCallPrompts; fingerprints: SecondCallCandidateRecord };
  /** `--memory-label`: sample peak RSS and heap around each request build and call. */
  memoryLabel?: string;
  /** `--no-model`: build each post's request `repeats` times and record the peaks; no key, no call. */
  noModel?: boolean;
  repeats?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (line: string) => void;
  /** Test seam: the memory readers behind the sampler. */
  memoryReader?: MemoryReader;
}

export interface GateRunResult {
  recording: GateRecording;
  /** `unavailable`: `UNAVAILABLE_STREAK_LIMIT` calls in a row got no answer (a 429/503 storm): stopped so the budget is not burnt for nothing. */
  stoppedBy: 'complete' | 'budget' | 'quota' | 'unavailable';
}

/** Consecutive unavailable main or second calls after which the session stops (review of Story 11.2). */
export const UNAVAILABLE_STREAK_LIMIT = 5;

export interface MemoryReader {
  rss: () => number;
  heap: () => number;
}

const realMemory: MemoryReader = { rss: () => process.memoryUsage().rss, heap: () => process.memoryUsage().heapUsed };

/** The Pacific day (Gemini's quota day) of an instant, `YYYY-MM-DD`. */
export function pacificDay(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Samples process RSS and the JS heap every `intervalMs` (the technique of `measure-ai-processor-runtime.cjs`); `stop()` returns the peaks. */
export function startPeakSampler(reader: MemoryReader = realMemory, intervalMs = 20): { stop: () => { rssBytes: number; heapBytes: number } } {
  let rss = reader.rss();
  let heap = reader.heap();
  const sample = (): void => {
    rss = Math.max(rss, reader.rss());
    heap = Math.max(heap, reader.heap());
  };
  const timer = setInterval(sample, intervalMs);
  return {
    stop: () => {
      clearInterval(timer);
      sample();
      return { rssBytes: rss, heapBytes: heap };
    },
  };
}

interface BuiltPost {
  /** The request arm A sends; arm B's is this one with the three fields a variant decides replaced. */
  requestA: EvalRequest;
  requestB: EvalRequest;
  imagesSent: number;
  /** The builder's own derivation of the date, cap and glossary (captured, never a second formula). */
  context: ExtractionPromptContext;
}

const key = (postId: string, arm: GateArm, run: number): string => `${postId}|${arm}|${run}`;

/** Why a recording cannot be continued with these inputs (the freeze id, the model or a prompt hash differs), or null. */
export function resumeProblem(
  previous: GateRecording,
  current: { freezeId: string; model: string; promptHashA: string; promptHashB: string; runsPlanned?: number; rehearsal?: boolean; stageWrites?: 'on' | 'off'; armAId?: string; armBId?: string; armFingerprint?: GateArmFingerprint; secondCallCandidate?: SecondCallCandidateRecord | null }
): string | null {
  const fields = ['freezeId', 'model', 'promptHashA', 'promptHashB', 'runsPlanned', 'rehearsal', 'stageWrites', 'armAId', 'armBId'] as const;
  const differs: string[] = fields.filter((field) => current[field] !== undefined && previous[field] !== current[field]);
  const was = previous.armFingerprint;
  const now = current.armFingerprint;
  if (was && now && JSON.stringify(was) !== JSON.stringify(now)) differs.push('arm fingerprint (prompt hash or maxOutputTokens)');
  // Story 11.39a: `undefined` = not asked; `null` = no second-call candidate declared now.
  if (current.secondCallCandidate !== undefined && JSON.stringify(previous.secondCallCandidate ?? null) !== JSON.stringify(current.secondCallCandidate)) {
    differs.push(previous.secondCallCandidate && current.secondCallCandidate ? 'second-call fingerprints' : '--second-call-candidate (the recording and this run are not of the same mode)');
  }
  return differs.length === 0 ? null : `--resume refused: ${differs.join(', ')} differ from the recording (a recording belongs to one frozen set, one model, one pair of prompts, one number of runs and one stage-writes setting)`;
}

/** Runs (or resumes) the replay. Rewrites `recordPath` after every call; on a hard error the partial recording is kept and the error rethrown. */
export async function runReplayGate(options: GateRunOptions): Promise<GateRunResult> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const log = options.log ?? console.log;
  prepareEvalEnv();
  const { buildGeminiExtractionRequest } = await import('../ai-processor/build-gemini-request.js');
  const { buildExtractionRequestParts } = await import('../ai-processor/extraction-variant.js');
  const { loadBackendEnv } = await import('../../env.js');
  const env = loadBackendEnv();
  const model = env.geminiModel;
  const blurFaces = options.blurFaces ?? env.blurFacesBeforeAi;
  const qrDecode = options.qrDecode ?? env.qrDecodeEnabled;
  const startedAt = new Date(now()).toISOString();

  const recording: GateRecording = options.resume ?? {
    version: 1,
    freezeId: options.freezeId,
    model,
    armAId: options.armA.id,
    armBId: options.armB.id,
    promptHashA: '',
    promptHashB: '',
    runsPlanned: options.runs,
    rehearsal: options.rehearsal,
    stageWrites: options.stageWrites,
    startedAt,
    recordedAt: startedAt,
    requests: { total: 0, perDay: {} },
    secondCallProblems: options.secondCallProblems,
    ...(options.sizeLine ? { sizeLine: options.sizeLine } : {}),
    ...(options.armFingerprint ? { armFingerprint: options.armFingerprint } : {}),
    ...(options.secondCallCandidate ? { secondCallCandidate: options.secondCallCandidate.fingerprints } : {}),
    cells: [],
  };
  if (options.resume) {
    // The settings that are not per post: refused before any build or call (extra cells would be billed and never scored).
    const problem = resumeProblem(options.resume, {
      freezeId: options.freezeId,
      model,
      promptHashA: options.resume.promptHashA,
      promptHashB: options.resume.promptHashB,
      runsPlanned: options.runs,
      rehearsal: options.rehearsal,
      stageWrites: options.stageWrites,
      armAId: options.armA.id,
      armBId: options.armB.id,
      ...(options.armFingerprint ? { armFingerprint: options.armFingerprint } : {}),
      secondCallCandidate: options.secondCallCandidate?.fingerprints ?? null,
    });
    if (problem) throw new Error(problem);
  }
  const peaks = new Map<string, MemoryPostPeaks>((recording.memory?.posts ?? []).map((p) => [p.postId, p]));
  const save = (): void => {
    recording.recordedAt = new Date(now()).toISOString();
    if (options.memoryLabel !== undefined) {
      recording.memory = {
        label: options.memoryLabel,
        node: process.version,
        platform: process.platform,
        mode: options.noModel ? 'no-model' : 'live',
        repeats: options.noModel ? (options.repeats ?? 1) : 1,
        posts: options.posts.flatMap((p) => peaks.get(p.post.postId) ?? []),
      } satisfies MemoryRecording;
    }
    writeFileSync(options.recordPath, `${JSON.stringify(recording, null, 2)}\n`);
  };
  const notePeak = (postId: string, phase: 'build' | 'call', sample: { rssBytes: number; heapBytes: number }): void => {
    const current = peaks.get(postId) ?? { postId, buildRssBytes: 0, buildHeapBytes: 0, callRssBytes: 0, callHeapBytes: 0 };
    if (phase === 'build') {
      current.buildRssBytes = Math.max(current.buildRssBytes, sample.rssBytes);
      current.buildHeapBytes = Math.max(current.buildHeapBytes, sample.heapBytes);
    } else {
      current.callRssBytes = Math.max(current.callRssBytes, sample.rssBytes);
      current.callHeapBytes = Math.max(current.callHeapBytes, sample.heapBytes);
    }
    peaks.set(postId, current);
  };
  const sampling = options.memoryLabel !== undefined;

  // One build per post: the production builder with exactly the options `recordLive` uses (every labelled slide, face blur on unless the
  // switch is off, fail closed). The two arms share it; only the three fields a variant decides differ.
  const buildPost = async ({ post, folder }: GateRunPost): Promise<BuiltPost> => {
    const sampler = sampling ? startPeakSampler(options.memoryReader) : undefined;
    const { server, base } = await serveImages(folder);
    try {
      const [cover, ...slides] = post.images.map((i) => `${base}/${encodeURIComponent(i)}`);
      let captured: ExtractionPromptContext | undefined;
      // The builder derives the publish date, the cap and the glossary itself; a spy around arm A takes them from there.
      const spy: ExtractionVariant = {
        ...options.armA,
        buildSystemInstruction: (context) => {
          captured = context;
          return options.armA.buildSystemInstruction(context);
        },
      };
      const built = await buildGeminiExtractionRequest(
        {
          postId: post.postId,
          accountId: 'eval',
          content: post.caption,
          ...(cover ? { imageUrl: cover } : {}),
          ...(slides.length > 0 ? { additionalImageUrls: slides } : {}),
          postUrl: `https://example.invalid/${post.postId}`,
          publishedAt: post.publishedAt,
          ...(post.ownerUsername ? { ownerUsername: post.ownerUsername } : {}),
        },
        {
          maxCarouselImages: slides.length,
          ...(blurFaces ? { blurFacesBeforeAi: { isOwnerOptedIn: false, getRemainingTimeInMillis: () => Number.POSITIVE_INFINITY } } : {}),
          ...(qrDecode ? { qrDecode: { getRemainingTimeInMillis: () => Number.POSITIVE_INFINITY } } : {}),
          variant: spy,
        }
      );
      if (captured === undefined) throw new Error('the request builder did not render the prompt (no context captured)');
      const partsB = buildExtractionRequestParts(options.armB, captured, env);
      return {
        requestA: built.request,
        requestB: { ...built.request, systemInstruction: partsB.systemInstruction, responseSchema: partsB.responseSchema, maxOutputTokens: partsB.maxOutputTokens },
        imagesSent: built.imagesSent,
        context: captured,
      };
    } finally {
      server.close();
      if (sampler) notePeak(post.postId, 'build', sampler.stop());
    }
  };

  if (options.noModel) {
    const repeats = options.repeats ?? 1;
    for (const [index, entry] of options.posts.entries()) {
      for (let repeat = 0; repeat < repeats; repeat += 1) await buildPost(entry);
      log(`#${index + 1}: request built ${repeats} time(s), no model call`);
    }
    save();
    return { recording, stoppedBy: 'complete' };
  }
  if (!options.apiKey) throw new Error('a live gate run needs the Gemini key (EXTRACTION_EVAL_GEMINI_API_KEY)');
  const apiKey = options.apiKey;

  const { runPostExtractionCall } = await import('../ai-processor/post-extraction-call.js');
  let sessionRequests = 0;
  let stoppedBy: GateRunResult['stoppedBy'] = 'complete';
  let currentPost = '';
  const pace = createPacedCaller({
    intervalMs: options.intervalMs,
    callGemini: options.callGemini,
    sleep,
    now,
    log,
    canRequest: () => sessionRequests < options.maxRequests,
    onRequest: () => {
      sessionRequests += 1;
      recording.requests.total += 1;
      const day = pacificDay(new Date(now()));
      recording.requests.perDay[day] = (recording.requests.perDay[day] ?? 0) + 1;
    },
  });

  const candidate = options.secondCallCandidate;
  const plan = planGate(options.posts.length, options.runs, candidate !== undefined);
  const isDone = (cell: GatePlanCell): boolean =>
    recording.cells.some((c) => key(c.postId, c.arm, c.runIndex) === key(options.posts[cell.postIndex]!.post.postId, cell.arm, cell.run) && c.outcome !== 'unavailable');
  const todo = remainingCells(plan, isDone);
  // A second call a previous session could not finish (spent quota, budget) is repeated on resume, from the stored main answer.
  // A cell with no second call at all (the process died between the two writes) is repeated too.
  const pendingSecond = recording.cells.filter((c) => c.runIndex === 0 && c.outcome === 'answered' && (c.secondCall === undefined || c.secondCall.incomplete));
  if (candidate === undefined) {
    log(`plan: ${todo.length} of ${plan.cells.length} main call(s) to do, ${pendingSecond.length} second call(s) to repeat; ceiling ${plan.ceiling}; ${recording.requests.total} request(s) already recorded; this run may send ${options.maxRequests}`);
  }

  const built = new Map<number, BuiltPost>();
  // Per post AND run: a 400 on arm B is only a candidate rejection when arm A answered the same request in the same run.
  const answeredA = new Set(recording.cells.filter((c) => c.arm === 'A' && c.outcome !== 'unavailable' && c.outcome !== 'rejected').map((c) => `${c.postId}|${c.runIndex}`));
  let unavailableStreak = 0;
  const validatorOf = (arm: GateArm): ExtractionVariant['validationSchema'] => (arm === 'A' ? options.armA : options.armB).validationSchema;
  const number = (postIndex: number): string => `#${postIndex + 1}`;

  const upsert = (cell: GateCell): void => {
    const at = recording.cells.findIndex((c) => key(c.postId, c.arm, c.runIndex) === key(cell.postId, cell.arm, cell.runIndex));
    if (at >= 0) recording.cells.splice(at, 1);
    recording.cells.push(cell);
    save();
  };
  const stamp = (post: LabelledPost, arm: GateArm, runIndex: number): Pick<GateCell, 'postId' | 'arm' | 'runIndex' | 'requestIndex' | 'pacificDay' | 'at'> => ({
    postId: post.postId,
    arm,
    runIndex,
    requestIndex: recording.requests.total,
    pacificDay: pacificDay(new Date(now())),
    at: new Date(now()).toISOString(),
  });

  /** The production post-extraction call on a deep copy of this arm's own first-look events (never an A/B arm: the frozen prompts run as they are). */
  const runSecondCall = async (cell: GateCell, post: LabelledPost, postIndex: number): Promise<void> => {
    const parsed = parseLikePipeline(cell.text ?? '', validatorOf(cell.arm));
    const events = structuredClone(parsed?.events ?? []) as unknown as GeminiEventPayload[];
    if (events.length === 0) return;
    let incomplete = false;
    const adapter: PostExtractionGeminiCall = async (request) => {
      // Without --second-call-candidate this is exactly the call as on origin/master: a thrown failure (a 400 included) is swallowed by the
      // production call as a failed part and the run goes on (AC 2). Only the option's own loop turns a non-400 failure into a hard error.
      const sampler = sampling ? startPeakSampler(options.memoryReader) : undefined;
      let result: PacedResult;
      try {
        result = await pace(apiKey, request as unknown as EvalRequest, `${number(postIndex)} second call`);
      } finally {
        if (sampler) notePeak(post.postId, 'call', sampler.stop());
      }
      if (result.kind === 'answered') return { text: result.text };
      incomplete = true;
      if (result.kind === 'unavailable' && result.dailyQuota) stoppedBy = 'quota';
      if (result.kind === 'budget') stoppedBy = 'budget';
      throw new Error(result.kind === 'budget' ? 'request budget reached' : 'unavailable');
    };
    const quiet = { info: console.info, warn: console.warn };
    console.info = console.warn = () => undefined;
    let outcome;
    try {
      // A long timeout: the injected call paces and retries inside it (the production 20 s would cut a retry in two and double-count).
      outcome = await runPostExtractionCall(events, { callGemini: adapter, subscriberUserIds: [], sourceText: post.caption, timeoutMs: 10 * 60_000 });
    } finally {
      Object.assign(console, quiet);
    }
    const secondCall: GateSecondCall = { arm: outcome.arm, requests: outcome.requests, locations: outcome.locations, naming: outcome.naming, tiers: outcome.tiers, incomplete, events };
    upsert({ ...cell, secondCall });
    log(`${number(postIndex)} arm ${cell.arm} second call: ${outcome.requests} request(s), tiers ${outcome.tiers}${incomplete ? ' (incomplete: repeated on --resume)' : ''}`);
  };

  const hashesOf = (b: BuiltPost): { promptHashA: string; promptHashB: string } => ({
    promptHashA: hashPrompt(String(b.requestA.systemInstruction ?? ''), b.requestA.responseSchema),
    promptHashB: hashPrompt(String(b.requestB.systemInstruction ?? ''), b.requestB.responseSchema),
  });

  /**
   * Story 11.39a (`--second-call-candidate`): the loop with ONE shared main request per post and run (both cells written together, same text)
   * and the second call of both arms in every run, arm A with the ref's system text and schema (`armARequest`), each on its own deep copy of
   * the one main answer. Hard errors keep the partial recording (the caller's catch saves and rethrows).
   */
  const runCandidate = async (second: NonNullable<GateRunOptions['secondCallCandidate']>): Promise<void> => {
    const tree = second.workingTree ?? workingTreeSecondCall();
    const cellOf = (postId: string, arm: GateArm, run: number): GateCell | undefined => recording.cells.find((c) => key(c.postId, c.arm, c.runIndex) === key(postId, arm, run));
    const needsSecond = (cell: GateCell | undefined): boolean => cell !== undefined && cell.outcome === 'answered' && (cell.secondCall === undefined || cell.secondCall.incomplete);
    const mainPending = (postId: string, run: number): boolean => (['A', 'B'] as const).some((arm) => {
      const cell = cellOf(postId, arm, run);
      return cell === undefined || cell.outcome === 'unavailable';
    });
    const upsertMany = (cells: GateCell[]): void => {
      for (const cell of cells) {
        const at = recording.cells.findIndex((c) => key(c.postId, c.arm, c.runIndex) === key(cell.postId, cell.arm, cell.runIndex));
        if (at >= 0) recording.cells.splice(at, 1);
        recording.cells.push(cell);
      }
      save();
    };
    const steps = plan.cells.filter((c) => c.position === 0);
    const mainTodo = steps.filter((s) => mainPending(options.posts[s.postIndex]!.post.postId, s.run)).length;
    const secondTodo = steps.reduce((n, s) => n + (['A', 'B'] as const).filter((arm) => needsSecond(cellOf(options.posts[s.postIndex]!.post.postId, arm, s.run))).length, 0);
    log(`plan: ${mainTodo} of ${steps.length} shared main call(s) to do, ${secondTodo} second call(s) to repeat from a stored answer; ceiling ${plan.ceiling}; ${recording.requests.total} request(s) already recorded; this run may send ${options.maxRequests}`);

    /** One arm's second call, on a deep copy of the shared main answer. A thrown 400 is counted and shown to `runPostExtractionCall` as a failed request. */
    let secondUnavailableStreak = 0;
    const runArmSecond = async (cell: GateCell, post: LabelledPost, postIndex: number): Promise<GateSecondCall> => {
      const parsed = parseLikePipeline(cell.text ?? '', validatorOf(cell.arm));
      const events = structuredClone(parsed?.events ?? []) as unknown as GeminiEventPayload[];
      if (events.length === 0) return { arm: null, requests: 0, locations: 'none', naming: 'none', tiers: 'none', incomplete: false, events: [], capHits: 0, rejections: 0 };
      let incomplete = false;
      let capHits = 0;
      let rejections = 0;
      let fatal: unknown;
      const label = `${number(postIndex)} run ${cell.runIndex + 1} arm ${cell.arm} second call`;
      const adapter: PostExtractionGeminiCall = async (request) => {
        // A hard error already seen: no further request is spent (the production call goes on to its next part after a failed one).
        if (fatal !== undefined) throw fatal;
        let sent = request;
        if (cell.arm === 'A') {
          try {
            sent = armARequest(request, second.baseline, tree);
          } catch (error) {
            // Never swallowed as a "failed part": the run stops, the recording is kept.
            fatal = error;
            throw error;
          }
        }
        const sampler = sampling ? startPeakSampler(options.memoryReader) : undefined;
        let result: PacedResult;
        try {
          result = await pace(apiKey, sent as unknown as EvalRequest, label);
        } catch (failure) {
          if (classifyGeminiMessage(String((failure as Error)?.message)).situation === 'bad_request') {
            rejections += 1;
            throw new Error('rejected (400)');
          }
          // Any other thrown failure (a revoked key, a 404, a network reset) is a hard error like the main loop's, never a finished second call.
          fatal = failure;
          throw failure;
        } finally {
          if (sampler) notePeak(post.postId, 'call', sampler.stop());
        }
        if (result.kind === 'answered') {
          secondUnavailableStreak = 0;
          if (result.finishReason === 'MAX_TOKENS') capHits += 1;
          return { text: result.text };
        }
        incomplete = true;
        if (result.kind === 'unavailable') {
          // Its own streak: the shared main call answers every step, so it would reset the main streak while every second call fails.
          secondUnavailableStreak += 1;
          if (result.dailyQuota) stoppedBy = 'quota';
          else if (stoppedBy === 'complete' && secondUnavailableStreak >= UNAVAILABLE_STREAK_LIMIT) stoppedBy = 'unavailable';
        }
        if (result.kind === 'budget') stoppedBy = 'budget';
        throw new Error(result.kind === 'budget' ? 'request budget reached' : 'unavailable');
      };
      const quiet = { info: console.info, warn: console.warn };
      console.info = console.warn = () => undefined;
      let outcome;
      try {
        outcome = await runPostExtractionCall(events, { callGemini: adapter, subscriberUserIds: [], sourceText: post.caption, timeoutMs: 10 * 60_000 });
      } finally {
        Object.assign(console, quiet);
      }
      if (fatal !== undefined) throw fatal;
      return { arm: outcome.arm, requests: outcome.requests, locations: outcome.locations, naming: outcome.naming, tiers: outcome.tiers, incomplete, events, capHits, rejections };
    };

    for (const step of steps) {
      if (stoppedBy !== 'complete') break;
      const entry = options.posts[step.postIndex]!;
      const { post } = entry;
      currentPost = post.postId;
      let builtPost = built.get(step.postIndex);
      if (!builtPost) {
        builtPost = await buildPost(entry);
        built.set(step.postIndex, builtPost);
        const hashes = hashesOf(builtPost);
        // The option gates the second call only: the two main requests must be one request.
        if (hashes.promptHashA !== hashes.promptHashB) throw new Error('--second-call-candidate: the main prompt of arm B differs from arm A (this option gates the second call only)');
        if (recording.promptHashA === '') {
          recording.promptHashA = hashes.promptHashA;
          recording.promptHashB = hashes.promptHashB;
        } else {
          const problem = resumeProblem(recording, { freezeId: options.freezeId, model, ...hashes });
          if (problem) throw new Error(problem);
        }
        if (builtPost.imagesSent !== post.images.length) {
          log(`${number(step.postIndex)}: only ${builtPost.imagesSent} of ${post.images.length} image(s) could be sent to the model (unreadable, unsupported or not blurrable file?); no calls for this post, its cells are incomplete`);
        }
      }
      const pending = mainPending(post.postId, step.run);
      const imagesMissing = builtPost.imagesSent !== post.images.length;
      if (imagesMissing && pending) {
        upsertMany((['A', 'B'] as const).map((arm) => ({ ...stamp(post, arm, step.run), outcome: 'unavailable' as const, reason: 'images-not-sent' })));
        continue;
      }
      // A stored main answer needs no images: its second call (caption only) is still repeated below.
      if (pending) {
        // One request for both arms (their main requests are identical, checked above); a 400 or any thrown failure is a hard error.
        const source = builtPost.requestA;
        const request: EvalRequest = { ...source, responseSchema: structuredClone(source.responseSchema) };
        const label = `${number(step.postIndex)} run ${step.run + 1} shared main`;
        const sampler = sampling ? startPeakSampler(options.memoryReader) : undefined;
        let res: PacedResult;
        try {
          res = await pace(apiKey, request, label);
        } finally {
          if (sampler) notePeak(post.postId, 'call', sampler.stop());
        }
        if (res.kind === 'budget') {
          stoppedBy = 'budget';
          break;
        }
        const base = stamp(post, 'A', step.run);
        let outcome: GateOutcome;
        let cells: GateCell[];
        if (res.kind === 'unavailable') {
          outcome = 'unavailable';
          const reason = res.dailyQuota ? 'quota' : 'rate-limit';
          cells = (['A', 'B'] as const).map((arm) => ({ ...base, arm, outcome, reason }));
          if (res.dailyQuota) stoppedBy = 'quota';
          unavailableStreak += 1;
          if (stoppedBy === 'complete' && unavailableStreak >= UNAVAILABLE_STREAK_LIMIT) stoppedBy = 'unavailable';
        } else {
          unavailableStreak = 0;
          // Each arm's own validator classifies the one text (the second call and the scorer parse each arm's copy with its own).
          cells = (['A', 'B'] as const).map((arm) => ({
            ...base,
            arm,
            outcome: res.finishReason === 'MAX_TOKENS' ? ('capped' as const) : parseLikePipeline(res.text, validatorOf(arm)) === undefined ? ('invalid' as const) : ('answered' as const),
            text: res.text,
            ...(res.finishReason ? { finishReason: res.finishReason } : {}),
          }));
          outcome = cells[0]!.outcome;
        }
        upsertMany(cells);
        log(`${label}: ${outcome === 'unavailable' ? `unavailable (${cells[0]!.reason})` : cells.map((c) => `${c.arm} ${c.outcome}`).join(', ')}`);
      }

      // The second call of each arm, in the step's alternating order, from the stored main answer (so a resume sends no new main request).
      const toDo = armOrder(step.run, step.postIndex).filter((arm) => needsSecond(cellOf(post.postId, arm, step.run)));
      const done = new Map<GateArm, GateSecondCall>();
      // What arm A's second call finished with, whether now or in an earlier session. Judged even when nothing is left to do (`toDo` empty):
      // a 400 on arm A is stored as a complete cell, so a `--resume` must meet the same hard error, never go on to a verdict.
      const finalOf = (arm: GateArm): GateSecondCall | undefined => done.get(arm) ?? cellOf(post.postId, arm, step.run)?.secondCall;
      // Arm B's second call with a 400, held until arm A's second call of the step has finished (see below).
      let heldB: GateSecondCall | undefined;
      for (const arm of toDo) {
        if (stoppedBy !== 'complete') break;
        let result = await runArmSecond(cellOf(post.postId, arm, step.run)!, post, step.postIndex);
        // A 400 on arm B counts as a rejection only once arm A's second call of the step finished without one: until then it is stored
        // incomplete (a stop before that repeats it on resume) and settled right after arm A is stored.
        if (arm === 'B' && (result.rejections ?? 0) > 0) {
          const a = finalOf('A');
          // Only when arm A still has a second call to run in this step; an arm A with none (its cell is not `answered`) settles it at once.
          if ((a === undefined || a.incomplete) && (a?.rejections ?? 0) === 0 && needsSecond(cellOf(post.postId, 'A', step.run))) {
            heldB = result;
            result = { ...result, incomplete: true };
          }
        }
        done.set(arm, result);
        // Stored at once: a stop (a hard error, a kill) before the next arm never loses this arm's finished second call, which would be paid for again on resume.
        upsertMany([{ ...cellOf(post.postId, arm, step.run)!, secondCall: result }]);
        log(`${number(step.postIndex)} run ${step.run + 1} arm ${arm} second call: ${result.requests} request(s), tiers ${result.tiers}${result.incomplete ? ' (incomplete: repeated on --resume)' : ''}`);
        if (arm === 'A' && heldB !== undefined && !result.incomplete && (result.rejections ?? 0) === 0) {
          done.set('B', heldB);
          upsertMany([{ ...cellOf(post.postId, 'B', step.run)!, secondCall: heldB }]);
          heldB = undefined;
        }
      }
      const armA = finalOf('A');
      if (armA && (armA.rejections ?? 0) > 0) throw new Error(`a second-call request of arm A was rejected (400) at ${number(step.postIndex)} run ${step.run + 1}: nothing to compare`);
    }
  };

  try {
    if (candidate !== undefined) {
      await runCandidate(candidate);
      save();
      return { recording, stoppedBy };
    }
    let deferred: { error: unknown; plan: GatePlanCell } | undefined;
    for (const step of todo) {
      if (stoppedBy !== 'complete') break;
      const entry = options.posts[step.postIndex]!;
      const { post } = entry;
      currentPost = post.postId;
      let builtPost = built.get(step.postIndex);
      if (!builtPost) {
        builtPost = await buildPost(entry);
        built.set(step.postIndex, builtPost);
        const hashes = hashesOf(builtPost);
        if (recording.promptHashA === '') {
          recording.promptHashA = hashes.promptHashA;
          recording.promptHashB = hashes.promptHashB;
        } else {
          const problem = resumeProblem(recording, { freezeId: options.freezeId, model, ...hashes });
          if (problem) throw new Error(problem);
        }
        if (builtPost.imagesSent !== post.images.length) {
          log(`${number(step.postIndex)}: only ${builtPost.imagesSent} of ${post.images.length} image(s) could be sent to the model (unreadable, unsupported or not blurrable file?); no calls for this post, its cells are incomplete`);
        }
      }
      if (builtPost.imagesSent !== post.images.length) {
        upsert({ ...stamp(post, step.arm, step.run), outcome: 'unavailable', reason: 'images-not-sent' });
        continue;
      }
      // A fresh deep copy of the response schema for every request: a candidate cannot change a shared schema object in place.
      const source = step.arm === 'A' ? builtPost.requestA : builtPost.requestB;
      const request: EvalRequest = { ...source, responseSchema: structuredClone(source.responseSchema) };
      const label = `${number(step.postIndex)} run ${step.run + 1} arm ${step.arm}`;
      const sampler = sampling ? startPeakSampler(options.memoryReader) : undefined;
      let result: PacedResult | undefined;
      let failure: unknown;
      try {
        result = await pace(apiKey, request, label);
      } catch (err) {
        failure = err;
      } finally {
        if (sampler) notePeak(post.postId, 'call', sampler.stop());
      }

      if (failure !== undefined) {
        const situation = classifyGeminiMessage(String((failure as Error)?.message)).situation;
        // A 400 on arm B after arm A answered the same post is a gate failure (the candidate was rejected), not an abort.
        if (step.arm === 'B' && situation === 'bad_request') {
          if (answeredA.has(`${post.postId}|${step.run}`)) {
            upsert({ ...stamp(post, 'B', step.run), outcome: 'rejected', reason: 'http-400' });
            log(`${label}: rejected (400) after arm A answered this post`);
            continue;
          }
          // Arm A has not answered this post yet: let it go next in this step, then decide.
          if (step.position === 0) {
            deferred = { error: failure, plan: step };
            continue;
          }
        }
        throw failure;
      }

      const res = result!;
      if (res.kind === 'budget') {
        stoppedBy = 'budget';
        break;
      }
      let outcome: GateOutcome;
      let cell: GateCell;
      if (res.kind === 'unavailable') {
        outcome = 'unavailable';
        cell = { ...stamp(post, step.arm, step.run), outcome, reason: res.dailyQuota ? 'quota' : 'rate-limit' };
        if (res.dailyQuota) stoppedBy = 'quota';
        unavailableStreak += 1;
        if (stoppedBy === 'complete' && unavailableStreak >= UNAVAILABLE_STREAK_LIMIT) stoppedBy = 'unavailable';
      } else {
        unavailableStreak = 0;
        outcome = res.finishReason === 'MAX_TOKENS' ? 'capped' : parseLikePipeline(res.text, validatorOf(step.arm)) === undefined ? 'invalid' : 'answered';
        cell = { ...stamp(post, step.arm, step.run), outcome, text: res.text, ...(res.finishReason ? { finishReason: res.finishReason } : {}) };
        if (step.arm === 'A') answeredA.add(`${post.postId}|${step.run}`);
      }
      upsert(cell);
      log(`${label}: ${outcome === 'unavailable' ? `unavailable (${cell.reason})` : outcome}`);

      if (deferred && step.arm === 'A' && deferred.plan.postIndex === step.postIndex && deferred.plan.run === step.run) {
        if (answeredA.has(`${post.postId}|${step.run}`)) {
          upsert({ ...stamp(post, 'B', step.run), outcome: 'rejected', reason: 'http-400' });
          log(`${number(step.postIndex)} run ${step.run + 1} arm B: rejected (400) after arm A answered this post`);
          deferred = undefined;
        } else {
          throw deferred.error;
        }
      }
      if (outcome === 'answered' && step.run === 0) await runSecondCall(cell, post, step.postIndex);
    }
    if (deferred && stoppedBy === 'complete') throw deferred.error;

    // Second calls a previous session could not finish: from the stored answers, no new main call.
    for (const cell of pendingSecond) {
      if (stoppedBy !== 'complete') break;
      const postIndex = options.posts.findIndex((p) => p.post.postId === cell.postId);
      const stored = recording.cells.find((c) => key(c.postId, c.arm, c.runIndex) === key(cell.postId, cell.arm, cell.runIndex))!;
      await runSecondCall(stored, options.posts[postIndex]!.post, postIndex);
    }
  } catch (err) {
    // Hard error (bad key, a 400 on arm A, an unreadable image): keep everything answered so far, name the file, then fail so it is not read as a pass.
    save();
    console.error(`Aborted after ${recording.cells.length} recorded cell(s) (post ${currentPost === '' ? 'none' : `#${options.posts.findIndex((p) => p.post.postId === currentPost) + 1}`}); the partial recording is kept in ${options.recordPath} (continue with --resume).`);
    throw err;
  }
  save();
  return { recording, stoppedBy };
}
