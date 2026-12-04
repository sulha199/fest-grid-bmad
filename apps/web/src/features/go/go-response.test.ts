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
