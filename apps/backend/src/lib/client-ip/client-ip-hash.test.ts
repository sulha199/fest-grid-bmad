import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveClientIpHash, getClientIpHmacSecret, ipHashInput, resetClientIpSecretLogForTests } from './client-ip-hash.js';

const SECRET = 'made-up-ip-hmac-secret-0123456789-abcdefghij';

test('ipHashInput: IPv4 as is, IPv6 by its /64 prefix, mapped IPv6 as IPv4, non-IP null', () => {
  assert.equal(ipHashInput('192.0.2.1'), '192.0.2.1');
  assert.equal(ipHashInput('::ffff:192.0.2.1'), '192.0.2.1');
  assert.equal(ipHashInput('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), '2001:0db8:0001:0002');
  assert.equal(ipHashInput('nope'), null);
});

test('deriveClientIpHash: 22 base64url characters, keyed, /64 shared, no raw IP inside', () => {
  const a = deriveClientIpHash(SECRET, '192.0.2.1');
  assert.match(a ?? '', /^[A-Za-z0-9_-]{22}$/);
  assert.notEqual(a, deriveClientIpHash(SECRET, '192.0.2.2'));
  assert.notEqual(a, deriveClientIpHash(SECRET + 'x', '192.0.2.1'));
  assert.equal(a, deriveClientIpHash(SECRET, '::ffff:192.0.2.1'));
  assert.equal(deriveClientIpHash(SECRET, '2001:db8:1:2::1'), deriveClientIpHash(SECRET, '2001:db8:1:2:ffff::9'));
  assert.notEqual(deriveClientIpHash(SECRET, '2001:db8:1:2::1'), deriveClientIpHash(SECRET, '2001:db8:1:3::1'));
  assert.equal(deriveClientIpHash(SECRET, 'nope'), null);
  assert.ok(!(a ?? '').includes('192'));
});

test('getClientIpHmacSecret fails closed on a missing or 31-character value and logs once without the value', () => {
  const original = process.env.CLIENT_IP_HMAC_SECRET;
  const lines: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => { lines.push(args.join(' ')); };
  try {
    resetClientIpSecretLogForTests();
    delete process.env.CLIENT_IP_HMAC_SECRET;
    assert.equal(getClientIpHmacSecret(), null);
    process.env.CLIENT_IP_HMAC_SECRET = 'y'.repeat(31);
    assert.equal(getClientIpHmacSecret(), null);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].includes('client_ip_hmac_secret_missing'));
    assert.ok(!lines[0].includes('yyyy'));
    process.env.CLIENT_IP_HMAC_SECRET = SECRET;
    assert.equal(getClientIpHmacSecret(), SECRET);
  } finally {
    console.error = originalError;
    if (original === undefined) delete process.env.CLIENT_IP_HMAC_SECRET; else process.env.CLIENT_IP_HMAC_SECRET = original;
    resetClientIpSecretLogForTests();
  }
});
