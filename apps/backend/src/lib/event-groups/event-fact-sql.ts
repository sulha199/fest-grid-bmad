import { sql } from 'drizzle-orm';

/**
 * Story 13.1: the SQL fragments that read an event's facts for group detection and for the group review evidence (one definition, two readers).
 * Aliases: `e` events, `p` its primary post, `d` the day range, `m` the main schedule.
 */
/** One `day`-precision date range per event: rows of stage `event` first, every `day` row when the event has none. */
export const DAY_RANGE_LATERAL = sql`LEFT JOIN LATERAL (
  SELECT min(s.event_start_date) AS first_date, max(COALESCE(s.event_end_date, s.event_start_date)) AS last_date
  FROM schedules s
  WHERE s.event_id = e.id AND s.date_precision = 'day'
    AND (s.stage = 'event' OR NOT EXISTS (SELECT 1 FROM schedules s2 WHERE s2.event_id = e.id AND s2.date_precision = 'day' AND s2.stage = 'event'))
) d ON true`;

// `location_details` written through Drizzle is a jsonb STRING holding the object (production holds only that form; BUG-063), raw SQL writes an
// object: both are read.
export const MAIN_SCHEDULE_LATERAL = sql`LEFT JOIN LATERAL (
  SELECT s.location AS place, s.location_resolution AS resolution, (CASE WHEN jsonb_typeof(s.location_details) = 'string' THEN (s.location_details #>> '{}')::jsonb ELSE s.location_details END) ->> 'countryCode' AS country
  FROM schedules s WHERE s.event_id = e.id
  ORDER BY s.is_main_schedule DESC, s.event_start_date, s.id LIMIT 1
) m ON true`;

export const ACTIVE_EVENT = sql`e.deleted_at IS NULL AND e.merged_into_event_id IS NULL`;

export const FACT_COLUMNS = sql`
  e.id::text AS id, p.account_id::text AS account_id, e.event_name, e.core_event_name, e.series_key, e.activity_type, e.organizer_name,
  e.detail_level::text AS detail_level, e.group_detection_state,
  to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
  to_char(d.first_date, 'YYYY-MM-DD') AS first_date, to_char(d.last_date, 'YYYY-MM-DD') AS last_date,
  COALESCE(m.place, e.location) AS place, m.resolution AS resolution, m.country AS country`;

