/*
 * Optional remote execution of the backend ports. `PORTS_MODE` picks, per call, where an answer comes from:
 *
 *  - unset, empty, `off` or anything else: the in-process implementation, nothing more. The AWS SDK is not loaded.
 *  - `compare`: the in-process answer is used. The function named by `PORTS_FN` is asked too, and only counts are logged
 *    (`flushPortComparisons`). Nothing it does can fail the caller.
 *  - `remote`: the answer of that function is used. A failure is thrown as `RemotePortError`.
 *
 * No argument, answer or prompt is ever logged or put on an error.
 */
import { isDeepStrictEqual } from 'node:util';
import { WIRE_VERSION, assertBatchAnswered, decodeWire, encodeWire, type PortName } from '@festgrid/domain/port-contract';
import { answerHasShape } from './remote-answer-shape.js';

/** One attempt of a comparison; an answer later than this is counted and dropped. */
const COMPARE_TIMEOUT_MS = 2_000;
const REMOTE_TIMEOUT_MS = 5_000;
const REMOTE_ATTEMPTS = 2;
/** A timer that fires this much late means the process was busy, not that the answer was slow. */
const STALLED_AFTER_MS = 250;
/** `remote` never runs into the last part of the invocation. */
const REMOTE_RESERVE_MS = 5_000;
const FLUSH_RESERVE_MS = 1_000;

export type RemoteFailureKind = 'config' | 'transport' | 'rejected' | 'timeout' | 'budget' | 'function' | 'codec' | 'short-batch' | 'shape';

/** It has no `cause` on purpose: callers log whole error objects, and a cause could carry the request. */
export class RemotePortError extends Error {
  constructor(
    readonly port: PortName,
    readonly method: string,
    readonly kind: RemoteFailureKind
  ) {
    super(`remote ${port}.${method} failed (${kind})`);
    this.name = 'RemotePortError';
  }
}

export interface PortInvokeResponse {
  FunctionError?: string;
  Payload?: Uint8Array;
}

export type PortInvoker = (functionName: string, payload: string, signal: AbortSignal) => Promise<PortInvokeResponse>;

/** One client per container. The SDK is imported on first use, so nothing pays for it while the mode is off. */
async function createSdkInvoker(): Promise<PortInvoker> {
  const { LambdaClient, InvokeCommand } = await import('@aws-sdk/client-lambda');
  // The retries are this file's own.
  const client = new LambdaClient({ maxAttempts: 1 });
  return (functionName, payload, signal) =>
    client.send(new InvokeCommand({ FunctionName: functionName, InvocationType: 'RequestResponse', Payload: Buffer.from(payload) }), {
      abortSignal: signal,
    });
}

let sdkInvoker: Promise<PortInvoker> | undefined;
let testInvoker: PortInvoker | undefined;

function loadInvoker(): Promise<PortInvoker> {
  if (testInvoker) return Promise.resolve(testInvoker);
  sdkInvoker ??= createSdkInvoker().catch((error) => {
    sdkInvoker = undefined;
    throw error;
  });
  return sdkInvoker;
}

/** Test seam; `undefined` restores the SDK. */
export function setPortInvoker(invoker: PortInvoker | undefined): void {
  testInvoker = invoker;
}

interface Counts {
  calls: number;
  diff: number;
  timeout: number;
  stalled: number;
  failed: number;
  unfinished: number;
  msSum: number;
  msMax: number;
}

type CountedOutcome = 'equal' | 'diff' | 'timeout' | 'stalled' | 'failed' | 'unfinished';

interface OpenComparison {
  done: Promise<void>;
  abandon(): void;
}

const counts = new Map<string, Counts>();
const open = new Set<OpenComparison>();

interface Invocation {
  fn: string;
  getRemainingTimeInMillis?: () => number;
  /** `remote` only: how long all calls of this invocation together may wait. */
  budgetMs?: number;
  spentMs: number;
}

let invocation: Invocation = { fn: 'unknown', spentMs: 0 };

/** Called by a Lambda handler at the start of each invocation. */
export function beginPortInvocation(options: {
  fn: string;
  context?: { getRemainingTimeInMillis?: () => number };
  budgetMs?: number;
}): void {
  const { fn, context, budgetMs } = options;
  invocation = { fn, getRemainingTimeInMillis: context?.getRemainingTimeInMillis?.bind(context), budgetMs, spentMs: 0 };
}

/** True when a port call waits on the remote function out of a budget that all calls of the invocation share (the API). */
export function portCallsAreBudgeted(): boolean {
  return process.env.PORTS_MODE === 'remote' && invocation.budgetMs !== undefined;
}

type Attempt =
  | { outcome: 'answer'; response: PortInvokeResponse; ms: number }
  | { outcome: 'error'; error: unknown; ms: number }
  | { outcome: 'timeout' | 'stalled' | 'aborted'; ms: number };

