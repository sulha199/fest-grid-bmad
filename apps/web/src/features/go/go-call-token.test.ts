import { describe, it, expect } from 'vitest';
import { signGoCallToken, verifyGoCallToken, GO_CALL_TOKEN_TTL_SECONDS } from './go-call-token';

const SECRET = 'test-secret-not-real-0123456789-abcdef';
const NOW = 1_800_000_000_000;
const PHONE = '+62800000001';

describe('go-call-token', () => {
  it('round-trips a number within the lifetime', () => {
    const token = signGoCallToken(PHONE, SECRET, NOW)!;
    expect(verifyGoCallToken(token, SECRET, NOW)).toBe(PHONE);
    expect(verifyGoCallToken(token, SECRET, NOW + GO_CALL_TOKEN_TTL_SECONDS * 1000)).toBe(PHONE);
  });

  it('rejects an expired token', () => {
    const token = signGoCallToken(PHONE, SECRET, NOW)!;
    expect(verifyGoCallToken(token, SECRET, NOW + (GO_CALL_TOKEN_TTL_SECONDS + 2) * 1000)).toBeNull();
  });

  it('rejects the wrong key, a tampered number, a tampered expiry and a tampered signature', () => {
    const token = signGoCallToken(PHONE, SECRET, NOW)!;
    expect(verifyGoCallToken(token, 'another-secret-0123456789-abcdefghijklmn', NOW)).toBeNull();
    const [v, , exp, sig] = token.split('.');
    expect(verifyGoCallToken([v, '62800000002', exp, sig].join('.'), SECRET, NOW)).toBeNull();
    expect(verifyGoCallToken([v, '62800000001', String(Number(exp) + 1000), sig].join('.'), SECRET, NOW)).toBeNull();
    expect(verifyGoCallToken(token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'), SECRET, NOW)).toBeNull();
  });

  it('rejects malformed, missing and empty input and never signs without a secret or with a non-E.164 number', () => {
    for (const bad of [null, undefined, '', 'v1', 'v2.62800000001.1.aa', 'v1.abc.1.' + 'a'.repeat(64), 'v1.62800000001.x.' + 'a'.repeat(64)]) {
      expect(verifyGoCallToken(bad, SECRET, NOW)).toBeNull();
    }
    expect(verifyGoCallToken(signGoCallToken(PHONE, SECRET, NOW), undefined, NOW)).toBeNull();
    expect(signGoCallToken(PHONE, undefined, NOW)).toBeNull();
    expect(signGoCallToken(PHONE, '', NOW)).toBeNull();
    for (const bad of ['0800000001', '+0800000001', '+62 800000001', 'tel:+62800000001', '+6280']) {
      expect(signGoCallToken(bad, SECRET, NOW)).toBeNull();
    }
  });

  it('the token holds the digits only inside itself (it is a handover, never put in a visitor response)', () => {
    expect(signGoCallToken(PHONE, SECRET, NOW)).toMatch(/^v1\.62800000001\.\d+\.[0-9a-f]{64}$/);
  });
});

describe('minimum secret length (review round 2)', () => {
  it('treats a secret shorter than 32 characters as unset, for signing and for verifying', () => {
    const short = 'a'.repeat(31);
    expect(signGoCallToken(PHONE, short, NOW)).toBeNull();
    const token = signGoCallToken(PHONE, SECRET, NOW)!;
    expect(verifyGoCallToken(token, short, NOW)).toBeNull();
    expect(signGoCallToken(PHONE, 'a'.repeat(32), NOW)).not.toBeNull();
  });
});
