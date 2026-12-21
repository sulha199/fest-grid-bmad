import type { NextRequest } from 'next/server';
import { classifyOutboundHost, parseOutboundLinkId } from '@festgrid/domain/events';
import { resolveOutboundLinkViaApi } from '@/features/go/resolve-outbound-link';
import {
  buildCallResponse,
  buildRateLimitedResponse,
  buildRedirectResponse,
  buildUnavailableResponse,
  buildWarningRedirectResponse,
} from '@/features/go/go-response';
import { signGoCallToken } from '@/features/go/go-call-token';
import { resolveGoSelfOrigin } from '@/features/go/self-origin';
import { resolveGoLocale } from '@/features/go/resolve-go-locale';
import { toRegistrationMessageLocale } from '@/features/go/to-registration-message-locale';

/**
 * `GET /go/{id}`: the first-party outbound link route (Story 12.4 part B, AD-57 Rule 1, PRD FR132). It lives outside the locale segment and takes
 * only an opaque public id (`ro_...` or `el_...`), never a URL. It asks the public API field `resolveOutboundLink` server to server and answers
 * 302 with the destination, 404 with the first-party "link no longer available" page when the API says UNAVAILABLE (or the id is not of an
 * id form, without calling the API), or 503 with the same page when the call fails (network, 15 s timeout, non-2xx, GraphQL errors, bad shape).
 * No retry. Every answer carries `Cache-Control: no-store` and `X-Robots-Tag: noindex`. Only `GET` is exported, so POST, PUT, PATCH and DELETE
 * answer 405. HEAD and prefetch requests (`Sec-Purpose`, `Purpose` or `X-Moz` saying `prefetch`) are answered 204 here without calling the API,
 * so a link previewer, a chat unfurl or a browser prefetch never spends a slot of the per-IP budget (owner, 2026-12-21); only a real GET does.
 * The visitor IP and the proxy secret reach the API through `buildTrustedProxyHeaders` (Story 12.10: the per-IP budget of a WhatsApp or phone
 * destination needs the visitor); nothing here forwards a cookie or an authorization header.
 *
 * Story 12.10 part B: the language of the WhatsApp message is the closed `?lang=en|id` (exactly one value; preferred over the cookie and
 * `Accept-Language`), mapped to the API enum and sent only as a variable. `RATE_LIMITED` answers 429 with the first-party page and `Retry-After`
 * (only when the API named the wait). A `tel:` answer is NEVER a redirect and never a second API call: the one slot already spent is enough, the
 * route serves the call page in place with the number in a signed internal header (no signing secret means the unavailable page). An `https:`
 * answer on a host that is not on the allow list is a 302 to the first-party warning page (the id only in the address); a listed host and a
 * destination that carries a phone number are the 302 as before. No log line carries an id, a URL, a host or a number.
 */
export const dynamic = 'force-dynamic';
// Seconds. The route may wait 15 s for the API and then 2 s for the unavailable page, or 10 s for the call page fetch; declared here so a lower platform or project default cannot
// cut it off first. Next.js reads it only as a literal.
export const maxDuration = 30;

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } as const;

function isPrefetch(headers: Headers): boolean {
  return ['sec-purpose', 'purpose', 'x-moz'].some((name) => /prefetch/i.test(headers.get(name) ?? ''));
}

/** A HEAD request is answered without the API: it never carries a destination and must not spend a budget slot. */
export function HEAD(): Response {
  return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (isPrefetch(request.headers)) {
    return new Response(null, { status: 204, headers: NO_STORE_HEADERS });
  }
  const { id } = await params;
  const langValues = request.nextUrl.searchParams.getAll('lang');
  const locale = resolveGoLocale(request.headers.get('cookie'), request.headers.get('accept-language'), langValues.length === 1 ? langValues[0] : null);
  // Never `request.nextUrl.origin` or any Host header: see `self-origin.ts` (review round 2).
  const origin = resolveGoSelfOrigin();

  if (parseOutboundLinkId(id) === null) {
    return buildUnavailableResponse({ status: 404, locale, origin });
  }

  const result = await resolveOutboundLinkViaApi(id, { incomingHeaders: request.headers, locale: toRegistrationMessageLocale(locale) });
  if (result.kind === 'redirect') {
    return classifyOutboundHost(result.url) === 'UNLISTED' ? buildWarningRedirectResponse({ locale, id }) : buildRedirectResponse(result.url);
  }
  if (result.kind === 'rate-limited') {
    return buildRateLimitedResponse({ locale, origin, retryAfterSeconds: result.retryAfterSeconds });
  }
  if (result.kind === 'call') {
    const token = signGoCallToken(result.phoneE164, process.env.GRAPHQL_PROXY_SECRET, Date.now());
    if (token === null) {
      // Fail closed: without the server secret the number is never handed over unsigned.
      console.error('go_resolve_failed', { reason: 'call_unsigned' });
      return buildUnavailableResponse({ status: 503, locale, origin });
    }
    return buildCallResponse({ locale, origin, token });
  }
  if (result.kind === 'unavailable') {
    return buildUnavailableResponse({ status: 404, locale, origin });
  }
  // One log line with the reason only: never the id, a URL or a secret.
  console.error('go_resolve_failed', { reason: result.reason });
  return buildUnavailableResponse({ status: 503, locale, origin });
}
