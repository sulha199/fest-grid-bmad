import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIENT_IP_HEADER, MIN_PROXY_SECRET_LENGTH, PROXY_SECRET_HEADER, normalizeIp, resolveClientIp } from './resolve-client-ip.js';

const SECRET = 'made-up-proxy-secret-0123456789-abcdefghij'; // made up, 42 characters
const GATEWAY = '198.51.100.7';
const headers = (h: Record<string, string>) => new Headers(h);
const gatewayIp = { address: GATEWAY, source: 'gateway' };

test('the header names are pinned (the web helper mirrors them)', () => {
  assert.equal(CLIENT_IP_HEADER, 'x-festgrid-client-ip');
  assert.equal(PROXY_SECRET_HEADER, 'x-festgrid-proxy-secret');
  assert.equal(MIN_PROXY_SECRET_LENGTH, 32); // the web helper mirrors the minimum; its test pins the same literal
});

test('resolveClientIp decision table', async (t) => {
  await t.test('1. no header: the gateway IP, no problem', () => {
    assert.deepEqual(resolveClientIp({ headers: headers({}), sourceIp: GATEWAY, proxySecret: SECRET }), { clientIp: gatewayIp, trustProblem: null });
  });
  await t.test('1. no header and no source IP: none', () => {
    assert.deepEqual(resolveClientIp({ headers: headers({}), sourceIp: undefined, proxySecret: undefined }).clientIp, { address: null, source: 'none' });
    assert.deepEqual(resolveClientIp({ headers: headers({}), sourceIp: 'not-an-ip', proxySecret: undefined }).clientIp, { address: null, source: 'none' });
  });
  await t.test('2. a header and an unset or short server secret: server_secret_unconfigured', () => {
    const h = headers({ [CLIENT_IP_HEADER]: '192.0.2.1', [PROXY_SECRET_HEADER]: SECRET });
    for (const proxySecret of [undefined, '', 'short', 'x'.repeat(31)]) {
      assert.deepEqual(resolveClientIp({ headers: h, sourceIp: GATEWAY, proxySecret }), { clientIp: gatewayIp, trustProblem: 'server_secret_unconfigured' });
    }
  });
  await t.test('3. secret header absent or empty: secret_missing (AC 1: a forged header alone is ignored)', () => {
    assert.deepEqual(resolveClientIp({ headers: headers({ [CLIENT_IP_HEADER]: '192.0.2.1' }), sourceIp: GATEWAY, proxySecret: SECRET }), { clientIp: gatewayIp, trustProblem: 'secret_missing' });
    assert.deepEqual(resolveClientIp({ headers: headers({ [CLIENT_IP_HEADER]: '192.0.2.1', [PROXY_SECRET_HEADER]: '' }), sourceIp: GATEWAY, proxySecret: SECRET }).trustProblem, 'secret_missing');
  });
  await t.test('4. wrong secret, equal and unequal length: secret_wrong', () => {
    for (const wrong of ['y'.repeat(SECRET.length), 'short', SECRET + 'x']) {
      const r = resolveClientIp({ headers: headers({ [CLIENT_IP_HEADER]: '192.0.2.1', [PROXY_SECRET_HEADER]: wrong }), sourceIp: GATEWAY, proxySecret: SECRET });
      assert.deepEqual(r, { clientIp: gatewayIp, trustProblem: 'secret_wrong' });
    }
  });
  await t.test('5. right secret and a valid IP: the forwarded IP', () => {
    const cases: Array<[string, string]> = [
      ['192.0.2.1', '192.0.2.1'],
      ['2001:DB8::1', '2001:0db8:0000:0000:0000:0000:0000:0001'],
      ['::ffff:192.0.2.5', '192.0.2.5'],
      ['  192.0.2.9  ', '192.0.2.9'],
    ];
    for (const [given, expected] of cases) {
      const r = resolveClientIp({ headers: headers({ [CLIENT_IP_HEADER]: given, [PROXY_SECRET_HEADER]: SECRET }), sourceIp: GATEWAY, proxySecret: SECRET });
      assert.deepEqual(r, { clientIp: { address: expected, source: 'proxy' }, trustProblem: null });
    }
  });
  await t.test('6. right secret and an absent, empty, invalid or over-long IP: forwarded_ip_invalid, gateway fallback', () => {
    const values: Array<Record<string, string>> = [
      { [PROXY_SECRET_HEADER]: SECRET },
      { [CLIENT_IP_HEADER]: '', [PROXY_SECRET_HEADER]: SECRET },
      { [CLIENT_IP_HEADER]: 'not an ip', [PROXY_SECRET_HEADER]: SECRET },
      { [CLIENT_IP_HEADER]: '1'.repeat(60), [PROXY_SECRET_HEADER]: SECRET },
    ];
    for (const h of values) {
      assert.deepEqual(resolveClientIp({ headers: headers(h), sourceIp: GATEWAY, proxySecret: SECRET }), { clientIp: gatewayIp, trustProblem: 'forwarded_ip_invalid' });
    }
  });
});

test('normalizeIp', () => {
  assert.equal(normalizeIp(null), null);
  assert.equal(normalizeIp(undefined), null);
  assert.equal(normalizeIp('fe80::1%eth0'), null);
  assert.equal(normalizeIp('2001:db8::'), '2001:0db8:0000:0000:0000:0000:0000:0000');
  assert.equal(normalizeIp('::1'), '0000:0000:0000:0000:0000:0000:0000:0001');
  assert.equal(normalizeIp('::ffff:c000:0205'), '192.0.2.5');
  assert.equal(normalizeIp('2001:db8:0:0:0:0:192.0.2.1'), '2001:0db8:0000:0000:0000:0000:c000:0201');
  assert.equal(normalizeIp('256.1.1.1'), null);
});
