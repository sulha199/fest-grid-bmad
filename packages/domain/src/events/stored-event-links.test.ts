import test from 'node:test';
import * as assert from 'node:assert';
import { readStoredEventLinks } from './stored-event-links.js';

const LINKS = [
  { url: 'https://a.example.test/', label: 'First' },
  { url: 'https://b.example.test/' }
];

test('readStoredEventLinks (BUG-063)', async (t) => {
  await t.test('an array is used as is, order kept', () => {
    assert.deepStrictEqual(readStoredEventLinks(LINKS), LINKS);
  });

  await t.test('a JSON string (one level of double encoding)', () => {
    assert.deepStrictEqual(readStoredEventLinks(JSON.stringify(LINKS)), LINKS);
  });

  await t.test('a doubly encoded string (a second unwrap)', () => {
    assert.deepStrictEqual(readStoredEventLinks(JSON.stringify(JSON.stringify(LINKS))), LINKS);
  });

  await t.test('a string encoded three times is not unwrapped further', () => {
    assert.deepStrictEqual(readStoredEventLinks(JSON.stringify(JSON.stringify(JSON.stringify(LINKS)))), []);
  });

  await t.test('null, undefined, numbers, objects and unparsable strings give []', () => {
    for (const value of [null, undefined, 5, true, { url: 'https://a.example.test/' }, 'not json', '', '"just a string"', '{"a":1}']) {
      assert.deepStrictEqual(readStoredEventLinks(value), [], String(value));
    }
  });

  await t.test('entries without a non-empty string url are dropped', () => {
    assert.deepStrictEqual(
      readStoredEventLinks([null, 'x', 7, [], {}, { url: 7 }, { url: '' }, { label: 'no url' }, { url: 'https://a.example.test/' }]),
      [{ url: 'https://a.example.test/' }]
    );
  });

  await t.test('a non-string label becomes absent and an empty string label stays', () => {
    assert.deepStrictEqual(
      readStoredEventLinks([
        { url: 'https://a.example.test/', label: 5 },
        { url: 'https://b.example.test/', label: null },
        { url: 'https://c.example.test/', label: '' }
      ]),
      [{ url: 'https://a.example.test/' }, { url: 'https://b.example.test/' }, { url: 'https://c.example.test/', label: '' }]
    );
  });

  await t.test('unknown keys are not copied', () => {
    assert.deepStrictEqual(readStoredEventLinks([{ url: 'https://a.example.test/', extra: 1 }]), [{ url: 'https://a.example.test/' }]);
  });
});
