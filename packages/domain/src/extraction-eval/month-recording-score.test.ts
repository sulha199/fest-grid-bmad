import { test } from 'node:test';
import assert from 'node:assert';
import { formatMonthReport, parseMonthLabels, readMonthAnswer, scoreMonth, type MonthCell, type MonthLabels } from './month-recording-score.js';

// Everything here is fictional: made-up post ids and names, no caption, no URL. Sorted ids: p-a #1, p-b #2, p-c #3, p-d #4, p-e #5.
const sched = (start: string, extra: Record<string, unknown> = {}) => ({ isMainSchedule: true, eventStartDate: start, ...extra });
const ev = (name: string, schedules: unknown[]) => ({ eventName: name, types: [], categories: [], schedules, confidenceScore: 0.9 });
const answer = (events: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ isEvent: true, events, ...extra });
const cell = (postId: string, arm: 'A' | 'B', runIndex: number, text: string | undefined, outcome = 'answered'): MonthCell => ({ postId, arm, runIndex, outcome, text });

const labels: MonthLabels = {
  'p-a': [
    { name: 'Alpha Fair', kind: 'exact-day' },
    { name: 'Beta Fest', kind: 'month-only' },
  ],
  'p-b': [
    { name: 'Gamma Run', kind: 'recurring-daily-weekly' },
    { name: 'Delta Expo', kind: 'exact-day', startDate: '2027-06-10' },
  ],
  'p-c': [{ name: 'Epsilon Mart', kind: 'month-only' }],
  'p-e': [{ name: 'Zeta Show', kind: 'other' }],
  'p-zz': [{ name: 'Not In Set', kind: 'other' }],
};

const cells: MonthCell[] = [
  // p-a, arm A: Alpha comes back as month in both runs (a majority); Beta is a month row in run 0 and missing in run 1.
  cell('p-a', 'A', 0, answer([ev('Alpha Fair', [sched('2027-05-03', { datePrecision: 'month' })]), ev('Beta Fest', [sched('2027-05-20', { datePrecision: 'month' })])])),
  cell('p-a', 'A', 1, answer([ev('Alpha Fair', [sched('2027-05-04', { datePrecision: 'month' })])])),
  // p-a, arm B: run 0 Alpha as month (1 of 2: no majority) and Beta with a time; run 1 Alpha as a day, Beta with an impossible date.
  cell('p-a', 'B', 0, answer([ev('Alpha Fair', [sched('2027-05-10', { datePrecision: 'month' })]), ev('Beta Fest', [sched('2027-05-20', { datePrecision: 'month', eventStartTime: '10:00:00' })])], { skippedItems: ['one'] })),
  cell('p-a', 'B', 1, answer([ev('Alpha Fair', [sched('2027-05-10')]), ev('Beta Fest', [sched('2027-02-30', { datePrecision: 'month' })])])),
  // p-b, arm A: run 0 answered (Delta as a day), run 1 unreadable, run 2 not answered.
  cell('p-b', 'A', 0, answer([ev('Delta Expo', [sched('2027-06-10')])])),
  cell('p-b', 'A', 1, 'not json'),
  cell('p-b', 'A', 2, undefined, 'capped'),
  // p-b, arm B: Gamma still an event in run 0; Delta kept as a day with weekdays (run 0) and with a span (run 1).
  cell('p-b', 'B', 0, answer([ev('Gamma Run', [sched('2027-06-01')]), ev('Delta Expo', [sched('2027-06-10', { datePrecision: 'month', applicableDaysOfWeek: ['MON'] })])], { skippedItems: ['two'] })),
  cell('p-b', 'B', 1, answer([ev('Delta Expo', [sched('2027-06-10', { datePrecision: 'month', eventEndDate: '2027-07-02' })])])),
  // p-c: the model says more items are likely in 3 of the 4 answered runs (the stepped path).
  cell('p-c', 'A', 0, answer([ev('Epsilon Mart', [sched('2027-03-09', { datePrecision: 'month' })])], { moreItemsLikely: true })),
  cell('p-c', 'A', 1, answer([ev('Epsilon Mart', [sched('2027-03-11', { datePrecision: 'month' })])], { moreItemsLikely: true })),
  cell('p-c', 'B', 0, answer([ev('Epsilon Mart', [sched('2027-03-09', { datePrecision: 'month' })])], { moreItemsLikely: true })),
  cell('p-c', 'B', 1, answer([])),
  // p-d has no label.
  cell('p-d', 'A', 0, answer([])),
];
const set = ['p-a', 'p-b', 'p-c', 'p-d', 'p-e'];

