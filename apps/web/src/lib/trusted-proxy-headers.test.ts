import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildTrustedProxyHeaders, CLIENT_IP_HEADER, MIN_PROXY_SECRET_LENGTH, PROXY_SECRET_HEADER, readProxySecret } from './trusted-proxy-headers';

// Made-up values only (documentation addresses, a made-up secret).
const SECRET = 'made-up-proxy-secret-0123456789-abcdefghij';

describe('buildTrustedProxyHeaders', () => {
  const original = process.env.GRAPHQL_PROXY_SECRET;
  const originalVercel = process.env.VERCEL;
  beforeEach(() => {
    process.env.GRAPHQL_PROXY_SECRET = SECRET;
    process.env.VERCEL = '1';
  });
  afterEach(() => {
    if (original === undefined) delete process.env.GRAPHQL_PROXY_SECRET;
    else process.env.GRAPHQL_PROXY_SECRET = original;
    if (originalVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = originalVercel;
  });

  it('pins the header names the API reads', () => {
    expect(CLIENT_IP_HEADER).toBe('x-festgrid-client-ip');
    expect(PROXY_SECRET_HEADER).toBe('x-festgrid-proxy-secret');
    expect(MIN_PROXY_SECRET_LENGTH).toBe(32); // mirrors the API's minimum; the backend test pins the same literal
  });

  it('prefers x-vercel-forwarded-for, then x-real-ip, and never reads x-forwarded-for', () => {
    const all = new Headers({ 'x-vercel-forwarded-for': '192.0.2.1', 'x-real-ip': '192.0.2.2', 'x-forwarded-for': '192.0.2.3, 192.0.2.4' });
    expect(buildTrustedProxyHeaders(all)[CLIENT_IP_HEADER]).toBe('192.0.2.1');
    all.delete('x-vercel-forwarded-for');
    expect(buildTrustedProxyHeaders(all)[CLIENT_IP_HEADER]).toBe('192.0.2.2');
    all.delete('x-real-ip');
    expect(buildTrustedProxyHeaders(all)).toEqual({});
  });

  it('sends the IP and the secret together', () => {
    expect(buildTrustedProxyHeaders(new Headers({ 'x-real-ip': '192.0.2.2' }))).toEqual({ [CLIENT_IP_HEADER]: '192.0.2.2', [PROXY_SECRET_HEADER]: SECRET });
  });

  it('sends neither header when no IP is found (no secret on its own)', () => {
    expect(buildTrustedProxyHeaders(new Headers())).toEqual({});
  });

  it('sends neither header when no secret is configured (no IP on its own)', () => {
    delete process.env.GRAPHQL_PROXY_SECRET;
    expect(buildTrustedProxyHeaders(new Headers({ 'x-real-ip': '192.0.2.2' }))).toEqual({});
  });

  it('never reads a browser-sent x-festgrid-* header', () => {
    const headers = buildTrustedProxyHeaders(new Headers({ [CLIENT_IP_HEADER]: '192.0.2.99', [PROXY_SECRET_HEADER]: 'forged' }));
    expect(headers).toEqual({});
  });

  it('falls through an unparseable x-vercel-forwarded-for to a valid x-real-ip', () => {
    const headers = new Headers({ 'x-vercel-forwarded-for': 'not-an-ip', 'x-real-ip': '192.0.2.2' });
    expect(buildTrustedProxyHeaders(headers)[CLIENT_IP_HEADER]).toBe('192.0.2.2');
    expect(buildTrustedProxyHeaders(new Headers({ 'x-vercel-forwarded-for': 'not-an-ip' }))).toEqual({});
  });

  it('rejects an IPv6 with a zone id (the API rejects any %) and falls through to a valid x-real-ip', () => {
    const headers = new Headers({ 'x-vercel-forwarded-for': 'fe80::1%eth0', 'x-real-ip': '192.0.2.2' });
    expect(buildTrustedProxyHeaders(headers)[CLIENT_IP_HEADER]).toBe('192.0.2.2');
    expect(buildTrustedProxyHeaders(new Headers({ 'x-vercel-forwarded-for': 'fe80::1%eth0' }))).toEqual({});
  });

  it('reads the two IP headers only on Vercel; elsewhere it sends nothing', () => {
    const headers = new Headers({ 'x-vercel-forwarded-for': '192.0.2.1', 'x-real-ip': '192.0.2.2' });
    expect(buildTrustedProxyHeaders(headers)[CLIENT_IP_HEADER]).toBe('192.0.2.1');
    delete process.env.VERCEL;
    expect(buildTrustedProxyHeaders(headers)).toEqual({});
  });

  it('trims the secret, and treats an empty or invalid header value as unset (never throws into fetch)', () => {
    const headers = new Headers({ 'x-real-ip': '192.0.2.2' });
    process.env.GRAPHQL_PROXY_SECRET = `${SECRET}\n`;
    expect(buildTrustedProxyHeaders(headers)[PROXY_SECRET_HEADER]).toBe(SECRET);
    expect(readProxySecret()).toBe(SECRET);
    for (const bad of [' ', '', 'has space inside', 'tab\there', 'non-ascii-é']) {
      process.env.GRAPHQL_PROXY_SECRET = bad;
      expect(readProxySecret()).toBeNull();
      expect(buildTrustedProxyHeaders(headers)).toEqual({});
    }
    delete process.env.GRAPHQL_PROXY_SECRET;
    expect(readProxySecret()).toBeNull();
  });

  it('treats a secret under the API minimum (32 characters) as unset, so the web warning names the real problem', () => {
    const headers = new Headers({ 'x-real-ip': '192.0.2.2' });
    process.env.GRAPHQL_PROXY_SECRET = 'x'.repeat(MIN_PROXY_SECRET_LENGTH - 1);
    expect(readProxySecret()).toBeNull();
    expect(buildTrustedProxyHeaders(headers)).toEqual({});
    process.env.GRAPHQL_PROXY_SECRET = `${'x'.repeat(MIN_PROXY_SECRET_LENGTH - 1)}\n`; // 31 after trimming
    expect(readProxySecret()).toBeNull();
    process.env.GRAPHQL_PROXY_SECRET = 'x'.repeat(MIN_PROXY_SECRET_LENGTH);
    expect(readProxySecret()).toBe('x'.repeat(MIN_PROXY_SECRET_LENGTH));
  });
});
