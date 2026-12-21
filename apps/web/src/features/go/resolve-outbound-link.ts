import { isE164Phone } from '@festgrid/domain/events';
import { ResolveOutboundLinkDocument } from '@/generated/graphql';
import { buildTrustedProxyHeaders } from '@/lib/trusted-proxy-headers';
import type { GoMessageLocale } from './to-registration-message-locale';

/**
 * The server-to-server call of the `/go/[id]` route handler (Story 12.4 part B, owner decision P3). It posts the public field
 * `resolveOutboundLink` to the backend with a `Content-Type` header and, from Story 12.10, the trust headers of `buildTrustedProxyHeaders`
 * built from the visitor's incoming request (the visitor IP and the proxy secret, both or neither), so the per-IP budget on a WhatsApp or
 * phone destination sees the visitor and not one Vercel address. No authorization and no cookie are forwarded. The id goes only as a GraphQL
 * variable, and so does the closed locale (`EN | ID`, Story 12.10 part B: the language of the WhatsApp message; never visitor text). The answer
 * is validated and the redirect target is checked again instead of trusting the API: an absolute `https:` URL, or a `tel:` URL whose whole
 * value is a strict E.164 number (`isAllowedRedirect`). A `tel:` answer is NEVER a redirect: it is returned as `call` and the route serves the
 * first-party call page in place (owner answers 5 and 17). `RATE_LIMITED` is `rate-limited` with the API's `retryAfterSeconds` kept only when
 * it is an integer from 1 to 86 400, else null. No retry. Pure apart from the injected `fetch`.
 */

export type ResolveOutboundLinkFailureReason = 'network' | 'timeout' | 'status' | 'graphql' | 'shape';

export type ResolveOutboundLinkResult =
  | { kind: 'redirect'; url: string }
  | { kind: 'call'; phoneE164: string }
  | { kind: 'rate-limited'; retryAfterSeconds: number | null }
  | { kind: 'unavailable' }
  | { kind: 'failed'; reason: ResolveOutboundLinkFailureReason };

export interface ResolveOutboundLinkOptions {
  fetchImpl?: typeof fetch;
  backendUrl?: string;
  timeoutMs?: number;
  /** The visitor's incoming request headers, read only for the visitor IP (`buildTrustedProxyHeaders`); no header means the call is as before. */
  incomingHeaders?: Headers;
  /** The language of the WhatsApp message (closed enum). Default `ID`, as the API default. */
  locale?: GoMessageLocale;
}

/** The strict `tel:` form the API builds from a stored E.164 number; anything else (space, `;ext`, `%` escape, second number) is refused. */
function telNumber(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('tel:') && isE164Phone(value.slice(4)) ? value.slice(4) : null;
}
const MAX_RETRY_AFTER_SECONDS = 86400;

/**
 * 15 s (5 s until 2026-12-04, B-AC3 amendment): slow API requests in production made valid links answer 503. A change here must stay, together
 * with `SELF_FETCH_TIMEOUT_MS` and `CALL_PAGE_FETCH_TIMEOUT_MS`, inside the route's `maxDuration`.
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

/** An absolute `https:` URL, or a `tel:` URL that matches the strict E.164 pattern as a whole. Nothing else is ever followed. */
export function isAllowedRedirect(value: unknown): value is string {
  return isHttpsUrl(value) || telNumber(value) !== null;
}

function toRetryAfterSeconds(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_RETRY_AFTER_SECONDS ? value : null;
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
        body: JSON.stringify({ query: ResolveOutboundLinkDocument.toString(), variables: { id, locale: options.locale ?? 'ID' } }),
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
    const payload = body as { errors?: unknown; data?: { resolveOutboundLink?: { outcome?: unknown; url?: unknown; retryAfterSeconds?: unknown } | null } | null } | null;
    if (payload && Array.isArray(payload.errors) && payload.errors.length > 0) {
      return { kind: 'failed', reason: 'graphql' };
    }
    const resolution = payload?.data?.resolveOutboundLink;
    if (!resolution) {
      return { kind: 'failed', reason: 'shape' };
    }
    // An outcome this build does not know is a failed check (the 503 page), never a redirect.
    if (resolution.outcome === 'UNAVAILABLE') {
      return { kind: 'unavailable' };
    }
    if (resolution.outcome === 'RATE_LIMITED') {
      // A `url` on a RATE_LIMITED answer is ignored. A check that could not be made (the failures above) is never read as a limit.
      return { kind: 'rate-limited', retryAfterSeconds: toRetryAfterSeconds(resolution.retryAfterSeconds) };
    }
    if (resolution.outcome === 'REDIRECT' && isAllowedRedirect(resolution.url)) {
      const tel = telNumber(resolution.url);
      return tel ? { kind: 'call', phoneE164: tel } : { kind: 'redirect', url: resolution.url };
    }
    return { kind: 'failed', reason: 'shape' };
  } finally {
    clearTimeout(timer);
  }
}
