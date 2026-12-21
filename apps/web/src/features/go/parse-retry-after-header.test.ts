import { describe, it, expect } from 'vitest';
import { parseRetryAfterHeader } from './parse-retry-after-header';

describe('parseRetryAfterHeader', () => {
  it('accepts 1 to 86400 and nothing else', () => {
    expect(parseRetryAfterHeader('1')).toBe(1);
    expect(parseRetryAfterHeader('86400')).toBe(86400);
    for (const bad of [null, '', '0', '86401', '-5', '1.5', '12a', ' 12', '123456', '1e3']) {
      expect(parseRetryAfterHeader(bad)).toBeNull();
    }
  });
});
