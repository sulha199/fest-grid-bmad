import { describe, it, expect } from 'vitest';
import robots from './robots';

// Story 12.4 part B (B-AC4, AD-57): the first-party link route is not for crawlers.
describe('robots', () => {
  it('disallows /go/ and its three first-party pages (Story 12.10 part B) and allows the rest for every crawler', () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    expect(rules).toEqual([
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/go/',
          '/en/link-rate-limited',
          '/en/link-call',
          '/en/link-warning',
          '/id/link-rate-limited',
          '/id/link-call',
          '/id/link-warning',
        ],
      },
    ]);
  });
});
