import { test } from 'node:test';
import assert from 'node:assert';
import { matchExtractedSchedulesToRows } from './match-extracted-schedules.js';

// All titles and dates are made up.
const row = (id: string, title: string | null, eventStartDate: string | null) => ({ id, title, eventStartDate });
const sched = (index: number, title: string | null, eventStartDate: string | null) => ({ index, title, eventStartDate });

test('one row and one schedule on a date pair without looking at the title', () => {
  const result = matchExtractedSchedulesToRows([row('r1', 'Alpha day', '2031-01-10')], [sched(0, 'Something else', '2031-01-10')]);
  assert.deepStrictEqual(result, { pairs: [{ rowId: 'r1', scheduleIndex: 0 }], ambiguous: 0, unmatched: 0 });
});

test('two rows on a date are told apart by title', () => {
  const rows = [row('r1', 'Morning workshop', '2031-01-10'), row('r2', 'Evening concert', '2031-01-10')];
  const result = matchExtractedSchedulesToRows(rows, [sched(0, 'Evening concert', '2031-01-10'), sched(1, 'Morning workshop', '2031-01-10')]);
  assert.deepStrictEqual(result.pairs, [
    { rowId: 'r1', scheduleIndex: 1 },
    { rowId: 'r2', scheduleIndex: 0 },
  ]);
  assert.strictEqual(result.ambiguous, 0);
});

test('the input order does not change the result', () => {
  const rows = [row('r1', 'Morning workshop', '2031-01-10'), row('r2', 'Evening concert', '2031-01-10')];
  const items = [sched(0, 'Evening concert', '2031-01-10'), sched(1, 'Morning workshop', '2031-01-10')];
  assert.deepStrictEqual(matchExtractedSchedulesToRows(rows, items), matchExtractedSchedulesToRows([...rows].reverse(), [...items].reverse()));
});

test('an unclear title is skipped and counted as ambiguous', () => {
  const rows = [row('r1', 'Open day', '2031-01-10'), row('r2', 'Open day', '2031-01-10')];
  const result = matchExtractedSchedulesToRows(rows, [sched(0, 'Open day', '2031-01-10')]);
  assert.deepStrictEqual(result, { pairs: [], ambiguous: 1, unmatched: 0 });
});

test('a title that resembles no row is ambiguous, also with missing titles', () => {
  const rows = [row('r1', null, '2031-01-10'), row('r2', 'Evening concert', '2031-01-10')];
  const result = matchExtractedSchedulesToRows(rows, [sched(0, null, '2031-01-10')]);
  assert.deepStrictEqual(result, { pairs: [], ambiguous: 1, unmatched: 0 });
});

test('two schedules competing for one row are both ambiguous', () => {
  const result = matchExtractedSchedulesToRows([row('r1', 'Open day', '2031-01-10')], [sched(0, 'Open day', '2031-01-10'), sched(1, 'Open day', '2031-01-10')]);
  assert.deepStrictEqual(result, { pairs: [], ambiguous: 2, unmatched: 0 });
});

test('a date with no stored row, or no start date on either side, is unmatched', () => {
  const rows = [row('r1', 'Open day', '2031-01-10'), row('r2', 'No date', null)];
  const result = matchExtractedSchedulesToRows(rows, [sched(0, 'Open day', '2031-02-01'), sched(1, 'No date', null)]);
  assert.deepStrictEqual(result, { pairs: [], ambiguous: 0, unmatched: 2 });
});
