import { describe, it, expect, vi } from 'vitest';
import { buildRedirectResponse, buildUnavailableResponse, buildFallbackDocument } from './go-response';

const ORIGIN = 'https://app.example.test';

function expectHeaders(response: Response) {
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
}

const PAGE_HTML = '<!DOCTYPE html><html lang="en"><body><h1>Real page</h1></body></html>';

function htmlPage(init: ResponseInit = {}) {
  return new Response(PAGE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, ...init });
}

describe('buildRedirectResponse', () => {
  it('answers 302 (not the 307 default) with the Location and both headers', () => {
    const response = buildRedirectResponse('https://dest.example.test/x?a=1');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://dest.example.test/x?a=1');
    expectHeaders(response);
  });
});

describe('buildUnavailableResponse (owner decision P2 and condition 2 of the gate)', () => {
  it('uses the real page body with the handler status and headers, whatever the page said', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => htmlPage({ headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=60' } }));
    for (const status of [404, 503] as const) {
      const response = await buildUnavailableResponse({ status, locale: 'en', origin: ORIGIN, fetchImpl });
      expect(response.status).toBe(status);
      expect(await response.text()).toBe(PAGE_HTML);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expectHeaders(response);
    }
  });

  it('fetches the localized page from its own origin: no cookies, no redirect following, uncached, with a 2 s signal', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => htmlPage());
    await buildUnavailableResponse({ status: 404, locale: 'id', origin: ORIGIN, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${ORIGIN}/id/link-unavailable`);
    expect(init?.redirect).toBe('manual');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.stringify(init?.headers ?? {})).not.toMatch(/cookie|authorization/i);
  });

  it('uses the minimal fallback when the self-fetch answers a redirect', async () => {
    for (const status of [301, 302, 307, 308]) {
      const fetchImpl = vi.fn<typeof fetch>(async () => new Response(PAGE_HTML, { status, headers: { Location: 'https://elsewhere.example.test/', 'Content-Type': 'text/html' } }));
      const response = await buildUnavailableResponse({ status: 404, locale: 'en', origin: ORIGIN, fetchImpl });
      const body = await response.text();
      expect(body).not.toContain('Real page');
      expect(body).toContain('This link is no longer available');
      expect(response.status).toBe(404);
      expectHeaders(response);
    }
  });

  it('uses the minimal fallback when the self-fetch answers a non-HTML body or a non-200 status', async () => {
    const cases = [
      new Response('{"a":1}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
      new Response('plain', { status: 200, headers: { 'Content-Type': 'text/plain' } }),
      new Response(PAGE_HTML, { status: 200 }),
      new Response(PAGE_HTML, { status: 404, headers: { 'Content-Type': 'text/html' } }),
      new Response(PAGE_HTML, { status: 500, headers: { 'Content-Type': 'text/html' } }),
    ];
    for (const answer of cases) {
      const response = await buildUnavailableResponse({ status: 503, locale: 'en', origin: ORIGIN, fetchImpl: async () => answer });
      const body = await response.text();
      expect(body).not.toContain('Real page');
      expect(body).toContain('<h1>');
      expect(response.status).toBe(503);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expectHeaders(response);
    }
  });

  it('uses the minimal fallback when the self-fetch throws or times out', async () => {
    const response = await buildUnavailableResponse({ status: 404, locale: 'en', origin: ORIGIN, fetchImpl: async () => Promise.reject(new Error('down')) });
    expect(await response.text()).toContain('This link is no longer available');
    expectHeaders(response);
  });
});

describe('buildFallbackDocument', () => {
  it('is a valid document with the right lang, a title, one h1, one paragraph and a link home', () => {
    const en = buildFallbackDocument('en');
    expect(en).toMatch(/^<!DOCTYPE html>/);
    expect(en).toContain('<html lang="en">');
    expect(en).toContain('<meta charset="utf-8">');
    expect(en).toContain('<meta name="viewport"');
    expect(en).toContain('<meta name="robots" content="noindex">');
    expect(en.match(/<h1>/g)).toHaveLength(1);
    expect(en).toContain('<h1>This link is no longer available</h1>');
    expect(en).toContain('<p>It may have expired, been removed or been blocked.</p>');
    expect(en).toContain('<a href="/">Back to events</a>');
    const id = buildFallbackDocument('id');
    expect(id).toContain('<html lang="id">');
    expect(id).toContain('<h1>Tautan ini sudah tidak tersedia</h1>');
    expect(id).toContain('Kembali ke acara');
  });

  it('escapes every interpolated string', () => {
    const doc = buildFallbackDocument('en', { title: '<script>x</script>&"\'', body: 'b', backToEvents: 'c' });
    expect(doc).not.toContain('<script>');
    expect(doc).toContain('&lt;script&gt;x&lt;/script&gt;&amp;&quot;&#39;');
  });
});

// Story 12.10 part B: the 429 page, the call page served in place, the warning redirect.
import { buildRateLimitedResponse, buildCallResponse, buildWarningRedirectResponse, buildRateLimitedFallbackDocument, GO_RETRY_AFTER_HEADER, CALL_PAGE_FETCH_TIMEOUT_MS, SELF_FETCH_TIMEOUT_MS } from './go-response';
import { splitSeconds } from './split-seconds';
import { GO_CALL_HEADER, GO_CALL_READY_MARKER } from './go-call-token';

// The call page body only counts as the call page when it carries the ready marker (review round 3).
const CALL_HTML = `<!DOCTYPE html><html lang="en"><body><div ${GO_CALL_READY_MARKER}><h1>Real page</h1></div></body></html>`;
const callPage = () => new Response(CALL_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
import enMessages from '../../../locales/en.json';
import idMessages from '../../../locales/id.json';

describe('buildRateLimitedResponse (B7, B2.3)', () => {
  it('answers 429 with Retry-After equal to the seconds, both hardening headers, and the page body', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => htmlPage());
    const response = await buildRateLimitedResponse({ locale: 'en', origin: ORIGIN, retryAfterSeconds: 754, fetchImpl });
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('754');
    expectHeaders(response);
    expect(await response.text()).toBe(PAGE_HTML);
  });

  it('sends no Retry-After for an unknown wait and no internal header either', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => htmlPage());
    const response = await buildRateLimitedResponse({ locale: 'id', origin: ORIGIN, retryAfterSeconds: null, fetchImpl });
    expect(response.status).toBe(429);
    expect(response.headers.has('Retry-After')).toBe(false);
    const init = fetchImpl.mock.calls[0][1];
    expect(JSON.stringify(init?.headers ?? {})).not.toContain(GO_RETRY_AFTER_HEADER);
  });

  it('fetches the page from its own origin with headers built from scratch (only the internal seconds header), no redirect following', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => htmlPage());
    await buildRateLimitedResponse({ locale: 'id', origin: ORIGIN, retryAfterSeconds: 60, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${ORIGIN}/id/link-rate-limited`);
    expect(init?.redirect).toBe('manual');
    expect(init?.headers).toEqual({ [GO_RETRY_AFTER_HEADER]: '60' });
  });

  it('uses the static fallback in both languages (escaped, no script) when the page cannot be fetched', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('x', { status: 500 }));
    const en = await (await buildRateLimitedResponse({ locale: 'en', origin: ORIGIN, retryAfterSeconds: 754, fetchImpl })).text();
    expect(en).toContain(enMessages.GoRateLimited.title);
    expect(en).toContain('12 minutes 34 seconds');
    expect(en).not.toContain('<script');
    const id = buildRateLimitedFallbackDocument('id', 754);
    expect(id).toContain(idMessages.GoRateLimited.title);
    expect(id).toContain('12 menit 34 detik');
    expect(buildRateLimitedFallbackDocument('en', null)).toContain(enMessages.GoRateLimited.unknownWait);
  });

  it('splits seconds into hours, minutes and seconds', () => {
    expect(splitSeconds(3661)).toEqual({ hours: 1, minutes: 1, seconds: 1 });
    expect(splitSeconds(-5)).toEqual({ hours: 0, minutes: 0, seconds: 0 });
  });
});

