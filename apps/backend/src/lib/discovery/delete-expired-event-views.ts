import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { EVENT_VIEW_RETENTION_DAYS } from './event-view-retention.js';

/** Rows deleted per statement, so each statement is bounded (the `idx_event_views_last_viewed_at` index finds them without a scan). */
export const EVENT_VIEW_DELETE_BATCH_SIZE = 5000;

/**
 * Story 15.3 (AD-67 rule 6, AD-68 rule 9): the 90-day delete, a step of the daily Notifier sweep. Deletes `event_views` rows whose
 * `last_viewed_at` is older than `EVENT_VIEW_RETENTION_DAYS` before `now`, in batches in series until a batch is short. The outer DELETE repeats the cutoff, so a row viewed again after the inner SELECT is kept. It does not read
 * `DISCOVERY_PERSONALIZATION_ENABLED`: history is not under the server switch. Logs the count and duration only, never an id.
 */
export async function deleteExpiredEventViews(args: { now: Date; batchSize?: number }): Promise<{ deleted: number }> {
  const startedAt = Date.now();
  // A batch size under 1 would never end the loop (`0 < 0` is false): clamp it.
  const batchSize = Math.max(1, Math.floor(args.batchSize ?? EVENT_VIEW_DELETE_BATCH_SIZE));
  const cutoffIso = new Date(args.now.getTime() - EVENT_VIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  let deleted = 0;
  for (;;) {
    const rows = (await db.execute(sql`
      DELETE FROM event_views WHERE last_viewed_at < ${cutoffIso}::timestamptz AND id IN (
        SELECT id FROM event_views WHERE last_viewed_at < ${cutoffIso}::timestamptz ORDER BY last_viewed_at LIMIT ${batchSize}
      ) RETURNING id
    `)) as unknown as Array<{ id: string }>;
    deleted += rows.length;
    if (rows.length < batchSize) break;
  }
  console.log(JSON.stringify({ event: 'event_views_expired_deleted', deleted, durationMs: Date.now() - startedAt }));
  return { deleted };
}
