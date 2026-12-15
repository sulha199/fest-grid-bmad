import { test } from 'node:test';
import assert from 'node:assert';
import { cutText, stripLoneSurrogates } from './cut-text.js';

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

// V8's own check is the oracle for the tests (the project's TypeScript `lib` predates the method).
const wellFormed = (text: string): boolean => (text as unknown as { isWellFormed(): boolean }).isWellFormed();
// Story 11.4 review round 3, patch 2: a lone surrogate the model returns (not one the cut made) must not reach a stored value either.
const HIGH = '\ud83d'; // first half of the emoji U+1F600 (a high surrogate)
const LOW = '\ude00'; // second half (a low surrogate)

test('stripLoneSurrogates removes a lone high one in the middle, a lone low one at the start, and any at the end', () => {
  assert.strictEqual(stripLoneSurrogates(`ab${HIGH}cd`), 'abcd');
  assert.strictEqual(stripLoneSurrogates(`${LOW}abc`), 'abc');
  assert.strictEqual(stripLoneSurrogates(`abc${HIGH}`), 'abc');
  assert.strictEqual(stripLoneSurrogates(`abc${LOW}`), 'abc');
  assert.strictEqual(stripLoneSurrogates(`${LOW}${HIGH}`), '', 'a low then a high is two lone halves, not a pair');
  assert.strictEqual(stripLoneSurrogates(`${HIGH}${HIGH}${LOW}`), HIGH + LOW, 'the first high has no low after it; the second pairs with the low');
  assert.strictEqual(stripLoneSurrogates(`${LOW}${LOW}`), '');
});

test('stripLoneSurrogates keeps a whole emoji, plain text, other non-ASCII text and the replacement character', () => {
  assert.strictEqual(stripLoneSurrogates('ab😀cd'), 'ab😀cd');
  assert.strictEqual(stripLoneSurrogates('😀😀'), '😀😀');
  assert.strictEqual(stripLoneSurrogates('Pelari Ñandú 東京 \ufffd'), 'Pelari Ñandú 東京 \ufffd');
  assert.strictEqual(stripLoneSurrogates(''), '');
  assert.strictEqual(stripLoneSurrogates('plain'), 'plain');
});

test('what stripLoneSurrogates returns is always well formed: JSON.stringify writes no \\ud8xx escape', () => {
  const nasty = [`a${HIGH}b`, `${LOW}b`, `${HIGH}`, `${LOW}${HIGH}`, `${HIGH}${HIGH}😀${LOW}`, `x${LOW}${LOW}${HIGH}y`];
  for (const text of nasty) {
    const clean = stripLoneSurrogates(text);
    assert.ok(wellFormed(clean), JSON.stringify(text));
    assert.ok(!/\\ud[89a-f][0-9a-f]{2}/i.test(JSON.stringify({ value: clean })), JSON.stringify(text));
  }
});

test('cutText strips a lone surrogate anywhere in the text BEFORE it cuts, so the bound counts only what is stored', () => {
  assert.strictEqual(cutText(`ab${HIGH}cdef`, 4), 'abcd');
  assert.strictEqual(cutText(`${LOW}abcdef`, 3), 'abc');
  assert.strictEqual(cutText(`${HIGH}`, 80), '');
  assert.strictEqual(cutText('ab😀cd', 4), 'ab😀');
  assert.strictEqual(cutText(`a${HIGH}${'b'.repeat(100)}`, 80).length, 80);
  assert.ok(wellFormed(cutText(`${'c'.repeat(79)}😀 tail`, 80)));
});
