/*
 * The testable parts of the per-field extraction accuracy eval runner (IDEA-261111-5cc, slice A):
 * `scripts/run-extraction-accuracy-eval.ts` is only argument parsing and the report around these.
 * Spec: _bmad-output/implementation-artifacts/spec-extraction-accuracy-eval.md. Docs: docs/infrastructure/extraction-accuracy-eval.md.
 *
 * Nothing here is part of the production pipeline and nothing in the pipeline imports it. The live path uses the production
 * request builder, and the production gateway client is PASSED IN by the script (`callGemini`): the AD-32 ratchet allows
 * only the gateway's own files to reference that client, and this file must not widen that list. Tests pass a stub, so no
 * test makes a real call.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, extname, join } from 'node:path';
import { parseLabelledPost, type LabelledPost, type RecordedOutputs, type RecordedRun, type ScorablePayload } from '@festgrid/domain/extraction-eval';
import { stripMalformedLocationKeywords } from '@festgrid/domain/events';
import { classifyGeminiMessage } from './gemini-situation.js';
import { nextEvalRetryDelayMs } from './eval-retry-policy.js';
import { evalExitCode } from './eval-exit-policy.js';
import { compileValidator } from '../../validation/validate.js';
import { extractedEventSchema } from '../../validation/extracted-event.schema.js';
import type { buildGeminiExtractionRequest } from '../ai-processor/build-gemini-request.js';
import type { ExtractionVariant } from '../ai-processor/extraction-variant.js';
import type { Schema, ValidateFunction } from 'ajv';

/** The request the production builder makes, and the slice of the gateway client's answer the eval reads. */
export type EvalRequest = Awaited<ReturnType<typeof buildGeminiExtractionRequest>>['request'];
export type CallGemini = (apiKey: string, request: EvalRequest) => Promise<{ text: string; finishReason?: string }>;

/**
 * Modules the builder and the gateway client load read these at import (the client reaches the database module, which throws
 * without a URL); the eval never queries a database. Call before importing either.
 */
export function prepareEvalEnv(): void {
  process.env.BACKEND_PORT ??= '4001';
  process.env.DATABASE_URL ??= 'postgresql://unused:unused@127.0.0.1:5432/unused';
}

export interface LoadedPost {
  post: LabelledPost;
  folder: string;
}

/**
 * Read and parse a JSON file. A malformed file fails with its NAME only: the parser's own message can quote a snippet of the
 * file, and the label and recording files of a real set are private while the job log of this public repo is not.
 */
export function readJsonFile(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new Error(`${file}: not readable as JSON (the content is not shown; check the file for a stray character)`);
  }
}

/** Load every `<postId>/label.json` under `dir` (validated), and check that its images sit next to it. */
export function loadLabelledPosts(dir: string, only: string | undefined): LoadedPost[] {
  const folders = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const posts = folders
    .filter((f) => existsSync(join(dir, f, 'label.json')))
    .map((f) => {
      const file = join(dir, f, 'label.json');
      const post = parseLabelledPost(readJsonFile(file), file);
      if (post.postId !== f) throw new Error(`${file}: postId "${post.postId}" must equal its folder name "${f}"`);
      for (const image of post.images) {
        if (!existsSync(join(dir, f, image))) throw new Error(`${file}: image "${image}" is missing next to the label`);
      }
      return { post, folder: join(dir, f) };
    });
  const picked = only ? posts.filter((p) => p.post.postId === only) : posts;
  if (only && picked.length === 0) throw new Error(`--only ${only}: no such post in ${dir}`);
  return picked;
}

// The same post-answer step the pipeline applies (process-extraction-step.ts): parse, strip malformed keywords, validate.
// Story 11.1: `validationSchema` is the schema of the arm being scored (a variant brings its own; default: production's). Compiled
// validators are cached per schema object, so a gate run does not recompile per answer.
const validatorCache = new WeakMap<object, ValidateFunction<ScorablePayload>>();
function validatorFor(schema: Schema): ValidateFunction<ScorablePayload> {
  if (typeof schema !== 'object' || schema === null) return compileValidator<ScorablePayload>(schema);
  let validate = validatorCache.get(schema);
  if (!validate) {
    validate = compileValidator<ScorablePayload>(schema);
    validatorCache.set(schema, validate);
  }
  return validate;
}
export function parseLikePipeline(text: string, validationSchema: Schema = extractedEventSchema): ScorablePayload | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    stripMalformedLocationKeywords(parsed as Parameters<typeof stripMalformedLocationKeywords>[0]);
    return validatorFor(validationSchema)(parsed) ? (parsed as ScorablePayload) : undefined;
  } catch {
    return undefined;
  }
}

const IMAGE_TYPES: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

