import type { NextRequest } from 'next/server';
import { parseOutboundLinkId } from '@festgrid/domain/events';
import { resolveOutboundLinkViaApi } from '@/features/go/resolve-outbound-link';
import { buildRedirectResponse, buildUnavailableResponse } from '@/features/go/go-response';
import { resolveGoLocale } from '@/features/go/resolve-go-locale';

/**
 * `GET /go/{id}`: the first-party outbound link route (Story 12.4 part B, AD-57 Rule 1, PRD FR132). It lives outside the locale segment and takes
 * only an opaque public id (`ro_...` or `el_...`), never a URL. It asks the public API field `resolveOutboundLink` server to server and answers
 * 302 with the destination, 404 with the first-party "link no longer available" page when the API says UNAVAILABLE (or the id is not of an
 * id form, without calling the API), or 503 with the same page when the call fails (network, 15 s timeout, non-2xx, GraphQL errors, bad shape).
 * No retry. Every answer carries `Cache-Control: no-store` and `X-Robots-Tag: noindex`. Only `GET` is exported, so POST, PUT, PATCH and DELETE
 * answer 405 (Next derives HEAD from GET, so a HEAD request resolves the same way).
 * The visitor IP and the proxy secret reach the API through `buildTrustedProxyHeaders` (Story 12.10: the per-IP budget of a WhatsApp or phone
 * destination needs the visitor); nothing here forwards a cookie or an authorization header.
 */
export const dynamic = 'force-dynamic';
// Seconds. The route may wait 15 s for the API and then 2 s for the unavailable page; declared here so a lower platform or project default cannot
// cut it off first. Next.js reads it only as a literal.
export const maxDuration = 30;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const locale = resolveGoLocale(request.headers.get('cookie'), request.headers.get('accept-language'));
  const origin = request.nextUrl.origin;

  if (parseOutboundLinkId(id) === null) {
    return buildUnavailableResponse({ status: 404, locale, origin });
  }

  const result = await resolveOutboundLinkViaApi(id, { incomingHeaders: request.headers });
  if (result.kind === 'redirect') {
    return buildRedirectResponse(result.url);
  }
  if (result.kind === 'unavailable') {
    return buildUnavailableResponse({ status: 404, locale, origin });
  }
  // One log line with the reason only: never the id, a URL or a secret.
  console.error('go_resolve_failed', { reason: result.reason });
  return buildUnavailableResponse({ status: 503, locale, origin });
}
