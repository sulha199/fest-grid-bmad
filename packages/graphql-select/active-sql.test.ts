import test from 'node:test';
import * as assert from 'node:assert';
import { PgDialect, pgTable, text, date, uuid, timestamp } from 'drizzle-orm/pg-core';
import { alias } from 'drizzle-orm/pg-core';
import { buildActiveEventCondition, buildActiveScheduleCondition } from './active-sql.js';

const INSTANT = '2033-03-10T17:30:00.000Z';
const dialect = new PgDialect();

const scheduleRows = pgTable('schedule_rows', {
  startDate: date('event_start_date'),
  endDate: date('event_end_date'),
  timezone: text('timezone'),
  timezoneStatus: text('timezone_status'),
});
const eventRows = pgTable('event_rows', {
  id: uuid('id'),
  deletedAt: timestamp('deleted_at'),
});

function scheduleCols(t: typeof scheduleRows) {
  return { startDateCol: t.startDate, endDateCol: t.endDate, timezoneCol: t.timezone, timezoneStatusCol: t.timezoneStatus };
}

test('buildActiveScheduleCondition', async (t) => {
  const query = dialect.sqlToQuery(buildActiveScheduleCondition(INSTANT, scheduleCols(scheduleRows)));

  await t.test('compares the end date, else the start date, with the shared cutoff call', () => {
    assert.strictEqual(
      query.sql,
      'COALESCE("schedule_rows"."event_end_date", "schedule_rows"."event_start_date") >= schedule_past_cutoff_date($1::timestamptz, "schedule_rows"."timezone", "schedule_rows"."timezone_status"::text, $2::integer)'
    );
  });

  await t.test('contains the schedule_past_cutoff_date call and no re-implemented cutoff', () => {
    assert.ok(query.sql.includes('schedule_past_cutoff_date('));
    assert.ok(!/AT TIME ZONE/i.test(query.sql));
    assert.ok(!/RESOLVED/.test(query.sql));
    assert.ok(!/interval|\+ 1|- 1/i.test(query.sql));
  });

  await t.test('binds the instant and the literal-zero grace days, never interpolating them', () => {
    assert.deepStrictEqual(query.params, [INSTANT, 0]);
    assert.ok(!query.sql.includes(INSTANT));
  });

  await t.test('works with the aliased table a caller passes', () => {
    const aliased = alias(scheduleRows, 's');
    const aliasedQuery = dialect.sqlToQuery(buildActiveScheduleCondition(INSTANT, scheduleCols(aliased as unknown as typeof scheduleRows)));
    assert.ok(aliasedQuery.sql.startsWith('COALESCE("s"."event_end_date", "s"."event_start_date") >= schedule_past_cutoff_date($1::timestamptz, "s"."timezone", "s"."timezone_status"::text, $2::integer)'));
  });
});

test('buildActiveEventCondition', async (t) => {
  const query = dialect.sqlToQuery(buildActiveEventCondition(INSTANT, eventRows));

  await t.test('is a soft-delete guard plus an EXISTS over the event\'s schedules', () => {
    assert.ok(query.sql.includes('"event_rows"."deleted_at" is null'));
    assert.ok(query.sql.includes('EXISTS (SELECT 1 FROM "schedules" WHERE "schedules"."event_id" = "event_rows"."id" AND '));
  });

  await t.test('uses the shared cutoff call on the schedule columns and binds its parameters', () => {
    assert.ok(query.sql.includes('schedule_past_cutoff_date($1::timestamptz, "schedules"."timezone", "schedules"."timezone_status"::text, $2::integer)'));
    assert.deepStrictEqual(query.params, [INSTANT, 0]);
    assert.ok(!/AT TIME ZONE/i.test(query.sql));
  });

  await t.test('works with the aliased events table a caller passes', () => {
    const aliasedQuery = dialect.sqlToQuery(buildActiveEventCondition(INSTANT, alias(eventRows, 'e')));
    assert.ok(aliasedQuery.sql.includes('"e"."deleted_at" is null'));
    assert.ok(aliasedQuery.sql.includes('"schedules"."event_id" = "e"."id"'));
  });
});
