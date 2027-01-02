import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 16.3 (Epic 16 Scout, AD-71; scout-shared-contracts.md 3.3 and 7.2) -- the "has the event catalogue changed?" counter.
 *
 * Five triggers (migrations 0116 and 0121) add one row to `event_catalogue_changes` per writing transaction that inserts or deletes an event or
 * a schedule, or really changes a column the event list reads. `readCatalogueVersion` is `'<rules>:<sum of n>'`: an opaque string,
 * compared only for equality (a client that holds the same value need not rebuild its list). The 5-minute sweep folds the rows into
 * the base row (`compactCatalogueChanges`), so the sum never changes by folding.
 *
 * Two things move the version, and both must be kept in step with the list:
 *   1. `EVENT_SEARCH_RULES_VERSION` rises by 1 in every change that alters which events a list matches or their order WITHOUT a
 *      data change (Stories 13.2 and 13.4 are the known ones; Story 18.2 made it 2 when the keyword became the one `textSearch` leaf and `SCOUT_CONDITION_FIELDS` changed).
 *   2. `CATALOGUE_CHANGE_COLUMNS` and the triggers: a change that makes the list read a NEW column extends this list and the three
 *      UPDATE triggers in a new migration. `catalogue-version.columns.test.ts` fails when the list reads a column that is missing
 *      here, and when the triggers in the database differ from this list.
 *
 * Backend only (it reads the database), so it is not in `packages/domain`. `xact_id` is never read into JavaScript: a bigint would lose
 * precision past 2^53, so the application only runs the sum and the fold in SQL.
 */
export const EVENT_SEARCH_RULES_VERSION = 2;

/**
 * AD-71 rule 5: the columns whose real change moves the catalogue version. Database column names, written ONCE here. The three UPDATE
 * triggers of migration 0116 carry exactly these lists (a test compares them). Insert and delete of `events` and `schedules` always
 * count. The generated `display_*` columns of `schedules` are not listed: they follow from `stage`, `is_display` and the dates.
 */
export const CATALOGUE_CHANGE_COLUMNS: { events: string[]; schedules: string[]; posts: string[] } = {
  events: ['event_name', 'location', 'types', 'categories', 'post_id', 'deleted_at'],
  schedules: [
    'event_id',
    'is_main_schedule',
    'is_display',
    'stage',
    'date_precision',
    'event_start_date',
    'event_end_date',
    'event_start_time',
    'event_end_time',
    'applicable_days_of_week',
    'performers',
    'latitude',
    'longitude',
    'timezone',
    'timezone_status',
    'title',
  ],
  posts: ['hashtags'],
};

/**
 * `'<EVENT_SEARCH_RULES_VERSION>:<sum>'`. On any error: one log line (an error name or message only, never SQL parameters) and `null`,
 * so a failed read never fails the list that asked for it. A missing base row reads as 0. `executor` defaults to `db`; a test may pass
 * a failing one.
 */
export async function readCatalogueVersion(executor: Pick<DbExecutor, 'execute'> = db): Promise<string | null> {
  try {
    const rows = (await executor.execute(sql`SELECT COALESCE(sum(n), 0)::text AS total FROM event_catalogue_changes`)) as unknown as Array<{ total: string }>;
    return `${EVENT_SEARCH_RULES_VERSION}:${rows[0].total}`;
  } catch (error) {
    console.error(`[catalogue-version] read failed: ${error instanceof Error ? error.name : 'unknown error'}`);
    return null;
  }
}

/**
 * Folds every row except the base row into the base row, in ONE statement; the sum does not change. Returns the number of rows folded
 * (0 writes nothing, unless the base row is missing). Safe when two run at once: a row is deleted by one of them only, and the base
 * row is added to through `ON CONFLICT DO UPDATE`. The base row `(0, 0)` is ALWAYS present afterwards: when a seed emptied the table it
 * is recreated even if nothing was folded (`OR NOT EXISTS`), so the row count of the table is stable (the row-count harness compares it).
 */
export async function compactCatalogueChanges(executor: Pick<DbExecutor, 'execute'> = db): Promise<number> {
  const rows = (await executor.execute(sql`
    WITH moved AS (DELETE FROM event_catalogue_changes WHERE xact_id <> 0 RETURNING n),
    folded AS (
      INSERT INTO event_catalogue_changes AS c (xact_id, n)
      SELECT 0, COALESCE(sum(n), 0) FROM moved
      HAVING count(*) > 0 OR NOT EXISTS (SELECT 1 FROM event_catalogue_changes WHERE xact_id = 0)
      ON CONFLICT (xact_id) DO UPDATE SET n = c.n + EXCLUDED.n
      RETURNING 1
    )
    SELECT count(*)::int AS folded FROM moved
  `)) as unknown as Array<{ folded: number }>;
  return rows[0].folded;
}
