import test from 'node:test';
import * as assert from 'node:assert';
import { and, inArray, like, not } from 'drizzle-orm';
import { buildEventWithinRetentionCondition } from '@festgrid/graphql-select';
import { events, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';

/**
 * Story 12.3 (AC 6) -- fixture matrix of `buildEventWithinRetentionCondition` ("event end + 1 day")
 * on the LOCAL database. Made-up events in 2033, one fixed instant per assertion, every row removed
 * afterwards. The cutoff date is the instant's date in the schedule's own zone (UTC unless the zone
 * is RESOLVED) minus one day; an event is inside when its end date, else start date, is not before it:
 *   T1 2033-03-10T17:30Z  cutoff: UTC/unresolved 03-09 | Jakarta RESOLVED 03-10 | New York RESOLVED 03-09
 *   T2 2033-03-11T02:00Z  cutoff: UTC/unresolved 03-10 | Jakarta RESOLVED 03-10 | New York RESOLVED 03-09
 */
assertLocalDatabase();

const PREFIX = 'event-retention ';
const T1 = '2033-03-10T17:30:00.000Z';
const T2 = '2033-03-11T02:00:00.000Z';

type Status = 'RESOLVED' | 'NEEDS_CLARIFICATION' | null;
interface ScheduleSpec {
  start: string;
  end: string | null;
  timezone?: string | null;
  status?: Status;
}

test('buildEventWithinRetentionCondition on the database', async (t) => {
  const eventIds: string[] = [];
  const byName = new Map<string, string>();

  async function createEvent(name: string, specs: ScheduleSpec[], opts: { deleted?: boolean } = {}) {
    const [event] = await db
      .insert(events)
      .values({
        eventName: `${PREFIX}${name}`,
        location: 'Test City',
        deletedAt: opts.deleted ? new Date('2033-01-01T00:00:00Z') : null
      })
      .returning();
    eventIds.push(event.id);
    byName.set(name, event.id);
    if (specs.length > 0) {
      await db.insert(schedules).values(
        specs.map((spec, i) => ({
          eventId: event.id,
          isMainSchedule: i === 0,
          eventStartDate: spec.start,
          eventEndDate: spec.end,
          timezone: spec.timezone ?? null,
          timezoneStatus: spec.status ?? null
        }))
      );
    }
  }

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  t.after(async () => {
    await db.delete(events).where(inArray(events.id, eventIds));
  });

  const jakarta = { timezone: 'Asia/Jakarta', status: 'RESOLVED' as const };
  const newYork = { timezone: 'America/New_York', status: 'RESOLVED' as const };
  const jakartaUnresolved = { timezone: 'Asia/Jakarta', status: 'NEEDS_CLARIFICATION' as const };

  await createEvent('utc ended 03-09', [{ start: '2033-03-09', end: '2033-03-09' }]);
  await createEvent('utc ended 03-08', [{ start: '2033-03-08', end: '2033-03-08' }]);
  await createEvent('utc ended 03-10', [{ start: '2033-03-10', end: '2033-03-10' }]);
  await createEvent('jakarta ended 03-10', [{ start: '2033-03-10', end: '2033-03-10', ...jakarta }]);
  await createEvent('jakarta ended 03-09', [{ start: '2033-03-09', end: '2033-03-09', ...jakarta }]);
  await createEvent('new york ended 03-09', [{ start: '2033-03-09', end: '2033-03-09', ...newYork }]);
  await createEvent('new york ended 03-08', [{ start: '2033-03-08', end: '2033-03-08', ...newYork }]);
  await createEvent('jakarta unresolved ended 03-09', [{ start: '2033-03-09', end: '2033-03-09', ...jakartaUnresolved }]);
  await createEvent('jakarta unresolved ended 03-08', [{ start: '2033-03-08', end: '2033-03-08', ...jakartaUnresolved }]);
  await createEvent('no end started 03-09', [{ start: '2033-03-09', end: null }]);
  await createEvent('no end started 03-08', [{ start: '2033-03-08', end: null }]);
  await createEvent('end later than start', [{ start: '2033-03-01', end: '2033-03-10' }]);
  await createEvent('two schedules one inside', [
    { start: '2033-03-01', end: '2033-03-02' },
    { start: '2033-03-09', end: '2033-03-09' }
  ]);
  await createEvent('two schedules both outside', [
    { start: '2033-03-01', end: '2033-03-02' },
    { start: '2033-03-07', end: '2033-03-08' }
  ]);
  await createEvent('no schedule', []);
  await createEvent('deleted but inside', [{ start: '2033-03-10', end: '2033-03-10' }], { deleted: true });

  async function insideAt(instant: string): Promise<Set<string>> {
    const rows = await db
      .select({ name: events.eventName })
      .from(events)
      .where(and(like(events.eventName, `${PREFIX}%`), buildEventWithinRetentionCondition(instant, events)));
    return new Set(rows.map((row) => row.name.slice(PREFIX.length)));
  }

  async function outsideAt(instant: string): Promise<Set<string>> {
    const rows = await db
      .select({ name: events.eventName })
      .from(events)
      .where(and(like(events.eventName, `${PREFIX}%`), not(buildEventWithinRetentionCondition(instant, events))));
    return new Set(rows.map((row) => row.name.slice(PREFIX.length)));
  }

  const insideT1 = await insideAt(T1);
  const insideT2 = await insideAt(T2);

  await t.test('T1: an event without a zone ended on the cutoff day is inside, a day earlier is outside', () => {
    assert.ok(insideT1.has('utc ended 03-09'));
    assert.ok(insideT1.has('utc ended 03-10'));
    assert.ok(!insideT1.has('utc ended 03-08'));
  });

  await t.test('T1: a Jakarta RESOLVED schedule is judged on the Jakarta date (cutoff 03-10)', () => {
    assert.ok(insideT1.has('jakarta ended 03-10'));
    assert.ok(!insideT1.has('jakarta ended 03-09'));
  });

  await t.test('T1: a New York RESOLVED schedule is judged on the New York date (cutoff 03-09)', () => {
    assert.ok(insideT1.has('new york ended 03-09'));
    assert.ok(!insideT1.has('new york ended 03-08'));
  });

  await t.test('T1: an unresolved zone is judged in UTC (cutoff 03-09)', () => {
    assert.ok(insideT1.has('jakarta unresolved ended 03-09'));
    assert.ok(!insideT1.has('jakarta unresolved ended 03-08'));
  });

  await t.test('T1: with no end date the start date counts', () => {
    assert.ok(insideT1.has('no end started 03-09'));
    assert.ok(!insideT1.has('no end started 03-08'));
  });

  await t.test('T1: the end date wins over an earlier start date', () => {
    assert.ok(insideT1.has('end later than start'));
  });

  await t.test('T1: two schedules count as inside when either is, outside when neither is', () => {
    assert.ok(insideT1.has('two schedules one inside'));
    assert.ok(!insideT1.has('two schedules both outside'));
  });

  await t.test('an event with no schedule is outside retention (fail closed)', () => {
    assert.ok(!insideT1.has('no schedule'));
    assert.ok(!insideT2.has('no schedule'));
  });

  await t.test('the builder ignores deleted_at (the caller adds activeOnly)', () => {
    assert.ok(insideT1.has('deleted but inside'));
  });

  await t.test('T2: one instant later moves the UTC cutoff to 03-10 and leaves the New York cutoff at 03-09', () => {
    assert.ok(!insideT2.has('utc ended 03-09'));
    assert.ok(insideT2.has('utc ended 03-10'));
    assert.ok(insideT2.has('jakarta ended 03-10'));
    assert.ok(!insideT2.has('jakarta ended 03-09'));
    assert.ok(insideT2.has('new york ended 03-09'));
    assert.ok(!insideT2.has('new york ended 03-08'));
    assert.ok(!insideT2.has('jakarta unresolved ended 03-09'));
    assert.ok(!insideT2.has('no end started 03-09'));
  });

  await t.test('the negation selects exactly the outside set (the Story 12.8 sweep use)', async () => {
    for (const [instant, inside] of [
      [T1, insideT1],
      [T2, insideT2]
    ] as const) {
      const outside = await outsideAt(instant);
      assert.strictEqual(outside.size + inside.size, byName.size);
      for (const name of byName.keys()) {
        assert.strictEqual(outside.has(name), !inside.has(name), `${instant} ${name}`);
      }
    }
  });
});