/** One invoke with its own clock, which starts when the request is sent. It never rejects. */
function attempt(invoker: PortInvoker, functionName: string, payload: string, limitMs: number, controller: AbortController): Promise<Attempt> {
  return new Promise((resolve) => {
    const sentAt = Date.now();
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const settle = (result: Attempt): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    controller.signal.addEventListener('abort', () => settle({ outcome: 'aborted', ms: Date.now() - sentAt }), { once: true });
    if (controller.signal.aborted) {
      settle({ outcome: 'aborted', ms: 0 });
      return;
    }
    timer = setTimeout(() => {
      const late = Date.now() - sentAt - limitMs > STALLED_AFTER_MS;
      // One turn of the event loop: CPU work can hold the loop past the timer while the answer has already arrived.
      setImmediate(() => {
        if (settled) return;
        settle({ outcome: late ? 'stalled' : 'timeout', ms: Date.now() - sentAt });
        controller.abort();
      });
    }, limitMs);
    const failed = (error: unknown) => settle({ outcome: 'error', error, ms: Date.now() - sentAt });
    try {
      invoker(functionName, payload, controller.signal).then(
        (response) => settle({ outcome: 'answer', response, ms: Date.now() - sentAt }),
        failed
      );
    } catch (error) {
      failed(error);
    }
  });
}

function requestPayload(port: PortName, method: string, args: unknown[]): string {
  return encodeWire({ version: WIRE_VERSION, port, method, args });
}

/** The answer a response carries, or the kind of failure it is. */
function readAnswer(port: PortName, method: string, args: unknown[], response: PortInvokeResponse): { result: unknown } | { kind: RemoteFailureKind } {
  if (response.FunctionError) return { kind: 'function' };
  let decoded: unknown;
  try {
    decoded = decodeWire(Buffer.from(response.Payload ?? []).toString('utf8'));
  } catch {
    return { kind: 'codec' };
  }
  if (typeof decoded !== 'object' || decoded === null || !('result' in decoded)) return { kind: 'codec' };
  try {
    assertBatchAnswered(port, method, args, decoded.result);
  } catch {
    return { kind: 'short-batch' };
  }
  return { result: decoded.result };
}

/**
 * A network error has no HTTP status; a success status on an error means the response dropped while it was read; throttling and
 * server errors are passing; any other status is the request itself.
 */
