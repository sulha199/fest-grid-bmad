import test from 'node:test';
import * as assert from 'node:assert';
import { PgDialect, pgTable, uuid, timestamp, alias } from 'drizzle-orm/pg-core';
import { buildEventWithinRetentionCondition, REGISTRATION_RETENTION_GRACE_DAYS } from './retention-sql.js';

const INSTANT = '2033-03-10T17:30:00.000Z';
const dialect = new PgDialect();

const eventRows = pgTable('event_rows', {
  id: uuid('id'),
  deletedAt: timestamp('deleted_at'),
});

test('buildEventWithinRetentionCondition', async (t) => {
  const query = dialect.sqlToQuery(buildEventWithinRetentionCondition(INSTANT, eventRows));

  await t.test('pins one grace day as an exported constant', () => {
    assert.strictEqual(REGISTRATION_RETENTION_GRACE_DAYS, 1);
  });

  await t.test('is an EXISTS over the event\'s schedules comparing the end date, else the start date, with the shared cutoff call', () => {
    assert.strictEqual(
      query.sql,
      'EXISTS (SELECT 1 FROM "schedules" WHERE "schedules"."event_id" = "event_rows"."id" AND COALESCE("schedules"."event_end_date", "schedules"."event_start_date") >= schedule_past_cutoff_date($1::timestamptz, "schedules"."timezone", "schedules"."timezone_status"::text, $2::integer))'
    );
  });

  await t.test('binds the instant and one grace day, never interpolating them', () => {
    assert.deepStrictEqual(query.params, [INSTANT, 1]);
    assert.ok(!query.sql.includes(INSTANT));
  });

  await t.test('writes no cutoff logic of its own', () => {
    assert.ok(query.sql.includes('schedule_past_cutoff_date('));
    assert.ok(!/AT TIME ZONE/i.test(query.sql));
    assert.ok(!/RESOLVED/.test(query.sql));
    assert.ok(!/interval|\+ 1|- 1/i.test(query.sql));
  });

  await t.test('does not test deleted_at (the caller adds activeOnly; the Story 12.8 sweep uses the negation)', () => {
    assert.ok(!/deleted_at/.test(query.sql));
  });

  await t.test('works with the aliased events table a caller passes', () => {
    const aliasedQuery = dialect.sqlToQuery(buildEventWithinRetentionCondition(INSTANT, alias(eventRows, 'e')));
    assert.ok(aliasedQuery.sql.includes('"schedules"."event_id" = "e"."id"'));
  });
});
