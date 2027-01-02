import { sql } from 'drizzle-orm';
import { buildEventsQueryCondition, resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { nextDateSortSql } from '../events/event-list-conditions.js';
import { buildPipelineConditions } from './read-pipeline.js';
import type { DiscoveryLists } from '@festgrid/domain/discovery';
import type { DiscoveryListName } from './bucket-types.js';

/**
 * Story 15.4 AC 9 and Task 4.2 (PRD 3.21 "Composition and Order"): the candidates of a build are the events still open in the next 60 days.
 * An untested start value; Story 15.5 moves it into the ranking `config`.
 */
export const DISCOVERY_CANDIDATE_WINDOW_DAYS = 60;

/**
 * One candidate, with exactly the fields of `DiscoveryCandidate` (Story 15.1, `packages/domain/src/discovery`) and no other. This story
 * does not import that type (it does not exist on this branch; slice C13 builds it); Story 15.5 replaces this local type by the import and
 * adds the assignability check.
 */
export type DiscoveryCandidateRow = {
  id: string;
  categories: string[];
  types: string[];
  /** The primary post's account id, or null with no post. */
  accountId: string | null;
  /** The post's full ISO 8601 time in UTC, or null. */
  postedAt: string | null;
  /** `yyyy-mm-dd`: the display start date of the schedule row the list sorts by, or null when no schedule is displayed. */
  startDate: string | null;
  /** `datePrecision` of the same schedule row (`day` when there is none). */
  datePrecision: 'day' | 'month';
  /** Only venues with both numbers. */
  venues: { latitude: number; longitude: number }[];
};

type LoaderRow = {
  id: string;
  categories: string[] | null;
  types: string[] | null;
  account_id: string | null;
  posted_at: string | null;
  start_date: string | null;
  date_precision: string | null;
  venues: { latitude: number | string; longitude: number | string }[] | null;
};

/**
 * Loads the candidates of a build in ONE statement. It runs the pipeline's visibility rules (default visibility, past events out, the caller's
 * Not interested out when `userId` is set) over the window of the list. It does no ranking and does not drop discovered events (the ranker needs
 * them, AD-64 rule 6). The picked schedule row is the list's three-step pick (an upcoming displayed row by the earliest sort key, else the main
 * displayed row, else the earliest displayed row), as one `LEFT JOIN LATERAL`.
 *
 * Story 15.6 adds two optional options; with neither, the behaviour is the one of Story 15.4:
 * - `list` (default `ANYTIME`): `ANYTIME` is the 60-day window `[today, today + 60]`; `TODAY` and `NEXT_7_DAYS` use the list's own date
 *   condition through `buildPipelineConditions({ list })` and no 60-day window (AD-64 rule 9: no second time filter).
 * - `ids`: only those events (through the same visibility conditions and the list's window, no 60-day window). Used to load the fields of
 *   the survivors of a stored list, for the location order of the anonymous bucket.
 */
export async function loadDiscoveryCandidates({ userId, now, timezone, list = 'ANYTIME', ids }: {
  userId: string | null;
  now: Date;
  timezone: string;
  list?: DiscoveryListName;
  ids?: string[];
}): Promise<DiscoveryCandidateRow[]> {
  if (ids && ids.length === 0) return [];
  const today = resolveTodayISO(now, timezone);
  const window = list === 'ANYTIME' && !ids
    ? buildEventsQueryCondition({
      filter: { dateRange: { anchor: 'TODAY', offsetAmount: 0, offsetUnit: 'DAY', spanAmount: DISCOVERY_CANDIDATE_WINDOW_DAYS, spanUnit: 'DAY' } },
      currentDate: now,
      timezone,
    })
    : undefined;
  const { where: pipelineWhere } = buildPipelineConditions({ userId, now, timezone, list, extraCondition: window });
  // With `ids`, the statement starts from the id list and looks each event up by its primary key. A `= ANY(array)` condition on a full scan of
  // the visibility rules took 363 ms for 1,160 ids in production; this form took 33 ms (measured 2026-12-30).
  // One text parameter turned into a uuid[] (the pooler runs `prepare: false`; the ids were checked as UUIDs, so they hold no comma).
  const source = ids
    ? sql`(SELECT DISTINCT t.id FROM unnest(string_to_array(${ids.join(',')}, ',')::uuid[]) AS t(id)) AS wanted JOIN events ON events.id = wanted.id`
    : sql`events`;

  const rows = (await db.execute(sql`
    SELECT
      events.id AS id,
      COALESCE(events.categories, '{}') AS categories,
      COALESCE(events.types, '{}') AS types,
      posts.account_id AS account_id,
      to_char(posts.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS posted_at,
      to_char(pick.display_start_date, 'YYYY-MM-DD') AS start_date,
      pick.date_precision AS date_precision,
      COALESCE((
        SELECT json_agg(json_build_object('latitude', v.latitude, 'longitude', v.longitude))
        FROM schedules v
        WHERE v.event_id = events.id AND v.is_display
          AND COALESCE(v.display_end_date, v.display_start_date) >= ${today}
          AND v.latitude IS NOT NULL AND v.longitude IS NOT NULL
      ), '[]'::json) AS venues
    FROM ${source}
    LEFT JOIN posts ON posts.id = events.post_id
    LEFT JOIN LATERAL (
      SELECT s.display_start_date, s.date_precision
      FROM schedules s
      WHERE s.event_id = events.id AND s.is_display
      ORDER BY
        CASE WHEN COALESCE(s.display_end_date, s.display_start_date) >= ${today} THEN 0 WHEN s.is_main_schedule THEN 1 ELSE 2 END ASC,
        ${nextDateSortSql('s')} ASC, s.event_start_time ASC NULLS LAST, s.id ASC
      LIMIT 1
    ) pick ON true
    WHERE ${pipelineWhere}
    ORDER BY events.id ASC
  `)) as unknown as LoaderRow[];

  console.log(JSON.stringify({ event: 'discovery_candidates_loaded', candidates: rows.length }));

  return rows.map((row) => ({
    id: row.id,
    categories: row.categories ?? [],
    types: row.types ?? [],
    accountId: row.account_id,
    postedAt: row.posted_at,
    startDate: row.start_date,
    datePrecision: row.date_precision === 'month' ? 'month' : 'day',
    venues: (row.venues ?? []).map((venue) => ({ latitude: Number(venue.latitude), longitude: Number(venue.longitude) })),
  }));
}

/**
 * Story 15.6 AC 2: one candidate array per list, each already inside the list's window (what `buildBucket` expects). Three statements in
 * series (one connection per Lambda, never `Promise.all`).
 */
export async function loadDiscoveryCandidatesByList({ userId, now, timezone }: { userId: string | null; now: Date; timezone: string }): Promise<DiscoveryLists<DiscoveryCandidateRow[]>> {
  const anytime = await loadDiscoveryCandidates({ userId, now, timezone, list: 'ANYTIME' });
  const today = await loadDiscoveryCandidates({ userId, now, timezone, list: 'TODAY' });
  const next7 = await loadDiscoveryCandidates({ userId, now, timezone, list: 'NEXT_7_DAYS' });
  return { anytime, today, next7 };
}