/** Serves one post's images from 127.0.0.1 so the production builder can fetch() them like remote image URLs. */
export function serveImages(folder: string): Promise<{ server: Server; base: string }> {
  return new Promise((ok) => {
    const server = createServer((req, res) => {
      const name = basename(decodeURIComponent(req.url ?? ''));
      const file = join(folder, name);
      if (!existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': IMAGE_TYPES[extname(name).toLowerCase()] ?? 'application/octet-stream' }).end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => ok({ server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
  });
}

/** The instruction embeds each post's own publish date; masked, the hash identifies the prompt and not the first post. */
export function hashPrompt(systemInstruction: string, responseSchema: unknown): string {
  return createHash('sha256')
    .update(systemInstruction.replace(/published on \d{4}-\d{2}-\d{2}/g, 'published on <date>'))
    .update(JSON.stringify(responseSchema ?? {}))
    .digest('hex')
    .slice(0, 12);
}

export interface PacedCallerOptions {
  /** Pause between calls (the system key returns 429 when called quickly). */
  intervalMs: number;
  callGemini: CallGemini;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  log: (line: string) => void;
  /** Story 11.2: asked before every attempt (a retry included); `false` ends the call as `budget` without sending it. Absent: always allowed. */
  canRequest?: () => boolean;
  /** Story 11.2: told once for every attempt that is really sent, so a caller can count requests per day. */
  onRequest?: () => void;
}

export type PacedResult =
  | { kind: 'answered'; text: string; finishReason?: string }
  /** 429/503 after the retry cap, or the daily quota (`dailyQuota`): the call never answered. */
  | { kind: 'unavailable'; situation: string; attempts: number; dailyQuota: boolean }
  | { kind: 'budget' };

/**
 * One paced call with growing retries on 429/503 (the system key returns 429 when called quickly; a daily quota is not retried). Shared
 * by `recordLive` and the replay gate (Story 11.2), so both pace, retry and classify the same way. A hard error (bad key, a 400, an
 * unreadable image) is rethrown for the caller to decide. `label` prefixes the log lines.
 */
export function createPacedCaller(options: PacedCallerOptions): (apiKey: string, request: EvalRequest, label: string) => Promise<PacedResult> {
  let lastCallAt = 0;
  return async (apiKey, request, label) => {
    for (let attempt = 1; ; attempt += 1) {
      if (options.canRequest && !options.canRequest()) return { kind: 'budget' };
      const wait = lastCallAt + options.intervalMs - options.now();
      if (wait > 0) await options.sleep(wait);
      lastCallAt = options.now();
      try {
        options.onRequest?.();
        const result = await options.callGemini(apiKey, request);
        return { kind: 'answered', text: result.text, ...(result.finishReason ? { finishReason: result.finishReason } : {}) };
      } catch (err) {
        const message = String((err as Error)?.message);
        const situation = classifyGeminiMessage(message).situation;
        const transient = situation === 'rate_limited' || situation === 'unavailable' || situation === 'quota_exhausted_daily';
        if (!transient) throw err;
        const delay = situation === 'quota_exhausted_daily' ? undefined : nextEvalRetryDelayMs(message, attempt);
        if (delay === undefined) {
          options.log(`${label}: unavailable (${situation}) after ${attempt} attempt(s)`);
          return { kind: 'unavailable', situation, attempts: attempt, dailyQuota: situation === 'quota_exhausted_daily' };
        }
        options.log(`${label}: ${situation}, retry ${attempt} in ${Math.round(delay / 1000)}s`);
        await options.sleep(delay);
      }
    }
  };
}

export interface RecordLiveOptions {
  /** Where the recording is rewritten after every run. */
  recordPath: string;
  /** Pause between calls (the system key returns 429 when called quickly). */
  intervalMs: number;
  /** The production gateway client's generate call, passed in by the script (see the header). */
  callGemini: CallGemini;
  /**
   * Blur faces before the images go to the model, as production does (AD-28). Default: the same switch production reads,
   * `BLUR_FACES_BEFORE_AI`, which is on unless set to false. Owner opt-in is not simulated: production looks it up in the
   * database, the eval never opens one, so every post is treated like one from an account that has NOT opted in (production's
   * default, and the stricter side). The blur is in-process (a WASM detector and sharp); it needs no database and no AWS.
   */
  blurFaces?: boolean;
  /**
   * Story 11.1 (AD-61): the prompt and response schema to run. Default: the production variant. Before any call the structure
   * check runs and a problem throws (nothing is paid for), then, when a variant was passed, the schema-size line is logged once; the size is reported, never
   * refused. Score the answers with `parseLikePipeline(text, variant.validationSchema)`.
   */
  variant?: ExtractionVariant;
  /** Test seams; the defaults are the real clock and `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  log?: (line: string) => void;
}

/**
 * Run every post `runs` times through the production request builder and gateway client, one call at a time, paced, with
 * growing retries on 429/503, and record the raw answers. The recording is rewritten after every run, so an abort on a hard
 * error (bad key, a 400) keeps everything answered so far; the error is then rethrown.
 */
export async function recordLive(posts: LoadedPost[], runs: number, apiKey: string, options: RecordLiveOptions): Promise<RecordedOutputs> {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const log = options.log ?? console.log;
  prepareEvalEnv();
  const { buildGeminiExtractionRequest } = await import('../ai-processor/build-gemini-request.js');
  const { loadBackendEnv } = await import('../../env.js');
  const env = loadBackendEnv();
  const model = env.geminiModel;
  const blurFaces = options.blurFaces ?? env.blurFacesBeforeAi;
  const { PRODUCTION_EXTRACTION_VARIANT } = await import('../ai-processor/production-extraction-variant.js');
  const variant = options.variant ?? PRODUCTION_EXTRACTION_VARIANT;
  const { checkExtractionVariant, formatExtractionVariantSizeReport, measureExtractionVariantSize } = await import('../ai-processor/extraction-variant-checks.js');
  const problems = checkExtractionVariant(variant, env);
  if (problems.length > 0) throw new Error(`extraction variant ${variant.id} refused before any call:\n${problems.join('\n')}`);
  // The size line is for a variant someone chose; a default (production) run keeps its log exactly as before.
  if (options.variant) log(formatExtractionVariantSizeReport(measureExtractionVariantSize(variant)));

  const recorded: RecordedRun[] = [];
  let promptHash = '';
  const snapshot = (): RecordedOutputs => ({ model, promptHash: promptHash || 'unknown', recordedAt: new Date().toISOString(), runs: recorded });
  // Paid calls must not be lost: the recording is rewritten after every run, so an abort keeps everything answered so far.
  // Returns what it wrote, so the final result and the file on disk are the same object (same timestamp).
  const save = (): RecordedOutputs => {
    const written = snapshot();
    writeFileSync(options.recordPath, `${JSON.stringify(written, null, 2)}\n`);
    return written;
  };
  try {
    const pace = createPacedCaller({ intervalMs: options.intervalMs, callGemini: options.callGemini, sleep, now, log });
    let stopped = false;
    for (const { post, folder } of posts) {
      const { server, base } = await serveImages(folder);
      try {
        const [cover, ...slides] = post.images.map((i) => `${base}/${encodeURIComponent(i)}`);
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
          // Like the pipeline (process-extraction-step.ts): send every labelled slide, not only the env default, and blur
          // faces when the switch is on. The blur fails closed: an image it cannot blur is not sent, which the check below
          // turns into an unavailable post, so an unblurred photo never reaches the model through the eval.
          {
            maxCarouselImages: slides.length,
            ...(blurFaces ? { blurFacesBeforeAi: { isOwnerOptedIn: false, getRemainingTimeInMillis: () => Number.POSITIVE_INFINITY } } : {}),
            variant,
          }
        );
        promptHash ||= hashPrompt(String(built.request.systemInstruction ?? ''), built.request.responseSchema);
        // The builder swallows a failed image fetch and falls back to a text-only request. Scoring that would book a harness fault as
        // a wrong extraction, so a post whose images were not all sent makes no call and counts as unavailable.
        if (built.imagesSent !== post.images.length) {
          log(`${post.postId}: only ${built.imagesSent} of ${post.images.length} image(s) could be sent to the model (unreadable, unsupported or not blurrable file?); no calls made for this post, its runs are unavailable`);
          for (let runIndex = 0; runIndex < runs; runIndex += 1) recorded.push({ postId: post.postId, runIndex, unavailable: true });
          save();
          continue;
        }
        for (let runIndex = 0; runIndex < runs; runIndex += 1) {
          if (stopped) {
            recorded.push({ postId: post.postId, runIndex, unavailable: true });
            continue;
          }
          const result = await pace(apiKey, built.request, `${post.postId} run ${runIndex}`);
          if (result.kind === 'unavailable' && result.dailyQuota) stopped = true;
          const entry: RecordedRun =
            result.kind === 'answered'
              ? { postId: post.postId, runIndex, text: result.text, ...(result.finishReason ? { finishReason: result.finishReason } : {}) }
              : { postId: post.postId, runIndex, unavailable: true };
          recorded.push(entry);
          save();
          log(`${post.postId} run ${runIndex + 1}/${runs}: ${entry.unavailable ? 'unavailable' : (entry.finishReason ?? 'answered')}`);
        }
      } finally {
        server.close();
      }
    }
  } catch (err) {
    // Hard error (bad key, a 400, an unreadable image): keep what was answered, then fail so the run is not mistaken for a pass.
    if (recorded.length > 0) {
      save();
      console.error(`Aborted after ${recorded.length} recorded run(s); partial recording saved to ${options.recordPath} (score it with --replay).`);
    }
    throw err;
  }
  return save();
}

/**
 * Same rule as the golden-prompt eval: a score is never a failure, but a live run in which no call got an answer (quota spent,
 * 429/503 on every call, unreadable images) left no signal and must not look green.
 */
export function liveExitCode(runs: RecordedRun[]): { code: 0 | 1; answered: number } {
  const answered = runs.filter((r) => r.unavailable !== true && r.text !== undefined).length;
  const code = evalExitCode({
    evaluated: answered,
    driftedFixtures: 0,
    driftedVariants: 0,
    ...(answered === 0 ? { stoppedReason: 'no run got an answer (quota, 429/503 or unreadable images)' } : {}),
  });
  return { code, answered };
}
