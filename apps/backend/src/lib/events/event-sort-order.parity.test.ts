import test from 'node:test';
import * as assert from 'node:assert';
import { inArray, like } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { resolveEventSortDay, resolveTodayISO, selectCardDisplaySchedule, type CardSelectableSchedule, type SelectableSchedule } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { buildDefaultEventDateOrder } from './event-list-conditions.js';

/**
 * Story 16.2 (AD-70 rule 3, AC 3): the day rule exists twice, once in SQL (`buildDefaultEventDateOrder`) and once in the domain
 * (`resolveEventSortDay`, which the Scout day labels of Stories 16.9 and 16.10 will use; `EventListView` reaches the same rule through
 * `selectCardDisplaySchedule`, which calls `selectDisplaySchedule`, both built on the one shared sort key). This test runs both on the same fixture events and
 * requires the same id sequence, at the instants just before and just after local midnight in a zone east of UTC (Asia/Jakarta, UTC+7)
 * and one west of it (Pacific/Honolulu, UTC-10; neither has daylight saving, so the fixtures do not depend on the day the suite runs).
 * Every fixture lives on far-future dates under a unique name prefix and is deleted afterwards (row-count ratchet).
 */
const PREFIX = 'sort-parity ';

type Row = { date: string; end?: string; time?: string | null; main?: boolean; precision?: 'day' | 'month'; display?: boolean; stage?: 'event' | 'registration' };

const FIXTURES: Record<string, Row[]> = {
  // The first schedule ends on a boundary day; the viewer's day decides whether it is still the next one.
  'ends-06-09': [{ date: '2033-06-09', time: '09:00:00', main: true }, { date: '2033-06-20', time: '08:00:00', main: false }],
  'ends-06-10': [{ date: '2033-06-10', time: '21:15:00', main: true }, { date: '2033-06-20', main: false }],
  'ends-06-11-range': [{ date: '2033-06-08', end: '2033-06-11', time: '10:00', main: true }, { date: '2033-06-21', time: '07:00', main: false }],
  // Same day, different times; HH:MM and HH:MM:SS; no time; a tie pair that only the id can break.
  'same-day-0900': [{ date: '2033-06-12', time: '09:00:00' }],
  'same-day-0900-twin': [{ date: '2033-06-12', time: '09:00' }],
  'same-day-1800': [{ date: '2033-06-12', time: '18:00:00' }],
  'same-day-untimed': [{ date: '2033-06-12' }],
  // The next schedule has no time, the main (past) one has: it sorts as untimed on the next day.
  'next-untimed-main-timed': [{ date: '2033-06-01', time: '06:00:00', main: true }, { date: '2033-06-13', main: false }],
  // Every row is past: the main row, then the earliest row when there is no main row.
  'past-main': [{ date: '2033-06-02', time: '12:00:00', main: true }, { date: '2033-06-03', time: '08:00:00', main: false }],
  'past-no-main': [{ date: '2033-06-05', time: '12:00:00', main: false }, { date: '2033-06-04', time: '15:00:00', main: false }],
  // A month row sorts by its last day, after the dated rows of the month; a dated row in the next month stays after it.
  'month-june': [{ date: '2033-06-01', end: '2033-06-30', precision: 'month' }],
  'dated-06-30': [{ date: '2033-06-30', time: '22:00:00' }],
  'dated-06-30-untimed': [{ date: '2033-06-30' }],
  'dated-07-01': [{ date: '2033-07-01', time: '01:00:00' }],
  // A registration label row: `display_start_date` is the real END date and `display_end_date` is null (generated columns), so the display
  // dates differ from the real dates. The domain reads `scheduleEndDate` from them and must agree with `COALESCE(display_end_date, display_start_date)`.
  // It ends on the boundary day (06-10), so the viewer's day decides whether it is still the next row.
  'registration-label-ends-06-10': [{ date: '2033-06-05', end: '2033-06-10', time: '09:00:00', stage: 'registration', main: true }, { date: '2033-06-25', time: '10:00:00', main: false }],
  // A month row with no end date sorts by its start date (the SQL `COALESCE(display_end_date, display_start_date)`) with the month marker.
  'month-no-end-date': [{ date: '2033-06-18', precision: 'month' }],
  // Story 16.10 (owner, 2026-12-30): running events (started before the viewer's day, not ended) come first, ordered by END date.
  // Ends 06-10, 06-12, 06-12 (two with the same end: the row key, then the id, break the tie), and one that starts today (not running).
  'running-ends-06-12-early-start': [{ date: '2033-05-20', end: '2033-06-12', time: '08:00:00', main: true }],
  'running-ends-06-12-late-start': [{ date: '2033-06-01', end: '2033-06-12', time: '08:00:00', main: true }],
  'running-ends-06-14': [{ date: '2033-05-01', end: '2033-06-14', main: true }],
  'running-ends-06-11-first-day-multi': [{ date: '2033-06-09', end: '2033-06-11', time: '20:00:00', main: true }],
  'starts-today-multi-day': [{ date: '2033-06-10', end: '2033-06-13', time: '10:00:00', main: true }],
  // A month row that started in a past month is not running (it keeps its place by its last day).
  'month-running-not': [{ date: '2033-06-01', end: '2033-06-30', precision: 'month' }],
  // A hidden row (not flagged) never counts, whatever its date.
  'hidden-early-row': [{ date: '2033-06-02', time: '01:00:00', display: false, main: false }, { date: '2033-06-15', time: '11:00:00', main: true }],
};

