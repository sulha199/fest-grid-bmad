import { sql } from 'drizzle-orm';
import { SCOUT_DELETED_FILTER_RETENTION_DAYS } from '@festgrid/domain/scout';
import { db } from '../../db/client.js';

/** Rows deleted per statement, so each statement is bounded (`idx_scout_filters_deleted` finds them without a scan). */
export const SCOUT_FILTER_DELETE_BATCH_SIZE = 500;

/**
 * Story 16.6 (AD-73 rule 6): the 30-day hard delete of soft-deleted Scout filters, the LAST step of the daily Notifier sweep.
 * Deletes rows whose `deleted_at` is older than `SCOUT_DELETED_FILTER_RETENTION_DAYS` before `now`, in batches in series until a batch is
 * short. The outer DELETE repeats the cutoff, so a filter restored after the inner SELECT is kept. Active rows are never touched. Logs
 * the count and the duration only: never an id, a user id or a part of a filter.
 */
export async function deleteExpiredScoutFilters(args: { now: Date; batchSize?: number }): Promise<number> {
  const startedAt = Date.now();
  // A batch size under 1 would never end the loop: clamp it.
  const batchSize = Math.max(1, Math.floor(args.batchSize ?? SCOUT_FILTER_DELETE_BATCH_SIZE));
  const cutoffIso = new Date(args.now.getTime() - SCOUT_DELETED_FILTER_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let deleted = 0;
  for (;;) {
    const rows = (await db.execute(sql`
      DELETE FROM scout_filters WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoffIso}::timestamptz AND id IN (
        SELECT id FROM scout_filters WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoffIso}::timestamptz ORDER BY deleted_at LIMIT ${batchSize}
      ) RETURNING id
    `)) as unknown as Array<{ id: string }>;
    deleted += rows.length;
    if (rows.length < batchSize) break;
  }
  console.log(JSON.stringify({ event: 'scout_filters_expired_deleted', deleted, durationMs: Date.now() - startedAt }));
  return deleted;
}
