import test from 'node:test';
import * as assert from 'node:assert';
import { LINK_HUB_HOSTS, LINK_SHORTENER_HOSTS } from './classify-destination-host.js';
import { OUTBOUND_ALLOWED_HOSTS, classifyOutboundHost } from './outbound-host-allow-list.js';
import { REGISTRATION_PLATFORM_HINTS, isHostOrSubdomain } from './select-registration-options.js';

test('the allow list is exactly the owner\'s seven ticketing hosts (answer 14), with a pinned count (growth is the owner decision); every entry carries a reason and a story; nothing is marked provisional', () => {
  assert.deepStrictEqual(
    OUTBOUND_ALLOWED_HOSTS.map((e) => e.host),
    ['aftereo.com', 'artatix.co.id', 'yesplis.com', 'goers.co', 'wootix.id', 'loket.com', 'findtix.id']
  );
  assert.strictEqual(OUTBOUND_ALLOWED_HOSTS.length, 7);
  for (const e of OUTBOUND_ALLOWED_HOSTS) {
    assert.strictEqual('provisional' in e, false);
    assert.doesNotMatch(e.reason, /provisional/i);
    assert.ok(e.reason.length > 10);
    assert.strictEqual(e.story, '12.10');
  }
});

test('entries are lower-case [a-z0-9.-] hosts, no duplicate, no www., no wildcard in the list', () => {
  const hosts = OUTBOUND_ALLOWED_HOSTS.map((e) => e.host);
  assert.strictEqual(new Set(hosts).size, hosts.length);
  for (const h of hosts) {
    assert.match(h, /^[a-z0-9.-]+$/);
    assert.strictEqual(h.startsWith('www.'), false);
  }
  assert.strictEqual(OUTBOUND_ALLOWED_HOSTS.some((e) => e.subdomains === true), false);
});

test('no entry is a link shortener or a link hub (or sits under one), and every entry is a platform hint already named', () => {
  for (const { host } of OUTBOUND_ALLOWED_HOSTS) {
    assert.strictEqual(LINK_SHORTENER_HOSTS.some((c) => isHostOrSubdomain(host, c) || isHostOrSubdomain(c, host)), false);
    assert.strictEqual(LINK_HUB_HOSTS.some((c) => isHostOrSubdomain(host, c) || isHostOrSubdomain(c, host)), false);
    assert.ok(REGISTRATION_PLATFORM_HINTS.includes(host));
  }
});

test('hosts of the removed provisional list are UNLISTED now (eventbrite, tiket.com, kiostix, lu.ma, meetup, peatix, ticketmaster)', () => {
  for (const host of ['eventbrite.com', 'tiket.com', 'kiostix.com', 'lu.ma', 'meetup.com', 'peatix.com', 'ticketmaster.com']) {
    assert.strictEqual(classifyOutboundHost(`https://${host}/e/sample`), 'UNLISTED');
  }
});

test('LISTED for an exact host, ignoring case, www., a trailing dot, port and path', () => {
  assert.strictEqual(classifyOutboundHost('https://loket.com/e/sample'), 'LISTED');
  assert.strictEqual(classifyOutboundHost('https://WWW.Loket.com./e/sample?x=1'), 'LISTED');
  assert.strictEqual(classifyOutboundHost('https://loket.com:8443/'), 'LISTED');
});

test('UNLISTED for look-alikes and for a subdomain of an entry that is not marked subdomains', () => {
  assert.strictEqual(classifyOutboundHost('https://badloket.com/'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('https://loket.com.evil.test/'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('https://sub.loket.com/'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('https://example.test/'), 'UNLISTED');
});

test('UNLISTED for shorteners, hubs, an unparsable URL, another scheme and an empty host', () => {
  assert.strictEqual(classifyOutboundHost('https://bit.ly/abc'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('https://linktr.ee/sample'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('not a url'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('http://loket.com/'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('mailto:someone@example.test'), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('https://./'), 'UNLISTED');
});

test('NUMBER for a destination that carries a phone number, decided by the number matcher and never by the list', () => {
  assert.strictEqual(classifyOutboundHost('https://wa.me/62800000001?text=hello'), 'NUMBER');
  assert.strictEqual(classifyOutboundHost('tel:+62800000001'), 'NUMBER');
});

test('a subdomain matches only an entry marked subdomains: true, on a label boundary', () => {
  const list = [{ host: 'example.test', reason: 'fixture entry with a reason', story: 'test', subdomains: true as const }];
  assert.strictEqual(classifyOutboundHost('https://sub.example.test/x', list), 'LISTED');
  assert.strictEqual(classifyOutboundHost('https://example.test/x', list), 'LISTED');
  assert.strictEqual(classifyOutboundHost('https://badexample.test/x', list), 'UNLISTED');
  assert.strictEqual(classifyOutboundHost('https://example.test.evil.test/x', list), 'UNLISTED');
});
