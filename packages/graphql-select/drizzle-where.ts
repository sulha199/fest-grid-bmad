import { SQL, and, or, ilike, inArray, notInArray, eq, sql, isNotNull, isNull } from "drizzle-orm";
import { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { QueryCondition, isGroupCondition } from "@festgrid/domain/query";
import { buildPastCutoffDateSql, readPastCutoff } from "./past-cutoff-sql.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FieldColumnMap = Record<string, PgColumn | any>;

export function buildDrizzleWhere(
  condition: QueryCondition | null | undefined,
  fieldMap: FieldColumnMap
): SQL | undefined {
  if (!condition) return undefined;

  if (isGroupCondition(condition)) {
    if (!condition.conditions || condition.conditions.length === 0) {
      return undefined;
    }

    const parts = condition.conditions
      .map(c => buildDrizzleWhere(c, fieldMap))
      .filter((p): p is SQL => p !== undefined);

    if (parts.length === 0) return undefined;

    if (condition.operator === "and") {
      return and(...parts);
    } else if (condition.operator === "or") {
      return or(...parts);
    } else if (condition.operator === "not") {
      // Story 9.2 (AC1) -- negates the whole group (all children ANDed, not just the first: a
      // hand-built `not` with several children means "none of these"). Epic 9 review (P11): the
      // negated SQL is wrapped in COALESCE(..., false) so a NULL result -- e.g. a
      // `withinRadius` BETWEEN over an event with no coordinates -- negates to TRUE instead of
      // staying NULL and dropping the row, keeping "NOT includes events with no value" (SPEC)
      // true for every leaf that reaches this fallback, not only the `ne`/`notIn` terminals.
      return sql`NOT COALESCE(${and(...parts)}, false)`;
    }
    return undefined;
  }

  // Terminal Condition
  const { field, operator, value } = condition;
  const column = fieldMap[field];

  if (!column) {
    // If the field isn't explicitly mapped, we ignore it silently (per DSL intent to ignore unknown fields/out-of-scope fields)
    return undefined;
  }

  // Story 3.6v -- a "match condition" descriptor: used when a field's membership test can't be
  // expressed as a direct column comparison (e.g. the AD-31 Rule 4 account-match helper, which
  // must OR across two link tables rather than compare one column). The descriptor's callback
  // receives the normalized value list and returns the ready SQL boolean; this keeps this
  // generic DSL file free of any app-specific join knowledge -- the callback is supplied by the
  // caller's own fieldMap, same dependency-injection shape the table/column descriptors below
  // (scheduleDateRange, withinRadius) already use, just made operator-agnostic.
  if (column && typeof column === "object" && typeof (column as { matchCondition?: unknown }).matchCondition === "function") {
    const matchCondition = (column as { matchCondition: (values: unknown[]) => SQL }).matchCondition;
    switch (operator) {
      case "eq":
        return value === null ? sql`false` : matchCondition([value]);
      case "ne":
        return value === null ? sql`true` : sql`NOT ${matchCondition([value])}`;
      case "in":
        if (!Array.isArray(value) || value.length === 0) return sql`false`;
        return matchCondition(value);
      case "notIn":
        if (!Array.isArray(value) || value.length === 0) return sql`true`;
        return sql`NOT ${matchCondition(value)}`;
      default:
        return undefined;
    }
  }

  // Story 18.1 (AD-77) -- a "contains condition" descriptor: a text search whose parts live in several tables, so it cannot be one
  // column comparison. Only `contains` is answered; any other operator fails closed (`false`, never a dropped leaf, which would widen an
  // `and` and make `not` negate nothing); a negation is the `not` group.
  // A non-string or blank value matches nothing (fail closed), never everything. The callback is supplied by the caller's field map.
  if (column && typeof column === "object" && typeof (column as { containsCondition?: unknown }).containsCondition === "function") {
    if (operator !== "contains") return sql`false`;
    if (typeof value !== "string" || value.trim() === "") return sql`false`;
    return (column as { containsCondition: (text: string) => SQL }).containsCondition(value);
  }

  // Special handling for array columns vs scalar columns when using "in" or "contains"
  // If the column is an array column (like text[] for types/categories), we need to handle "in" properly.
  // Actually, Drizzle array contains is `arrayContains(col, [val])`
  const isArrayColumn = column.dataType === "array";

  switch (operator) {
    case "eq":
      if (value === null) return isNull(column);
      return eq(column, value);
    case "ne":
      if (value === null) return isNotNull(column);
      // Story 9.2 (AC1) -- null-inclusive: `IS DISTINCT FROM` (unlike `<> `/`ne`) also matches a
      // row with no value for this column, satisfying "NULL != x" for e.g. `NOT venueType=CAFE`.
      return sql`${column} IS DISTINCT FROM ${value}`;
    case "contains":
      if (isArrayColumn) {
        // We assume "contains" on an array column means the array contains the value.
        // Wait, Drizzle pg-core array doesn't have a direct ilike inside array. But wait, AD-1 says `contains` is substring match.
        // For array columns (like performers), we can do `sql\`${value} = ANY(${column})\`` for exact match, or for substring:
        // `EXISTS (SELECT 1 FROM unnest(${column}) AS elem WHERE elem ILIKE ${`%${value}%`})`
        // Let's implement array ilike matching
        return sql`EXISTS (SELECT 1 FROM unnest(${column}) AS elem WHERE elem ILIKE ${`%${value}%`})`;
      }
      return ilike(column, `%${value}%`);
    case "in":
      if (!Array.isArray(value) || value.length === 0) return sql`false`; // In empty array is always false
      if (isArrayColumn) {
        // If the column is an array, "in" means there's an intersection between the column array and the value array.
        // Drizzle provides overlap operator `&&`. Array must be constructed safely to avoid comma expansion.
        const elements = value.map((v) => sql`${v}`);
        return sql`${column} && ARRAY[${sql.join(elements, sql`, `)}]`;
      }
      return inArray(column, value);
    case "notIn":
      if (!Array.isArray(value) || value.length === 0) return sql`true`; // Not in empty array is always true
      if (isArrayColumn) {
        // Story 9.2 (AC1) -- null-inclusive: a row with no value for this array column (NULL)
        // also satisfies "not in [...]" (NULL != any of the listed values).
        const elements = value.map((v) => sql`${v}`);
        return sql`(${column} IS NULL OR NOT (${column} && ARRAY[${sql.join(elements, sql`, `)}]))`;
      }
      // Story 9.2 (AC1) -- null-inclusive: a row with no value for this scalar column (NULL)
      // also satisfies "not in [...]" (NULL != any of the listed values).
      return or(isNull(column), notInArray(column, value));
    case "overlaps": {
      const { from, to, pastCutoff } = value as { from: string; to: string | null; pastCutoff?: unknown };
      const { table, eventIdCol, correlateCol, startCol, endCol, conditionCol, precisionCol, precisionStartCol, precisionEndCol, applicableDaysOfWeekCol, timezoneCol, timezoneStatusCol } = column as {
        table: PgTable;
        eventIdCol: PgColumn;
        correlateCol: PgColumn;
        startCol: PgColumn;
        endCol: PgColumn;
        conditionCol?: PgColumn;
        precisionCol?: PgColumn;
        precisionStartCol?: PgColumn;
        precisionEndCol?: PgColumn;
        applicableDaysOfWeekCol?: PgColumn;
        timezoneCol?: PgColumn;
        timezoneStatusCol?: PgColumn;
      };
      const toSql = to === null ? sql`NULL` : sql`${to}::date`;
      // BUG-096 -- the window's lower bound. A plain `from` date is one fixed day for every
      // schedule; with a (well-formed) `pastCutoff` AND a descriptor that carries the timezone
      // columns it is instead, per schedule row, the date of `pastCutoff.instant` in that row's
      // own timezone minus N days -- the same day the card's "Ended" label turns over on. The
      // weekday guard below reads the same bound, so a narrowed-weekday schedule stays judged by
      // its last real occurrence in the same zone. Without both, `from` applies unchanged.
      const cutoff = readPastCutoff(pastCutoff);
      const fromSql = cutoff && timezoneCol && timezoneStatusCol
        ? buildPastCutoffDateSql(cutoff, timezoneCol, timezoneStatusCol)
        : sql`${from}::date`;
      // Story 3.6y (AD-19 "single domain mechanism") -- when the fieldMap descriptor carries
      // applicableDaysOfWeekCol, append a closed-form weekday-containment guard so a schedule
      // narrowed to specific weekdays (e.g. `['MON']`) does not match a day-of-week/dateRange/
      // temporal-filter query window that contains none of those weekdays, even though the
      // schedule's raw [startCol, endCol] span overlaps the window. See drizzle-where.test.ts
      // and this story's Dev Notes for the O(1)-per-row rationale (unnest over the schedule's
      // own tiny array, never a per-day generate_series loop over the query's own range).
      const weekdayGuard = applicableDaysOfWeekCol
        ? sql`
          AND (
            ${applicableDaysOfWeekCol} IS NULL
            OR cardinality(${applicableDaysOfWeekCol}) = 0
            OR EXISTS (
              SELECT 1 FROM unnest(${applicableDaysOfWeekCol}) AS aw(code)
              WHERE MOD(
                (CASE aw.code
                  WHEN 'SUN' THEN 0 WHEN 'MON' THEN 1 WHEN 'TUE' THEN 2 WHEN 'WED' THEN 3
                  WHEN 'THU' THEN 4 WHEN 'FRI' THEN 5 WHEN 'SAT' THEN 6 END)
                - EXTRACT(DOW FROM GREATEST(${startCol}, ${fromSql}))::int + 7, 7
              ) <= (
                LEAST(COALESCE(${endCol}, ${startCol}), COALESCE(${toSql}, COALESCE(${endCol}, ${startCol})))
                - GREATEST(${startCol}, ${fromSql})
              )
            )
          )
        `
        : sql``;
      // Story 11.13 (AD-58 Rule 3): `conditionCol` (the `is_display` flag) restricts the rows that count, and the generated display columns
      // are NULL for an unflagged row, so without it `daterange(NULL, ...)` would have an unbounded start.
      const conditionSql = conditionCol ? sql`AND ${conditionCol}` : sql``;
      // Story 11.33 (AD-58 planned amendment 3): a `month` row stands for a whole month, so it matches only an open-ended window (`to` null:
      // Anytime, UPCOMING, hide-past) or a window that contains its whole display range. A day, a week or a 10-day range inside the month
      // never lists it. The containment reads the REQUESTED `from`, never `fromSql`: with `pastCutoff` the lower bound of the overlap is the per-row
      // hide-past cutoff date (today minus N days), which lies after the first day of a month that began more than N days ago, so reading it
      // here would hide a month event from the THIS_MONTH window of a signed-in user with hide-past on (review round, Story 11.33). The cutoff
      // still decides "has it ended" through the overlap test above. A descriptor without `precisionCol` behaves exactly as before.
      // Story 11.34 (AD-58 planned amendment 3, owner 2026-12-25): the containment test of a `month` row reads the row's STORED first and last
      // day (`precisionStartCol` and `precisionEndCol`), not the display columns: a flagged `registration` row's display columns hold only its
      // end (a dummy date), so its window was [last day, last day] and a window of the month's last days listed it. Read only for a `month` row
      // (the OR short-circuits for a `day` row), and only when the descriptor carries the pair; without it the display columns are read as before.
      const containStartCol = precisionStartCol ?? startCol;
      const containEndCol = precisionEndCol ?? endCol;
      const precisionSql = precisionCol
        ? sql`AND (${precisionCol} IS DISTINCT FROM 'month' OR ${toSql} IS NULL OR (${from}::date <= ${containStartCol} AND ${toSql} >= COALESCE(${containEndCol}, ${containStartCol})))`
        : sql``;
      // Story 11.13 (AC 15): a COARSE constant bound next to the exact per-row check, so the default visibility filter can use the partial
      // GiST index. Every row's own-zone cutoff date lies at least one day before the UTC date of the instant minus N days (zones span
      // UTC-12 to UTC+14), so this range never excludes a row the exact check keeps; the per-row check alone decides the result.
      const coarseSql = cutoff && timezoneCol && timezoneStatusCol
        ? sql`AND daterange(${startCol}, COALESCE(${endCol}, ${startCol}), '[]')
              && daterange(((${cutoff.instant}::timestamptz AT TIME ZONE 'UTC')::date - ${cutoff.hidePastEventsAfterDays + 1}::integer), ${toSql}, '[]')`
        : sql``;
      return sql`EXISTS (
        SELECT 1 FROM ${table}
        WHERE ${eventIdCol} = ${correlateCol}
          ${conditionSql}
          ${coarseSql}
          AND daterange(${startCol}, COALESCE(${endCol}, ${startCol}), '[]')
              && daterange(${fromSql}, ${toSql}, '[]')
          ${precisionSql}
          ${weekdayGuard}
      )`;
    }
    case "notEnded": {
      // AD-20 Rule 2/4 -- mirrors `isEventEnded`'s (packages/ui/src/features/events/
      // format-event-date.ts) boolean. The schedule's end date + end time is a local wall-clock
      // value, so `now` must be a wall clock too: since Story 11.22 (BUG-097, Q2 option A) the
      // caller sends the VIEWER's wall-clock instant (`resolveZonedNowISO`, `YYYY-MM-DDTHH:mm:ss`,
      // no offset) and `today` is the viewer's day, from the same zone. A caller with no zone sends
      // the UTC ISO string, whose trailing `Z` is stripped below. Known residual: a schedule whose
      // own zone differs from the viewer's is compared on the viewer's clock (see the `ended-cases`
      // fixture header), so the card badge can disagree for a few hours.
      const { now, today } = value as { now: string; today: string };
      const { table, eventIdCol, correlateCol, startCol, endCol, endTimeCol, conditionCol } = column as {
        table: PgTable;
        eventIdCol: PgColumn;
        correlateCol: PgColumn;
        startCol: PgColumn;
        endCol: PgColumn;
        endTimeCol: PgColumn;
        conditionCol?: PgColumn;
      };
      // Story 11.13: only the rows that count (`is_display`) decide whether the event has ended.
      const conditionSql = conditionCol ? sql`AND ${conditionCol}` : sql``;
      // Strip any trailing 'Z'/offset before interpolating into a `::timestamp`
      // (timezone-naive) cast (a no-op for the viewer wall-clock string).
      // Casting a tz-qualified string to a naive `timestamp` type makes Postgres
      // silently reinterpret it via the session's `TimeZone` GUC, which this app's
      // connection (apps/backend/src/db/client.ts) does not pin to UTC.
      const naiveNow = now.replace(/Z$|[+-]\d{2}:?\d{2}$/, '');
      return sql`EXISTS (
        SELECT 1 FROM ${table}
        WHERE ${eventIdCol} = ${correlateCol}
          ${conditionSql}
          AND NOT (
            COALESCE(${endCol}, ${startCol}) < ${today}::date
            OR (
              COALESCE(${endCol}, ${startCol}) = ${today}::date
              AND ${endTimeCol} IS NOT NULL
              AND (COALESCE(${endCol}, ${startCol})::timestamp + ${endTimeCol}) <= ${naiveNow}::timestamp
            )
          )
      )`;
    }
    case "withinRadius": {
      const { latitude, longitude, radiusKm } = value as { latitude: number; longitude: number; radiusKm: number };
      const { latColumn, lngColumn } = column as { latColumn: PgColumn; lngColumn: PgColumn };
      // Bounding-box pre-filter (uses the schedule_coordinates_idx btree index) + exact
      // spherical-law-of-cosines trim (NOT the haversine formula — see the note in
      // packages/domain/src/geolocation/computeDistanceKm.ts, Story 1.i1f finding 10).
      // 1 degree of latitude ≈ 111.32 km; longitude degree length shrinks with cos(latitude).
      // NOTE: This exact formula must be mirrored client-side by packages/domain/src/geolocation/computeDistanceKm.ts
      const latDelta = radiusKm / 111.32;
      const lngDelta = radiusKm / (111.32 * Math.cos((latitude * Math.PI) / 180));
      return and(
        sql`${latColumn} BETWEEN ${latitude - latDelta} AND ${latitude + latDelta}`,
        sql`${lngColumn} BETWEEN ${longitude - lngDelta} AND ${longitude + lngDelta}`,
        sql`(
          6371 * acos(
            LEAST(1, GREATEST(-1,
              cos(radians(${latitude})) * cos(radians(${latColumn})) *
              cos(radians(${lngColumn}) - radians(${longitude})) +
              sin(radians(${latitude})) * sin(radians(${latColumn}))
            ))
          )
        ) <= ${radiusKm}`
      );
    }
    default:
      return undefined;
  }
}
