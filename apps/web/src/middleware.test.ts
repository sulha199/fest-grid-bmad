import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import middleware, { config, isPrefetchOrHead } from './middleware';

// Story 12.4 part B (B-AC4): the first-party link route `/go/[id]` lives outside the locale segment, so the live middleware must not
// send it to a locale redirect. Next compiles a matcher string into an anchored path-to-regexp pattern; this builds the same shape.
const matcherSource = config.matcher[0] as string;
const matcher = new RegExp(`^${matcherSource}$`);

describe('middleware matcher (Story 12.4 part B)', () => {
  it('skips /go/ paths, so next-intl never redirects a link', () => {
    expect(matcher.test('/go/el_x')).toBe(false);
    expect(matcher.test('/go/ro_abc')).toBe(false);
  });

  it('still handles locale paths, the root and a path that only starts with the letters go', () => {
    expect(matcher.test('/en/events/x')).toBe(true);
    expect(matcher.test('/id')).toBe(true);
    expect(matcher.test('/')).toBe(true);
    expect(matcher.test('/goat')).toBe(true);
    expect(matcher.test('/en/go/x')).toBe(true);
  });

  it('keeps the existing exclusions (api, auth, _next, _vercel, files with a dot)', () => {
    for (const path of ['/api/graphql', '/auth/callback', '/_next/static/x', '/_vercel/insights', '/robots.txt', '/favicon.ico']) {
      expect(matcher.test(path), path).toBe(false);
    }
  });
});

describe('/link-warning/{id} spends no budget slot on HEAD or prefetch (review round 2)', () => {
  const url = 'https://app.example.test/en/link-warning/ro_123e4567-e89b-42d3-a456-426614174000';

  it('answers 204 without running the page for HEAD and for prefetch headers', () => {
    const inits: NonNullable<ConstructorParameters<typeof NextRequest>[1]>[] = [{ method: 'HEAD' }, { headers: { 'Sec-Purpose': 'prefetch' } }, { headers: { Purpose: 'prefetch' } }, { headers: { 'X-Moz': 'prefetch' } }];
    for (const init of inits) {
      const response = middleware(new NextRequest(url, init));
      expect(response.status, JSON.stringify(init)).toBe(204);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
  });

  it('lets a real GET through, and leaves other pages alone for HEAD', () => {
    expect(middleware(new NextRequest(url)).status).not.toBe(204);
    expect(middleware(new NextRequest('https://app.example.test/en/events/x', { method: 'HEAD' })).status).not.toBe(204);
    expect(isPrefetchOrHead({ method: 'GET', headers: new Headers() })).toBe(false);
  });
});
