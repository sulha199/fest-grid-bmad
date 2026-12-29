import { test } from 'node:test';
import assert from 'node:assert';
import { buildSeriesKey, organizersMatch, seriesKeysLink } from './series-key.js';

test('buildSeriesKey lowers case, folds accents and drops punctuation', () => {
  assert.strictEqual(buildSeriesKey('  Café Jazz, Night!  '), 'cafe jazz night');
  assert.strictEqual(buildSeriesKey(''), '');
  assert.strictEqual(buildSeriesKey('!!!'), '');
  assert.strictEqual(buildSeriesKey('Solo'), 'solo');
});

test('buildSeriesKey removes a year, also after a hyphen, and keeps other numbers', () => {
  assert.strictEqual(buildSeriesKey('Rama Run 2026'), 'rama run');
  assert.strictEqual(buildSeriesKey('Rama Run-2026'), 'rama run');
  assert.strictEqual(buildSeriesKey('Rama Run 5K'), 'rama run 5k');
  assert.strictEqual(buildSeriesKey('Rama 12345'), 'rama 12345');
  assert.strictEqual(buildSeriesKey('Rama 1899'), 'rama 1899');
});

test('buildSeriesKey removes "ke-N" and edition or episode numbers with their keyword', () => {
  assert.strictEqual(buildSeriesKey('Festival Rama ke-5'), 'festival rama');
  assert.strictEqual(buildSeriesKey('Festival Rama Edisi 3'), 'festival rama');
  assert.strictEqual(buildSeriesKey('Rama Talks Episode Four'), 'rama talks');
  assert.strictEqual(buildSeriesKey('Rama Talks Vol. IV'), 'rama talks');
  assert.strictEqual(buildSeriesKey('Rama Talks Season'), 'rama talks season');
  assert.strictEqual(buildSeriesKey('Rama Talks Season Final'), 'rama talks season final');
});

test('buildSeriesKey turns number words and Roman numerals into digits, in both languages', () => {
  assert.strictEqual(buildSeriesKey('Rama One'), 'rama 1');
  assert.strictEqual(buildSeriesKey('Rama 1'), 'rama 1');
  assert.strictEqual(buildSeriesKey('Rama Satu'), 'rama 1');
  assert.strictEqual(buildSeriesKey('Rama Sepuluh'), 'rama 10');
  assert.strictEqual(buildSeriesKey('Rama Ten'), 'rama 10');
  assert.strictEqual(buildSeriesKey('Rama III'), 'rama 3');
  assert.strictEqual(buildSeriesKey('Rama IX'), 'rama 9');
  // The single-letter numerals map too (Task 1.1, AD-63 Rule 3): "Run X" and "Run 10" are one series.
  assert.strictEqual(buildSeriesKey('Rama I'), 'rama 1');
  assert.strictEqual(buildSeriesKey('Rama V'), 'rama 5');
  assert.strictEqual(buildSeriesKey('Rama X'), 'rama 10');
  assert.strictEqual(buildSeriesKey('Rama Run X'), buildSeriesKey('Rama Run 10'));
});

test('buildSeriesKey joins a hyphen between a letter and a digit, in both orders', () => {
  assert.strictEqual(buildSeriesKey('Rama X-99'), buildSeriesKey('Rama X99'));
  assert.strictEqual(buildSeriesKey('Rama 99-X'), buildSeriesKey('Rama 99X'));
  assert.strictEqual(buildSeriesKey('K-Pop Night'), 'k pop night');
});

test('buildSeriesKey keeps the venue name', () => {
  assert.strictEqual(buildSeriesKey('Promo Sale at Mall Rama'), 'promo sale at mall rama');
  assert.notStrictEqual(buildSeriesKey('Promo Sale Mall Rama'), buildSeriesKey('Promo Sale Mall Sinta'));
});

test('seriesKeysLink: equal, contained as a set of words, none', () => {
  assert.strictEqual(seriesKeysLink('rama run', 'rama run'), 'equal');
  assert.strictEqual(seriesKeysLink('rama run', 'grand rama city run'), 'contained');
  assert.strictEqual(seriesKeysLink('grand rama city run', 'run rama'), 'contained');
  assert.strictEqual(seriesKeysLink('rama run', 'sinta run'), 'none');
  // A shorter key of one word is never contained.
  assert.strictEqual(seriesKeysLink('run', 'rama run'), 'none');
  assert.strictEqual(seriesKeysLink('rama run', 'run'), 'none');
  // Same single word is equal.
  assert.strictEqual(seriesKeysLink('jazz', 'jazz'), 'equal');
  assert.strictEqual(seriesKeysLink('', 'rama run'), 'none');
  assert.strictEqual(seriesKeysLink('rama run', null), 'none');
  assert.strictEqual(seriesKeysLink(undefined, undefined), 'none');
});

test('organizersMatch: every word of one is in the other, or the letters are the same', () => {
  assert.strictEqual(organizersMatch('Rama Org', 'Rama Org Indonesia'), true);
  assert.strictEqual(organizersMatch('Rama Org Indonesia', 'rama org'), true);
  assert.strictEqual(organizersMatch('Rama Org', 'ramaorg'), true);
  assert.strictEqual(organizersMatch('Sinta Org', 'Rama Org'), false);
  assert.strictEqual(organizersMatch('', 'Rama Org'), false);
  assert.strictEqual(organizersMatch('Rama Org', null), false);
  assert.strictEqual(organizersMatch(undefined, undefined), false);
  assert.strictEqual(organizersMatch('Café Rama', 'cafe rama'), true);
});
