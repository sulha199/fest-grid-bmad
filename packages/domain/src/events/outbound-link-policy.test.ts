import test from 'node:test';
import * as assert from 'node:assert';
import {
  destinationCarriesPhoneNumber,
  evaluateOutboundDestination,
  isAllowedDestination,
  isHostBlocked,
  normalizeBlockedHost
} from './outbound-link-policy.js';
import { carriesPhoneNumber } from './select-registration-options.js';

const BLOCK = ['example.test'];

test('evaluateOutboundDestination: scheme allow-list and the http rule (AC 2)', async (t) => {
  await t.test('https passes unchanged', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('https://form.example.test/a?b=1#c', []), {
      allowed: true,
      url: 'https://form.example.test/a?b=1#c'
    });
  });

  await t.test('http is rewritten to https, scheme only (host, path, query and fragment unchanged)', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('http://form.example.test/a/b?x=1&y=2#frag', []), {
      allowed: true,
      url: 'https://form.example.test/a/b?x=1&y=2#frag'
    });
  });

  await t.test('the default port :80 is dropped by parsing, a non-default port stays', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('http://form.example.test:80/x', []), {
      allowed: true,
      url: 'https://form.example.test/x'
    });
    assert.deepStrictEqual(evaluateOutboundDestination('http://form.example.test:8080/x', []), {
      allowed: true,
      url: 'https://form.example.test:8080/x'
    });
  });

  await t.test('a case-mixed scheme and host are normalised', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('HTTPS://Form.EXAMPLE.test/Path', []), {
      allowed: true,
      url: 'https://form.example.test/Path'
    });
  });

  await t.test('a punycode host passes', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('https://xn--bcher-kva.example/x', []), {
      allowed: true,
      url: 'https://xn--bcher-kva.example/x'
    });
  });

  await t.test('tel passes the allow-list only', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('tel:+6280012345678', ['example.test']), {
      allowed: true,
      url: 'tel:+6280012345678'
    });
    assert.strictEqual(isAllowedDestination('tel:+6280012345678'), true);
  });

  for (const url of [
    'javascript:alert(1)',
    'data:text/html,<b>x</b>',
    'file:///etc/passwd',
    'ftp://files.example.test/x',
    'mailto:someone@example.test'
  ]) {
    await t.test(`${url.split(':')[0]}: is refused (scheme)`, () => {
      assert.deepStrictEqual(evaluateOutboundDestination(url, []), { allowed: false, reason: 'scheme' });
      assert.strictEqual(isAllowedDestination(url), false);
    });
  }

  await t.test('userinfo is refused, with a password or without', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('https://user:pass@form.example.test/', []), {
      allowed: false,
      reason: 'userinfo'
    });
    assert.deepStrictEqual(evaluateOutboundDestination('https://example.test@evil.test/', []), {
      allowed: false,
      reason: 'userinfo'
    });
    assert.deepStrictEqual(evaluateOutboundDestination('https://:secret@form.example.test/', []), {
      allowed: false,
      reason: 'userinfo'
    });
  });

  await t.test('an empty host is refused', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('https://./x', []), { allowed: false, reason: 'no_host' });
  });

  await t.test('an unparsable URL, an empty string and a bare uuid are refused', () => {
    for (const value of ['', 'not a url', '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b', 'https://']) {
      assert.deepStrictEqual(evaluateOutboundDestination(value, []), { allowed: false, reason: 'malformed' });
    }
  });
});

