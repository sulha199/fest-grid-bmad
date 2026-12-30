import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEventSortDay } from './event-sort-day.js';
import type { SelectableSchedule } from './selectDisplaySchedule.js';

// Story 16.2 (AD-70 rule 3, contracts 6.4).

const NOW = new Date('2026-06-01T12:00:00Z');

function flagged(id: string, start: string, end: string | null, overrides: Partial<SelectableSchedule> = {}): SelectableSchedule {
  return { id, isMainSchedule: false, isDisplay: true, eventStartDate: start, eventEndDate: end, displayStartDate: start, displayEndDate: end, ...overrides };
}

test('no schedules, or only hidden ones, give null', () => {
  assert.equal(resolveEventSortDay(null, NOW, 'UTC'), null);
  assert.equal(resolveEventSortDay(undefined, NOW, 'UTC'), null);
  assert.equal(resolveEventSortDay([], NOW, 'UTC'), null);
  assert.equal(resolveEventSortDay([flagged('hidden', '2026-07-01', null, { isDisplay: false })], NOW, 'UTC'), null);
});

test('a timed day row: its date, its time as HH:MM:SS and the key', () => {
  const day = resolveEventSortDay([flagged('a', '2026-07-01', null, { eventStartTime: '18:30:00.250' })], NOW, 'UTC');
  assert.deepEqual(day, { kind: 'day', date: '2026-07-01', startTime: '18:30:00', isRunning: false, endDate: null, sortKey: '1|2026-07-01T18:30:00.250000' });
});

test('HH:MM gives the same key as HH:MM:SS', () => {
  const short = resolveEventSortDay([flagged('a', '2026-07-01', null, { eventStartTime: '18:30' })], NOW, 'UTC');
  const long = resolveEventSortDay([flagged('a', '2026-07-01', null, { eventStartTime: '18:30:00' })], NOW, 'UTC');
  assert.equal(short?.sortKey, long?.sortKey);
  assert.equal(short?.startTime, '18:30:00');
});

test('an untimed day row (or unreadable time) has no startTime and sorts after the timed rows of its day', () => {
  const none = resolveEventSortDay([flagged('a', '2026-07-01', null)], NOW, 'UTC');
  assert.deepEqual(none, { kind: 'day', date: '2026-07-01', startTime: null, isRunning: false, endDate: null, sortKey: '1|2026-07-01T23:59:59.999998' });
  const garbage = resolveEventSortDay([flagged('a', '2026-07-01', null, { eventStartTime: 'later' })], NOW, 'UTC');
  assert.equal(garbage?.startTime, null);
  const timed = resolveEventSortDay([flagged('b', '2026-07-01', null, { eventStartTime: '23:59:59' })], NOW, 'UTC');
  assert.ok((timed?.sortKey ?? '') < (none?.sortKey ?? ''));
});

test('a month row: date is its first day, no startTime, the key is its last day plus the month marker', () => {
  const month = resolveEventSortDay(
    [flagged('m', '2026-07-01', '2026-07-31', { datePrecision: 'month', eventStartTime: '10:00:00' })],
    NOW,
    'UTC'
  );
  assert.deepEqual(month, { kind: 'month', date: '2026-07-01', startTime: null, isRunning: false, endDate: null, sortKey: '1|2026-07-31T23:59:59.999999' });
});

test('the date is the DISPLAY start date, not the real one', () => {
  // a registration window: the display start date is the window end
  const reg = flagged('r', '2026-07-01', '2026-07-05', { displayStartDate: '2026-07-05', displayEndDate: null, eventStartTime: '09:00' });
  assert.equal(resolveEventSortDay([reg], NOW, 'UTC')?.date, '2026-07-05');
});

test('the viewer day decides which schedule the event stands under (Asia/Jakarta around local midnight)', () => {
  const schedules = [flagged('ended', '2026-06-01', '2026-06-01', { eventStartTime: '09:00' }), flagged('next', '2026-06-02', '2026-06-02', { eventStartTime: '10:00' })];
  assert.equal(resolveEventSortDay(schedules, new Date('2026-06-01T16:59:59Z'), 'Asia/Jakarta')?.date, '2026-06-01');
  assert.equal(resolveEventSortDay(schedules, new Date('2026-06-01T17:00:00Z'), 'Asia/Jakarta')?.date, '2026-06-02');
});

test('real-date rows (no isDisplay) are read from the real dates', () => {
  const plain: SelectableSchedule = { id: 'p', isMainSchedule: true, eventStartDate: '2026-07-03', eventStartTime: '07:00:00' };
  assert.deepEqual(resolveEventSortDay([plain], NOW, 'UTC'), { kind: 'day', date: '2026-07-03', startTime: '07:00:00', isRunning: false, endDate: null, sortKey: '1|2026-07-03T07:00:00.000000' });
});

test('an invalid zone is read as the UTC day', () => {
  const schedules = [flagged('a', '2026-06-01', '2026-06-01')];
  assert.equal(resolveEventSortDay(schedules, new Date('2026-06-01T12:00:00Z'), 'Not/AZone')?.date, '2026-06-01');
});

test('a running event (started before the viewer day, not ended) is keyed by its END date and sorts above every other key', () => {
  const running = resolveEventSortDay([flagged('r', '2026-05-28', '2026-06-04', { eventStartTime: '09:00' })], NOW, 'UTC');
  assert.equal(running?.isRunning, true);
  assert.equal(running?.endDate, '2026-06-04');
  assert.equal(running?.sortKey, '0|2026-06-04|2026-05-28T09:00:00.000000');
  const later = resolveEventSortDay([flagged('r2', '2026-05-01', '2026-06-10')], NOW, 'UTC');
  const today = resolveEventSortDay([flagged('t', '2026-06-01', '2026-06-01', { eventStartTime: '00:00' })], NOW, 'UTC');
  assert.ok((running?.sortKey ?? '') < (later?.sortKey ?? ''), 'the soonest end first');
  assert.ok((later?.sortKey ?? '') < (today?.sortKey ?? ''), 'running above today');
});

test('a multi-day event that starts today, a month row and an ended event are not running', () => {
  assert.equal(resolveEventSortDay([flagged('a', '2026-06-01', '2026-06-05')], NOW, 'UTC')?.isRunning, false);
  const month = resolveEventSortDay([flagged('m', '2026-05-01', '2026-06-30', { datePrecision: 'month' })], NOW, 'UTC');
  assert.equal(month?.isRunning, false);
  assert.equal(month?.endDate, null);
  const ended = resolveEventSortDay([flagged('e', '2026-05-01', '2026-05-03', { isMainSchedule: true })], NOW, 'UTC');
  assert.equal(ended?.isRunning, false, 'every row ended: the fallback main row is not running');
  assert.equal(ended?.sortKey.startsWith('1|'), true);
});

test('a row ending on the viewer day is still running; a day later it is not (Asia/Jakarta midnight)', () => {
  const schedules = [flagged('r', '2026-05-30', '2026-06-01')];
  assert.equal(resolveEventSortDay(schedules, new Date('2026-06-01T16:59:59Z'), 'Asia/Jakarta')?.isRunning, true);
  assert.equal(resolveEventSortDay(schedules, new Date('2026-06-01T17:00:00Z'), 'Asia/Jakarta')?.isRunning, false);
});
