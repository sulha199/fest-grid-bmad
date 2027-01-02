import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { lockUserDiscoveryState, type Tx } from './user-discovery-state.js';

/**
 * Story 15.8 (AD-68 rule 2 "one writer module", rule 5): the only file that inserts into or deletes from `event_not_interested`
 * (Story 15.10's reset deletes through it: `deleteAllNotInterested`). The caller has already checked the sign-in, the id format and the server switch.
 * The id is stored as given, never resolved to its merge winner.
 * - `value: true` (Story 17.3, `FIND-261227-p1c`): runs in one transaction that takes the user's discovery lock first (`lockUserDiscoveryState`, the lock
 *   the bucket writer and `resetPersonalization` take), then the one insert statement. A reset that is running makes the insert wait, and an insert in
 *   flight makes the reset wait, so the reset's delete sees every committed mark. When the state row's `resetAt` is later than `now` (a reset happened
 *   after this request started) nothing is written and the answer is `false`, the rule of `writeUserBucket`; so `false` also means "a reset happened
 *   after this request started". It inserts `(user_id, event_id, created_at = now)` for an event that exists and is not soft-deleted. An existing mark keeps
 *   its `created_at` (the "3 marks in 7 days" rule reads it; a repeat call must not renew it) and the table is never updated. Returns `true` when
 *   the event is live (the mark exists afterwards: inserted now or already there, also when a concurrent call inserted it); `false`, writing
 *   nothing, when the event does not exist or is soft-deleted (a stale mark on a deleted event is not reported).
 * - `value: false` (Undo): deletes the caller's mark; always `true` (the mark is gone, also when there was none or the event is deleted).
 */
export async function setNotInterested(args: { userId: string; eventId: string; value: boolean; now: Date }): Promise<boolean> {
  if (!args.value) {
    await db.execute(sql`DELETE FROM event_not_interested WHERE user_id = ${args.userId}::uuid AND event_id = ${args.eventId}::uuid`);
    return true;
  }
  const nowIso = args.now.toISOString();
  return db.transaction(async (tx) => {
    const state = await lockUserDiscoveryState(tx, args.userId);
    if (state.resetAt && state.resetAt.getTime() > args.now.getTime()) return false;
    // The answer is "the event is live", read in the same statement as the insert: a conflict means the mark is already there (also when a
    // concurrent call inserted it a moment ago, which this statement's snapshot cannot see), so counting the stored mark would answer `false` in that race.
    const rows = (await tx.execute(sql`
      WITH ev AS (
        SELECT e.id FROM events e WHERE e.id = ${args.eventId}::uuid AND e.deleted_at IS NULL
      ), ins AS (
        INSERT INTO event_not_interested (user_id, event_id, created_at)
        SELECT ${args.userId}::uuid, ev.id, ${nowIso}::timestamptz FROM ev
        ON CONFLICT (user_id, event_id) DO NOTHING
        RETURNING 1
      )
      SELECT (SELECT count(*) FROM ev) AS marked
    `)) as unknown as Array<{ marked: string | number }>;
    return Number(rows[0]?.marked ?? 0) > 0;
  });
}

/** Story 15.10 (AD-68 rule 2): the reset's delete of every mark of one user, on the reset's transaction. Other users' marks are never matched. */
export async function deleteAllNotInterested(tx: Tx, userId: string): Promise<void> {
  await tx.execute(sql`DELETE FROM event_not_interested WHERE user_id = ${userId}::uuid`);
}