test('evaluateOutboundDestination: the host blocklist (AC 3)', async (t) => {
  await t.test('the host itself and its subdomains are blocked', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('https://example.test/a', BLOCK), {
      allowed: false,
      reason: 'host_blocked'
    });
    assert.deepStrictEqual(evaluateOutboundDestination('https://form.example.test/a', BLOCK), {
      allowed: false,
      reason: 'host_blocked'
    });
  });

  await t.test('a block applies after the http upgrade, to http links too', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('http://example.test/', BLOCK), {
      allowed: false,
      reason: 'host_blocked'
    });
  });

  await t.test('look-alike hosts are not blocked', () => {
    for (const url of [
      'https://badexample.test/',
      'https://example.test.evil.test/',
      'https://evil.test/?u=https://example.test',
      'https://evil.test/example.test',
      'https://notexample.test/'
    ]) {
      assert.strictEqual(evaluateOutboundDestination(url, BLOCK).allowed, true, url);
    }
  });

  await t.test('uppercase host, a leading www. and a trailing dot are normalised', () => {
    for (const url of ['https://EXAMPLE.test/', 'https://www.example.test/', 'https://example.test./', 'https://WWW.Example.TEST./x']) {
      assert.deepStrictEqual(evaluateOutboundDestination(url, BLOCK), { allowed: false, reason: 'host_blocked' }, url);
    }
  });

  await t.test('a blocked host in the query string only does not block', () => {
    assert.strictEqual(evaluateOutboundDestination('https://other.test/?next=example.test', BLOCK).allowed, true);
  });

  await t.test('an entry with a different case still matches', () => {
    assert.strictEqual(isHostBlocked('example.test', ['EXAMPLE.test']), true);
  });

  await t.test('userinfo wins over the blocklist and over a host that merely looks blocked', () => {
    assert.deepStrictEqual(evaluateOutboundDestination('https://example.test@evil.test/', BLOCK), {
      allowed: false,
      reason: 'userinfo'
    });
  });

  await t.test('isHostBlocked with no entries blocks nothing', () => {
    assert.strictEqual(isHostBlocked('example.test', []), false);
  });
});

test('normalizeBlockedHost', async (t) => {
  await t.test('a bare host', () => {
    assert.strictEqual(normalizeBlockedHost('example.test'), 'example.test');
  });

  await t.test('a full URL, www., a port, a path and a trailing dot are removed', () => {
    assert.strictEqual(normalizeBlockedHost('https://www.Example.TEST:8443/a/b?c=1#d'), 'example.test');
    assert.strictEqual(normalizeBlockedHost('http://example.test./'), 'example.test');
    assert.strictEqual(normalizeBlockedHost('  example.test/path  '), 'example.test');
    assert.strictEqual(normalizeBlockedHost('EXAMPLE.test'), 'example.test');
  });

  await t.test('an IP literal is accepted as a host', () => {
    assert.strictEqual(normalizeBlockedHost('192.0.2.7'), '192.0.2.7');
  });

  await t.test('null for a wildcard, which can never match (AC 15, finding 1 of the part A review)', () => {
    assert.strictEqual(normalizeBlockedHost('*'), null);
    assert.strictEqual(normalizeBlockedHost('*.example.test'), null);
    assert.strictEqual(normalizeBlockedHost('https://*.example.test/'), null);
  });

  await t.test('null for a space and for a host without a dot behind a slash', () => {
    assert.strictEqual(normalizeBlockedHost('a b'), null);
    assert.strictEqual(normalizeBlockedHost('x/y'), null);
  });

  await t.test('a punycode host is accepted', () => {
    assert.strictEqual(normalizeBlockedHost('xn--bcher-kva.example'), 'xn--bcher-kva.example');
  });

  await t.test('an IPv4 literal is accepted', () => {
    assert.strictEqual(normalizeBlockedHost('1.2.3.4'), '1.2.3.4');
  });

  await t.test('an underscore host is accepted', () => {
    assert.strictEqual(normalizeBlockedHost('a_b.example.test'), 'a_b.example.test');
  });

  await t.test('a hyphen at the edge of a label is accepted, because the URL parser accepts such a link host (P1, no hyphen-position rule)', () => {
    assert.strictEqual(normalizeBlockedHost('foo-.example.test'), 'foo-.example.test');
    assert.strictEqual(normalizeBlockedHost('-a.example.test'), '-a.example.test');
  });

  await t.test('a valid entry still blocks its host and its subdomains', () => {
    const entry = normalizeBlockedHost('foo-.example.test');
    assert.ok(entry !== null);
    assert.deepStrictEqual(evaluateOutboundDestination('https://foo-.example.test/x', [entry]), { allowed: false, reason: 'host_blocked' });
    assert.deepStrictEqual(evaluateOutboundDestination('https://a.foo-.example.test/x', [entry]), { allowed: false, reason: 'host_blocked' });
    const plain = normalizeBlockedHost('example.test');
    assert.ok(plain !== null);
    assert.strictEqual(isHostBlocked('a.example.test', [plain]), true);
  });

  await t.test('null for empty, a single label, a scheme other than http(s), userinfo and garbage', () => {
    for (const value of [
      '',
      '   ',
      'localhost',
      'ftp://example.test',
      'javascript:alert(1)',
      'mailto:a@example.test',
      'https://user:pw@example.test/',
      'https://user@example.test/',
      'exa mple.test',
      'https://.',
      '.example.test',
      'https://'
    ]) {
      assert.strictEqual(normalizeBlockedHost(value), null, JSON.stringify(value));
    }
  });
});

