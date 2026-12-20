import test from 'node:test';
import * as assert from 'node:assert';
import {
  DESTINATION_KINDS,
  LINK_HUB_HOSTS,
  LINK_SHORTENER_HOSTS,
  classifyDestinationHost
} from './classify-destination-host.js';
import { REGISTRATION_PLATFORM_HINTS } from './select-registration-options.js';

test('DESTINATION_KINDS is exactly DIRECT, SHORTENER, LINK_HUB', () => {
  assert.deepStrictEqual([...DESTINATION_KINDS], ['DIRECT', 'SHORTENER', 'LINK_HUB']);
});

test('the two host lists', async (t) => {
  await t.test('LINK_SHORTENER_HOSTS is pinned exactly (order and content)', () => {
    assert.deepStrictEqual(
      [...LINK_SHORTENER_HOSTS],
      ['bit.ly', 's.id', 'tinyurl.com', 'twb.nz', 'is.gd', 't.ly', 'cutt.ly', 'rebrand.ly', 'rb.gy', 'shorturl.at', 'ow.ly']
    );
  });

  await t.test('LINK_HUB_HOSTS is pinned exactly (order and content)', () => {
    assert.deepStrictEqual(
      [...LINK_HUB_HOSTS],
      ['linktr.ee', 'linktree.com', 'lynk.id', 'beacons.ai', 'bio.link', 'lnk.bio', 'taplink.cc']
    );
  });

  await t.test('every entry is a bare lower-case host: no scheme, path, www. or duplicate; the lists share no entry', () => {
    const all = [...LINK_SHORTENER_HOSTS, ...LINK_HUB_HOSTS];
    for (const entry of all) {
      assert.strictEqual(entry, entry.toLowerCase());
      assert.ok(!/[/:?#\s]/.test(entry), `${entry} has a scheme, path or space`);
      assert.ok(!entry.startsWith('www.'), `${entry} starts with www.`);
    }
    assert.strictEqual(new Set(all).size, all.length);
  });
});

test('classifyDestinationHost', async (t) => {
  await t.test('every shortener host is SHORTENER', () => {
    for (const host of LINK_SHORTENER_HOSTS) {
      assert.strictEqual(classifyDestinationHost(host), 'SHORTENER', host);
    }
  });

  await t.test('every link hub host is LINK_HUB', () => {
    for (const host of LINK_HUB_HOSTS) {
      assert.strictEqual(classifyDestinationHost(host), 'LINK_HUB', host);
    }
  });

  await t.test('a subdomain of a listed host matches', () => {
    assert.strictEqual(classifyDestinationHost(`go.${LINK_SHORTENER_HOSTS[0]}`), 'SHORTENER');
    assert.strictEqual(classifyDestinationHost(`some-name.${LINK_HUB_HOSTS[0]}`), 'LINK_HUB');
  });

  await t.test('a www. prefix matches', () => {
    assert.strictEqual(classifyDestinationHost(`www.${LINK_SHORTENER_HOSTS[2]}`), 'SHORTENER');
    assert.strictEqual(classifyDestinationHost(`www.${LINK_HUB_HOSTS[1]}`), 'LINK_HUB');
  });

  await t.test('upper-case input matches', () => {
    assert.strictEqual(classifyDestinationHost(LINK_SHORTENER_HOSTS[0].toUpperCase()), 'SHORTENER');
    assert.strictEqual(classifyDestinationHost(LINK_HUB_HOSTS[0].toUpperCase()), 'LINK_HUB');
  });

  await t.test('a trailing dot does not hide the host', () => {
    assert.strictEqual(classifyDestinationHost(`${LINK_SHORTENER_HOSTS[0]}.`), 'SHORTENER');
    assert.strictEqual(classifyDestinationHost(`${LINK_HUB_HOSTS[0]}...`), 'LINK_HUB');
  });

  await t.test('surrounding whitespace is ignored', () => {
    assert.strictEqual(classifyDestinationHost(`  ${LINK_SHORTENER_HOSTS[0]}\n`), 'SHORTENER');
  });

  await t.test('near miss: a longer host that ends with a listed name without a dot is DIRECT', () => {
    assert.strictEqual(classifyDestinationHost(`not${LINK_SHORTENER_HOSTS[0]}`), 'DIRECT');
    assert.strictEqual(classifyDestinationHost(`xs.id`), 'DIRECT');
    assert.strictEqual(classifyDestinationHost(`not${LINK_HUB_HOSTS[0]}`), 'DIRECT');
  });

  await t.test('near miss: a listed name inside another host is DIRECT', () => {
    assert.strictEqual(classifyDestinationHost(`${LINK_SHORTENER_HOSTS[0]}.example.test`), 'DIRECT');
    assert.strictEqual(classifyDestinationHost(`${LINK_HUB_HOSTS[0]}.example.test`), 'DIRECT');
  });

  await t.test('an ordinary fictional host is DIRECT', () => {
    assert.strictEqual(classifyDestinationHost('tickets.example.test'), 'DIRECT');
  });

  await t.test('a registration platform host is DIRECT', () => {
    for (const host of REGISTRATION_PLATFORM_HINTS) {
      assert.strictEqual(classifyDestinationHost(host), 'DIRECT', host);
    }
  });

  await t.test('an IP literal and localhost are DIRECT', () => {
    assert.strictEqual(classifyDestinationHost('192.0.2.1'), 'DIRECT');
    assert.strictEqual(classifyDestinationHost('localhost'), 'DIRECT');
  });

  await t.test('null, undefined, empty, blank and a lone dot are DIRECT', () => {
    assert.strictEqual(classifyDestinationHost(null), 'DIRECT');
    assert.strictEqual(classifyDestinationHost(undefined), 'DIRECT');
    assert.strictEqual(classifyDestinationHost(''), 'DIRECT');
    assert.strictEqual(classifyDestinationHost('   '), 'DIRECT');
    assert.strictEqual(classifyDestinationHost('.'), 'DIRECT');
  });
});
