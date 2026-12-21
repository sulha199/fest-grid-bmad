import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import { http, HttpResponse, delay } from 'msw';
import { setupServer } from 'msw/node';
import { NextRequest } from 'next/server';
import * as route from './route';
import { SELF_FETCH_TIMEOUT_MS } from '@/features/go/go-response';
import { GO_API_TIMEOUT_MS } from '@/features/go/resolve-outbound-link';
import { verifyGoCallToken } from '@/features/go/go-call-token';

// Story 12.4 part B (B-AC3): the `/go/[id]` route handler against a stub API and a stub page, both through msw.
const BACKEND = 'https://api.example.test/graphql';
const ORIGIN = 'https://app.example.test';
const EVENT_LINK_ID = 'el_123e4567-e89b-42d3-a456-426614174000_AAAAAAAAAAAAAAAAAAAAAA';
const OPTION_ID = 'ro_123e4567-e89b-42d3-a456-426614174000';
const PAGE_HTML = '<!DOCTYPE html><html lang="en"><body><h1>Real unavailable page</h1></body></html>';

let apiCalls: Array<{ headers: Headers; body: { query: string; variables: Record<string, unknown> } }> = [];
let apiAnswer: () => Response | Promise<Response> = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } });
const RATE_PAGE_HTML = '<!DOCTYPE html><html lang="en"><body><h1>Real rate limited page</h1></body></html>';
const CALL_PAGE_HTML = '<!DOCTYPE html><html lang="en"><body><div data-go-call-ready="true"><h1>Real call page</h1></div></body></html>';
const rateLimitedHeaders: Headers[] = [];
const callHeaders: Headers[] = [];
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
  }),
  http.get(`${ORIGIN}/:locale/link-rate-limited`, ({ request }) => {
    rateLimitedHeaders.push(request.headers);
    return new HttpResponse(RATE_PAGE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }),
  http.get(`${ORIGIN}/:locale/link-call`, ({ request }) => {
    callHeaders.push(request.headers);
    return new HttpResponse(CALL_PAGE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  })
);

beforeAll(() => {
  process.env.BACKEND_GRAPHQL_URL = BACKEND;
  process.env.GO_SELF_ORIGIN = ORIGIN;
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
  it('REDIRECT to a listed host answers 302 (not 307) with the API url as Location and both headers', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://loket.com/e/sample?q=1' } } });
    const response = await get(EVENT_LINK_ID);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://loket.com/e/sample?q=1');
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
    expect(body.variables).toEqual({ id: EVENT_LINK_ID, locale: 'EN' });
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

  it('passes the incoming request headers on, so the API sees the visitor IP (Story 12.10)', async () => {
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    const originalVercel = process.env.VERCEL;
    process.env.VERCEL = '1';
    process.env.GRAPHQL_PROXY_SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
    try {
      await get(OPTION_ID, { 'x-vercel-forwarded-for': '192.0.2.77' });
      expect(apiCalls[0].headers.get('x-festgrid-client-ip')).toBe('192.0.2.77');
      expect(apiCalls[0].headers.get('x-festgrid-proxy-secret')).toBe('made-up-proxy-secret-0123456789-abcdefghij');
    } finally {
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
      else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
      if (originalVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = originalVercel;
    }
  });
});

// ---- Story 12.10 part B -----------------------------------------------------------------------------------------------------------------

const PHONE = '+62800000001';

describe('GET /go/[id]: locale, rate limit, tel: and the warning step (Story 12.10 part B)', () => {
  it('sends the locale as a closed enum: ?lang= wins over the cookie, a repeated or unknown value is ignored', async () => {
    const send = async (query: string, headers: Record<string, string> = {}) => {
      apiCalls = [];
      const request = new NextRequest(`${ORIGIN}/go/${OPTION_ID}${query}`, { headers });
      await route.GET(request, { params: Promise.resolve({ id: OPTION_ID }) });
      return apiCalls[0].body.variables.locale;
    };
    expect(await send('?lang=en', { cookie: 'NEXT_LOCALE=id' })).toBe('EN');
    expect(await send('?lang=id', { cookie: 'NEXT_LOCALE=en' })).toBe('ID');
    expect(await send('?lang=fr', { cookie: 'NEXT_LOCALE=en' })).toBe('EN');
    expect(await send('?lang=EN', { cookie: 'NEXT_LOCALE=id' })).toBe('ID');
    expect(await send('?lang=en&lang=id', { cookie: 'NEXT_LOCALE=id' })).toBe('ID');
    expect(await send('', { 'accept-language': 'en-US' })).toBe('EN');
  });

  it('RATE_LIMITED answers 429 with Retry-After, the first-party page and both headers', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: 754 } } });
    rateLimitedHeaders.length = 0;
    const response = await get(OPTION_ID, { cookie: 'NEXT_LOCALE=id' });
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('754');
    expectNoStoreNoindex(response);
    expect(await response.text()).toBe(RATE_PAGE_HTML);
    expect(rateLimitedHeaders[0].get('x-festgrid-go-retry-after')).toBe('754');
    expect(rateLimitedHeaders[0].get('cookie')).toBeNull();
    expect(console.error).not.toHaveBeenCalled();
  });

  it('RATE_LIMITED with an unknown wait answers 429 with no Retry-After', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: null } } });
    const response = await get(OPTION_ID);
    expect(response.status).toBe(429);
    expect(response.headers.has('Retry-After')).toBe(false);
  });

  it('a tel: answer is never a redirect: one API call, the call page body at the /go/ address, the number in no response header or cookie', async () => {
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    process.env.GRAPHQL_PROXY_SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
    try {
      apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: `tel:${PHONE}` } } });
      callHeaders.length = 0;
      const response = await get(OPTION_ID);
      expect(response.status).toBe(200);
      expect(response.headers.has('Location')).toBe(false);
      expect(response.headers.has('Set-Cookie')).toBe(false);
      expectNoStoreNoindex(response);
      expect(await response.text()).toBe(CALL_PAGE_HTML);
      expect(apiCalls).toHaveLength(1);
      expect([...response.headers.values()].join(' ')).not.toContain('62800000001');
      expect(callHeaders).toHaveLength(1);
      const token = callHeaders[0].get('x-festgrid-go-call');
      expect(verifyGoCallToken(token, process.env.GRAPHQL_PROXY_SECRET, Date.now())).toBe(PHONE);
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('62800000001');
    } finally {
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
      else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    }
  });

  it('a visitor-sent x-festgrid-go-call header is dropped: the internal fetch carries only the route-signed token', async () => {
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    process.env.GRAPHQL_PROXY_SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
    try {
      apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: `tel:${PHONE}` } } });
      callHeaders.length = 0;
      await get(OPTION_ID, { 'x-festgrid-go-call': 'v1.forged', cookie: 'a=b' });
      expect(callHeaders[0].get('x-festgrid-go-call')).not.toBe('v1.forged');
      expect(callHeaders[0].get('cookie')).toBeNull();
    } finally {
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
      else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    }
  });

  it('a tel: answer with no signing secret fails closed: the unavailable page (503), no call page fetch', async () => {
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    delete process.env.GRAPHQL_PROXY_SECRET;
    try {
      apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: `tel:${PHONE}` } } });
      callHeaders.length = 0;
      const response = await get(OPTION_ID);
      expect(response.status).toBe(503);
      expect(callHeaders).toHaveLength(0);
      expect(await response.text()).toBe(PAGE_HTML);
    } finally {
      if (originalSecret !== undefined) process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    }
  });

  it('a call page that rejected the token (status 200, no ready marker) is a 503 with the built-in document, never a quiet 200, and logs a reason only', async () => {
    const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
    process.env.GRAPHQL_PROXY_SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
    server.use(
      http.get(`${ORIGIN}/:locale/link-call`, () => new HttpResponse(PAGE_HTML, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    );
    try {
      apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: `tel:${PHONE}` } } });
      const response = await get(OPTION_ID);
      expect(response.status).toBe(503);
      expectNoStoreNoindex(response);
      expect(await response.text()).not.toContain('Real unavailable page');
      expect(vi.mocked(console.error)).toHaveBeenCalledWith('go_resolve_failed', { reason: 'call_page_rejected' });
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('62800000001');
    } finally {
      if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
      else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    }
  });

  it('an https answer on an unlisted host is a 302 to the warning page with the id only: the destination is never in the address', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://dest.example.test/path?q=1' } } });
    const response = await get(OPTION_ID);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(`/en/link-warning/${OPTION_ID}`);
    expect(response.headers.get('Location')).not.toContain('example.test/path');
    expectNoStoreNoindex(response);
  });

  it('a link shortener is unlisted (warning) and a wa.me destination is a plain 302 (it carries a number, guarded by the budget)', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://bit.ly/abc' } } });
    expect((await get(OPTION_ID)).headers.get('Location')).toContain('/link-warning/');
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://wa.me/62800000001?text=hi' } } });
    expect((await get(OPTION_ID)).headers.get('Location')).toBe('https://wa.me/62800000001?text=hi');
  });

  it('a failed call stays the 503 page, never a limit', async () => {
    apiAnswer = () => new HttpResponse('bad', { status: 502 });
    expect((await get(OPTION_ID)).status).toBe(503);
  });
});

