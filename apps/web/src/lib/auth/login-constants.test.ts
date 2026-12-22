import { describe, it, expect } from 'vitest';
import { isSafeNextPath } from './login-constants';

describe('isSafeNextPath', () => {
  it.each(['/', '/events', '/favorites?x=1&y=2', '/a/b#c'])('accepts the same-site path %s', (path) => {
    expect(isSafeNextPath(path)).toBe(true);
  });

  it.each([null, undefined, '', 'events', '//evil.example', 'https://evil.example', '/\\evil', '/a\nb', `/${'a'.repeat(2001)}`])('refuses %s', (path) => {
    expect(isSafeNextPath(path as string | null | undefined)).toBe(false);
  });
});