describe('buildCallResponse (owner answer 17)', () => {
  it('serves the page body in place with status 200, no Location, no cookie, and sends the token only as the internal request header', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => callPage());
    const response = await buildCallResponse({ locale: 'en', origin: ORIGIN, token: 'v1.token', fetchImpl });
    expect(response.status).toBe(200);
    expect(response.headers.has('Location')).toBe(false);
    expect(response.headers.has('Set-Cookie')).toBe(false);
    expectHeaders(response);
    expect(await response.text()).toBe(CALL_HTML);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(`${ORIGIN}/en/link-call`);
    expect(init?.headers).toEqual({ [GO_CALL_HEADER]: 'v1.token' });
    expect(init?.redirect).toBe('manual');
    expect([...response.headers.values()].join(' ')).not.toContain('v1.token');
  });

  it('answers 503 with the built-in document and a reason-only log when the page answered 200 but without the ready marker (a rejected token)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const fetchImpl = vi.fn<typeof fetch>(async () => htmlPage());
      const response = await buildCallResponse({ locale: 'en', origin: ORIGIN, token: 'v1.62800000001.1.aa', fetchImpl });
      expect(response.status).toBe(503);
      expectHeaders(response);
      const text = await response.text();
      expect(text).toContain(enMessages.GoUnavailable.title);
      expect(text).not.toContain('Real page');
      expect(errorSpy).toHaveBeenCalledWith('go_resolve_failed', { reason: 'call_page_rejected' });
      expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('62800000001');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('logs the reason call_page_failed for a failed fetch and call_no_origin when no origin is configured (no fetch is made)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await buildCallResponse({ locale: 'en', origin: ORIGIN, token: 'v1.token', fetchImpl: async () => new Response('x', { status: 500 }) });
      expect(errorSpy).toHaveBeenLastCalledWith('go_resolve_failed', { reason: 'call_page_failed' });
      const fetchImpl = vi.fn<typeof fetch>(async () => callPage());
      const response = await buildCallResponse({ locale: 'en', origin: null, token: 'v1.token', fetchImpl });
      expect(response.status).toBe(503);
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenLastCalledWith('go_resolve_failed', { reason: 'call_no_origin' });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('answers the unavailable document (503) when the page cannot be fetched, never a document with a number', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('x', { status: 500 }));
    const response = await buildCallResponse({ locale: 'en', origin: ORIGIN, token: 'v1.62800000001.1.aa', fetchImpl });
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).toContain(enMessages.GoUnavailable.title);
    expect(text).not.toContain('62800000001');
  });
});