const INSTANTS: { zone: string; label: string; at: string }[] = [
  { zone: 'Asia/Jakarta', label: 'just before local midnight', at: '2033-06-10T16:59:59Z' },
  { zone: 'Asia/Jakarta', label: 'at local midnight', at: '2033-06-10T17:00:00Z' },
  { zone: 'Pacific/Honolulu', label: 'just before local midnight', at: '2033-06-10T09:59:59Z' },
  { zone: 'Pacific/Honolulu', label: 'at local midnight', at: '2033-06-10T10:00:00Z' },
];

test('the database order and the domain day rule give the same event order', async (t) => {
  const createdEventIds: string[] = [];
  const nameById = new Map<string, string>();

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));

  for (const [name, rows] of Object.entries(FIXTURES)) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    createdEventIds.push(event.id);
    nameById.set(event.id, name);
    for (const [index, row] of rows.entries()) {
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: row.date,
        eventEndDate: row.end ?? null,
        eventStartTime: row.time ?? null,
        isMainSchedule: row.main ?? index === 0,
        isDisplay: row.display ?? true,
        stage: row.stage ?? 'event',
        datePrecision: row.precision ?? 'day',
      });
    }
  }

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, createdEventIds));
  });

  const rows = await db.select().from(schedules).where(inArray(schedules.eventId, createdEventIds));
  const schedulesByEvent = new Map<string, SelectableSchedule[]>();
  for (const row of rows) {
    schedulesByEvent.set(row.eventId, [...(schedulesByEvent.get(row.eventId) ?? []), row as unknown as SelectableSchedule]);
  }

  for (const { zone, label, at } of INSTANTS) {
    await t.test(`${zone}, ${label} (${at})`, async () => {
      const now = new Date(at);
      const today = resolveTodayISO(now, zone);

      const sqlOrder = (
        await db.select({ id: events.id }).from(events).where(inArray(events.id, createdEventIds)).orderBy(buildDefaultEventDateOrder(today))
      ).map((row) => row.id);

      const domainOrder = createdEventIds
        .map((id) => {
          const day = resolveEventSortDay(schedulesByEvent.get(id), now, zone);
          assert.ok(day, `event ${nameById.get(id)} has a day`);
          return { id, key: day.sortKey };
        })
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.id < b.id ? -1 : 1))
        .map((entry) => entry.id);

      assert.deepStrictEqual(
        sqlOrder.map((id) => nameById.get(id)),
        domainOrder.map((id) => nameById.get(id)),
      );

      // Story 16.2 review (AC 3, AC 4, AD-70 rule 3): the card chooser (`selectCardDisplaySchedule`, with its label-row correction) picks the
      // row a card shows; the order of those rows' sort keys must be the SQL order too ("the date on a card is the date the list is sorted by").
      const cardOrder = createdEventIds
        .map((id) => {
          const pick = selectCardDisplaySchedule(schedulesByEvent.get(id) as CardSelectableSchedule[], now, zone);
          assert.ok(pick, `event ${nameById.get(id)} has a card row`);
          const day = resolveEventSortDay([pick], now, zone);
          assert.ok(day, `the card row of ${nameById.get(id)} has a day`);
          return { id, key: day.sortKey };
        })
        .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.id < b.id ? -1 : 1))
        .map((entry) => entry.id);

      assert.deepStrictEqual(
        cardOrder.map((id) => nameById.get(id)),
        sqlOrder.map((id) => nameById.get(id)),
      );
    });
  }

  await t.test('the viewer day really changes the order across midnight (the fixture is not vacuous)', async () => {
    const before = (await db.select({ id: events.id }).from(events).where(inArray(events.id, createdEventIds)).orderBy(buildDefaultEventDateOrder(resolveTodayISO(new Date(INSTANTS[0].at), 'Asia/Jakarta')))).map((r) => r.id);
    const after = (await db.select({ id: events.id }).from(events).where(inArray(events.id, createdEventIds)).orderBy(buildDefaultEventDateOrder(resolveTodayISO(new Date(INSTANTS[1].at), 'Asia/Jakarta')))).map((r) => r.id);
    assert.notDeepStrictEqual(before, after);
  });
});