function sendFailure(error: unknown): { kind: RemoteFailureKind; retry: boolean } {
  const status = (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;
  if (status === undefined || status < 300 || status === 429 || status >= 500) return { kind: 'transport', retry: true };
  return { kind: 'rejected', retry: false };
}

async function askRemote(port: PortName, method: string, args: unknown[]): Promise<unknown> {
  const fail = (kind: RemoteFailureKind) => new RemotePortError(port, method, kind);
  const current = invocation;
  const functionName = process.env.PORTS_FN;
  if (!functionName) throw fail('config');
  let payload: string;
  try {
    payload = requestPayload(port, method, args);
  } catch {
    throw fail('codec');
  }

  let last: RemoteFailureKind = 'budget';
  for (let tried = 0; tried < REMOTE_ATTEMPTS; tried++) {
    let invoker: PortInvoker;
    try {
      invoker = await loadInvoker();
    } catch {
      last = 'transport';
      continue;
    }
    const limits = [REMOTE_TIMEOUT_MS];
    if (current.budgetMs !== undefined) limits.push(current.budgetMs - current.spentMs);
    if (current.getRemainingTimeInMillis) limits.push(current.getRemainingTimeInMillis() - REMOTE_RESERVE_MS);
    const limitMs = Math.min(...limits);
    if (limitMs <= 0) throw fail('budget');

    const sent = await attempt(invoker, functionName, payload, limitMs, new AbortController());
    current.spentMs += sent.ms;
    if (sent.outcome === 'answer') {
      const answer = readAnswer(port, method, args, sent.response);
      if ('kind' in answer) throw fail(answer.kind);
      // Only an answer that is used is checked for its shape; a comparison counts a wrong one as a difference.
      if (!answerHasShape(port, method, answer.result)) throw fail('shape');
      return answer.result;
    }
    if (sent.outcome === 'error') {
      const failure = sendFailure(sent.error);
      if (!failure.retry) throw fail(failure.kind);
      last = failure.kind;
    } else {
      last = 'timeout';
    }
  }
  throw fail(last);
}

function count(key: string, outcome: CountedOutcome, ms: number): void {
  const entry = counts.get(key) ?? { calls: 0, diff: 0, timeout: 0, stalled: 0, failed: 0, unfinished: 0, msSum: 0, msMax: 0 };
  counts.set(key, entry);
  entry.calls++;
  if (outcome !== 'equal') entry[outcome]++;
  entry.msSum += ms;
  entry.msMax = Math.max(entry.msMax, ms);
}

/** What the comparison expects: the in-process answer in wire form, `null` when it cannot be encoded, `undefined` when there is none. */
type Expected = string | null | undefined;

/**
 * Sends the request at once and compares when both sides have answered. It returns the way to hand over the in-process answer;
 * handing over `undefined` (the in-process call threw) drops the call without counting it.
 */
function startComparison(port: PortName, method: string, args: unknown[]): (expected: Expected) => void {
  const key = `${port}.${method}`;
  const controller = new AbortController();
  const startedAt = Date.now();
  let closed = false;
  let handOver!: (expected: Expected) => void;
  const expected = new Promise<Expected>((resolve) => {
    handOver = resolve;
  });

  // Encoded before the in-process call runs: it may change what it was given.
  let payload: string | null = null;
  try {
    payload = requestPayload(port, method, args);
  } catch {
    // Counted as failed below.
  }

  const answered = (async (): Promise<Attempt | null> => {
    const functionName = process.env.PORTS_FN;
    if (!functionName || payload === null) return null;
    const invoker = await loadInvoker();
    return attempt(invoker, functionName, payload, COMPARE_TIMEOUT_MS, controller);
  })().catch(() => null);

  const compare = (sent: Attempt | null, own: string): [CountedOutcome, number] => {
    if (sent === null || sent.outcome === 'error') return ['failed', sent?.ms ?? 0];
    if (sent.outcome === 'aborted') return ['unfinished', sent.ms];
    if (sent.outcome !== 'answer') return [sent.outcome, sent.ms];
    const answer = readAnswer(port, method, args, sent.response);
    if ('kind' in answer) return ['failed', sent.ms];
    // A request of the extraction port reaches the model as it is, so there the key order counts too.
    const same =
      port === 'extraction' ? encodeWire(answer.result) === own : isDeepStrictEqual(answer.result, decodeWire(own));
    return [same ? 'equal' : 'diff', sent.ms];
  };

  const comparison: OpenComparison = {
    done: Promise.all([answered, expected]).then(
      ([sent, own]) => {
        open.delete(comparison);
        if (closed || own === undefined) return;
        closed = true;
        try {
          const [outcome, ms]: [CountedOutcome, number] = own === null ? ['failed', sent?.ms ?? 0] : compare(sent, own);
          count(key, outcome, ms);
        } catch {
          count(key, 'failed', sent?.ms ?? 0);
        }
      }
    ),
    abandon() {
      open.delete(comparison);
      if (!closed) count(key, 'unfinished', Date.now() - startedAt);
      closed = true;
      controller.abort();
    },
  };
  open.add(comparison);

  return (own) => {
    if (own === undefined) {
      closed = true;
      open.delete(comparison);
      controller.abort();
    }
    handOver(own);
  };
}

async function compareCall(port: PortName, method: string, args: unknown[], inProcess: () => Promise<unknown>): Promise<unknown> {
  const handOver = startComparison(port, method, args);
  let value: unknown;
  try {
    value = await inProcess();
  } catch (error) {
    handOver(undefined);
    throw error;
  }
  // Taken now: callers change the objects later.
  let own: string | null = null;
  try {
    own = encodeWire(value);
  } catch {
    // Counted as failed.
  }
  handOver(own);
  return value;
}

/** The port with each of its calls routed by `PORTS_MODE`. */
export function wrapPort<P extends object>(port: PortName, inProcess: P): P {
  const wrapped = Object.entries(inProcess as Record<string, (...args: unknown[]) => Promise<unknown>>).map(([method, call]) => [
    method,
    (...args: unknown[]): Promise<unknown> => {
      const mode = process.env.PORTS_MODE;
      const local = () => call(...args);
      // An empty batch or candidate list has nothing to ask.
      if ((mode !== 'compare' && mode !== 'remote') || (Array.isArray(args[0]) && args[0].length === 0)) return local();
      return mode === 'remote' ? askRemote(port, method, args) : compareCall(port, method, args, local);
    },
  ]);
  return Object.fromEntries(wrapped) as P;
}

/**
 * Waits for the comparisons still open (never into the last second of the invocation), logs one line of numbers per call name
 * and starts over. Every handler calls it once, in a `finally`. It never throws.
 */
export async function flushPortComparisons(): Promise<void> {
  try {
    if (open.size > 0) {
      const remaining = invocation.getRemainingTimeInMillis?.();
      const done = Promise.all([...open].map((comparison) => comparison.done));
      let timer: NodeJS.Timeout | undefined;
      await (remaining === undefined
        ? done
        : Promise.race([
            done,
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, Math.max(0, remaining - FLUSH_RESERVE_MS));
            }),
          ]));
      clearTimeout(timer);
      for (const comparison of [...open]) comparison.abandon();
    }
    for (const [key, entry] of counts) {
      console.log(
        `[portCompare] fn=${invocation.fn} method=${key} calls=${entry.calls} diff=${entry.diff} timeout=${entry.timeout} ` +
          `stalled=${entry.stalled} failed=${entry.failed} unfinished=${entry.unfinished} ms_sum=${entry.msSum} ms_max=${entry.msMax}`
      );
    }
  } catch (error) {
    console.warn('[portCompare] flush failed:', error instanceof Error ? error.name : 'unknown');
  } finally {
    counts.clear();
  }
}