test('destinationCarriesPhoneNumber uses the one matcher of Story 12.1 (AC 5)', async (t) => {
  await t.test('the number hosts and their variants are refused', () => {
    for (const url of [
      'https://wa.me/6280012345678',
      'https://m.wa.me/6280012345678',
      'https://wa.link/abc',
      'https://api.whatsapp.com/send?phone=6280012345678',
      'https://web.whatsapp.com/send?phone=6280012345678',
      'https://whatsapp.com/send?phone=6280012345678',
      'https://WWW.WA.ME/1',
      'http://wa.me/1'
    ]) {
      assert.strictEqual(destinationCarriesPhoneNumber(url), true, url);
    }
  });

  await t.test('look-alike hosts, userinfo URLs and a group invite do not match', () => {
    for (const url of [
      'https://wa.me.evil.test/1',
      'https://notwa.me/1',
      'https://evil.test/?u=https://wa.me/1',
      'https://chat.whatsapp.com/ABCDEFGHIJ',
      'https://form.example.test/'
    ]) {
      assert.strictEqual(destinationCarriesPhoneNumber(url), false, url);
    }
  });

  await t.test('a userinfo URL is judged by its real host (the policy refuses the userinfo itself)', () => {
    assert.strictEqual(destinationCarriesPhoneNumber('https://wa.me@evil.test/'), false);
    assert.deepStrictEqual(evaluateOutboundDestination('https://wa.me@evil.test/', []), {
      allowed: false,
      reason: 'userinfo'
    });
  });

  await t.test('a tel: URL is a number by definition', () => {
    assert.strictEqual(destinationCarriesPhoneNumber('tel:+6280012345678'), true);
  });

  await t.test('an unparsable URL carries no number', () => {
    assert.strictEqual(destinationCarriesPhoneNumber('not a url'), false);
  });

  await t.test('hardened matcher (Story 12.10): encoded path, doubled slash, other case and a trailing dot', () => {
    for (const url of [
      'https://api.whatsapp.com/%73end?phone=6280012345678',
      'https://api.whatsapp.com/%53END?phone=6280012345678',
      'https://whatsapp.com//send?phone=6280012345678',
      'https://whatsapp.com///send/?phone=6280012345678',
      'https://whatsapp.com/%2Fsend?phone=6280012345678',
      'https://whatsapp.com/Send?phone=6280012345678',
      'https://WhatsApp.com/SEND?phone=6280012345678',
      'https://wa.me./6280012345678'
    ]) {
      assert.strictEqual(destinationCarriesPhoneNumber(url), true, url);
    }
    assert.strictEqual(destinationCarriesPhoneNumber('https://whatsapp.com//sender'), false);
  });

  await t.test('a very long run of trailing dots stays fast (linear strip)', () => {
    const started = Date.now();
    const host = `example.test${'.'.repeat(200_000)}`;
    assert.strictEqual(isHostBlocked(host, ['example.test']), true);
    assert.strictEqual(carriesPhoneNumber(`wa.me${'.'.repeat(200_000)}`, '/1'), true);
    assert.strictEqual(carriesPhoneNumber('.'.repeat(200_000), '/1'), false);
    assert.ok(Date.now() - started < 1000);
  });
});
