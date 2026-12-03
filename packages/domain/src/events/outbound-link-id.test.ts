import test from 'node:test';
import * as assert from 'node:assert';
import { parseEventLinkPublicId, parseOutboundLinkId, toEventLinkPublicId } from './outbound-link-id.js';

const UUID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const HASH = 'AbCdEfGhIjKlMnOpQrSt_-';

test('toEventLinkPublicId and parseEventLinkPublicId', async (t) => {
  await t.test('build el_<lower-case uuid>_<hash> and round trip', () => {
    const id = toEventLinkPublicId(UUID.toUpperCase(), HASH);
    assert.strictEqual(id, `el_${UUID}_${HASH}`);
    assert.deepStrictEqual(parseEventLinkPublicId(id), { eventId: UUID, hash: HASH });
  });

  await t.test('a hash with underscores and hyphens does not confuse the split', () => {
    const hash = '_-_-_-_-_-_-_-_-_-_-_-';
    assert.deepStrictEqual(parseEventLinkPublicId(`el_${UUID}_${hash}`), { eventId: UUID, hash });
  });

  await t.test('strict: a bare uuid, upper case, a wrong length, a ro_ id, a URL and an empty string are rejected', () => {
    for (const value of [
      UUID,
      `el_${UUID.toUpperCase()}_${HASH}`,
      `el_${UUID}_${HASH.slice(1)}`,
      `el_${UUID}_${HASH}x`,
      `el_${UUID}_${HASH.slice(0, 21)}=`,
      `ro_${UUID}`,
      `https://example.test/el_${UUID}_${HASH}`,
      ` el_${UUID}_${HASH}`,
      `el_${UUID}`,
      ''
    ]) {
      assert.strictEqual(parseEventLinkPublicId(value), null, value);
    }
  });
});

test('parseOutboundLinkId', async (t) => {
  await t.test('an option id', () => {
    assert.deepStrictEqual(parseOutboundLinkId(`ro_${UUID}`), { kind: 'option', optionId: UUID });
  });

  await t.test('an event link id', () => {
    assert.deepStrictEqual(parseOutboundLinkId(`el_${UUID}_${HASH}`), { kind: 'event_link', eventId: UUID, hash: HASH });
  });

  await t.test('anything else is null: a URL, a bare uuid, an unknown prefix and an empty string', () => {
    for (const value of ['https://example.test/x', UUID, `xx_${UUID}`, '']) {
      assert.strictEqual(parseOutboundLinkId(value), null, value);
    }
  });
});
