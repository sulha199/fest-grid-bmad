import { test } from 'node:test';
import assert from 'node:assert';
import { selectCardDisplaySchedule } from './select-card-display-schedule.js';

const flagged = (id: string, stage: string, start: string, end: string | null, extra: Record<string, unknown> = {}) => ({
  id,
  stage,
  isMainSchedule: false,
  isDisplay: true,
  displayIsDummy: stage !== 'event',
  displayStartDate: start,
  displayEndDate: end,
  eventStartDate: start,
  eventEndDate: end,
  timezone: 'Asia/Jakarta',
  timezoneStatus: 'RESOLVED',
  ...extra,
});

test('no schedules gives null', () => {
  assert.strictEqual(selectCardDisplaySchedule(null), null);
  assert.strictEqual(selectCardDisplaySchedule([]), null);
});

test('a normal pick is unchanged when nothing is near a day boundary', () => {
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06');
  const ev = flagged('e', 'event', '2026-11-20', '2026-11-20', { isMainSchedule: true });
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], new Date('2026-10-20T00:00:00Z'))?.id, 'r');
});

test('east of UTC: a label row that is over in its venue zone is skipped for the next row', () => {
  // 2026-11-06 20:00 UTC = 2026-11-07 03:00 in Jakarta: the label is over, the UTC day (11-06) still selects the row.
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06');
  const ev = flagged('e', 'event', '2026-11-20', '2026-11-20', { isMainSchedule: true });
  const now = new Date('2026-11-06T20:00:00Z');
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], now)?.id, 'e');
  // still active at 16:59 UTC (23:59 in Jakarta)
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], new Date('2026-11-06T16:59:00Z'))?.id, 'r');
});

test('east of UTC: with no other row the over label row stays chosen (the card then has no label)', () => {
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06');
  assert.strictEqual(selectCardDisplaySchedule([reg], new Date('2026-11-06T20:00:00Z'))?.id, 'r');
});

test('east of UTC: several over label rows are all skipped', () => {
  const a = flagged('a', 'registration', '2026-11-01', '2026-11-06');
  const b = flagged('b', 'announcement', '2026-11-06', '2026-11-06');
  const ev = flagged('e', 'event', '2026-11-20', '2026-11-20', { isMainSchedule: true });
  assert.strictEqual(selectCardDisplaySchedule([a, b, ev], new Date('2026-11-06T20:00:00Z'))?.id, 'e');
});

test('west of UTC: a label row still active in its venue zone is brought back when the UTC day has passed', () => {
  // 2026-11-07 03:00 UTC = 2026-11-06 19:00 in Los Angeles.
  const la = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' };
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06', la);
  const ev = flagged('e', 'event', '2026-11-20', '2026-11-20', { ...la, isMainSchedule: true });
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], new Date('2026-11-07T03:00:00Z'))?.id, 'r');
  // the venue day is over at 08:00 UTC the next day
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], new Date('2026-11-07T08:00:00Z'))?.id, 'e');
});

test('west of UTC: the rescued row competes by earliest start with the chosen upcoming row, time breaks a tie', () => {
  const la = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' };
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06', la);
  const ann = flagged('a', 'announcement', '2026-11-08', '2026-11-08', la);
  const now = new Date('2026-11-07T03:00:00Z');
  assert.strictEqual(selectCardDisplaySchedule([ann, reg], now)?.id, 'r');
  const sameDay = flagged('s', 'preparation', '2026-11-01', '2026-11-08', { ...la, eventStartTime: '09:00:00' });
  const reg2 = flagged('r2', 'registration', '2026-11-01', '2026-11-06', { ...la, eventStartTime: '10:00:00' });
  const reg3 = flagged('r3', 'registration', '2026-11-01', '2026-11-06', la);
  assert.strictEqual(selectCardDisplaySchedule([reg2, sameDay], now)?.id, 's');
  assert.strictEqual(selectCardDisplaySchedule([reg3, sameDay], now)?.id, 's');
  assert.strictEqual(selectCardDisplaySchedule([sameDay, reg3], now)?.id, 's');
});

