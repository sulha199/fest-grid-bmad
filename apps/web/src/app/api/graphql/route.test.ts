import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';

function post(headers: Record<string, string> = {}, body: unknown = { query: '{ __typename }' }) {
  return new NextRequest('http://localhost/api/graphql', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

describe('POST /api/graphql proxy', () => {
  const originalSecret = process.env.GRAPHQL_PROXY_SECRET;
  const originalVercel = process.env.VERCEL;
  const fetchMock = vi.fn();

  beforeEach(() => {
    process.env.GRAPHQL_PROXY_SECRET = SECRET;
    process.env.VERCEL = '1';
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ data: { ok: true } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalSecret === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
    else process.env.GRAPHQL_PROXY_SECRET = originalSecret;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  const sentHeaders = () => fetchMock.mock.calls[0][1].headers as Record<string, string>;

  it('sends the visitor IP and the secret, forwards authorization, and passes body and status through', async () => {
    const res = await POST(post({ 'x-real-ip': '192.0.2.5', authorization: 'Bearer made-up-token' }, { query: '{ a }' }));
    expect(sentHeaders()).toEqual({
      'Content-Type': 'application/json',
      authorization: 'Bearer made-up-token',
      'x-festgrid-client-ip': '192.0.2.5',
      'x-festgrid-proxy-secret': SECRET,
    });
    expect(fetchMock.mock.calls[0][1].body).toBe(JSON.stringify({ query: '{ a }' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { ok: true } });
  });

  it('sends neither trust header when GRAPHQL_PROXY_SECRET is unset', async () => {
    delete process.env.GRAPHQL_PROXY_SECRET;
    await POST(post({ 'x-real-ip': '192.0.2.5' }));
    expect(sentHeaders()['x-festgrid-proxy-secret']).toBeUndefined();
    expect(sentHeaders()['x-festgrid-client-ip']).toBeUndefined();
  });

  it('sends neither trust header when only x-forwarded-for is present', async () => {
    await POST(post({ 'x-forwarded-for': '192.0.2.7' }));
    expect(sentHeaders()['x-festgrid-proxy-secret']).toBeUndefined();
    expect(sentHeaders()['x-festgrid-client-ip']).toBeUndefined();
  });

  it('never forwards an x-festgrid-* header the browser sent', async () => {
    delete process.env.GRAPHQL_PROXY_SECRET;
    await POST(post({ 'x-festgrid-client-ip': '192.0.2.99', 'x-festgrid-proxy-secret': 'forged' }));
    const headers = sentHeaders();
    expect(headers['x-festgrid-client-ip']).toBeUndefined();
    expect(headers['x-festgrid-proxy-secret']).toBeUndefined();
  });

  it('passes an upstream status through and returns the 500 shape on a thrown error', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ errors: [] }), { status: 400 }));
    expect((await POST(post())).status).toBe(400);
    fetchMock.mockRejectedValueOnce(new Error('network blip'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(post());
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal Server Error' });
  });

  it('logs one fixed line, once per process, when the secret is unset or unusable (no secret value, no IP)', async () => {
    vi.resetModules();
    const { POST: freshPost } = await import('./route');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.GRAPHQL_PROXY_SECRET = 'short-secret'; // under the API minimum: treated as unset
    await freshPost(post({ 'x-real-ip': '192.0.2.5' }));
    delete process.env.GRAPHQL_PROXY_SECRET;
    await freshPost(post({ 'x-real-ip': '192.0.2.5' }));
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const line = String(errorSpy.mock.calls[0][0]);
    expect(line).toContain('graphql_proxy_secret_unset');
    expect(line).not.toContain('short-secret');
    expect(line).not.toContain('192.0.2.5');
    expect(sentHeaders()['x-festgrid-proxy-secret']).toBeUndefined();
    errorSpy.mockRestore();
  });

  it('does not log when the secret is set', async () => {
    vi.resetModules();
    const { POST: freshPost } = await import('./route');
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await freshPost(post({ 'x-real-ip': '192.0.2.5' }));
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
