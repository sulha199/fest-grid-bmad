import test from 'node:test';
import * as assert from 'node:assert';
import { buildDrizzleWhere } from './drizzle-where.js';
import { QueryCondition } from '@festgrid/domain/query';
import { pgTable, text, uuid, date, time, doublePrecision, boolean, PgDialect } from 'drizzle-orm/pg-core';

const testTable = pgTable('test_table', {
  id: uuid('id'),
  name: text('name'),
  types: text('types').array(),
});

const scheduleTestTable = pgTable('schedule_test_table', {
  eventId: uuid('event_id'),
  eventStartDate: date('event_start_date'),
  eventEndDate: date('event_end_date'),
  eventEndTime: time('event_end_time'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  applicableDaysOfWeek: text('applicable_days_of_week').array(),
  timezone: text('timezone'),
  timezoneStatus: text('timezone_status'),
  isDisplay: boolean('is_display'),
  datePrecision: text('date_precision'),
  // Story 11.34: stand-ins for the stored first and last day (the display columns are the descriptor's startCol and endCol).
  storedStartDate: date('stored_start_date'),
  storedEndDate: date('stored_end_date'),
});

const fieldMap = {
  name: testTable.name,
  types: testTable.types,
  unmapped: null,
  scheduleDateRange: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    // Story 3.6y: mirrors the real fieldMap's own shape (resolvers.ts's `scheduleDateRange`
    // entry) so this field's tests exercise the production descriptor shape.
    applicableDaysOfWeekCol: scheduleTestTable.applicableDaysOfWeek,
    // BUG-096: the timezone columns a `pastCutoff` reads, mirroring the production descriptor.
    timezoneCol: scheduleTestTable.timezone,
    timezoneStatusCol: scheduleTestTable.timezoneStatus,
  },
  // Story 3.6y: a legacy-shaped descriptor (same keys as scheduleDateRange above, minus
  // applicableDaysOfWeekCol) proving a caller that never adds the new column sees
  // byte-for-byte the same SQL as before this story (the Task 3 regression case).
  scheduleDateRangeLegacy: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
  },
  // BUG-096: the zoned descriptor without the weekday column, so a test can read the bare
  // daterange predicate.
  scheduleDateRangeLegacyZoned: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    timezoneCol: scheduleTestTable.timezone,
    timezoneStatusCol: scheduleTestTable.timezoneStatus,
  },
  // Story 0.i5d (AD-20 Rule 2/4) -- the TODAY temporal-filter bucket's `!ended` boundary.
  scheduleEndedBoundary: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    endTimeCol: scheduleTestTable.eventEndTime,
  },
  // Story 11.13: the display-column descriptors, with `conditionCol` (the is_display flag).
  scheduleDateRangeDisplay: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    conditionCol: scheduleTestTable.isDisplay,
    timezoneCol: scheduleTestTable.timezone,
    timezoneStatusCol: scheduleTestTable.timezoneStatus,
  },
  // Story 11.33: the display descriptor with `precisionCol`, as the production field map has it.
  scheduleDateRangePrecision: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    conditionCol: scheduleTestTable.isDisplay,
    precisionCol: scheduleTestTable.datePrecision,
    timezoneCol: scheduleTestTable.timezone,
    timezoneStatusCol: scheduleTestTable.timezoneStatus,
  },
  // Story 11.34: the production descriptor, with the pair of stored-date columns the month containment reads.
  scheduleDateRangeStoredPair: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    conditionCol: scheduleTestTable.isDisplay,
    precisionCol: scheduleTestTable.datePrecision,
    precisionStartCol: scheduleTestTable.storedStartDate,
    precisionEndCol: scheduleTestTable.storedEndDate,
    timezoneCol: scheduleTestTable.timezone,
    timezoneStatusCol: scheduleTestTable.timezoneStatus,
  },
  scheduleEndedBoundaryDisplay: {
    table: scheduleTestTable,
    eventIdCol: scheduleTestTable.eventId,
    correlateCol: testTable.id,
    startCol: scheduleTestTable.eventStartDate,
    endCol: scheduleTestTable.eventEndDate,
    endTimeCol: scheduleTestTable.eventEndTime,
    conditionCol: scheduleTestTable.isDisplay,
  },
  scheduleCoordinates: {
    latColumn: scheduleTestTable.latitude,
    lngColumn: scheduleTestTable.longitude,
  },
};