test('the fallback zone is used when the row zone is not RESOLVED', () => {
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06', { timezoneStatus: 'NEEDS_CLARIFICATION' });
  const ev = flagged('e', 'event', '2026-11-20', '2026-11-20', { isMainSchedule: true });
  const now = new Date('2026-11-06T20:00:00Z');
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], now, 'Asia/Jakarta')?.id, 'e');
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], now, 'America/Los_Angeles')?.id, 'r');
});

test('west of UTC: a rescued row replaces a fallback row that is not upcoming; a row that is not displayed is never rescued', () => {
  const la = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' };
  const now = new Date('2026-11-07T03:00:00Z');
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06', la);
  const oldMain = flagged('m', 'event', '2026-10-01', '2026-10-02', { ...la, isMainSchedule: true });
  assert.strictEqual(selectCardDisplaySchedule([oldMain, reg], now)?.id, 'r');
  const hidden = flagged('h', 'registration', '2026-11-01', '2026-11-06', { ...la, isDisplay: false });
  assert.strictEqual(selectCardDisplaySchedule([oldMain, hidden, flagged('x', 'event', '2026-10-05', '2026-10-05', la)], now)?.id, 'm');
});

test('the last day falls back from the display end to the event end to the start', () => {
  const la = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' };
  const now = new Date('2026-11-07T03:00:00Z');
  const oldMain = flagged('m', 'event', '2026-10-01', '2026-10-02', { ...la, isMainSchedule: true });
  const eventEndOnly = { ...flagged('a', 'preparation', '2026-11-04', null, la), eventEndDate: '2026-11-06' };
  assert.strictEqual(selectCardDisplaySchedule([oldMain, eventEndOnly], now)?.id, 'a');
  const startOnly = { ...flagged('b', 'announcement', '2026-11-06', null, la), eventEndDate: null };
  assert.strictEqual(selectCardDisplaySchedule([oldMain, startOnly], now)?.id, 'b');
  const noStartDisplay = { ...flagged('c', 'announcement', '2026-11-06', null, la), displayStartDate: null, eventEndDate: null };
  assert.strictEqual(selectCardDisplaySchedule([oldMain, noStartDisplay], now)?.id, 'c');
});

test('two rescued rows on the same day without a time keep a stable order', () => {
  const la = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' };
  const now = new Date('2026-11-07T03:00:00Z');
  const a = flagged('a', 'registration', '2026-11-01', '2026-11-06', la);
  const b = flagged('b', 'submission', '2026-11-01', '2026-11-06', { ...la, eventStartTime: '08:00:00' });
  assert.strictEqual(selectCardDisplaySchedule([a, b], now)?.id, 'b');
  assert.strictEqual(selectCardDisplaySchedule([b, a], now)?.id, 'b');
});

test('rescued rows on one day: both timed, and both without a time', () => {
  const la = { timezone: 'America/Los_Angeles', timezoneStatus: 'RESOLVED' };
  const now = new Date('2026-11-07T03:00:00Z');
  const early = flagged('early', 'registration', '2026-11-01', '2026-11-06', { ...la, eventStartTime: '08:00:00' });
  const late = flagged('late', 'submission', '2026-11-01', '2026-11-06', { ...la, eventStartTime: '09:00:00' });
  assert.strictEqual(selectCardDisplaySchedule([late, early], now)?.id, 'early');
  const n1 = flagged('n1', 'registration', '2026-11-01', '2026-11-06', la);
  const n2 = flagged('n2', 'submission', '2026-11-01', '2026-11-06', la);
  assert.strictEqual(selectCardDisplaySchedule([n1, n2], now)?.id, 'n1');
});

test('east of UTC: an over label row with only hidden rows left stays chosen (the card keeps its schedule)', () => {
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06');
  const hidden = flagged('h', 'registration', '2026-11-01', '2026-11-06', { isDisplay: false });
  assert.strictEqual(selectCardDisplaySchedule([reg, hidden], new Date('2026-11-06T20:00:00Z'))?.id, 'r');
});

test('east of UTC: an over label row with only ended rows left shows the ended real row (intended: a past real date, no label)', () => {
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06');
  const ended = flagged('m', 'event', '2026-10-01', '2026-10-02', { isMainSchedule: true });
  assert.strictEqual(selectCardDisplaySchedule([reg, ended], new Date('2026-11-06T20:00:00Z'))?.id, 'm');
});

