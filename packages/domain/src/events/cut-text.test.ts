import { test } from 'node:test';
import assert from 'node:assert';
import { cutText } from './cut-text.js';

test('cutText cuts like slice for plain text and leaves a short text alone', () => {
  assert.strictEqual(cutText('abcdef', 3), 'abc');
  assert.strictEqual(cutText('abc', 3), 'abc');
  assert.strictEqual(cutText('', 3), '');
  assert.strictEqual(cutText('abc', 0), '');
});

test('cutText drops a high surrogate left at the end of the cut, and keeps a whole emoji', () => {
  // '😀' is two UTF-16 units: a cut after the first unit would leave a lone high surrogate.
  assert.strictEqual(cutText('ab😀cd', 3), 'ab');
  assert.strictEqual(cutText('ab😀cd', 4), 'ab😀');
  assert.strictEqual(cutText('😀', 1), '');
  // A lone high surrogate the model itself returned at the end is dropped too.
  assert.strictEqual(cutText('ab\ud83d', 5), 'ab');
});
