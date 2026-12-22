/**
 * What the current API request is doing, for the `request` and `request_watchdog` log lines
 * (field list: docs/infrastructure/2-backend.md, "API request log lines").
 *
 * A module-level "current request" slot, not AsyncLocalStorage: a Lambda container runs one invocation at a time, and the
 * postgres.js `debug` hook that reports query starts can be called outside the async context of the request whose query it
 * sends. Outside the API Lambda (local dev, the other Lambdas, scripts) no request is begun and every call here does nothing.
 */

export type OperationSummary = {
  operationName: string | null;
  operationType: 'query' | 'mutation' | 'subscription' | null;
  rootFields: string[];
};

type PendingCall = { name: string; startedAt: number };

export type TrackedRequest = {
  awsRequestId: string;
  startedAt: number;
  operation: OperationSummary | null;
  pending: Set<PendingCall>;
  lastDbQueryStartedAt: number | null;
};

/** The watchdog fires this long before the function's time limit. */
export const WATCHDOG_MARGIN_MS = 3000;

let current: TrackedRequest | null = null;

export function beginRequest(awsRequestId: string): TrackedRequest {
  current = { awsRequestId, startedAt: Date.now(), operation: null, pending: new Set(), lastDbQueryStartedAt: null };
  return current;
}

export function endRequest(request: TrackedRequest): void {
  if (current === request) current = null;
}

export function setRequestOperation(operation: OperationSummary): void {
  if (current) current.operation = operation;
}

/** Called from the postgres.js `debug` hook, once per executed query. */
export function noteDbQueryStart(): void {
  if (current) current.lastDbQueryStartedAt = Date.now();
}

/** Lists `promise` as pending under `name` (a fixed label, never a URL) until it settles. Returns its outcome unchanged. */
export async function trackExternalCall<T>(name: string, promise: Promise<T>): Promise<T> {
  const request = current;
  const call: PendingCall = { name, startedAt: Date.now() };
  request?.pending.add(call);
  try {
    return await promise;
  } finally {
    request?.pending.delete(call);
  }
}

/**
 * Writes one `request_watchdog` line if `request` is still running `WATCHDOG_MARGIN_MS` before the time limit. Returns the
 * function that cancels it. With less than the margin left, nothing is scheduled.
 */
export function startWatchdog(request: TrackedRequest, remainingTimeMs: number): () => void {
  const delayMs = remainingTimeMs - WATCHDOG_MARGIN_MS;
  if (!(delayMs >= 0)) return () => {};

  const timer = setTimeout(() => {
    const now = Date.now();
    console.log(
      JSON.stringify({
        log: 'request_watchdog',
        awsRequestId: request.awsRequestId,
        operationName: request.operation?.operationName ?? null,
        operationType: request.operation?.operationType ?? null,
        rootFields: request.operation?.rootFields ?? [],
        elapsedMs: now - request.startedAt,
        pendingCalls: [...request.pending].map((call) => ({ name: call.name, ageMs: now - call.startedAt })),
        lastDbQueryStartedMsAgo: request.lastDbQueryStartedAt === null ? null : now - request.lastDbQueryStartedAt,
      })
    );
  }, delayMs);
  timer.unref?.();

  return () => clearTimeout(timer);
}
