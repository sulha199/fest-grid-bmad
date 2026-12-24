import test from 'node:test';
import * as assert from 'node:assert';
import { parseEventLinkPublicId, parseOutboundLinkId, readOutboundLinkIdFromInput, toEventLinkPublicId } from './outbound-link-id.js';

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

test('readOutboundLinkIdFromInput', async (t) => {
  const EL = `el_${UUID}_${HASH}`;
  const RO = `ro_${UUID}`;

  await t.test('a bare el_ or ro_ id (whitespace around is trimmed)', () => {
    assert.deepStrictEqual(readOutboundLinkIdFromInput(`  ${EL}\n`), {
      ok: true,
      id: EL,
      parsed: { kind: 'event_link', eventId: UUID, hash: HASH },
    });
    assert.deepStrictEqual(readOutboundLinkIdFromInput(RO), { ok: true, id: RO, parsed: { kind: 'option', optionId: UUID } });
  });

  await t.test('a full address, with ?lang=, a fragment, a trailing slash, over http, and a relative path', () => {
    for (const value of [
      `https://blocked.example/go/${EL}`,
      `https://blocked.example/go/${EL}?lang=en`,
      `https://blocked.example/go/${EL}#frag`,
      `https://blocked.example/go/${EL}/`,
      `http://blocked.example/go/${EL}`,
      `HTTPS://blocked.example/go/${EL}`,
      `/go/${EL}`,
      `/go/${EL}/?lang=id`,
    ]) {
      const result = readOutboundLinkIdFromInput(value);
      assert.strictEqual(result.ok, true, value);
      assert.strictEqual(result.ok && result.id, EL, value);
    }
    const option = readOutboundLinkIdFromInput(`https://example.test/go/${RO}?lang=id`);
    assert.deepStrictEqual(option, { ok: true, id: RO, parsed: { kind: 'option', optionId: UUID } });
  });

  await t.test('empty', () => {
    assert.deepStrictEqual(readOutboundLinkIdFromInput(''), { ok: false, reason: 'empty' });
    assert.deepStrictEqual(readOutboundLinkIdFromInput('  \t '), { ok: false, reason: 'empty' });
  });

  await t.test('bad_id: an upper-case uuid, a truncated id, a wrong prefix inside a /go/ address', () => {
    for (const value of [
      `https://blocked.example/go/el_${UUID.toUpperCase()}_${HASH}`,
      `/go/${EL.slice(0, -1)}`,
      `/go/xx_${UUID}`,
      `https://blocked.example/go/${UUID}`,
    ]) {
      assert.deepStrictEqual(readOutboundLinkIdFromInput(value), { ok: false, reason: 'bad_id' }, value);
    }
  });

  await t.test('whitespace inside the text is refused, never silently cleaned by the URL parser', () => {
    for (const value of [
      `https://blocked.example/go/el_${UUID}_${HASH.slice(0, 10)}\t${HASH.slice(10)}`,
      `https://blocked.example/go/${EL}\nx`,
      `/go/${RO.slice(0, 20)}\n${RO.slice(20)}`,
      `https://blocked.example/ go/${EL}`,
    ]) {
      assert.deepStrictEqual(readOutboundLinkIdFromInput(value), { ok: false, reason: 'not_a_go_address' }, JSON.stringify(value).slice(0, 60));
    }
  });

  await t.test('a backslash, a dot segment or a percent-encoded id never yields an id the moderator did not see', () => {
    for (const value of [
      `https://blocked.example/go\\${EL}`,
      `/go\\${EL}`,
      `https://blocked.example\\go/${EL}`,
      `https://blocked.example/go/x/../${EL}`,
      `https://blocked.example/go/./${EL}`,
      `/go/x/%2e%2e/${EL}`,
      `/go/${EL}/..`,
    ]) {
      assert.deepStrictEqual(readOutboundLinkIdFromInput(value), { ok: false, reason: 'not_a_go_address' }, value);
    }
    assert.deepStrictEqual(readOutboundLinkIdFromInput(`/go/%65l_${UUID}_${HASH}`), { ok: false, reason: 'bad_id' });
    assert.deepStrictEqual(readOutboundLinkIdFromInput(`/go/..`), { ok: false, reason: 'bad_id' });
  });

  await t.test('bad_id: text that starts like an id (any case) and is not a valid id', () => {
    for (const value of [`EL_${UUID}_${HASH}`, `el_${UUID}_short`, `RO_${UUID}`, `ro_${UUID.toUpperCase()}`, 'el_', `el_${UUID}_${HASH} extra`]) {
      assert.deepStrictEqual(readOutboundLinkIdFromInput(value), { ok: false, reason: 'bad_id' }, value);
    }
  });

  await t.test('not_a_go_address: another path, another scheme, plain text, a /go/ id only inside a query, a broken address', () => {
    for (const value of [
      'https://blocked.example/events/x',
      'https://blocked.example/',
      'javascript:alert(1)',
      'mailto:someone@example.test',
      'ftp://blocked.example/go/' + EL,
      '/go/',
      '/go/a/b',
      `https://blocked.example/go/${EL}/extra`,
      `https://blocked.example/?u=/go/${EL}`,
      'blocked.example',
      'just some text',
      'https://',
      `https:///go/${EL}`,
      `//blocked.example/go/${EL}`,
      'x'.repeat(5000),
    ]) {
      assert.deepStrictEqual(readOutboundLinkIdFromInput(value), { ok: false, reason: 'not_a_go_address' }, value.slice(0, 40));
    }
  });
});
