import test from 'node:test';
import * as assert from 'node:assert';
import { previewDerivedFields } from './build-reextraction-preview.js';

// Story 11.13, AC 11: the preview computes the flags and the highlight with the pure functions, from list positions, and writes nothing.
test('previewDerivedFields: isMain is the earliest flagged row, isDisplay is the flag, highlight and items are composed', () => {
  const result = previewDerivedFields(['PERFORMANCE'], [
    { title: 'Konser B', eventStartDate: '2090-02-02', performers: ['Band A', 'Band B'] },
    { title: 'Konser A', eventStartDate: '2090-02-01', eventEndDate: '2090-02-01', performers: ['Band A'] },
  ]);
  assert.deepStrictEqual(result.schedules.map((s) => [s.isMain, s.isDisplay]), [[false, true], [true, true]]);
  // Two named rows with performers within 7 days form the programme item (AC 7), before the type ladder.
  assert.strictEqual(result.highlight, 'Program (2): Konser A, Konser B');
  assert.deepStrictEqual(result.highlightItems, ['Program (2): Konser A, Konser B', 'Penampil (2): Band A, Band B']);
  assert.strictEqual(result.schedules[1].endDate, '2090-02-01');
});

test('previewDerivedFields: no types, no schedules and missing fields are safe', () => {
  const empty = previewDerivedFields(null, []);
  assert.deepStrictEqual(empty, { highlight: null, highlightItems: [], schedules: [] });
  const sparse = previewDerivedFields(undefined, [{ eventStartDate: '2090-01-01' }]);
  assert.deepStrictEqual(sparse.schedules, [{ title: null, startDate: '2090-01-01', endDate: null, isMain: true, isDisplay: true }]);
  assert.strictEqual(sparse.highlight, null);
});

test('previewDerivedFields: a row with no start date is neither main nor flagged and does not take the main row from a dated row', () => {
  const result = previewDerivedFields(['PERFORMANCE'], [
    { title: 'Tanpa tanggal', eventStartDate: null, performers: ['Band X'] },
    { title: 'Konser', eventStartDate: '2090-03-01', performers: ['Band A'] },
    { title: 'Kosong', eventStartDate: '' },
  ]);
  assert.deepStrictEqual(result.schedules.map((s) => [s.isMain, s.isDisplay]), [[false, false], [true, true], [false, false]]);
  assert.deepStrictEqual(result.highlightItems, ['Penampil: Band A']);
});

test('previewDerivedFields: flags are matched to rows by id, whatever the order the rows are given in', () => {
  const result = previewDerivedFields(null, [
    { eventStartDate: '2090-05-09' },
    { eventStartDate: '2090-05-01' },
    { eventStartDate: '2090-05-05' },
  ]);
  assert.deepStrictEqual(result.schedules.map((s) => s.isMain), [false, true, false]);
});