test('buildDrizzleWhere', async (t) => {
  await t.test('returns undefined for null/undefined condition', () => {
    assert.strictEqual(buildDrizzleWhere(null, fieldMap), undefined);
    assert.strictEqual(buildDrizzleWhere(undefined, fieldMap), undefined);
  });

  await t.test('handles eq operator', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'eq',
      value: 'Fest'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles ne operator', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'ne',
      value: 'Fest'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles contains operator on scalar column', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'contains',
      value: 'est'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles contains operator on array column', () => {
    const condition: QueryCondition = {
      field: 'types',
      operator: 'contains',
      value: 'music'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles in operator', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'in',
      value: ['a', 'b']
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles in operator on array column', () => {
    const condition: QueryCondition = {
      field: 'types',
      operator: 'in',
      value: ['MUSIC', 'ARTS']
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles notIn operator', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'notIn',
      value: ['a']
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles notIn operator on array column', () => {
    const condition: QueryCondition = {
      field: 'types',
      operator: 'notIn',
      value: ['MUSIC']
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles eq null', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'eq',
      value: null
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles ne null', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'ne',
      value: null
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('ignores unmapped fields silently', () => {
    const condition: QueryCondition = {
      field: 'unmapped',
      operator: 'eq',
      value: 'test'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.strictEqual(res, undefined);
  });

  await t.test('handles and group condition', () => {
    const condition: QueryCondition = {
      operator: 'and',
      conditions: [
        { field: 'name', operator: 'eq', value: 'a' },
        { field: 'name', operator: 'eq', value: 'b' }
      ]
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles or group condition', () => {
    const condition: QueryCondition = {
      operator: 'or',
      conditions: [
        { field: 'name', operator: 'eq', value: 'a' },
        { field: 'name', operator: 'eq', value: 'b' }
      ]
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('ignores empty group conditions', () => {
    const condition: QueryCondition = {
      operator: 'and',
      conditions: []
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.strictEqual(res, undefined);
  });

  await t.test('ignores group conditions with all unmapped fields', () => {
    const condition: QueryCondition = {
      operator: 'and',
      conditions: [
        { field: 'unmapped', operator: 'eq', value: 'a' }
      ]
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.strictEqual(res, undefined);
  });

  await t.test('handles empty array for in operator', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'in',
      value: []
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles empty array for notIn operator', () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'notIn',
      value: []
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('Story 11.33: precisionCol adds the month-row rule, built over the same from and to as the overlap', () => {
    const dialect = new PgDialect();
    const withPrecision = dialect.sqlToQuery(
      buildDrizzleWhere({ field: 'scheduleDateRangePrecision', operator: 'overlaps', value: { from: '2027-05-10', to: '2027-05-16' } }, fieldMap)!
    );
    assert.match(withPrecision.sql, /"schedule_test_table"."date_precision" IS DISTINCT FROM 'month' OR \$\d+::date IS NULL OR/);
    assert.match(withPrecision.sql, /::date <= "schedule_test_table"."event_start_date" AND .*::date >= COALESCE\("schedule_test_table"."event_end_date", "schedule_test_table"."event_start_date"\)/s);
    assert.deepStrictEqual(withPrecision.params.filter((p) => p === '2027-05-16').length >= 2, true);
    // An open-ended window (to null) keeps the rule in the SQL; the `to IS NULL` leg makes it a no-op for Anytime and UPCOMING.
    const open = dialect.sqlToQuery(
      buildDrizzleWhere({ field: 'scheduleDateRangePrecision', operator: 'overlaps', value: { from: '2027-05-10', to: null } }, fieldMap)!
    );
    assert.match(open.sql, /NULL IS NULL/);
  });

  await t.test('Story 11.34: the month containment reads the stored first and last day when the descriptor carries the pair, and only inside the month branch', () => {
    const dialect = new PgDialect();
    const q = dialect.sqlToQuery(
      buildDrizzleWhere({ field: 'scheduleDateRangeStoredPair', operator: 'overlaps', value: { from: '2027-05-25', to: '2027-05-31' } }, fieldMap)!
    );
    assert.match(q.sql, /"schedule_test_table"."date_precision" IS DISTINCT FROM 'month' OR \$\d+::date IS NULL OR \(\$\d+::date <= "schedule_test_table"."stored_start_date" AND \$\d+::date >= COALESCE\("schedule_test_table"."stored_end_date", "schedule_test_table"."stored_start_date"\)\)/);
    // The overlap test itself still reads the display columns.
    assert.match(q.sql, /daterange\("schedule_test_table"."event_start_date", COALESCE\("schedule_test_table"."event_end_date", "schedule_test_table"."event_start_date"\), '\[\]'\)\s+&& daterange/);
  });

  await t.test('Story 11.34: a descriptor with precisionCol but without the pair reads the display columns exactly as in Story 11.33', () => {
    const dialect = new PgDialect();
    const q = dialect.sqlToQuery(
      buildDrizzleWhere({ field: 'scheduleDateRangePrecision', operator: 'overlaps', value: { from: '2027-05-25', to: '2027-05-31' } }, fieldMap)!
    );
    assert.doesNotMatch(q.sql, /stored_start_date/);
    assert.match(q.sql, /::date <= "schedule_test_table"."event_start_date" AND .*::date >= COALESCE\("schedule_test_table"."event_end_date", "schedule_test_table"."event_start_date"\)/s);
  });

  await t.test('Story 11.33: a descriptor without precisionCol builds the same SQL as before (no month rule)', () => {
    const dialect = new PgDialect();
    const display = dialect.sqlToQuery(
      buildDrizzleWhere({ field: 'scheduleDateRangeDisplay', operator: 'overlaps', value: { from: '2027-05-10', to: '2027-05-16' } }, fieldMap)!
    );
    assert.doesNotMatch(display.sql, /date_precision|'month'/);
  });

  await t.test('Story 11.33: precisionCol combines with a pastCutoff, so the lower bound is the per-row cutoff date', () => {
    const dialect = new PgDialect();
    const q = dialect.sqlToQuery(
      buildDrizzleWhere(
        {
          field: 'scheduleDateRangePrecision',
          operator: 'overlaps',
          value: { from: '2027-05-10', to: '2027-05-31', pastCutoff: { instant: '2027-05-10T00:00:00.000Z', hidePastEventsAfterDays: 1 } },
        },
        fieldMap
      )!
    );
    assert.match(q.sql, /IS DISTINCT FROM 'month'/);
    assert.match(q.sql, /AT TIME ZONE/);
  });

  await t.test('Story 11.33 (review): the month containment reads the REQUESTED from, not the cutoff-lifted lower bound', () => {
    const dialect = new PgDialect();
    const q = dialect.sqlToQuery(
      buildDrizzleWhere(
        {
          field: 'scheduleDateRangePrecision',
          operator: 'overlaps',
          // THIS_MONTH of a signed-in user on 05-12 with hide-past (3 days): the cutoff date is 05-09, after the 05-01 start of a month row.
          value: { from: '2027-05-01', to: '2027-05-31', pastCutoff: { instant: '2027-05-12T00:00:00.000Z', hidePastEventsAfterDays: 3 } },
        },
        fieldMap
      )!
    );
    const monthRule = q.sql.slice(q.sql.indexOf("IS DISTINCT FROM 'month'"));
    const containment = monthRule.slice(0, monthRule.indexOf('COALESCE("schedule_test_table"."event_end_date"'));
    assert.match(containment, /\$\d+::date <= "schedule_test_table"."event_start_date"/, 'the requested from is a bound parameter');
    assert.doesNotMatch(containment, /AT TIME ZONE|past_cutoff/, 'no per-row cutoff expression inside the containment');
    assert.ok(q.params.includes('2027-05-01'), 'the requested from is sent as a parameter');
    // The overlap test above it still uses the lifted bound (a month that ended before the cutoff stays hidden).
    assert.match(q.sql.slice(0, q.sql.indexOf("IS DISTINCT FROM 'month'")), /AT TIME ZONE/);
  });

  await t.test('handles overlaps operator on scheduleDateRange field', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2026-08-01', to: '2026-08-07' }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles overlaps operator on scheduleDateRange field with to: null', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2026-08-01', to: null }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('overlaps with applicableDaysOfWeekCol present adds the weekday-containment guard (single day, Story 3.6y AC1/AC5)', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2026-08-01', to: '2026-08-01' }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /unnest/);
    assert.match(query.sql, /EXTRACT\(DOW/);
    assert.match(query.sql, /applicable_days_of_week/);
  });

  await t.test('overlaps with applicableDaysOfWeekCol present and to: null still constructs cleanly (UPCOMING-shaped, Story 3.6y AC4)', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2026-08-01', to: null }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /unnest/);
    assert.match(query.sql, /EXTRACT\(DOW/);
  });

  await t.test('overlaps without applicableDaysOfWeekCol stays byte-identical to pre-3.6y SQL (regression)', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRangeLegacy',
      operator: 'overlaps',
      value: { from: '2026-08-01', to: '2026-08-07' }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.doesNotMatch(query.sql, /unnest/);
    assert.doesNotMatch(query.sql, /EXTRACT\(DOW/);
    assert.doesNotMatch(query.sql, /applicable_days_of_week/);
  });

  await t.test('BUG-096: overlaps with pastCutoff takes its lower bound from schedule_past_cutoff_date per row, not the fixed `from`', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRangeLegacyZoned',
      operator: 'overlaps',
      value: { from: '2026-08-15', to: null, pastCutoff: { instant: '2026-08-15T17:30:00.000Z', hidePastEventsAfterDays: 3 } },
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const query = new PgDialect().sqlToQuery(res!);
    assert.match(query.sql, /&& daterange\(schedule_past_cutoff_date\(\$\d+::timestamptz, "schedule_test_table"\."timezone", "schedule_test_table"\."timezone_status"::text, \$\d+::integer\), NULL, '\[\]'\)/);
    assert.ok(query.params.includes('2026-08-15T17:30:00.000Z'));
    assert.ok(query.params.includes(3));
    // the fixed UTC `from` is not bound at all: the per-row bound replaces it
    assert.ok(!query.params.includes('2026-08-15'));
    // Story 11.13 (AC 15): the one `::date` left is the COARSE constant bound (UTC date of the instant, minus N + 1 days), stated next to the exact check
    assert.strictEqual((query.sql.match(/::date/g) ?? []).length, 1);
    assert.match(query.sql, /AT TIME ZONE 'UTC'\)::date - \$\d+::integer\), NULL, '\[\]'\)/);
    assert.ok(query.params.includes(4));
  });

  await t.test('BUG-096: with the weekday guard present, the same per-row cutoff is used in every place the bound appears', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2026-08-15', to: null, pastCutoff: { instant: '2026-08-15T17:30:00.000Z', hidePastEventsAfterDays: 0 } },
    };
    const query = new PgDialect().sqlToQuery(buildDrizzleWhere(condition, fieldMap)!);
    // the daterange itself, plus the guard's weekday offset and its day count
    assert.strictEqual(query.sql.match(/schedule_past_cutoff_date\(/g)?.length, 3);
    assert.match(query.sql, /unnest/);
  });

  await t.test('BUG-096: a user window (no pastCutoff) keeps the fixed from/to dates exactly as before', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2026-08-01', to: '2026-08-07' },
    };
    const query = new PgDialect().sqlToQuery(buildDrizzleWhere(condition, fieldMap)!);
    assert.doesNotMatch(query.sql, /schedule_past_cutoff_date/);
    assert.ok(query.params.includes('2026-08-01'));
    assert.ok(query.params.includes('2026-08-07'));
  });

  await t.test('BUG-096: a descriptor without the timezone columns ignores pastCutoff and uses `from`', () => {
    const condition: QueryCondition = {
      field: 'scheduleDateRangeLegacy',
      operator: 'overlaps',
      value: { from: '2026-08-15', to: null, pastCutoff: { instant: '2026-08-15T17:30:00.000Z', hidePastEventsAfterDays: 0 } },
    };
    const query = new PgDialect().sqlToQuery(buildDrizzleWhere(condition, fieldMap)!);
    assert.doesNotMatch(query.sql, /schedule_past_cutoff_date/);
    assert.ok(query.params.includes('2026-08-15'));
  });

  await t.test('BUG-096: a malformed pastCutoff from a client is ignored, never cast', () => {
    for (const bad of [
      'not-an-object',
      null,
      { instant: 'not a date', hidePastEventsAfterDays: 0 },
      { instant: '2026-08-15T00:00:00Z', hidePastEventsAfterDays: '0; DROP TABLE x' },
      { instant: '2026-08-15T00:00:00Z', hidePastEventsAfterDays: 1.5 },
      { instant: 5, hidePastEventsAfterDays: 0 },
    ]) {
      const condition: QueryCondition = {
        field: 'scheduleDateRange',
        operator: 'overlaps',
        value: { from: '2026-08-15', to: null, pastCutoff: bad },
      };
      const query = new PgDialect().sqlToQuery(buildDrizzleWhere(condition, fieldMap)!);
      assert.doesNotMatch(query.sql, /schedule_past_cutoff_date/, JSON.stringify(bad));
      assert.ok(query.params.includes('2026-08-15'), JSON.stringify(bad));
    }
  });

  await t.test('handles notEnded operator on scheduleEndedBoundary field', () => {
    const condition: QueryCondition = {
      field: 'scheduleEndedBoundary',
      operator: 'notEnded',
      value: { now: '2026-06-15T18:00:00Z', today: '2026-06-15' }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    // Generated SQL shape: an EXISTS anti-join, with the trailing 'Z'/offset stripped from
    // `now` before the `::timestamp` cast (Dev Notes -- casting a tz-qualified string to a
    // naive `timestamp` would otherwise be silently reinterpreted via the session's TimeZone
    // GUC). Rendered via the pg dialect's own toQuery, matching the existing overlaps-operator
    // tests' scope in this file (assert the condition is defined and the SQL text/params
    // contain the expected shape, not a config-fragile chunk-internals walk).
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /EXISTS/);
    assert.match(query.sql, /::timestamp/);
    assert.ok(query.params.includes('2026-06-15'));
    assert.ok(query.params.includes('2026-06-15T18:00:00'));
  });

  await t.test('Story 11.13: overlaps with conditionCol adds AND is_display inside the EXISTS; without it the SQL has no such condition', () => {
    const value = { from: '2026-08-15', to: '2026-08-20' };
    const flagged = buildDrizzleWhere({ field: 'scheduleDateRangeDisplay', operator: 'overlaps', value }, fieldMap);
    const plain = buildDrizzleWhere({ field: 'scheduleDateRangeLegacy', operator: 'overlaps', value }, fieldMap);
    const dialect = new PgDialect();
    assert.match(dialect.sqlToQuery(flagged!).sql, /AND "schedule_test_table"\."is_display"\s+AND daterange/);
    assert.doesNotMatch(dialect.sqlToQuery(plain!).sql, /is_display/);
  });

  await t.test('Story 11.13: the coarse bound is stated only with a pastCutoff and a zoned descriptor, and the per-row check stays', () => {
    const dialect = new PgDialect();
    const noCutoff = dialect.sqlToQuery(buildDrizzleWhere({ field: 'scheduleDateRangeDisplay', operator: 'overlaps', value: { from: '2026-08-15', to: null } }, fieldMap)!);
    assert.doesNotMatch(noCutoff.sql, /AT TIME ZONE 'UTC'/);
    const unzoned = dialect.sqlToQuery(
      buildDrizzleWhere(
        { field: 'scheduleDateRangeLegacy', operator: 'overlaps', value: { from: '2026-08-15', to: null, pastCutoff: { instant: '2026-08-15T17:30:00.000Z', hidePastEventsAfterDays: 0 } } },
        fieldMap
      )!
    );
    assert.doesNotMatch(unzoned.sql, /AT TIME ZONE 'UTC'/);
    const zoned = dialect.sqlToQuery(
      buildDrizzleWhere(
        { field: 'scheduleDateRangeDisplay', operator: 'overlaps', value: { from: '2026-08-15', to: '2026-08-30', pastCutoff: { instant: '2026-08-15T17:30:00.000Z', hidePastEventsAfterDays: 0 } } },
        fieldMap
      )!
    );
    assert.match(zoned.sql, /AT TIME ZONE 'UTC'/);
    assert.match(zoned.sql, /schedule_past_cutoff_date\(/);
    assert.ok(zoned.params.includes(1), 'N + 1 with N = 0');
  });

  await t.test('Story 11.13: notEnded with conditionCol restricts to the flagged rows; without it nothing changes', () => {
    const value = { now: '2026-06-15T18:00:00', today: '2026-06-15' };
    const dialect = new PgDialect();
    const flagged = dialect.sqlToQuery(buildDrizzleWhere({ field: 'scheduleEndedBoundaryDisplay', operator: 'notEnded', value }, fieldMap)!);
    const plain = dialect.sqlToQuery(buildDrizzleWhere({ field: 'scheduleEndedBoundary', operator: 'notEnded', value }, fieldMap)!);
    assert.match(flagged.sql, /AND "schedule_test_table"\."is_display"\s+AND NOT/);
    assert.doesNotMatch(plain.sql, /is_display/);
  });

  await t.test('notEnded takes a viewer wall-clock `now` (no offset) through unchanged (Story 11.22)', () => {
    const condition: QueryCondition = {
      field: 'scheduleEndedBoundary',
      operator: 'notEnded',
      value: { now: '2026-06-15T06:30:00', today: '2026-06-15' }
    };
    const query = new PgDialect().sqlToQuery(buildDrizzleWhere(condition, fieldMap)!);
    // The strip is a no-op for a string with no `Z` or offset: the Jakarta wall clock reaches the SQL as is.
    assert.ok(query.params.includes('2026-06-15T06:30:00'));
    assert.ok(query.params.includes('2026-06-15'));
  });

  await t.test('handles withinRadius operator on scheduleCoordinates field', () => {
    const condition: QueryCondition = {
      field: 'scheduleCoordinates',
      operator: 'withinRadius',
      value: { latitude: -6.2088, longitude: 106.8456, radiusKm: 10 }
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });

  await t.test('handles unknown operator safely', () => {
    const condition: QueryCondition = {
      field: 'name',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      operator: 'unknown' as any,
      value: 'a'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.strictEqual(res, undefined);
  });

  await t.test("handles 'not' group operator: wraps a single eq terminal's SQL in NOT (...)", () => {
    const condition: QueryCondition = {
      operator: 'not',
      conditions: [{ field: 'name', operator: 'eq', value: 'Fest' }]
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /NOT COALESCE\(/);
  });

  await t.test("'not' group negates every child together, not just the first (Epic 9 review P1)", () => {
    const condition: QueryCondition = {
      operator: 'not',
      conditions: [
        { field: 'name', operator: 'eq', value: 'Fest' },
        { field: 'types', operator: 'in', value: ['MUSIC'] },
      ],
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const query = new PgDialect().sqlToQuery(res!);
    assert.match(query.sql, /NOT COALESCE\(\(.*"name".*and.*"types"/is);
    assert.deepStrictEqual(query.params.slice(0, 2), ['Fest', 'MUSIC']);
  });

  await t.test("'not' group is null-inclusive: a NULL child result negates to TRUE (Epic 9 review P11)", () => {
    const condition: QueryCondition = {
      operator: 'not',
      conditions: [{ field: 'name', operator: 'contains', value: 'jazz' }],
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    const query = new PgDialect().sqlToQuery(res!);
    assert.match(query.sql, /NOT COALESCE\(.*, false\)/is);
  });

  await t.test("'not' group with zero compiled children returns undefined", () => {
    const condition: QueryCondition = {
      operator: 'not',
      conditions: [{ field: 'unmapped', operator: 'eq', value: 'a' }]
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.strictEqual(res, undefined);
  });

  await t.test("ne's updated null-inclusive SQL shape: renders IS DISTINCT FROM for a non-null value", () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'ne',
      value: 'Fest'
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /IS DISTINCT FROM/);
  });

  await t.test("notIn's updated null-inclusive SQL shape on a scalar column: IS NULL alongside NOT IN", () => {
    const condition: QueryCondition = {
      field: 'name',
      operator: 'notIn',
      value: ['a']
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /is null/i);
    assert.match(query.sql, /not in/i);
  });

  await t.test("notIn's updated null-inclusive SQL shape on an array column: IS NULL alongside the && ARRAY[...] guard", () => {
    const condition: QueryCondition = {
      field: 'types',
      operator: 'notIn',
      value: ['MUSIC']
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
    const dialect = new PgDialect();
    const query = dialect.sqlToQuery(res!);
    assert.match(query.sql, /IS NULL/);
    assert.match(query.sql, /&&/);
    assert.match(query.sql, /ARRAY\[/);
  });

  await t.test('handles deeply nested group condition', () => {
    const condition: QueryCondition = {
      operator: 'or',
      conditions: [
        {
          operator: 'and',
          conditions: [
            { field: 'name', operator: 'eq', value: 'a' },
            { field: 'types', operator: 'in', value: ['MUSIC'] }
          ]
        },
        { field: 'name', operator: 'eq', value: 'b' }
      ]
    };
    const res = buildDrizzleWhere(condition, fieldMap);
    assert.ok(res !== undefined);
  });
});

// Story 18.1 (AD-77): the `containsCondition` descriptor.
import { sql } from 'drizzle-orm';
const containsMap = { textSearch: { containsCondition: (text: string) => sql`probe(${text})` } };
const render = (c: QueryCondition, map: Record<string, unknown> = containsMap) => {
  const built = buildDrizzleWhere(c, map);
  return built ? new PgDialect().sqlToQuery(built) : undefined;
};

test('containsCondition: contains calls the callback with the text', () => {
  const q = render({ field: 'textSearch', operator: 'contains', value: 'jazz' });
  assert.strictEqual(q?.sql, 'probe($1)');
  assert.deepStrictEqual(q?.params, ['jazz']);
});

test('containsCondition: blank, non-string and array values match nothing', () => {
  for (const value of ['', '   ', 5, null, ['a']]) {
    const q = render({ field: 'textSearch', operator: 'contains', value } as QueryCondition);
    assert.strictEqual(q?.sql, 'false', JSON.stringify(value));
  }
});

test('containsCondition: other operators fail closed (false, never a dropped leaf)', () => {
  for (const operator of ['eq', 'ne', 'in', 'notIn'] as const) {
    assert.strictEqual(render({ field: 'textSearch', operator, value: 'x' } as QueryCondition)?.sql, 'false', operator);
  }
});

test('containsCondition: a non-contains leaf keeps its place in an `and` and under `not`', () => {
  const inAnd = render({ operator: 'and', conditions: [{ field: 'textSearch', operator: 'ne', value: 'x' }, { field: 'textSearch', operator: 'contains', value: 'jazz' }] } as unknown as QueryCondition);
  assert.match(inAnd!.sql, /false/);
  assert.match(inAnd!.sql, /probe/);
  const negated = render({ operator: 'not', conditions: [{ field: 'textSearch', operator: 'ne', value: 'x' }] } as unknown as QueryCondition);
  assert.ok(negated, 'the not group keeps its leaf');
  assert.match(negated!.sql, /false/);
});

test('containsCondition: a descriptor without the key behaves as before', () => {
  const q = render({ field: 'name', operator: 'contains', value: 'x' }, { name: testTable.name });
  assert.match(q!.sql, /ilike/i);
});
