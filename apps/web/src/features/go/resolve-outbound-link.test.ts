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
    expect(body.variables).toEqual({ id: 'el_secret_id' });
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