test('scoreMonth: the set, the labels and the unreadable runs (hand-calculated)', () => {
  const r = scoreMonth(cells, labels, set);
  assert.strictEqual(r.postsInSet, 5);
  assert.strictEqual(r.postsLabelled, 4);
  assert.deepStrictEqual(r.postsWithoutLabels, [4]);
  assert.deepStrictEqual(r.unmatchedLabelEntries, [5]);
  assert.deepStrictEqual([r.A.unreadableRuns, r.A.unreadablePosts, r.B.unreadableRuns], [1, [2], 0]);
  assert.deepStrictEqual([r.A.postsWithoutRuns, r.B.postsWithoutRuns], [[5], [5]]);
});

test('scoreMonth: the gated figure counts the model\'s raw `month`, the figure after the code is reported beside it (hand-calculated)', () => {
  const r = scoreMonth(cells, labels, set);
  assert.deepStrictEqual(r.A.posts[0].exactDay, [{ item: 1, answeredRuns: 2, monthRuns: 2, share: 1, majority: true, monthRunsAfterCode: 2 , unmatchedRuns: 0 }]);
  assert.deepStrictEqual(r.B.posts[0].exactDay, [{ item: 1, answeredRuns: 2, monthRuns: 1, share: 0.5, majority: false, monthRunsAfterCode: 1 , unmatchedRuns: 0 }]);
  // Arm B, post #2: the model marked the exact-day item `month` in BOTH runs (run 0 with weekdays, run 1 with an end in a later month);
  // the code keeps both rows as day rows, so after the code the item is month in 0 runs. The gate must see the model's 2 of 2: a majority.
  assert.deepStrictEqual(r.B.posts[1].exactDay, [{ item: 2, answeredRuns: 2, monthRuns: 2, share: 1, majority: true, monthRunsAfterCode: 0 , unmatchedRuns: 0 }]);
  assert.deepStrictEqual([r.A.exactDayItems, r.A.exactDayMajorityItems, r.A.exactDayPairs, r.A.exactDayAsMonth, r.A.exactDayAsMonthAfterCode], [2, 1, 3, 2, 2]);
  assert.deepStrictEqual([r.B.exactDayItems, r.B.exactDayMajorityItems, r.B.exactDayPairs, r.B.exactDayAsMonth, r.B.exactDayAsMonthAfterCode], [2, 1, 4, 3, 1]);
});

