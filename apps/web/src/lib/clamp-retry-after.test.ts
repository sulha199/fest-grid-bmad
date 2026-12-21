import { describe, expect, it } from 'vitest';
import { clampRetryAfterSeconds } from './clamp-retry-after';

describe('clampRetryAfterSeconds (B7: clamped to 1 to 86 400)', () => {
  it.each([
    [754, 754],
    [1, 1],
    [86_400, 86_400],
    [0, 1],
    [-5, 1],
    [86_401, 86_400],
    [10_000_000, 86_400],
    [1.2, 2],
    [Infinity, null],
    [NaN, null],
    ['12', null],
    [null, null],
    [undefined, null],
  ])('%s -> %s', (input, expected) => {
    expect(clampRetryAfterSeconds(input)).toBe(expected);
  });
});