describe('the self-fetch origin is configured, never taken from the request (review round 2)', () => {
  const EVIL = 'https://evil.example.test';
  const evilRequests: Request[] = [];

  beforeEach(() => {
    evilRequests.length = 0;
    server.use(
      http.get(`${EVIL}/*`, ({ request }) => {
        evilRequests.push(request);
        return new HttpResponse('<html><body>attacker page</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
      })
    );
  });

  it('a forged Host / request URL never receives the signed call header and its HTML is never served', async () => {
    const original = process.env.GRAPHQL_PROXY_SECRET;
    process.env.GRAPHQL_PROXY_SECRET = 'x'.repeat(40);
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'tel:+62800000001' } } });
    callHeaders.length = 0;
    try {
      const request = new NextRequest(`${EVIL}/go/${OPTION_ID}`, { headers: { host: 'evil.example.test', 'x-forwarded-host': 'evil.example.test' } });
      const response = await route.GET(request, { params: Promise.resolve({ id: OPTION_ID }) });
      expect(evilRequests).toHaveLength(0);
      expect(callHeaders).toHaveLength(1);
      expect(await response.text()).toContain('Real call page');
    } finally {
      if (original === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
      else process.env.GRAPHQL_PROXY_SECRET = original;
    }
  });

  it('the unavailable and rate-limited pages are fetched from the configured origin too', async () => {
    const request = new NextRequest(`${EVIL}/go/${OPTION_ID}`, { headers: { host: 'evil.example.test' } });
    const response = await route.GET(request, { params: Promise.resolve({ id: 'not-an-id' }) });
    expect(evilRequests).toHaveLength(0);
    expect(await response.text()).toContain('Real unavailable page');
  });

  it('the warning redirect carries a relative Location, so a forged Host cannot steer it', async () => {
    apiAnswer = () => HttpResponse.json({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://unlisted.example.test/x' } } });
    const request = new NextRequest(`${EVIL}/go/${OPTION_ID}`, { headers: { host: 'evil.example.test' } });
    const response = await route.GET(request, { params: Promise.resolve({ id: OPTION_ID }) });
    expect(response.headers.get('Location')).toBe(`/en/link-warning/${OPTION_ID}`);
  });

  it('without any configured origin nothing is fetched and the built-in document is served', async () => {
    const saved = { ...process.env };
    delete process.env.GO_SELF_ORIGIN;
    delete process.env.VERCEL_URL;
    delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    process.env.NODE_ENV = 'production';
    try {
      pageRequests.length = 0;
      const response = await get('not-an-id');
      expect(pageRequests).toHaveLength(0);
      expect(response.status).toBe(404);
    } finally {
      process.env = saved;
    }
  });
});