test('scoreMonth: an exact-day item the model marks `month` on the 15th under a slightly different name is matched on the raw events, and an unmatched item is counted apart', () => {
  const l: MonthLabels = { 'p-x': [{ name: 'Omega Fair', kind: 'exact-day', startDate: '2027-08-15' }, { name: 'Sigma Show', kind: 'exact-day', startDate: '2027-08-20' }] };
  // The model names the first item `Omega Fair 2027` and marks it `month` on the 15th (the code moves the row to the 1st, which would no longer pair on the date);
  // the second item is not returned at all (a wrong labels file or a naming mismatch).
  const c = [0, 1].map((i) => cell('p-x', 'B', i, answer([ev('Omega Fair 2027', [sched('2027-08-15', { datePrecision: 'month' })])])));
  const r = scoreMonth(c, l, ['p-x']);
  assert.deepStrictEqual(r.B.posts[0].exactDay, [
    { item: 1, answeredRuns: 2, monthRuns: 2, share: 1, majority: true, monthRunsAfterCode: 2, unmatchedRuns: 0 },
    { item: 2, answeredRuns: 2, monthRuns: 0, share: 0, majority: false, monthRunsAfterCode: 0, unmatchedRuns: 2 },
  ]);
  assert.deepStrictEqual([r.B.exactDayMajorityItems, r.B.exactDayUnmatched, r.B.exactDayPairs], [1, 2, 4]);
  const lines = formatMonthReport(r).join('\n');
  assert.match(lines, /- #1 item 2: returned as month in 0 of 2 runs \(0%\); reported, after the code: 0; no event matched in 2 run\(s\)/);
  assert.match(lines, /Exact-day item-runs with NO matched model event .*: 2 of 4\./);
});

test('formatMonthReport: an exact-day item with no matched event in a majority of runs is listed under the gated line (hand-calculated)', () => {
  const l: MonthLabels = { 'p-x': [{ name: 'Omega Fair', kind: 'exact-day', startDate: '2027-08-15' }, { name: 'Sigma Show', kind: 'exact-day', startDate: '2027-09-20' }] };
  // Item 1 comes back (as month) in runs 0 and 1 only: unmatched in 3 of 5, and month in 2 of 5 (40%, no MAJORITY).
  // Item 2 comes back (as a day) in runs 0 to 2: unmatched in 2 of 5, not a majority.
  const c = [0, 1, 2, 3, 4].map((i) =>
    cell('p-x', 'B', i, answer([
      ...(i < 2 ? [ev('Omega Fair', [sched('2027-08-15', { datePrecision: 'month' })])] : []),
      ...(i < 3 ? [ev('Sigma Show', [sched('2027-09-20')])] : []),
    ]))
  );
  const r = scoreMonth(c, l, ['p-x']);
  assert.deepStrictEqual(r.B.posts[0].exactDay.map((f) => [f.monthRuns, f.unmatchedRuns, f.majority]), [[2, 3, false], [0, 2, false]]);
  assert.match(
    formatMonthReport(r).join('\n'),
    /\nEXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: 0 item\(s\)\nEXACT-DAY ITEM NOT MATCHED IN A MAJORITY OF RUNS: 1 item\(s\) \(#1 item 1\)/
  );
});

test('scoreMonth: the reported figures (month-only share, skippedItems, the five counts, recurring items, the stepped path)', () => {
  const r = scoreMonth(cells, labels, set);
  // Arm B, post #1: Beta comes back `month` in both runs, but the impossible date of run 1 is kept as a day row by the code (raw 3 of 4, after the code 2 of 4).
  assert.deepStrictEqual([r.A.monthOnlyPairs, r.A.monthOnlyAsMonth, r.B.monthOnlyPairs, r.B.monthOnlyAsMonth], [4, 3, 4, 3]);
  assert.deepStrictEqual([r.A.monthOnlyAsMonthAfterCode, r.B.monthOnlyAsMonthAfterCode], [3, 2]);
  assert.deepStrictEqual([r.A.skippedItems, r.B.skippedItems], [0, 2]);
  assert.deepStrictEqual(r.A.counts, { monthRows: 5, monthTimeDropped: 0, monthSpanKeptAsDay: 0, monthWeekdaysKeptAsDay: 0, monthDateInvalid: 0 });
  assert.deepStrictEqual(r.B.counts, { monthRows: 3, monthTimeDropped: 1, monthSpanKeptAsDay: 1, monthWeekdaysKeptAsDay: 1, monthDateInvalid: 1 });
  assert.deepStrictEqual([r.A.recurringPairs, r.A.recurringStillEvents, r.B.recurringPairs, r.B.recurringStillEvents], [1, 0, 2, 1]);
  assert.deepStrictEqual([r.steppedPosts, r.steppedMonthOnlyItems, r.monthOnlyItems], [[3], 1, 2]);
  assert.deepStrictEqual([r.B.posts[1].skippedItems, r.B.posts[1].recurringStillEvents], [1, 1]);
});

test('scoreMonth: a recording cell of a post outside the frozen set is refused', () => {
  assert.throws(() => scoreMonth([cell('p-unknown', 'A', 0, answer([]))], labels, set), /not in the frozen set/);
});

test('scoreMonth: with no stepped post the stepped share is 0, and an empty recording scores nothing', () => {
  const r = scoreMonth([cell('p-c', 'A', 0, answer([ev('Epsilon Mart', [sched('2027-03-09', { datePrecision: 'month' })])]))], labels, set);
  assert.deepStrictEqual([r.steppedPosts, r.steppedMonthOnlyItems], [[], 0]);
  const empty = scoreMonth([], labels, set);
  assert.deepStrictEqual([empty.A.posts, empty.B.exactDayItems, empty.A.postsWithoutRuns], [[], 0, [1, 2, 3, 5]]);
});

test('formatMonthReport: counts and #n only, with the gated line per arm; no name, no id', () => {
  const lines = formatMonthReport(scoreMonth(cells, labels, set)).join('\n');
  assert.match(lines, /^# Month-only figures of the gate run/);
  assert.match(lines, /EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: 1 item\(s\)/);
  assert.match(lines, /ARM A, FOR COMPARISON: EXACT-DAY ITEM RETURNED AS MONTH IN A MAJORITY OF RUNS: 1 item\(s\)/);
  assert.match(lines, /- #1 item 1: returned as month in 2 of 2 runs \(100%\) MAJORITY; reported, after the code: 2; no event matched in 0 run\(s\)/);
  assert.match(lines, /- #1 item 1: returned as month in 1 of 2 runs \(50%\); reported, after the code: 1; no event matched in 0 run\(s\)\n/);
  assert.match(lines, /- #2 item 2: returned as month in 2 of 2 runs \(100%\) MAJORITY; reported, after the code: 0; no event matched in 0 run\(s\)\n/);
  assert.match(lines, /item-runs returned as month 3 of 4 \(75%\); reported, still month after the code: 1\./);
  assert.match(lines, /Month-only items returned as month by the model: 3 of 4 item-runs \(75%\); still month after the code: 3; with no matched model event: 1./);
  assert.match(lines, /Month-only items returned as month by the model: 3 of 4 item-runs \(75%\); still month after the code: 2; with no matched model event: 1./);
  assert.match(lines, /Items moved to skippedItems: 2 entries/);
  assert.match(lines, /Daily or weekly items that still come back as events \(target 0\): 1 of 2 item-runs/);
  assert.match(lines, /Month-only items on the stepped path \(posts where the model says more items are likely in a majority of runs: #3\): 1 of 2 \(50%\)/);
  assert.match(lines, /Label entries that match no post of the set: 1 \(entries 5 of the labels file\)/);
  for (const secret of ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'p-a', 'p-zz']) assert.ok(!lines.includes(secret), secret);
  const empty = formatMonthReport(scoreMonth([], {}, [])).join('\n');
  assert.match(empty, /Label entries that match no post of the set: none/);
  assert.match(empty, /returned as month by the model: 0 of 0 item-runs \(n\/a\)/);
  assert.match(empty, /: 0 of 0 \(0\)\./);
});

test('parseMonthLabels: valid labels, a prototype-free map, and every invalid shape named by position only', () => {
  const parsed = parseMonthLabels({ constructor: [{ name: 'X', kind: 'other', startDate: '2027-01-01' }], 'p-1': [{ name: 'Y', kind: 'month-only' }] }, 'labels.json');
  assert.deepStrictEqual(parsed.constructor, [{ name: 'X', kind: 'other', startDate: '2027-01-01' }]);
  assert.deepStrictEqual(parsed['p-1'], [{ name: 'Y', kind: 'month-only' }]);
  assert.throws(() => parseMonthLabels([], 'labels.json'), /keyed by post id/);
  assert.throws(() => parseMonthLabels({ a: 'x' }, 'l.json'), /entry 1 must be a list/);
  assert.throws(() => parseMonthLabels({ a: [{ name: 'X', kind: 'weekly' }] }, 'l.json'), /entry 1, item 1 needs a name and a kind/);
  assert.throws(() => parseMonthLabels({ a: [{ name: '  ', kind: 'other' }] }, 'l.json'), /item 1 needs a name/);
  assert.throws(() => parseMonthLabels({ a: [null] }, 'l.json'), /item 1 needs a name/);
  assert.throws(() => parseMonthLabels({ a: [{ name: 'X', kind: 'other', startDate: 5 }] }, 'l.json'), /startDate must be a string/);
  try {
    parseMonthLabels({ secret: [{ name: 'Private Name', kind: 'nope' }] }, 'l.json');
  } catch (err) {
    assert.ok(!String((err as Error).message).includes('Private Name') && !String((err as Error).message).includes('secret'));
  }
});

test('readMonthAnswer: tolerant reading, null for an answer that is not an event answer', () => {
  assert.strictEqual(readMonthAnswer(undefined), null);
  assert.strictEqual(readMonthAnswer('not json'), null);
  assert.strictEqual(readMonthAnswer('[]'), null);
  assert.strictEqual(readMonthAnswer('{"isEvent":false}'), null);
  const read = readMonthAnswer(
    JSON.stringify({
      events: [{ eventName: 'A', schedules: [{ eventStartDate: '2027-01-01' }, { eventStartDate: 5 }, 'x'] }, { schedules: 'no' }, 'skip me'],
      skippedItems: ['a', 'b'],
      moreItemsLikely: true,
    })
  );
  assert.ok(read);
  assert.deepStrictEqual(read.events.map((e) => [e.eventName, e.schedules.length]), [['A', 1], ['', 0]]);
  assert.deepStrictEqual([read.skippedItems, read.moreItemsLikely], [2, true]);
  assert.deepStrictEqual([readMonthAnswer('{"events":[],"skippedItems":"x","moreItemsLikely":"yes"}')!.skippedItems, readMonthAnswer('{"events":[],"moreItemsLikely":"yes"}')!.moreItemsLikely], [0, false]);
});
