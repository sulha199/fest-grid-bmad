import test from 'node:test';
import assert from 'node:assert/strict';
import { GATEWAY_ADDRESS_STRATEGY, resolveGatewayAddress } from './gateway-address.js';
import { normalizeIp, resolveClientIp } from './resolve-client-ip.js';

// Story 12.10 (AC 7): the gateway fallback goes through one decision point whose only strategy is today's behaviour. No second strategy is
// written: what `requestContext.identity.sourceIp` is on the edge-optimized API is the owner's open question (story file).

const CASES: Array<string | null | undefined> = ['198.51.100.7', ' 198.51.100.7 ', '2001:db8::1', '::ffff:198.51.100.7', 'not-an-ip', '', undefined, null, 'fe80::1%eth0'];

test('the default strategy is request-context-source-ip', () => {
  assert.equal(GATEWAY_ADDRESS_STRATEGY, 'request-context-source-ip');
});

test('the default strategy behaves exactly as normalizeIp did before the decision point', () => {
  for (const sourceIp of CASES) {
    assert.equal(resolveGatewayAddress({ strategy: GATEWAY_ADDRESS_STRATEGY, sourceIp }), normalizeIp(sourceIp), String(sourceIp));
  }
});

test('resolveClientIp falls back to the gateway address through it', () => {
  for (const sourceIp of CASES) {
    const expected = normalizeIp(sourceIp);
    assert.deepEqual(resolveClientIp({ headers: new Headers(), sourceIp, proxySecret: undefined }).clientIp, {
      address: expected,
      source: expected ? 'gateway' : 'none'
    });
  }
});
