import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';

/**
 * Story 15.8 (AD-68 rule 2 "one writer module", rule 5): the only file that inserts into or deletes from `event_not_interested`
 * (Story 15.10's reset adds its delete here). The caller has already checked the sign-in, the id format and the server switch.
 * One statement per call; the id is stored as given, never resolved to its merge winner.
 * - `value: true`: inserts `(user_id, event_id, created_at = now)` for an event that exists and is not soft-deleted. An existing mark keeps
 *   its `created_at` (the "3 marks in 7 days" rule reads it; a repeat call must not renew it) and the table is never updated. Returns `true` when
 *   the mark exists afterwards (inserted now or already there); `false`, writing nothing, when the event does not exist or is soft-deleted.
 * - `value: false` (Undo): deletes the caller's mark; always `true` (the mark is gone, also when there was none or the event is deleted).
 */
export async function setNotInterested(args: { userId: string; eventId: string; value: boolean; now: Date }): Promise<boolean> {
  if (!args.value) {
    await db.execute(sql`DELETE FROM event_not_interested WHERE user_id = ${args.userId}::uuid AND event_id = ${args.eventId}::uuid`);
    return true;
  }
  const nowIso = args.now.toISOString();
  const rows = (await db.execute(sql`
    WITH ins AS (
      INSERT INTO event_not_interested (user_id, event_id, created_at)
      SELECT ${args.userId}::uuid, e.id, ${nowIso}::timestamptz
      FROM events e WHERE e.id = ${args.eventId}::uuid AND e.deleted_at IS NULL
      ON CONFLICT (user_id, event_id) DO NOTHING
      RETURNING 1
    )
    SELECT (SELECT count(*) FROM ins) + (
      SELECT count(*) FROM event_not_interested n
      JOIN events e ON e.id = n.event_id AND e.deleted_at IS NULL
      WHERE n.user_id = ${args.userId}::uuid AND n.event_id = ${args.eventId}::uuid
    ) AS marked
  `)) as unknown as Array<{ marked: string | number }>;
  return Number(rows[0]?.marked ?? 0) > 0;
}
