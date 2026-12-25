import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { EVENT_VIEW_RETENTION_DAYS } from './event-view-retention.js';
import { markDiscoveryInputsChanged } from './user-discovery-state.js';

/** The read levels of AD-68 rule 3: 0 opened, 1 at least 5 foreground seconds, 2 at least 10. */
export const EVENT_VIEW_LEVELS = [0, 1, 2] as const;

/**
 * Story 15.3 (AD-68 rule 3): record one opening of an event for the caller. The caller has already checked the keep switch, the level
 * and the id format. One statement, `true` when a row was written.
 * - Level 0 inserts the row for a live event, or on a repeat opening moves `last_viewed_at` up to `now` (never back) and keeps `read_level` (the level
 *   reached is kept), except when the stored row is already older than the 90 days (the delete has not run yet): it then restarts at level 0, as a first opening.
 *   An id that does not exist or is soft-deleted matches no row of the `SELECT`, so nothing is written and no foreign-key error can occur.
 * - Levels 1 and 2 raise `read_level` of an existing row only, and only when it is below the level, the row is inside the 90 days and the event is
 *   not soft-deleted; they never touch `last_viewed_at`. A missing row, a level that is not higher, an expired row or a deleted event writes nothing
 *   and returns `false`.
 */
export async function recordEventView(args: { userId: string; eventId: string; level: number; now: Date }): Promise<boolean> {
  const nowIso = args.now.toISOString();
  const cutoffIso = new Date(args.now.getTime() - EVENT_VIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  if (args.level === 0) {
    const rows = (await db.execute(sql`
      INSERT INTO event_views (user_id, event_id, last_viewed_at, read_level, created_at, updated_at)
      SELECT ${args.userId}::uuid, e.id, ${nowIso}::timestamptz, 0, ${nowIso}::timestamptz, ${nowIso}::timestamptz
      FROM events e WHERE e.id = ${args.eventId}::uuid AND e.deleted_at IS NULL
      ON CONFLICT (user_id, event_id) DO UPDATE SET
        read_level = CASE WHEN event_views.last_viewed_at < ${cutoffIso}::timestamptz THEN 0 ELSE event_views.read_level END,
        last_viewed_at = GREATEST(event_views.last_viewed_at, excluded.last_viewed_at),
        updated_at = excluded.updated_at
      RETURNING id
    `)) as unknown as Array<{ id: string }>;
    return rows.length > 0;
  }
  const rows = (await db.execute(sql`
    UPDATE event_views SET read_level = GREATEST(event_views.read_level, ${args.level}::smallint), updated_at = ${nowIso}::timestamptz
    FROM events e
    WHERE e.id = event_views.event_id AND e.deleted_at IS NULL
      AND event_views.user_id = ${args.userId}::uuid AND event_views.event_id = ${args.eventId}::uuid
      AND event_views.read_level < ${args.level}::smallint AND event_views.last_viewed_at >= ${cutoffIso}::timestamptz
    RETURNING event_views.id
  `)) as unknown as Array<{ id: string }>;
  return rows.length > 0;
}

/**
 * Story 15.3 (AD-68 rule 6, AD-66 rule 1): delete every history row of the caller and, in the same transaction, set `inputs_changed_at`.
 * Idempotent (an empty history still sets the mark); favorites, calendar, Not interested and the bucket are untouched. Works with the
 * keep switch off. Returns `true`.
 */
export async function clearViewHistory(args: { userId: string; now: Date }): Promise<boolean> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`DELETE FROM event_views WHERE user_id = ${args.userId}::uuid`);
    await markDiscoveryInputsChanged(tx, args.userId, args.now);
  });
  return true;
}