describe('buildCallResponse timeout (review patch: the API already spent a slot)', () => {
  const slowPage = (delayMs: number) =>
    vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((resolve, reject) => {
          const timer = setTimeout(() => resolve(callPage()), delayMs);
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('aborted'));
          });
        })
    );

  it('waits longer than the 2 s of the pages that have a fallback document', async () => {
    vi.useFakeTimers();
    try {
      const pending = buildCallResponse({ locale: 'en', origin: ORIGIN, token: 'v1.token', fetchImpl: slowPage(5000) });
      await vi.advanceTimersByTimeAsync(5000);
      expect((await pending).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still gives up with the unavailable document after CALL_PAGE_FETCH_TIMEOUT_MS', async () => {
    vi.useFakeTimers();
    try {
      const pending = buildCallResponse({ locale: 'en', origin: ORIGIN, token: 'v1.token', fetchImpl: slowPage(60_000) });
      await vi.advanceTimersByTimeAsync(CALL_PAGE_FETCH_TIMEOUT_MS + 1);
      expect((await pending).status).toBe(503);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the short timeout for the rate-limited page, which has a fallback document', async () => {
    vi.useFakeTimers();
    try {
      const pending = buildRateLimitedResponse({ locale: 'en', origin: ORIGIN, retryAfterSeconds: 30, fetchImpl: slowPage(5000) });
      await vi.advanceTimersByTimeAsync(SELF_FETCH_TIMEOUT_MS + 1);
      const response = await pending;
      expect(response.status).toBe(429);
      expect(await response.text()).not.toBe(PAGE_HTML);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a null origin (no configured site origin)', () => {
  it('makes no fetch and serves the built-in documents', async () => {
    const fetchImpl = vi.fn();
    const unavailable = await buildUnavailableResponse({ status: 404, locale: 'en', origin: null, fetchImpl });
    const limited = await buildRateLimitedResponse({ locale: 'en', origin: null, retryAfterSeconds: 60, fetchImpl });
    const call = await buildCallResponse({ locale: 'en', origin: null, token: 'v1.62800000001.1.aa', fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(unavailable.status).toBe(404);
    expect(limited.status).toBe(429);
    expect(call.status).toBe(503);
    expect(await call.text()).not.toContain('62800000001');
  });
});

describe('buildWarningRedirectResponse (B15)', () => {
  it('is a 302 to the warning page with the id only in the address', () => {
    const response = buildWarningRedirectResponse({ locale: 'id', id: 'ro_123e4567-e89b-42d3-a456-426614174000' });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(`/id/link-warning/ro_123e4567-e89b-42d3-a456-426614174000`);
    expect(response.headers.get('Location')).not.toContain('?');
    expectHeaders(response);
  });
});
