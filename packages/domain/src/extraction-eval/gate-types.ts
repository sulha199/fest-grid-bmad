import type { GeminiEventPayload } from '../events/types.js';

/*
 * Story 11.2 (AD-61): the shapes the replay release gate shares. Arm A is the production prompt as released (from the request-lock fixtures
 * at a git ref), arm B the candidate. Pure types and one parser: no file, hash or network access (those are in apps/backend).
 */
export type GateArm = 'A' | 'B';
export const GATE_ARMS: readonly GateArm[] = ['A', 'B'];

/**
 * What became of one main call: `answered` (parsed and valid), `unavailable` (429/503 or spent quota: never scored), `rejected` (a 400 on
 * arm B after arm A answered the same post), `capped` (a MAX_TOKENS finish) or `invalid` (the answer does not parse or validate).
 */
export type GateOutcome = 'answered' | 'unavailable' | 'rejected' | 'capped' | 'invalid';
export const GATE_OUTCOMES: readonly GateOutcome[] = ['answered', 'unavailable', 'rejected', 'capped', 'invalid'];

export type PostCallPartOutcome = 'ok' | 'partial' | 'failed' | 'none' | 'off';

/** The production post-extraction call (arm S for one event, arm X then the tier call for several) run on one arm's own first-look answer. */
export interface GateSecondCall {
  arm: 'S' | 'X' | null;
  /** Requests the second call made (the main call is not counted). */
  requests: number;
  locations: PostCallPartOutcome;
  naming: PostCallPartOutcome;
  tiers: PostCallPartOutcome;
  /** A request could not be made (spent quota, request budget): a resume repeats this second call. */
  incomplete: boolean;
  /** The events after the second call mutated its copy (`eventTiers`, `coreEventName`, `activityType`, `types`). */
  events: GeminiEventPayload[];
  /** Story 11.39a (a declared second-call candidate only): second-call requests that finished `MAX_TOKENS`. */
  capHits?: number;
  /** Story 11.39a (a declared second-call candidate only): second-call requests the model answered with a 400. */
  rejections?: number;
}

export interface GateCell {
  postId: string;
  arm: GateArm;
  runIndex: number;
  /** The running count of requests when this call was answered (retries included). */
  requestIndex: number;
  /** The Pacific day (Gemini's quota day) of the call, `YYYY-MM-DD`. */
  pacificDay: string;
  /** ISO time of the call. */
  at: string;
  outcome: GateOutcome;
  text?: string;
  finishReason?: string;
  /** Why a cell is `unavailable` (never a caption): `images-not-sent`, `quota`, `rate-limit`, `budget`. */
  reason?: string;
  /** Run 1 (`runIndex` 0) only; with a declared second-call candidate, every run. */
  secondCall?: GateSecondCall;
}

/** The peaks of one post's request build and calls (bytes). */
export interface MemoryPostPeaks {
  postId: string;
  buildRssBytes: number;
  buildHeapBytes: number;
  callRssBytes: number;
  callHeapBytes: number;
}

export interface MemoryRecording {
  label: string;
  node: string;
  platform: string;
  mode: 'live' | 'no-model';
  repeats: number;
  posts: MemoryPostPeaks[];
}

/** What the two arms were when the recording was made (review of Story 11.2): `score` and `release` refuse when they are not any more. */
export interface GateArmFingerprint {
  /** The pre-flight prompt hashes of the two arms (system text and response schema). */
  hashA: string;
  hashB: string;
  /** The output-token limits each arm sent (the prompt hash does not cover them). */
  maxOutputTokensA: number;
  maxOutputTokensB: number;
}

/** `system+schema` print of one second call (the ratchet's `fingerprintOf`). */
export interface SecondCallFingerprints {
  secondS: string;
  secondX: string;
}

/** Story 11.39a: a recording made with `--second-call-candidate`: one shared main answer per post and run, and the two arms' second-call fingerprints. */
export interface SecondCallCandidateRecord {
  sharedMain: true;
  A: SecondCallFingerprints;
  B: SecondCallFingerprints;
}

