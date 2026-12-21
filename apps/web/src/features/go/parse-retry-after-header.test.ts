import { describe, it, expect } from 'vitest';
import { parseRetryAfterHeader } from './parse-retry-after-header';

describe('parseRetryAfterHeader', () => {
  it('clamps digits to 1 to 86400 and treats anything that is not plain digits as unknown', () => {
    expect(parseRetryAfterHeader('1')).toBe(1);
    expect(parseRetryAfterHeader('86400')).toBe(86400);
    expect(parseRetryAfterHeader('0')).toBe(1);
    expect(parseRetryAfterHeader('86401')).toBe(86400);
    expect(parseRetryAfterHeader('123456')).toBe(86400);
    for (const bad of [null, '', '-5', '1.5', '12a', ' 12', '1e3', '1234567890']) {
      expect(parseRetryAfterHeader(bad)).toBeNull();
    }
  });
});
