import test from 'node:test';
import * as assert from 'node:assert';
import { and, inArray, like, sql } from 'drizzle-orm';
import { buildPastCutoffDateSql } from '@festgrid/graphql-select';
import { events, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { selectActiveEventIds, selectActiveScheduleIds } from './active-selector.js';

/**
 * Story 0.55 -- fixture matrix of the "active" rule on the LOCAL database. Made-up events in 2033,
 * one fixed `now` per assertion, and every row removed afterwards. The two instants disagree on the
 * date depending on the zone (as in `events-past-cutoff-timezone.test.ts`):
 *   T1 2033-03-10T17:30Z  UTC Thu Mar 10 | Jakarta Fri Mar 11 00:30 | New York Thu Mar 10 12:30
 *   T2 2033-03-11T02:00Z  UTC Fri Mar 11 | Jakarta Fri Mar 11 09:00 | New York Thu Mar 10 21:00
 */
assertLocalDatabase();

const PREFIX = 'active-selector ';
const T1 = new Date('2033-03-10T17:30:00.000Z');
const T2 = new Date('2033-03-11T02:00:00.000Z');

type Status = 'RESOLVED' | 'NEEDS_CLARIFICATION' | null;
interface ScheduleSpec {
  start: string;
  end: string | null;
  timezone?: string | null;
  status?: Status;
  startTime?: string | null;
  endTime?: string | null;
  days?: string[] | null;
}

test('the active rule (selectActiveScheduleIds / selectActiveEventIds)', async (t) => {
  const eventIds: string[] = [];
  const scheduleIdsByEvent = new Map<string, string[]>();

  async function createEvent(name: string, specs: ScheduleSpec[], opts: { deleted?: boolean } = {}) {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City' }).returning();
    eventIds.push(event.id);
    if (opts.deleted) await db.update(events).set({ deletedAt: new Date('2033-01-01T00:00:00Z') }).where(inArray(events.id, [event.id]));
    const rows = specs.length
      ? await db
          .insert(schedules)
          .values(
            specs.map((spec, i) => ({
              eventId: event.id,
              isMainSchedule: i === 0,
              eventStartDate: spec.start,
              eventEndDate: spec.end,
              eventStartTime: spec.startTime ?? null,
              eventEndTime: spec.endTime ?? null,
              timezone: spec.timezone ?? null,
              timezoneStatus: spec.status ?? null,
              applicableDaysOfWeek: spec.days ?? null,
            }))
          )
          .returning({ id: schedules.id })
      : [];
    scheduleIdsByEvent.set(event.id, rows.map((row) => row.id));
    return { eventId: event.id, scheduleIds: rows.map((row) => row.id) };
  }

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  t.after(async () => {
    await db.delete(events).where(inArray(events.id, eventIds));
  });

  const f = {
    endedYesterday: await createEvent('ended yesterday', [{ start: '2033-03-09', end: '2033-03-09' }]),
    endsToday: await createEvent('ends today', [{ start: '2033-03-10', end: '2033-03-10' }]),
    multiDay: await createEvent('multi day', [{ start: '2033-03-08', end: '2033-03-12' }]),
    noEndToday: await createEvent('no end, starts today', [{ start: '2033-03-10', end: null }]),
    noEndYesterday: await createEvent('no end, started yesterday', [{ start: '2033-03-09', end: null }]),
    jakartaEndedOn10: await createEvent('jakarta ended on the 10th', [{ start: '2033-03-10', end: '2033-03-10', timezone: 'Asia/Jakarta', status: 'RESOLVED' }]),
    jakartaEndsOn11: await createEvent('jakarta ends on the 11th', [{ start: '2033-03-11', end: '2033-03-11', timezone: 'Asia/Jakarta', status: 'RESOLVED' }]),
    nyEndsOn10: await createEvent('new york ends on the 10th', [{ start: '2033-03-10', end: '2033-03-10', timezone: 'America/New_York', status: 'RESOLVED' }]),
    nyEndedOn9: await createEvent('new york ended on the 9th', [{ start: '2033-03-09', end: '2033-03-09', timezone: 'America/New_York', status: 'RESOLVED' }]),
    jakartaNeedsClarification: await createEvent('jakarta needs clarification', [{ start: '2033-03-10', end: '2033-03-10', timezone: 'Asia/Jakarta', status: 'NEEDS_CLARIFICATION' }]),
    nyNeedsClarification: await createEvent('new york needs clarification', [{ start: '2033-03-10', end: '2033-03-10', timezone: 'America/New_York', status: 'NEEDS_CLARIFICATION' }]),
    nullZone: await createEvent('null zone', [{ start: '2033-03-10', end: '2033-03-10', timezone: null, status: null }]),
    badZone: await createEvent('unknown zone name', [{ start: '2033-03-10', end: '2033-03-10', timezone: 'Not/AZone', status: 'RESOLVED' }]),
    nullTimesActive: await createEvent('null times, active', [{ start: '2033-03-10', end: '2033-03-10', startTime: null, endTime: null }]),
    withTimesActive: await createEvent('times set, active', [{ start: '2033-03-10', end: '2033-03-10', startTime: '09:00', endTime: '10:00' }]),
    nullTimesEnded: await createEvent('null times, ended', [{ start: '2033-03-09', end: '2033-03-09', startTime: null, endTime: null }]),
    withTimesEnded: await createEvent('times set, ended', [{ start: '2033-03-09', end: '2033-03-09', startTime: '09:00', endTime: '10:00' }]),
    oneOfTwo: await createEvent('one of two schedules active', [
      { start: '2033-03-01', end: '2033-03-02' },
      { start: '2033-03-20', end: '2033-03-21' },
    ]),
    allEnded: await createEvent('all schedules ended', [
      { start: '2033-03-01', end: '2033-03-02' },
      { start: '2033-03-05', end: '2033-03-06' },
    ]),
    noSchedule: await createEvent('no schedule', []),
    // A merged event keeps its row with deleted_at set (merge-events.ts), so it is excluded exactly like a soft-deleted one.
    softDeletedOrMerged: await createEvent('soft-deleted or merged', [{ start: '2033-03-10', end: '2033-03-20' }], { deleted: true }),
    weekdayExcludesToday: await createEvent('monday only, today is thursday', [{ start: '2033-03-07', end: '2033-03-14', days: ['MON'] }]),
  };

  const fixtureEventIds = new Set(eventIds);
  const fixtureScheduleIds = new Set([...scheduleIdsByEvent.values()].flat());
  async function activeEvents(now: Date): Promise<Set<string>> {
    return new Set((await selectActiveEventIds(db, { now })).filter((id) => fixtureEventIds.has(id)));
  }
  async function activeSchedules(now: Date): Promise<Set<string>> {
    return new Set((await selectActiveScheduleIds(db, { now })).filter((id) => fixtureScheduleIds.has(id)));
  }

  await t.test('an event whose last schedule ended yesterday in its own zone is not active', async () => {
    const active = await activeEvents(T1);
    assert.ok(!active.has(f.endedYesterday.eventId));
    assert.ok(!(await activeSchedules(T1)).has(f.endedYesterday.scheduleIds[0]));
  });

  await t.test('a schedule ending today is active', async () => {
    assert.ok((await activeEvents(T1)).has(f.endsToday.eventId));
    assert.ok((await activeSchedules(T1)).has(f.endsToday.scheduleIds[0]));
  });

  await t.test('a multi-day schedule that started before today and ends after it is active', async () => {
    assert.ok((await activeEvents(T1)).has(f.multiDay.eventId));
  });

  await t.test('a schedule with no end date uses its start date: today is active, yesterday is not', async () => {
    const active = await activeEvents(T1);
    assert.ok(active.has(f.noEndToday.eventId));
    assert.ok(!active.has(f.noEndYesterday.eventId));
  });

  await t.test('a schedule in a zone ahead of UTC is judged on its own day, not the server\'s', async () => {
    // T1: UTC is still the 10th, Jakarta is already the 11th.
    const active = await activeEvents(T1);
    assert.ok(!active.has(f.jakartaEndedOn10.eventId), 'ended on the 10th in Jakarta although UTC says the 10th');
    assert.ok(active.has(f.jakartaEndsOn11.eventId));
  });

  await t.test('a schedule in a zone behind UTC is judged on its own day, not the server\'s', async () => {
    // T2: UTC is already the 11th, New York is still the 10th.
    const active = await activeEvents(T2);
    assert.ok(active.has(f.nyEndsOn10.eventId), 'ends today in New York although UTC says it ended yesterday');
    assert.ok(!active.has(f.nyEndedOn9.eventId));
  });

  await t.test('timezone_status NEEDS_CLARIFICATION, a null zone and an unknown zone name use UTC', async () => {
    // T1: the named zone (Jakarta) would call the 10th past, UTC (the 10th) calls it active.
    const atT1 = await activeEvents(T1);
    assert.ok(atT1.has(f.jakartaNeedsClarification.eventId));
    assert.ok(atT1.has(f.nullZone.eventId));
    assert.ok(atT1.has(f.badZone.eventId), 'an unknown zone name falls back to UTC and does not fail the query');
    // T2: the named zone (New York) would call the 10th active, UTC (the 11th) calls it past.
    const atT2 = await activeEvents(T2);
    assert.ok(!atT2.has(f.nyNeedsClarification.eventId));
    assert.ok(!atT2.has(f.nullZone.eventId));
  });

  await t.test('a null time (PR #268) is classified by its dates alone, like the same schedule with times set', async () => {
    for (const now of [T1, T2]) {
      const activeIds = await activeSchedules(now);
      assert.strictEqual(activeIds.has(f.nullTimesActive.scheduleIds[0]), activeIds.has(f.withTimesActive.scheduleIds[0]));
      assert.strictEqual(activeIds.has(f.nullTimesEnded.scheduleIds[0]), activeIds.has(f.withTimesEnded.scheduleIds[0]));
    }
    const activeIds = await activeSchedules(T1);
    assert.ok(activeIds.has(f.nullTimesActive.scheduleIds[0]));
    assert.ok(!activeIds.has(f.nullTimesEnded.scheduleIds[0]));
  });

  await t.test('an event is active when one schedule is; the schedule list holds only the active ones; no schedule means not active', async () => {
    const activeEventIds = await activeEvents(T1);
    const activeScheduleIds = await activeSchedules(T1);
    assert.ok(activeEventIds.has(f.oneOfTwo.eventId));
    assert.ok(!activeScheduleIds.has(f.oneOfTwo.scheduleIds[0]), 'the ended sibling is not listed');
    assert.ok(activeScheduleIds.has(f.oneOfTwo.scheduleIds[1]));
    assert.ok(!activeEventIds.has(f.allEnded.eventId));
    assert.ok(f.allEnded.scheduleIds.every((id) => !activeScheduleIds.has(id)));
    assert.ok(!activeEventIds.has(f.noSchedule.eventId));
  });

  await t.test('a soft-deleted event (and a merged one, which has deleted_at set) and its schedules are not returned', async () => {
    assert.ok(!(await activeEvents(T1)).has(f.softDeletedOrMerged.eventId));
    assert.ok(!(await activeSchedules(T1)).has(f.softDeletedOrMerged.scheduleIds[0]));
  });

  await t.test('no weekday guard: a schedule whose applicable days exclude today is still active (Design Decision 2)', async () => {
    // 2033-03-10 is a Thursday; the schedule only runs on Mondays but its span ends on the 14th.
    assert.ok((await activeEvents(T1)).has(f.weekdayExcludesToday.eventId));
    assert.ok((await activeSchedules(T1)).has(f.weekdayExcludesToday.scheduleIds[0]));
  });

  await t.test('the ids come back sorted, and the same list on a second call with the same now', async () => {
    const first = await selectActiveScheduleIds(db, { now: T1 });
    assert.deepStrictEqual(first, [...first].sort());
    assert.deepStrictEqual(await selectActiveScheduleIds(db, { now: T1 }), first);
    const eventsFirst = await selectActiveEventIds(db, { now: T1 });
    assert.deepStrictEqual(eventsFirst, [...eventsFirst].sort());
  });

  await t.test('a transaction can be passed as the executor', async () => {
    const ids = await db.transaction(async (tx) => selectActiveScheduleIds(tx, { now: T1 }));
    assert.deepStrictEqual(ids, await selectActiveScheduleIds(db, { now: T1 }));
  });

  await t.test('consistency with the list: active is the exact complement of the list\'s past test at zero grace days', async () => {
    for (const now of [T1, T2]) {
      const activeIds = await activeSchedules(now);
      const cutoff = buildPastCutoffDateSql({ instant: now.toISOString(), hidePastEventsAfterDays: 0 }, schedules.timezone, schedules.timezoneStatus);
      // The list's "isPastEvent" form: the schedule's date range does not overlap [cutoff, infinity).
      const pastRows = await db
        .select({ id: schedules.id })
        .from(schedules)
        .where(
          and(
            inArray(schedules.id, [...fixtureScheduleIds]),
            sql`NOT (daterange(${schedules.eventStartDate}, COALESCE(${schedules.eventEndDate}, ${schedules.eventStartDate}), '[]') && daterange(${cutoff}, NULL, '[]'))`
          )
        );
      const pastIds = new Set(pastRows.map((row) => row.id));
      for (const id of fixtureScheduleIds) {
        // soft-deleted fixtures are outside the list's rule too, so they are simply neither active nor required to be past
        if (id === f.softDeletedOrMerged.scheduleIds[0]) continue;
        assert.notStrictEqual(activeIds.has(id), pastIds.has(id), `schedule ${id} must be exactly one of active / past at ${now.toISOString()}`);
      }
    }
  });
});
