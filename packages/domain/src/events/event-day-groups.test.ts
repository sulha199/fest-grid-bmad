import test from 'node:test';
import assert from 'node:assert/strict';
import { groupEventsByDay } from './event-day-groups.js';
import type { SelectableSchedule } from './selectDisplaySchedule.js';

// Story 16.10 (AD-70 rule 3, contracts 6.4 and 8.5, owner 2026-12-30). Fictional fixtures only.

// 2026-06-01 12:00 UTC = 19:00 on 2026-06-01 in Asia/Jakarta (UTC+7).
const NOW = new Date('2026-06-01T12:00:00Z');

function day(id: string, start: string, end: string | null = null, overrides: Partial<SelectableSchedule> = {}): SelectableSchedule {
  return { id, isMainSchedule: false, isDisplay: true, eventStartDate: start, eventEndDate: end, displayStartDate: start, displayEndDate: end, ...overrides };
}
function ev(id: string, schedules: SelectableSchedule[] | null | undefined) {
  return { id, schedules };
}

test('empty input gives no group', () => {
  assert.deepEqual(groupEventsByDay([], NOW, 'UTC'), []);
});

test('neighbours with the same day share a group, in the given order, and rows hold the chosen row of each event', () => {
  const a = ev('a', [day('a1', '2026-06-03', null, { eventStartTime: '10:00' })]);
  const b = ev('b', [day('b1', '2026-06-03', null, { eventStartTime: '12:00' })]);
  const c = ev('c', [day('c1', '2026-06-04')]);
  const groups = groupEventsByDay([a, b, c], NOW, 'UTC');
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].events.map((e) => e.id), ['a', 'b']);
  assert.deepEqual(groups[0].rows.map((r) => r.id), ['a1', 'b1']);
  assert.equal(groups[0].kind, 'day');
  assert.equal(groups[0].date, '2026-06-03');
  assert.equal(groups[1].date, '2026-06-04');
  assert.equal(groups[0].key, 'day:2026-06-03');
});

test('a repeat of a day after another day is a new group with its own key (the function never reorders)', () => {
  const groups = groupEventsByDay(
    [ev('a', [day('a1', '2026-06-03')]), ev('b', [day('b1', '2026-06-04')]), ev('c', [day('c1', '2026-06-03')])],
    NOW,
    'UTC'
  );
  assert.deepEqual(groups.map((g) => g.key), ['day:2026-06-03', 'day:2026-06-04', 'day:2026-06-03#2']);
  assert.deepEqual(groups.map((g) => g.events.map((e) => e.id)), [['a'], ['b'], ['c']]);
});

test('an event with no displayable row is left out, and does not break a run of neighbours', () => {
  const groups = groupEventsByDay(
    [ev('a', [day('a1', '2026-06-03')]), ev('none', null), ev('undef', undefined), ev('empty', []), ev('hidden', [day('h', '2026-06-03', null, { isDisplay: false })]), ev('b', [day('b1', '2026-06-03')])],
    NOW,
    'UTC'
  );
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].events.map((e) => e.id), ['a', 'b']);
});

test('running, today and tomorrow in Asia/Jakarta around local midnight', () => {
  // 17:30 UTC on 2026-06-01 is 00:30 on 2026-06-02 in Jakarta: the viewer's day is already the 2nd.
  const late = new Date('2026-06-01T17:30:00Z');
  const events = [ev('run', [day('r', '2026-06-01', '2026-06-05')]), ev('today', [day('t', '2026-06-02')]), ev('tomorrow', [day('m', '2026-06-03')]), ev('later', [day('l', '2026-06-04')])];
  const groups = groupEventsByDay(events, late, 'Asia/Jakarta');
  assert.deepEqual(groups.map((g) => [g.date, g.isRunning, g.isToday, g.isTomorrow]), [
    ['2026-06-05', true, false, false],
    ['2026-06-02', false, true, false],
    ['2026-06-03', false, false, true],
    ['2026-06-04', false, false, false],
  ]);
  // The same instant in UTC is still the 1st: the 1st is today there.
  const utc = groupEventsByDay(events, late, 'UTC');
  assert.deepEqual(utc.map((g) => [g.date, g.isRunning, g.isToday, g.isTomorrow]), [
    ['2026-06-01', false, true, false],
    ['2026-06-02', false, false, true],
    ['2026-06-03', false, false, false],
    ['2026-06-04', false, false, false],
  ]);
});

