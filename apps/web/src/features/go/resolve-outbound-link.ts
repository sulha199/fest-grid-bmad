import { ResolveOutboundLinkDocument } from '@/generated/graphql';
import { buildTrustedProxyHeaders } from '@/lib/trusted-proxy-headers';

/**
 * The server-to-server call of the `/go/[id]` route handler (Story 12.4 part B, owner decision P3). It posts the public field
 * `resolveOutboundLink` to the backend with a `Content-Type` header and, from Story 12.10, the trust headers of `buildTrustedProxyHeaders`
 * built from the visitor's incoming request (the visitor IP and the proxy secret, both or neither), so the per-IP budget on a WhatsApp or
 * phone destination sees the visitor and not one Vercel address. No authorization and no cookie are forwarded. The id goes only as a GraphQL
 * variable. The answer is validated and the redirect target is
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
  /** The visitor's incoming request headers, read only for the visitor IP (`buildTrustedProxyHeaders`); no header means the call is as before. */
  incomingHeaders?: Headers;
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
        headers: { 'Content-Type': 'application/json', ...(options.incomingHeaders ? buildTrustedProxyHeaders(options.incomingHeaders) : {}) },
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
    // `RATE_LIMITED` (Story 12.10) is not read before the part B web change: nothing links to a WHATSAPP or PHONE option through `/go/` yet, and an
    // outcome this build does not know is a failed check (the 503 page), never a redirect.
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