test('an invalid instant means no label: the base choice stands and nothing throws', () => {
  const reg = flagged('r', 'registration', '2026-11-01', '2026-11-06');
  const ev = flagged('e', 'event', '2026-11-20', '2026-11-20', { isMainSchedule: true });
  assert.doesNotThrow(() => selectCardDisplaySchedule([reg, ev], new Date('not a date')));
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], new Date('not a date'), undefined, (list) => list?.[1] ?? null)?.id, 'e');
});

test('a caller can pass its own base chooser', () => {
  const rows = [flagged('x', 'event', '2026-11-20', '2026-11-20'), flagged('y', 'event', '2026-11-21', '2026-11-21')];
  assert.strictEqual(selectCardDisplaySchedule(rows, new Date('2026-11-01T00:00:00Z'), undefined, (list) => list?.[1] ?? null)?.id, 'y');
});

test('Story 11.33 part B: month rows do not change the choice of a list with only day rows, and a month-only event shows its month row', () => {
  const dayRows = [
    { id: 'a', isMainSchedule: true, eventStartDate: '2027-05-10', eventEndDate: '2027-05-10' },
    { id: 'b', isMainSchedule: false, eventStartDate: '2027-05-20', eventEndDate: '2027-05-20' },
  ];
  const now = new Date('2027-05-05T00:00:00Z');
  assert.strictEqual(selectCardDisplaySchedule(dayRows, now, 'UTC')?.id, 'a');
  const monthOnly = [{ id: 'm', isMainSchedule: true, eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month' }];
  assert.strictEqual(selectCardDisplaySchedule(monthOnly, now, 'UTC')?.id, 'm');
});

test('Story 11.33 part B review: a mixed list, a month row beside a day row of the same event', () => {
  const day = { id: 'd', isMainSchedule: true, isDisplay: true, eventStartDate: '2027-05-20', eventEndDate: '2027-05-20', datePrecision: 'day' };
  const month = { id: 'm', isMainSchedule: false, isDisplay: true, stage: 'registration', eventStartDate: '2027-05-01', eventEndDate: '2027-05-31', datePrecision: 'month' };
  const now = new Date('2027-05-05T00:00:00Z');
  // Rule 0 (part A) hides a month row that a day row of the month supersedes (`isDisplay: false`): the day row keeps the card, in either order.
  assert.strictEqual(selectCardDisplaySchedule([day, { ...month, isDisplay: false }], now, 'UTC')?.id, 'd');
  assert.strictEqual(selectCardDisplaySchedule([{ ...month, isDisplay: false }, day], now, 'UTC')?.id, 'd');
  // A month row that stays displayed (a stage rule 0 does not supersede) competes by its LAST day (Story 16.2, AD-70 rule 1: a month row
  // sorts after the dated rows of its month, as the SQL key does), so the day row of 2027-05-20 wins over a month that ends 2027-05-31,
  // whatever the list order. Before Story 16.2 this case expected the month row, which was sorted by its first day.
  assert.strictEqual(selectCardDisplaySchedule([day, month], now, 'UTC')?.id, 'd');
  assert.strictEqual(selectCardDisplaySchedule([month, day], now, 'UTC')?.id, 'd');
  // A day row that starts before the month wins; so does the day row once the month row is over.
  const early = { ...day, id: 'e', eventStartDate: '2027-04-20', eventEndDate: '2027-04-20' };
  assert.strictEqual(selectCardDisplaySchedule([month, early], new Date('2027-04-10T00:00:00Z'), 'UTC')?.id, 'e');
  const laterDay = { ...day, id: 'l', eventStartDate: '2027-06-10', eventEndDate: '2027-06-10' };
  assert.strictEqual(selectCardDisplaySchedule([month, laterDay], new Date('2027-06-02T00:00:00Z'), 'UTC')?.id, 'l');
});

test('Story 16.2: the viewer zone given as the third argument is the day the chooser and the correction both count', () => {
  const ended = { id: 'ended', isMainSchedule: false, isDisplay: true, eventStartDate: '2026-06-01', eventEndDate: '2026-06-01', displayStartDate: '2026-06-01', displayEndDate: '2026-06-01' };
  const next = { id: 'next', isMainSchedule: false, isDisplay: true, eventStartDate: '2026-06-02', eventEndDate: '2026-06-02', displayStartDate: '2026-06-02', displayEndDate: '2026-06-02' };
  // east of UTC (Jakarta, UTC+7): at 17:00:00Z the viewer's day is already 06-02, the UTC day is still 06-01
  const eastNow = new Date('2026-06-01T17:00:00Z');
  assert.strictEqual(selectCardDisplaySchedule([ended, next], eastNow, 'Asia/Jakarta')?.id, 'next');
  assert.strictEqual(selectCardDisplaySchedule([ended, next], eastNow)?.id, 'ended');
  assert.strictEqual(selectCardDisplaySchedule([ended, next], new Date('2026-06-01T16:59:59Z'), 'Asia/Jakarta')?.id, 'ended');
  // west of UTC (Honolulu, UTC-10): at 09:59:59Z on 06-02 the viewer's day is still 06-01
  assert.strictEqual(selectCardDisplaySchedule([ended, next], new Date('2026-06-02T09:59:59Z'), 'Pacific/Honolulu')?.id, 'ended');
  assert.strictEqual(selectCardDisplaySchedule([ended, next], new Date('2026-06-02T10:00:00Z'), 'Pacific/Honolulu')?.id, 'next');
  // an invalid instant falls back to the base choice, still given the zone
  assert.strictEqual(selectCardDisplaySchedule([ended, next], new Date('nope'), 'Asia/Jakarta')?.id, 'ended');
});

test('Story 16.2: a label row that ends on the viewer day stays chosen when the UTC day has already turned (west of UTC)', () => {
  // Registration label row ending 06-05 in Honolulu (UTC-10); the event row is on 06-20. At 2026-06-06T05:00Z the UTC day is 06-06 but the
  // Honolulu viewer's day is 06-05: the chooser and the correction both count 06-05, so the label row (still running) keeps the card.
  const reg = flagged('r', 'registration', '2026-06-01', '2026-06-05', { timezone: 'Pacific/Honolulu' });
  const ev = flagged('e', 'event', '2026-06-20', '2026-06-20', { isMainSchedule: true, timezone: 'Pacific/Honolulu' });
  assert.strictEqual(selectCardDisplaySchedule([reg, ev], new Date('2026-06-06T05:00:00Z'), 'Pacific/Honolulu')?.id, 'r');
});

test('Story 16.2: a month row beside a day row, with a zone, sorts by its last day', () => {
  const month = { id: 'm', isMainSchedule: false, isDisplay: true, eventStartDate: '2026-07-01', eventEndDate: '2026-07-31', displayStartDate: '2026-07-01', displayEndDate: '2026-07-31', datePrecision: 'month' };
  const day = { id: 'd', isMainSchedule: true, isDisplay: true, eventStartDate: '2026-07-15', eventEndDate: '2026-07-15', displayStartDate: '2026-07-15', displayEndDate: '2026-07-15', datePrecision: 'day' };
  assert.strictEqual(selectCardDisplaySchedule([month, day], new Date('2026-07-01T00:00:00Z'), 'Asia/Jakarta')?.id, 'd');
});

test('Story 16.2: the base chooser gets the zone only when there is one (a caller\'s spy sees the same two-argument call as before)', () => {
  const calls: unknown[][] = [];
  const spy = ((...args: unknown[]) => {
    calls.push(args);
    return null;
  }) as never;
  const now = new Date('2026-06-01T12:00:00Z');
  selectCardDisplaySchedule([{ id: 'a', isMainSchedule: true, eventStartDate: '2026-06-02' }], now, undefined, spy);
  selectCardDisplaySchedule([{ id: 'a', isMainSchedule: true, eventStartDate: '2026-06-02' }], now, 'Asia/Jakarta', spy);
  assert.deepStrictEqual(calls.map((c) => c.length), [2, 3]);
  assert.strictEqual(calls[1][2], 'Asia/Jakarta');
});
