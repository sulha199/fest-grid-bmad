import test from 'node:test';
import * as assert from 'node:assert';
import { isUuidText, nameBasedUuid } from './name-based-uuid.js';

const DNS_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const OTHER_NAMESPACE = '6ba7b811-9dad-11d1-80b4-00c04fd430c8';

test('nameBasedUuid', async (t) => {
  await t.test('matches the RFC test vector', () => {
    assert.strictEqual(nameBasedUuid(DNS_NAMESPACE, 'www.example.com'), '2ed6657d-e927-568b-95e1-2665a8aea6a2');
  });

  await t.test('is stable for equal input and valid version 5, variant 10xx UUID text', () => {
    const first = nameBasedUuid(OTHER_NAMESPACE, 'a|LINK|b');
    assert.strictEqual(nameBasedUuid(OTHER_NAMESPACE, 'a|LINK|b'), first);
    assert.ok(isUuidText(first));
    assert.strictEqual(first[14], '5');
    assert.ok('89ab'.includes(first[19]));
  });

  await t.test('differs for another namespace or another name', () => {
    const base = nameBasedUuid(DNS_NAMESPACE, 'x');
    assert.notStrictEqual(nameBasedUuid(OTHER_NAMESPACE, 'x'), base);
    assert.notStrictEqual(nameBasedUuid(DNS_NAMESPACE, 'y'), base);
    assert.notStrictEqual(nameBasedUuid(DNS_NAMESPACE, 'X'), base);
  });

  await t.test('a malformed namespace throws', () => {
    assert.throws(() => nameBasedUuid('not-a-uuid', 'x'));
    assert.throws(() => nameBasedUuid('', 'x'));
  });
});
