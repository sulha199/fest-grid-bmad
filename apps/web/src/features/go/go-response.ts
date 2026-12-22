import { NextResponse } from 'next/server';
import { createTranslator } from 'next-intl';
import enMessages from '../../../locales/en.json';
import idMessages from '../../../locales/id.json';
import { GO_CALL_HEADER, GO_CALL_READY_MARKER } from './go-call-token';
import { splitSeconds } from './split-seconds';
import type { GoLocale } from './resolve-go-locale';

/**
 * The three answers of the `/go/[id]` route handler (Story 12.4 part B, AD-57 Rule 1, owner decision P2). EVERY answer, the 302 included,
 * carries `Cache-Control: no-store` and `X-Robots-Tag: noindex`.
 *
 * A route handler cannot render a page (`NextResponse.rewrite` throws there and `notFound()` answers an empty body, both verified in Next
 * 15.5), so the "link no longer available" page is the HTML of the real localized page `/{locale}/link-unavailable`, fetched from the app's own
 * origin. The fetch hardening is condition 2 of the gate: no redirect is followed, no cookie is forwarded, and the body is used only for status
 * 200 with `Content-Type: text/html`; anything else (a redirect, a non-HTML body, a failure, a timeout) gives the minimal document below,
 * built from the same messages, so the visitor never gets an empty body and the text cannot drift from the page.
 *
 * Story 12.10 part B adds three more answers built the same way (one shared fetch helper, never a copy): the 429 rate-limited page (B7), the call
 * page served in place for a `tel:` answer (B9, owner answer 17) and the 302 to the link-warning page (B15). The headers of every internal fetch
 * are built from scratch: nothing of the visitor's request is forwarded.
 */

export const UNAVAILABLE_PAGE_PATH = 'link-unavailable';
export const RATE_LIMITED_PAGE_PATH = 'link-rate-limited';
export const CALL_PAGE_PATH = 'link-call';
export const WARNING_PAGE_PATH = 'link-warning';
export const SELF_FETCH_TIMEOUT_MS = 2000;
/**
 * The call page has no fallback document (it must never be hand-built with the number), and by then the API has already spent a budget slot
 * for this visitor: a timeout here would 503 a request that was already paid for. So its fetch waits longer. With `GO_API_TIMEOUT_MS` (15 s)
 * it stays inside the route's `maxDuration` (30 s).
 */
export const CALL_PAGE_FETCH_TIMEOUT_MS = 10000;
/** The seconds of `retryAfterSeconds`, set by the route on its own fetch to the rate-limited page (it carries nothing secret). */
export const GO_RETRY_AFTER_HEADER = 'x-festgrid-go-retry-after';

export interface GoUnavailableMessages {
  title: string;
  body: string;
  backToEvents: string;
}

const MESSAGES: Record<GoLocale, GoUnavailableMessages> = {
  en: enMessages.GoUnavailable,
  id: idMessages.GoUnavailable,
};

function withGoHeaders(headers: Headers): Headers {
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex');
  return headers;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** A 302 to an `https:` destination (`NextResponse.redirect` would default to 307). Never for `tel:`: that is the call page. */
export function buildRedirectResponse(url: string): Response {
  const response = NextResponse.redirect(url, 302);
  withGoHeaders(response.headers);
  return response;
}

/** The minimal valid HTML document used when the real page cannot be fetched; every interpolated string is escaped. */
export function buildFallbackDocument(locale: GoLocale, messages: GoUnavailableMessages = MESSAGES[locale]): string {
  return [
    '<!DOCTYPE html>',
    `<html lang="${locale}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${escapeHtml(messages.title)}</title>`,
    '</head>',
    '<body>',
    '<main>',
    `<h1>${escapeHtml(messages.title)}</h1>`,
    `<p>${escapeHtml(messages.body)}</p>`,
    `<a href="/">${escapeHtml(messages.backToEvents)}</a>`,
    '</main>',
    '</body>',
    '</html>',
  ].join('\n');
}

export interface UnavailableResponseOptions {
  /** 404 when the API answered UNAVAILABLE (or the id is malformed), 503 when the call failed. */
  status: 404 | 503;
  locale: GoLocale;
  /** The configured site origin (`resolveGoSelfOrigin`), NEVER a request value; null means no fetch is made and the built-in document is served. */
  origin: string | null;
  fetchImpl?: typeof fetch;
}

async function fetchFirstPartyPage(
  path: string,
  { locale, origin, fetchImpl = fetch }: { locale: GoLocale; origin: string | null; fetchImpl?: typeof fetch },
  headers?: Record<string, string>,
  timeoutMs: number = SELF_FETCH_TIMEOUT_MS
): Promise<string | null> {
  if (origin === null) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${origin}/${locale}/${path}`, {
      redirect: 'manual',
      cache: 'no-store',
      signal: controller.signal,
      ...(headers ? { headers } : {}),
    });
    const contentType = response.headers.get('Content-Type') ?? '';
    if (response.status !== 200 || !contentType.toLowerCase().startsWith('text/html')) {
      return null;
    }
    return await response.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The first-party unavailable page with the handler's own status and headers. */
export async function buildUnavailableResponse(options: UnavailableResponseOptions): Promise<Response> {
  const body = (await fetchFirstPartyPage(UNAVAILABLE_PAGE_PATH, options)) ?? buildFallbackDocument(options.locale);
  const headers = withGoHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8' }));
  return new Response(body, { status: options.status, headers });
}

// ---- Story 12.10 part B -------------------------------------------------------------------------------------------------------------------

export interface GoRateLimitedMessages {
  title: string;
  body: string;
  backToEvents: string;
}

const RATE_LIMITED_MESSAGES: Record<GoLocale, Record<string, unknown>> = {
  en: enMessages.GoRateLimited,
  id: idMessages.GoRateLimited,
};

/** The fallback document of the 429 page: static text, no script; the time is shown as it was at load, or "try again in a while" for null. */
export function buildRateLimitedFallbackDocument(locale: GoLocale, retryAfterSeconds: number | null): string {
  const messages = RATE_LIMITED_MESSAGES[locale] as Record<string, string>;
  const translator = createTranslator({ locale, messages: { GoRateLimited: messages }, namespace: 'GoRateLimited' });
  const wait = retryAfterSeconds === null ? messages.unknownWait : `${messages.countdownLabel} ${translator('countdown', splitSeconds(retryAfterSeconds)).trim()}`;
  return [
    '<!DOCTYPE html>',
    `<html lang="${locale}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${escapeHtml(messages.title)}</title>`,
    '</head>',
    '<body>',
    '<main>',
    `<h1>${escapeHtml(messages.title)}</h1>`,
    `<p>${escapeHtml(messages.body)}</p>`,
    `<p>${escapeHtml(wait)}</p>`,
    `<a href="/">${escapeHtml(messages.backToEvents)}</a>`,
    '</main>',
    '</body>',
    '</html>',
  ].join('\n');
}

