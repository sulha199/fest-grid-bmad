import { ResolveOutboundLinkDocument } from '@/generated/graphql';

/**
 * The server-to-server call of the `/go/[id]` route handler (Story 12.4 part B, owner decision P3). It posts the public field
 * `resolveOutboundLink` to the backend with only a `Content-Type` header: no authorization, no cookie, no proxy secret and no visitor IP
 * (none of them reaches the API before Story 0.57). The id goes only as a GraphQL variable. The answer is validated and the redirect target is
 * checked again as an absolute `https:` URL instead of trusting the API. No retry. Pure apart from the injected `fetch`.
 */

export type ResolveOutboundLinkFailureReason = 'network' | 'timeout' | 'status' | 'graphql' | 'shape';

export type ResolveOutboundLinkResult =
  | { kind: 'redirect'; url: string }
  | { kind: 'unavailable' }
  | { kind: 'failed'; reason: ResolveOutboundLinkFailureReason };

export interface ResolveOutboundLinkOptions {
  fetchImpl?: typeof fetch;
  backendUrl?: string;
  timeoutMs?: number;
}

/**
 * 15 s (5 s until 2026-12-04, B-AC3 amendment): slow API requests in production made valid links answer 503. A change here must stay, together
 * with `SELF_FETCH_TIMEOUT_MS`, inside the route's `maxDuration`.
 */
export const GO_API_TIMEOUT_MS = 15000;
const DEFAULT_BACKEND_URL = 'http://localhost:4001/graphql';

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function resolveOutboundLinkViaApi(id: string, options: ResolveOutboundLinkOptions = {}): Promise<ResolveOutboundLinkResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const backendUrl = options.backendUrl ?? process.env.BACKEND_GRAPHQL_URL ?? DEFAULT_BACKEND_URL;
  const timeoutMs = options.timeoutMs ?? GO_API_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    let response: Response;
    try {
      response = await fetchImpl(backendUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: ResolveOutboundLinkDocument.toString(), variables: { id } }),
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch {
      return { kind: 'failed', reason: timedOut ? 'timeout' : 'network' };
    }
    if (!response.ok) {
      return { kind: 'failed', reason: 'status' };
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      return { kind: 'failed', reason: timedOut ? 'timeout' : 'shape' };
    }
    const payload = body as { errors?: unknown; data?: { resolveOutboundLink?: { outcome?: unknown; url?: unknown } | null } | null } | null;
    if (payload && Array.isArray(payload.errors) && payload.errors.length > 0) {
      return { kind: 'failed', reason: 'graphql' };
    }
    const resolution = payload?.data?.resolveOutboundLink;
    if (!resolution) {
      return { kind: 'failed', reason: 'shape' };
    }
    if (resolution.outcome === 'UNAVAILABLE') {
      return { kind: 'unavailable' };
    }
    if (resolution.outcome === 'REDIRECT' && isHttpsUrl(resolution.url)) {
      return { kind: 'redirect', url: resolution.url };
    }
    return { kind: 'failed', reason: 'shape' };
  } finally {
    clearTimeout(timer);
  }
}
