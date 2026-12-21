import { describe, it, expect, vi, afterEach } from 'vitest';
import { resolveOutboundLinkViaApi } from './resolve-outbound-link';

const BACKEND = 'https://api.example.test/graphql';

function jsonResponse(body: unknown, init: ResponseInit = { status: 200 }): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' }, ...init });
}

function okFetch(body: unknown, init?: ResponseInit) {
  return vi.fn<typeof fetch>(async () => jsonResponse(body, init));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('resolveOutboundLinkViaApi (Story 12.4 part B, P2 and P3)', () => {
  it('a REDIRECT with an https url is a redirect', async () => {
    const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'https://dest.example.test/x?a=1' } } });
    expect(await resolveOutboundLinkViaApi('el_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'redirect', url: 'https://dest.example.test/x?a=1' });
  });

  it('UNAVAILABLE is unavailable', async () => {
    const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } });
    expect(await resolveOutboundLinkViaApi('el_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'unavailable' });
  });

  it('sends one POST with only Content-Type, the id only in variables, no cache and an abort signal', async () => {
    const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } });
    await resolveOutboundLinkViaApi('el_secret_id', { fetchImpl, backendUrl: BACKEND });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(BACKEND);
    expect(init?.method).toBe('POST');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    const body = JSON.parse(String(init?.body));
    expect(body.variables).toEqual({ id: 'el_secret_id', locale: 'ID' });
    expect(body.query).toContain('resolveOutboundLink');
    expect(body.query).not.toContain('el_secret_id');
    expect(String(url)).not.toContain('el_secret_id');
  });

  it.each([
    ['a non-2xx answer', () => okFetch({ data: null }, { status: 502 }), 'status'],
    ['GraphQL errors', () => okFetch({ errors: [{ message: 'boom' }], data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } }), 'graphql'],
    ['data null', () => okFetch({ data: null }), 'shape'],
    ['no body fields', () => okFetch({}), 'shape'],
    ['an unknown outcome', () => okFetch({ data: { resolveOutboundLink: { outcome: 'MAYBE', url: null } } }), 'shape'],
    ['a REDIRECT with no url', () => okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: null } } }), 'shape'],
    ['a REDIRECT with a javascript url', () => okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'javascript:alert(1)' } } }), 'shape'],
    ['a REDIRECT with an http url', () => okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'http://dest.example.test/' } } }), 'shape'],
    ['a REDIRECT with a relative url', () => okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: '/x' } } }), 'shape'],
    ['a body that is not JSON', () => vi.fn<typeof fetch>(async () => new Response('<html>', { status: 200 })), 'shape'],
    ['a network error', () => vi.fn<typeof fetch>(async () => Promise.reject(new TypeError('fetch failed'))), 'network'],
  ])('%s is a failure (reason %s) and is not retried', async (_name, makeFetch, reason) => {
    const fetchImpl = makeFetch();
    expect(await resolveOutboundLinkViaApi('el_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'failed', reason });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('gives up after the timeout (15 s by default) with the reason timeout', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        })
    );
    const pending = resolveOutboundLinkViaApi('el_a', { fetchImpl, backendUrl: BACKEND });
    await vi.advanceTimersByTimeAsync(14999);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(await pending).toEqual({ kind: 'failed', reason: 'timeout' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('resolveOutboundLinkViaApi trust headers (Story 12.10, AC 8)', () => {
  const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
  const originalVercel = process.env.VERCEL;
  const SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';
  const answer = { data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } };
  afterEach(() => {
    if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
    else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it('sends the visitor IP and the proxy secret when on Vercel with the secret set', async () => {
    process.env.VERCEL = '1';
    process.env.GRAPHQL_PROXY_SECRET = SECRET;
    const fetchImpl = okFetch(answer);
    await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND, incomingHeaders: new Headers({ 'x-vercel-forwarded-for': '192.0.2.9' }) });
    expect(fetchImpl.mock.calls[0][1]?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-festgrid-client-ip': '192.0.2.9',
      'x-festgrid-proxy-secret': SECRET,
    });
  });

  it('sends neither header without VERCEL, without the secret, or without incoming headers', async () => {
    const only = { 'Content-Type': 'application/json' };
    delete process.env.VERCEL;
    process.env.GRAPHQL_PROXY_SECRET = SECRET;
    const incoming = new Headers({ 'x-vercel-forwarded-for': '192.0.2.9' });
    let fetchImpl = okFetch(answer);
    await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND, incomingHeaders: incoming });
    expect(fetchImpl.mock.calls[0][1]?.headers).toEqual(only);
    process.env.VERCEL = '1';
    delete process.env.GRAPHQL_PROXY_SECRET;
    fetchImpl = okFetch(answer);
    await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND, incomingHeaders: incoming });
    expect(fetchImpl.mock.calls[0][1]?.headers).toEqual(only);
    process.env.GRAPHQL_PROXY_SECRET = SECRET;
    fetchImpl = okFetch(answer);
    await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND });
    expect(fetchImpl.mock.calls[0][1]?.headers).toEqual(only);
  });

  it('reads RATE_LIMITED (Story 12.10 part B) as rate-limited with an unknown wait, never a redirect and never a failed check', async () => {
    const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'RATE_LIMITED', url: null } } });
    expect(await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'rate-limited', retryAfterSeconds: null });
  });
});



// Story 12.10 part B (B2.2, B8, B9).
describe('resolveOutboundLinkViaApi: locale, RATE_LIMITED and tel: (Story 12.10 part B)', () => {
  it('sends the closed locale as a variable (EN and ID)', async () => {
    for (const locale of ['EN', 'ID'] as const) {
      const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'UNAVAILABLE', url: null } } });
      await resolveOutboundLinkViaApi('el_a', { fetchImpl, backendUrl: BACKEND, locale });
      expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body)).variables.locale).toBe(locale);
    }
  });

  it('RATE_LIMITED is rate-limited and clamps retryAfterSeconds to 1 to 86400 (a non-number is unknown)', async () => {
    const cases: Array<[unknown, number | null]> = [[754, 754], [1, 1], [86400, 86400], [0, 1], [86401, 86400], [1.5, 2], ['12', null], [null, null]];
    for (const [value, expected] of cases) {
      const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'RATE_LIMITED', url: null, retryAfterSeconds: value } } });
      expect(await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'rate-limited', retryAfterSeconds: expected });
    }
  });

  it('a RATE_LIMITED answer with a url set is still rate-limited and the url is ignored', async () => {
    const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'RATE_LIMITED', url: 'https://dest.example.test/', retryAfterSeconds: 5 } } });
    expect(await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'rate-limited', retryAfterSeconds: 5 });
  });

  it('a strict tel: answer is a call, never a redirect', async () => {
    const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url: 'tel:+62800000001' } } });
    expect(await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'call', phoneE164: '+62800000001' });
  });

  it.each(['tel:', 'tel:+62 800000001', 'tel:+62800000001;ext=1', 'tel:%2B62800000001', 'tel:+0800000001', 'tel:+62800000001,+62800000002', 'tel:+6280', 'javascript:alert(1)', 'data:text/html,x', 'http://example.test'])(
    '%s is a failed check (shape)',
    async (url) => {
      const fetchImpl = okFetch({ data: { resolveOutboundLink: { outcome: 'REDIRECT', url } } });
      expect(await resolveOutboundLinkViaApi('ro_a', { fetchImpl, backendUrl: BACKEND })).toEqual({ kind: 'failed', reason: 'shape' });
    },
  );
});