test('running events are grouped by END date, not start date (owner, 2026-12-30); "ends today" is flagged', () => {
  const groups = groupEventsByDay(
    [
      ev('a', [day('a1', '2026-05-20', '2026-06-01')]),
      ev('b', [day('b1', '2026-05-28', '2026-06-01')]),
      ev('c', [day('c1', '2026-05-29', '2026-06-05')]),
      ev('d', [day('d1', '2026-06-01', '2026-06-01', { eventStartTime: '10:00' })]),
    ],
    NOW,
    'UTC'
  );
  assert.deepEqual(groups.map((g) => [g.key, g.date, g.isRunning, g.endsToday, g.isToday]), [
    ['running:2026-06-01', '2026-06-01', true, true, false],
    ['running:2026-06-05', '2026-06-05', true, false, false],
    ['day:2026-06-01', '2026-06-01', false, false, true],
  ]);
  assert.deepEqual(groups[0].events.map((e) => e.id), ['a', 'b']);
});

test('an event whose rows all ended is not "still running" and has no running group', () => {
  const groups = groupEventsByDay([ev('e', [day('e1', '2026-05-01', '2026-05-03', { isMainSchedule: true })])], NOW, 'UTC');
  assert.equal(groups[0].isRunning, false);
  assert.equal(groups[0].endsToday, false);
  assert.equal(groups[0].key, 'day:2026-05-01');
});

test('a zone west of UTC: the viewer is still on the previous day', () => {
  // 03:00 UTC on 2026-06-02 is 20:00 on 2026-06-01 in Los Angeles (UTC-7).
  const groups = groupEventsByDay([ev('a', [day('a1', '2026-06-01')]), ev('b', [day('b1', '2026-06-02')])], new Date('2026-06-02T03:00:00Z'), 'America/Los_Angeles');
  assert.deepEqual(groups.map((g) => [g.isToday, g.isTomorrow]), [[true, false], [false, true]]);
});

test('tomorrow is the next calendar day across a month and a year end', () => {
  const groups = groupEventsByDay([ev('a', [day('a1', '2027-01-01')])], new Date('2026-12-31T05:00:00Z'), 'UTC');
  assert.equal(groups[0].isTomorrow, true);
});

test('a month-only row stands under its month, after the dated rows of that month, and is never running, today or tomorrow', () => {
  const month = day('m1', '2026-06-01', '2026-06-30', { datePrecision: 'month' });
  const groups = groupEventsByDay([ev('d', [day('d1', '2026-06-02')]), ev('m', [month]), ev('n', [day('n1', '2026-06-01', '2026-06-30', { datePrecision: 'month' })])], NOW, 'UTC');
  assert.deepEqual(groups.map((g) => [g.kind, g.date, g.isRunning, g.isToday, g.isTomorrow]), [
    ['day', '2026-06-02', false, false, true],
    ['month', '2026-06-01', false, false, false],
  ]);
  assert.deepEqual(groups[1].events.map((e) => e.id), ['m', 'n']);
});

test('a month row whose display start is in the same month groups by that month', () => {
  const groups = groupEventsByDay([ev('m', [day('m1', '2026-07-01', '2026-07-31', { datePrecision: 'month', displayStartDate: '2026-07-31', displayEndDate: '2026-07-31' })])], NOW, 'UTC');
  assert.equal(groups[0].date, '2026-07-01');
});

test('a dummy row is dated by its display date and the group row is that row', () => {
  const registration = day('reg', '2026-06-20', null, { displayStartDate: '2026-06-05', displayEndDate: '2026-06-05' });
  const groups = groupEventsByDay([ev('a', [registration])], NOW, 'UTC');
  assert.equal(groups[0].date, '2026-06-05');
  assert.equal(groups[0].rows[0].id, 'reg');
});

test('the heading row is the sort row even when another row is also upcoming', () => {
  const early = day('early', '2026-06-04', null, { eventStartTime: '09:00' });
  const late = day('late', '2026-06-10');
  const groups = groupEventsByDay([ev('a', [late, early])], NOW, 'UTC');
  assert.equal(groups[0].date, '2026-06-04');
  assert.equal(groups[0].rows[0].id, 'early');
});