export interface GateRecording {
  version: 1;
  freezeId: string;
  model: string;
  armAId: string;
  armBId: string;
  promptHashA: string;
  promptHashB: string;
  runsPlanned: number;
  rehearsal: boolean;
  /** `on` or `off`: the stage switch the composer facts were derived with. */
  stageWrites: 'on' | 'off';
  startedAt: string;
  recordedAt: string;
  requests: { total: number; perDay: Record<string, number> };
  /** Differences of the production second and tier calls from `extraction-fingerprints.ts` (empty: unchanged). */
  secondCallProblems: string[];
  /** The Story 11.1 schema size line of arm B against arm A (`size not proven by a live call`), for the report. */
  sizeLine?: string;
  /** Absent only in a recording of an older tool or a synthetic fixture. */
  armFingerprint?: GateArmFingerprint;
  /** Present only for a declared second-call candidate (Story 11.39a). */
  secondCallCandidate?: SecondCallCandidateRecord;
  cells: GateCell[];
  memory?: MemoryRecording;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validate a recording read from JSON; names the source, never quotes it. */
export function parseGateRecording(raw: unknown, source: string): GateRecording {
  if (!isObject(raw)) throw new Error(`${source}: a gate recording must be a JSON object`);
  const problems: string[] = [];
  for (const key of ['freezeId', 'model', 'armAId', 'armBId', 'promptHashA', 'promptHashB', 'startedAt', 'recordedAt']) {
    if (typeof raw[key] !== 'string') problems.push(`${key} must be a string`);
  }
  if (raw.version !== 1) problems.push('version must be 1');
  if (typeof raw.runsPlanned !== 'number') problems.push('runsPlanned must be a number');
  if (typeof raw.rehearsal !== 'boolean') problems.push('rehearsal must be a boolean');
  if (raw.stageWrites !== 'on' && raw.stageWrites !== 'off') problems.push('stageWrites must be on or off');
  if (!isObject(raw.requests) || typeof raw.requests.total !== 'number' || !isObject(raw.requests.perDay)) problems.push('requests needs total and perDay');
  if (!Array.isArray(raw.secondCallProblems)) problems.push('secondCallProblems must be an array');
  if (raw.secondCallCandidate !== undefined) {
    const candidate = raw.secondCallCandidate;
    const printsOf = (value: unknown): boolean => isObject(value) && typeof value.secondS === 'string' && typeof value.secondX === 'string';
    if (!isObject(candidate) || candidate.sharedMain !== true || !printsOf(candidate.A) || !printsOf(candidate.B)) {
      problems.push('secondCallCandidate needs sharedMain true and the secondS and secondX fingerprints of A and B');
    }
  }
  if (!Array.isArray(raw.cells)) problems.push('cells must be an array');
  else {
    raw.cells.forEach((cell: unknown, i) => {
      if (!isObject(cell) || typeof cell.postId !== 'string' || (cell.arm !== 'A' && cell.arm !== 'B') || typeof cell.runIndex !== 'number' || !GATE_OUTCOMES.includes(cell.outcome as GateOutcome)) {
        problems.push(`cells[${i}] needs postId, arm, runIndex and a known outcome`);
      }
      else if (cell.secondCall !== undefined) {
        // Story 11.39a: `capHits` and `rejections` are optional counts; when present they must be whole numbers of zero or more.
        const second = cell.secondCall;
        const bad = (value: unknown): boolean => value !== undefined && (typeof value !== 'number' || !Number.isInteger(value) || value < 0);
        if (!isObject(second) || typeof second.incomplete !== 'boolean' || !Array.isArray(second.events)) {
          // A hand-edited or truncated `secondCall: {}` must be refused, never scored as an answered cell with no events.
          problems.push(`cells[${i}].secondCall needs incomplete (true or false) and events (a list)`);
        } else if (typeof second.requests !== 'number' || !Number.isFinite(second.requests) || second.events.some((event: unknown) => !isObject(event))) {
          problems.push(`cells[${i}].secondCall: requests must be a finite number and every event an object`);
        } else if (bad(second.capHits) || bad(second.rejections)) {
          problems.push(`cells[${i}].secondCall: capHits and rejections must be whole numbers of zero or more when present`);
        }
      }
    });
  }
  if (problems.length > 0) throw new Error(`${source}: invalid gate recording: ${problems.join('; ')}`);
  return raw as unknown as GateRecording;
}