export interface RateLimitedResponseOptions {
  locale: GoLocale;
  origin: string | null;
  /** An integer from 1 to 86 400, or null when the API could not name the wait (then no `Retry-After` is sent: a time is never invented). */
  retryAfterSeconds: number | null;
  fetchImpl?: typeof fetch;
}

/** The first-party 429 page: calm, `Retry-After` only when the wait is known, no id and no reason echoed. */
export async function buildRateLimitedResponse(options: RateLimitedResponseOptions): Promise<Response> {
  const { locale, retryAfterSeconds } = options;
  const internal = retryAfterSeconds === null ? undefined : { [GO_RETRY_AFTER_HEADER]: String(retryAfterSeconds) };
  const body = (await fetchFirstPartyPage(RATE_LIMITED_PAGE_PATH, options, internal)) ?? buildRateLimitedFallbackDocument(locale, retryAfterSeconds);
  const headers = withGoHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8' }));
  if (retryAfterSeconds !== null) {
    headers.set('Retry-After', String(retryAfterSeconds));
  }
  return new Response(body, { status: 429, headers });
}

export interface CallResponseOptions {
  locale: GoLocale;
  origin: string | null;
  /** The signed token of `go-call-token.ts`, sent only in the header of the route's own internal fetch. */
  token: string;
  fetchImpl?: typeof fetch;
}

/**
 * The call page served IN PLACE for a `tel:` answer (owner answers 5 and 17): the body of the first-party page, status 200, the visitor's address
 * stays `/go/{id}`. No redirect, no second API call. If the page cannot be fetched the visitor gets the unavailable document (503), never a hand-built
 * page: a fallback must not contain the number.
 */
export async function buildCallResponse(options: CallResponseOptions): Promise<Response> {
  const page = await fetchFirstPartyPage(CALL_PAGE_PATH, options, { [GO_CALL_HEADER]: options.token }, CALL_PAGE_FETCH_TIMEOUT_MS);
  const headers = withGoHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8' }));
  // A page that answered 200 but rejected the token renders its "unavailable" content, also with status 200: only a page that carries the ready
  // marker is the call page. Anything else is a 503 with the built-in document, and one log line says why (the reason only, never the number).
  if (page === null || !page.includes(GO_CALL_READY_MARKER)) {
    console.error('go_resolve_failed', { reason: options.origin === null ? 'call_no_origin' : page === null ? 'call_page_failed' : 'call_page_rejected' });
    return new Response(buildFallbackDocument(options.locale), { status: 503, headers });
  }
  return new Response(page, { status: 200, headers });
}

export interface WarningRedirectOptions {
  locale: GoLocale;
  /** The opaque id (`ro_` or `el_` form, already checked): the ONLY thing in the address. The destination is never in a query string. */
  id: string;
}

/** A 302 to the first-party warning page `/{locale}/link-warning/{id}` (an unlisted `https:` host, B15), with a relative `Location`. */
export function buildWarningRedirectResponse({ locale, id }: WarningRedirectOptions): Response {
  // A relative `Location` (RFC 9110): no origin, so a forged Host cannot steer the redirect.
  const headers = withGoHeaders(new Headers({ Location: `/${locale}/${WARNING_PAGE_PATH}/${encodeURIComponent(id)}` }));
  return new Response(null, { status: 302, headers });
}
