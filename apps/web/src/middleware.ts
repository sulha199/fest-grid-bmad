import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';

const handleI18nRouting = createMiddleware(routing);

const EVENT_DETAIL_PATH = new RegExp(`^/(${routing.locales.join('|')})/events/[^/]+$`);

// Story 12.10 part B, review round 2: `/{locale}/link-warning/{id}` resolves the id again with the visitor's headers, which spends a slot of the
// per-IP reveal budget. A HEAD or prefetch request (a link previewer, a chat unfurl, a browser prefetch, an <img src>) is answered 204 here, before
// the page runs, exactly as `/go/` does for its own route: only a real GET spends a slot.
const WARNING_PAGE_PATH = new RegExp(`^/(${routing.locales.join('|')})/link-warning/[^/]+$`);

export function isPrefetchOrHead(request: Pick<NextRequest, 'method' | 'headers'>): boolean {
  return request.method === 'HEAD' || ['sec-purpose', 'purpose', 'x-moz'].some((name) => /prefetch/i.test(request.headers.get(name) ?? ''));
}

// Story 0.38 (AC6/AC7, AD-21) — the event-detail page's iframe loads from https://www.instagram.com,
// a fixed, confirmed origin (unlike Instagram's dynamically-sharded CDN media host, which cannot be
// predicted ahead of the real request — deliberately not hinted here). The HTTP `Link` response
// header is used rather than a JSX `<link>` tag since Next.js App Router's Metadata API has no
// dedicated preconnect field and raw `<link>`s aren't reliably hoisted into `<head>` from a Server
// Component. It is set here, not in `next.config.ts` `headers()`: next-intl's middleware sets its own
// `Link` header (hreflang alternates) and that replaces a config-level one, so the hints must be
// appended to the response the middleware returns.
const INSTAGRAM_CONNECTION_HINTS =
  '<https://www.instagram.com>; rel=preconnect, <https://www.instagram.com>; rel=dns-prefetch';

export default function middleware(request: NextRequest) {
  if (WARNING_PAGE_PATH.test(request.nextUrl.pathname) && isPrefetchOrHead(request)) {
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  }
  const response = handleI18nRouting(request);
  if (EVENT_DETAIL_PATH.test(request.nextUrl.pathname)) {
    response.headers.append('link', INSTAGRAM_CONNECTION_HINTS);
  }
  return response;
}

// `go/` (with its slash) is the first-party outbound link route (Story 12.4 part B): outside the locale segment, never locale-redirected.
export const config = {
  matcher: ['/((?!api|auth|go/|_next|_vercel|.*\\..*).*)']
};
