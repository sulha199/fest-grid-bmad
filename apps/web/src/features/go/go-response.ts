import { NextResponse } from 'next/server';
import enMessages from '../../../locales/en.json';
import idMessages from '../../../locales/id.json';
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
 */

export const UNAVAILABLE_PAGE_PATH = 'link-unavailable';
export const SELF_FETCH_TIMEOUT_MS = 2000;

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

/** A 302 to the destination (`NextResponse.redirect` would default to 307). */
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
  /** The origin of the request, where the page is fetched from. */
  origin: string;
  fetchImpl?: typeof fetch;
}

async function fetchUnavailablePage({ locale, origin, fetchImpl = fetch }: UnavailableResponseOptions): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SELF_FETCH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${origin}/${locale}/${UNAVAILABLE_PAGE_PATH}`, {
      redirect: 'manual',
      cache: 'no-store',
      signal: controller.signal,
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
  const body = (await fetchUnavailablePage(options)) ?? buildFallbackDocument(options.locale);
  const headers = withGoHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8' }));
  return new Response(body, { status: options.status, headers });
}
