import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { NextRequest } from 'next/server';
import * as route from './route';
import { SELF_FETCH_TIMEOUT_MS } from '@/features/go/go-response';
import { GO_API_TIMEOUT_MS } from '@/features/go/resolve-outbound-link';

// Story 12.4 part B (B-AC3): the `/go/[id]` route handler against a stub API and a stub page, both through msw.
const BACKEND = 'https://api.example.test/graphql';
const ORIGIN = 'https://app.example.test';
const EVENT_LINK_ID = 'el_123e4567-e89b-42d3-a456-426614174000_AAAAAAAAAAAAAAAAAAAAAA';
const OPTION_ID = 'ro_123e4567-e89b-42d3-a456-426614174000';
const PAGE_HTML = '<!DOCTYPE html><html lang="en"><body><h1>Real unavailable page</h1></body></html>';

let apiCalls: Array<{ headers: Headers; body: { query: string; variables: Record<string, unknown> } }> = [];
let apiAnswer: () => Response | Promise<Response> = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } });
const pageRequests: Request[] = [];
let pageAnswer: () => Response = () => new HttpResponse(PAGE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

const server = setupServer(
  http.post(BACKEND, async ({ request }) => {
    apiCalls.push({ headers: request.headers, body: (await request.clone().json()) as never });
    return apiAnswer();
  }),
  http.get(`${ORIGIN}/:locale/link-unavailable`, ({ request }) => {
    pageRequests.push(request);
    return pageAnswer();
  })
);

beforeAll(() => {
  process.env.BACKEND_GRAPHQL_URL = BACKEND;
  server.listen({ onUnhandledRequest: 'error' });
});
afterAll(() => server.close());
beforeEach(() => {
  apiCalls = [];
  pageRequests.length = 0;
  apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } });
  pageAnswer = () => new HttpResponse(PAGE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function get(id: string, headers: Record<string, string> = {}) {
  const request = new NextRequest(`${ORIGIN}/go/${id}`, { headers });
  return route.GET(request, { params: Promise.resolve({ id }) });
}

function expectNoStoreNoindex(response: Response) {
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
}

describe('GET /go/[id]', () => {
  it('REDIRECT answers 302 (not 307) with the API url as Location and both headers', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://dest.example.test/path?q=1' } } });
    const response = await get(EVENT_LINK_ID);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://dest.example.test/path?q=1');
    expectNoStoreNoindex(response);
    expect(pageRequests).toHaveLength(0);
  });

  it('UNAVAILABLE answers 404 with the page body and both headers', async () => {
    const response = await get(OPTION_ID);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe(PAGE_HTML);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expectNoStoreNoindex(response);
  });

  it.each([
    ['a non-2xx answer', () => new HttpResponse('bad gateway', { status: 502 })],
    ['GraphQL errors', () => HttpResponse.json({ errors: [{ message: 'boom' }], data: null })],
    ['data null', () => HttpResponse.json({ data: null })],
    ['an unknown outcome', () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'MAYBE', url: null } } })],
    ['a REDIRECT with no url', () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: null } } })],
    ['a REDIRECT with a javascript url', () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'javascript:alert(1)' } } })],
    ['a REDIRECT with an http url', () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'http://dest.example.test/' } } })],
    ['a network error', () => HttpResponse.error()],
  ])('%s answers 503 with the same page, both headers, and calls the API once (no retry)', async (_name, answer) => {
    apiAnswer = answer as never;
    const response = await get(EVENT_LINK_ID);
    expect(response.status).toBe(503);
    expect(await response.text()).toBe(PAGE_HTML);
    expectNoStoreNoindex(response);
    expect(apiCalls).toHaveLength(1);
    expect(console.error).toHaveBeenCalledWith('go_resolve_failed', { reason: expect.any(String) });
    // The log line never carries the id.
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(EVENT_LINK_ID);
  });

  it('a timeout of 15 s answers 503', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    apiAnswer = async () => {
      await delay('infinite');
      return HttpResponse.json({});
    };
    const pending = get(EVENT_LINK_ID);
    await vi.advanceTimersByTimeAsync(15001);
    const response = await pending;
    expect(response.status).toBe(503);
    expectNoStoreNoindex(response);
  });

  it.each(['not-a-real-id', 'https://example.test/x', '123e4567-e89b-42d3-a456-426614174000', 'EL_123e4567-e89b-42d3-a456-426614174000_AAAAAAAAAAAAAAAAAAAAAA', ''])(
    'a malformed id (%j) answers 404 and the API is not called',
    async (id) => {
      const response = await get(id);
      expect(response.status).toBe(404);
      expect(await response.text()).toBe(PAGE_HTML);
      expectNoStoreNoindex(response);
      expect(apiCalls).toHaveLength(0);
    }
  );

  it('sends the API only a Content-Type header, the id only in variables, and forwards no cookie or authorization', async () => {
    await get(EVENT_LINK_ID, { cookie: 'sb-token=secret; NEXT_LOCALE=en', authorization: 'Bearer secret', 'x-forwarded-for': '203.0.113.9' });
    expect(apiCalls).toHaveLength(1);
    const { headers, body } = apiCalls[0];
    expect(headers.get('content-type')).toBe('application/json');
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('x-forwarded-for')).toBeNull();
    expect(body.variables).toEqual({ id: EVENT_LINK_ID });
    expect(body.query).not.toContain(EVENT_LINK_ID);
  });

  it('serves the page in the visitor language and forwards no cookie to the page fetch', async () => {
    await get(EVENT_LINK_ID, { cookie: 'NEXT_LOCALE=id; sb-token=secret' });
    expect(new URL(pageRequests[0].url).pathname).toBe('/id/link-unavailable');
    expect(pageRequests[0].headers.get('cookie')).toBeNull();
  });

  it('falls back to the minimal document, with the right lang, status and headers, when the page fetch fails', async () => {
    pageAnswer = () => HttpResponse.error();
    const response = await get(OPTION_ID, { 'accept-language': 'id-ID,id;q=0.9' });
    expect(response.status).toBe(404);
    const body = await response.text();
    expect(body).toContain('<html lang="id">');
    expect(body).toContain('Tautan ini sudah tidak tersedia');
    expectNoStoreNoindex(response);
  });

  // Proves only the exports: Next answers 405 for POST, PUT, PATCH and DELETE when no handler is exported. HEAD has its own handler so it
  // never reaches the API (it would spend a budget slot).
  it('exports only GET and HEAD (no handler for the other methods) and is dynamic', async () => {
    const handlers = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].filter((m) => m in route);
    expect(handlers).toEqual(['GET', 'HEAD']);
    expect(route.dynamic).toBe('force-dynamic');
  });

  it('HEAD and prefetch requests answer 204 without calling the API (no budget slot), a plain GET still does', async () => {
    const head = route.HEAD();
    expect(head.status).toBe(204);
    expectNoStoreNoindex(head);
    const prefetchHeaders: Array<Record<string, string>> = [{ 'sec-purpose': 'prefetch' }, { purpose: 'prefetch' }, { 'x-moz': 'prefetch' }, { 'sec-purpose': 'prefetch;anonymous-client-ip' }];
    for (const headers of prefetchHeaders) {
      const response = await get(OPTION_ID, headers);
      expect(response.status).toBe(204);
      expectNoStoreNoindex(response);
    }
    expect(apiCalls).toHaveLength(0);
    await get(OPTION_ID);
    expect(apiCalls).toHaveLength(1);
  });

  it('allows itself more time than the API timeout plus the page self-fetch', () => {
    expect(route.maxDuration).toBe(30);
    expect(route.maxDuration * 1000).toBeGreaterThan(GO_API_TIMEOUT_MS + SELF_FETCH_TIMEOUT_MS);
  });

  it('passes the incoming request headers on, so the API sees the visitor IP (Story 12.10), and a RATE_LIMITED answer is a failed check today', async () => {
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    const originalVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    process.env.GRAPHQL_PROXY_SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
    try {
      apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'RATE_LIMITED', url: null } } });
      const response = await get(OPTION_ID, { 'x-vercel-forwarded-for': '192.0.2.77' });
      expect(apiCalls[0].headers.get('x-festgrid-client-ip')).toBe('192.0.2.77');
      expect(apiCalls[0].headers.get('x-festgrid-proxy-secret')).toBe('made-up-proxy-secret-0123456789-abcdefghij');
      expect(response.status).toBe(503);
    } finally {
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
      else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
      if (originalVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = originalVercel;
    }
  });
});
