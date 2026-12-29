import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { nextConfig, FRAME_ANCESTORS_SELF, FRAME_ANCESTORS_SOURCE, WIDGET_LOCALES } from '../next.config';
import { routing } from './i18n/routing';

// Story 17.3 (BUG-261204-h1g, owner D6): the response headers of `next.config.ts`. Next compiles a `source` with path-to-regexp; the same
// library (the copy Next ships) is used here, so a pattern that matches here matches in the build. The built app is checked by
// `e2e/security-headers.spec.ts`.
const require = createRequire(import.meta.url);
const { pathToRegexp } = require('next/dist/compiled/path-to-regexp') as { pathToRegexp: (source: string) => RegExp };

type Rule = { source: string; headers: Array<{ key: string; value: string }> };
const rules = async (): Promise<Rule[]> => (await nextConfig.headers()) as Rule[];
const matches = (source: string, pathname: string) => pathToRegexp(source).test(pathname);
const WIDGET_ID = '3f2b8c1e-9d4a-4b6e-8a57-1c2d3e4f5a6b';

describe('next.config headers (Story 17.3)', () => {
  it('the locale list of the widget exclusion equals routing.locales', () => {
    expect([...WIDGET_LOCALES]).toEqual([...routing.locales]);
  });

  it('the catch-all rule sends frame-ancestors self on every page, the settings pages, the API and the callback', async () => {
    const catchAll = (await rules()).find((rule) => rule.source === FRAME_ANCESTORS_SOURCE);
    expect(catchAll).toBeDefined();
    expect(catchAll!.headers).toEqual([{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" }]);
    expect(FRAME_ANCESTORS_SELF).toBe("frame-ancestors 'self'");
    for (const pathname of ['/', '/en', '/id/login', '/en/settings/widgets', '/en/terms', '/id/privacy', '/go/ro_x', '/en/link-warning/abc', '/api/graphql', '/auth/callback', '/en/events/some-slug']) {
      expect(matches(FRAME_ANCESTORS_SOURCE, pathname), pathname).toBe(true);
    }
  });

  it('the widget route in every locale and /_next/ assets are left out', () => {
    for (const locale of routing.locales) expect(matches(FRAME_ANCESTORS_SOURCE, `/${locale}/widget/${WIDGET_ID}`), locale).toBe(false);
    expect(matches(FRAME_ANCESTORS_SOURCE, '/_next/static/chunks/x.js')).toBe(false);
  });

  it('the event rule keeps the five directives of Story 3.7d byte for byte and gains frame-ancestors self', async () => {
    const event = (await rules()).find((rule) => rule.source === '/:locale/events/:slug');
    expect(event).toBeDefined();
    expect(event!.headers).toHaveLength(1);
    expect(event!.headers[0].key).toBe('Content-Security-Policy');
    expect(event!.headers[0].value).toBe(
      [
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
        "frame-src 'self' https://www.instagram.com",
        "child-src 'self' https://www.instagram.com",
        "img-src 'self' data: blob: https:",
        "connect-src 'self' https:",
        "frame-ancestors 'self'",
      ].join('; ')
    );
  });

  it('no rule sends X-Frame-Options, and no rule matches the widget route with a frame-ancestors value', async () => {
    for (const rule of await rules()) {
      expect(rule.headers.some((h) => h.key.toLowerCase() === 'x-frame-options')).toBe(false);
      expect(matches(rule.source, `/en/widget/${WIDGET_ID}`) && rule.headers.some((h) => /frame-ancestors/.test(h.value))).toBe(false);
    }
  });
});
