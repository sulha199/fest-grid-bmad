import test from 'node:test';
import * as assert from 'node:assert';
import { PgDialect } from 'drizzle-orm/pg-core';
import { buildDefaultEventVisibilityConditions } from '@festgrid/domain/events';
import { buildDefaultEventDateOrder, buildEventFieldMap, buildEventListVisibilityConditions, eventListRowProjection, nextDateSortSql, nextSortTimestampSql } from './event-list-conditions.js';

// Story 15.4 AC 8: the module moved out of the `events` resolver; the text of the default order, the visibility list and the field map is
// the text the list always had ("list results do not change"). The behavioural proof is the unchanged `events-*.test.ts` family.
const dialect = new PgDialect();
const text = (query: Parameters<PgDialect['sqlToQuery']>[0]) => dialect.sqlToQuery(query).sql.replace(/\s+/g, ' ').trim();

test('the default order is the list\'s three-step next-timestamp key ending in the unique events.id', () => {
  const rendered = dialect.sqlToQuery(buildDefaultEventDateOrder('2036-03-10'));
  // Story 16.10: the running-events key reads the viewer's day twice (start before it, end on or after it); s2 reads it once.
  assert.deepStrictEqual(rendered.params, ['2036-03-10', '2036-03-10', '2036-03-10']);
  // Story 16.2 (AD-70 rule 1): each subquery returns ONE timestamp (date + start time), so the time belongs to the schedule that gives the date.
  const stamp = (a: string) =>
    `((CASE WHEN ${a}.date_precision = 'month' THEN COALESCE(${a}.display_end_date, ${a}.display_start_date) ELSE ${a}.display_start_date END) + ` +
    `CASE WHEN ${a}.date_precision = 'month' THEN time '23:59:59.999999' ELSE COALESCE(${a}.event_start_time, time '23:59:59.999998') END)`;
  // Story 16.10 (owner, 2026-12-30): running events first, by END date (`s8` chooses the row as `s2` does; NULL when it is not running).
  const running =
    "(SELECT CASE WHEN s8.date_precision <> 'month' AND s8.display_start_date < $1 THEN COALESCE(s8.display_end_date, s8.display_start_date) END " +
    'FROM schedules s8 WHERE s8.event_id = "events"."id" AND s8.is_display AND COALESCE(s8.display_end_date, s8.display_start_date) >= $2 ' +
    `ORDER BY ${stamp('s8')} ASC LIMIT 1) ASC NULLS LAST, `;
  const expected =
    running +
    'COALESCE( ' +
    `(SELECT ${stamp('s2')} FROM schedules s2 ` +
    'WHERE s2.event_id = "events"."id" AND s2.is_display AND COALESCE(s2.display_end_date, s2.display_start_date) >= $3 ' +
    `ORDER BY ${stamp('s2')} ASC LIMIT 1), ` +
    `(SELECT ${stamp('s3')} FROM schedules s3 ` +
    'WHERE s3.event_id = "events"."id" AND s3.is_main_schedule = true AND s3.is_display ' +
    `ORDER BY ${stamp('s3')} ASC LIMIT 1), ` +
    `(SELECT ${stamp('s4')} FROM schedules s4 ` +
    'WHERE s4.event_id = "events"."id" AND s4.is_display ' +
    `ORDER BY ${stamp('s4')} ASC LIMIT 1) ` +
    ') ASC, "events"."id" ASC';
  assert.strictEqual(text(buildDefaultEventDateOrder('2036-03-10')), expected);
  assert.ok(text(buildDefaultEventDateOrder('2036-03-10')).endsWith('"events"."id" ASC'), 'the order ends in the unique key');
  assert.ok(!text(buildDefaultEventDateOrder('2036-03-10')).includes('event_start_time ASC'), 'no separate time key: the time is inside the one timestamp');
});

test('the sort timestamp is the sort date plus the start time, an untimed marker and a month marker', () => {
  assert.strictEqual(
    text(nextSortTimestampSql('x')),
    "((CASE WHEN x.date_precision = 'month' THEN COALESCE(x.display_end_date, x.display_start_date) ELSE x.display_start_date END) + " +
      "CASE WHEN x.date_precision = 'month' THEN time '23:59:59.999999' ELSE COALESCE(x.event_start_time, time '23:59:59.999998') END)",
  );
});

test('a month row sorts by the last day of its month, any other row by its display start date', () => {
  assert.strictEqual(
    text(nextDateSortSql('x')),
    "(CASE WHEN x.date_precision = 'month' THEN COALESCE(x.display_end_date, x.display_start_date) ELSE x.display_start_date END)",
  );
});

test('the visibility list is the domain function\'s output for the same input', () => {
  const now = new Date('2036-03-10T05:00:00Z');
  assert.deepStrictEqual(
    buildEventListVisibilityConditions({ hidePastEventsAfterDays: 3, userId: 'u1', now }),
    buildDefaultEventVisibilityConditions({ hidePastEventsAfterDays: 3, userId: 'u1', now }),
  );
  assert.deepStrictEqual(
    buildEventListVisibilityConditions({ hidePastEventsAfterDays: 0, userId: null, now }),
    buildDefaultEventVisibilityConditions({ hidePastEventsAfterDays: 0, userId: null, now }),
  );
});

test('the field map keeps the list\'s fields; the user-bound ones are false for a signed-out caller', () => {
  const pastCutoff = { instant: '2036-03-10T05:00:00.000Z', hidePastEventsAfterDays: 0 };
  const signedOut = buildEventFieldMap({ userId: null, pastCutoff });
  for (const key of ['id', 'eventName', 'scheduleDateRange', 'scheduleEndedBoundary', 'isFavorited', 'isAddedToCalendar', 'isFromSubscribedAccount', 'isReportedByCurrentUser', 'isPastEvent', 'isHiddenByModeration', 'favoriteCount', 'socialMediaAccountProfileId']) {
    assert.ok(key in signedOut, `field map has ${key}`);
  }
  for (const key of ['isFavorited', 'isAddedToCalendar', 'isFromSubscribedAccount', 'isReportedByCurrentUser'] as const) {
    assert.strictEqual(text(signedOut[key] as never), 'false', `${key} is false with no user`);
  }
  const signedIn = buildEventFieldMap({ userId: '00000000-0000-4000-8000-000000000001', pastCutoff });
  assert.notStrictEqual(text(signedIn.isFavorited as never), 'false');
  assert.strictEqual(
    text(signedOut.isPastEvent),
    text(buildEventFieldMap({ userId: 'x', pastCutoff }).isPastEvent),
    'isPastEvent depends on the cutoff only, not on the user',
  );
});

test('the row projection carries the joined image and post columns every list item needs', () => {
  assert.deepStrictEqual(Object.keys(eventListRowProjection).sort(), [
    'durableImageUrl', 'durableThumbnailUrl', 'id', 'imageUrl', 'imageUrlExpiresAt', 'isImageStorageOptedIn', 'originalPostUrl', 'postId', 'sourcePostUrl', 'videoUrl',
  ]);
});
