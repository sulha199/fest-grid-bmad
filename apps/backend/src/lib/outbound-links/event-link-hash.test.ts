import test from 'node:test';
import * as assert from 'node:assert';
import {
  deriveEventLinkHash,
  findEventLinkByHash,
  getLinkIdSecret,
  resetLinkIdSecretLogForTests
} from './event-link-hash.js';

// The secret below is a fixed fictitious string for these tests only.
const SECRET = 'test-only-fictitious-secret-0123456789';
const EVENT = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const OTHER_EVENT = '4f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

function withSecret<T>(value: string | undefined, run: () => T): T {
  const original = process.env.LINK_ID_HMAC_SECRET;
  if (value === undefined) delete process.env.LINK_ID_HMAC_SECRET;
  else process.env.LINK_ID_HMAC_SECRET = value;
  try {
    return run();
  } finally {
    if (original === undefined) delete process.env.LINK_ID_HMAC_SECRET;
    else process.env.LINK_ID_HMAC_SECRET = original;
  }
}

test('deriveEventLinkHash is 22 base64url characters and stable', () => {
  const hash = deriveEventLinkHash(SECRET, EVENT, 'https://a.example.test/');
  assert.match(hash, /^[A-Za-z0-9_-]{22}$/);
  assert.strictEqual(hash, deriveEventLinkHash(SECRET, EVENT, 'https://a.example.test/'));
  assert.strictEqual(hash, deriveEventLinkHash(SECRET, EVENT.toUpperCase(), 'https://a.example.test/'));
});

test('deriveEventLinkHash differs for another event, URL or secret', () => {
  const base = deriveEventLinkHash(SECRET, EVENT, 'https://a.example.test/');
  assert.notStrictEqual(base, deriveEventLinkHash(SECRET, OTHER_EVENT, 'https://a.example.test/'));
  assert.notStrictEqual(base, deriveEventLinkHash(SECRET, EVENT, 'http://a.example.test/'));
  assert.notStrictEqual(base, deriveEventLinkHash(`${SECRET}x`, EVENT, 'https://a.example.test/'));
});

test('findEventLinkByHash finds the matching stored link and refuses a wrong value or a wrong length', () => {
  const links = [{ url: 'https://a.example.test/' }, { url: 'http://b.example.test/', label: 'B' }];
  const hash = deriveEventLinkHash(SECRET, EVENT, links[1].url);
  assert.deepStrictEqual(findEventLinkByHash(SECRET, EVENT, links, hash), links[1]);
  assert.strictEqual(findEventLinkByHash(SECRET, EVENT, links, hash.slice(0, 21) + (hash.endsWith('A') ? 'B' : 'A')), null);
  assert.strictEqual(findEventLinkByHash(SECRET, EVENT, links, hash.slice(1)), null);
  assert.strictEqual(findEventLinkByHash(SECRET, OTHER_EVENT, links, hash), null);
  assert.strictEqual(findEventLinkByHash(SECRET, EVENT, [], hash), null);
});

test('getLinkIdSecret returns a long enough secret', () => {
  assert.strictEqual(withSecret(SECRET, () => getLinkIdSecret()), SECRET);
});

test('getLinkIdSecret refuses a missing, empty or short secret and logs once per process, never the value', () => {
  resetLinkIdSecretLogForTests();
  const original = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => {
    lines.push(args.map(String).join(' '));
  };
  try {
    assert.strictEqual(withSecret(undefined, () => getLinkIdSecret()), null);
    assert.strictEqual(withSecret('', () => getLinkIdSecret()), null);
    assert.strictEqual(withSecret('short-secret-value', () => getLinkIdSecret()), null);
  } finally {
    console.error = original;
  }
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /link_id_secret_missing/);
  assert.ok(!lines[0].includes('short-secret-value'));
  resetLinkIdSecretLogForTests();
});
