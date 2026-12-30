import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';

/** How long a run keeps the vendor's raw items (FIND-261227-emq; owner, 2026-12-30). The Privacy Policy states this number. */
export const RAW_RUN_OUTPUT_RETENTION_DAYS = 30;
/** Rows touched per statement, so each statement is bounded. */
export const COLLECTION_COPY_BATCH_SIZE = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The retention of the two raw copies of collected posts, a step of the daily Notifier sweep: `scraper_actor_runs.raw_output` is set to null
 * (the run row stays, with its status, counts and errors) and `unprocessed_scraper_payloads` rows are hard-deleted, soft-deleted ones too
 * (AD-8 exception, BUG-261220-zhp). Both age from `created_at`. Logs counts and duration only, never a caption, an id or a handle.
 */
export async function deleteExpiredCollectionCopies(args: {
  now: Date;
  payloadRetentionDays?: number;
  batchSize?: number;
}): Promise<{ clearedRunOutputs: number; deletedPayloads: number }> {
  const startedAt = Date.now();
  // A batch size under 1 would never end a loop (`0 < 0` is false): clamp it.
  const batchSize = Math.max(1, Math.floor(args.batchSize ?? COLLECTION_COPY_BATCH_SIZE));
  const cutoffIso = (days: number) => new Date(args.now.getTime() - days * DAY_MS).toISOString();

  const inBatches = async (statement: ReturnType<typeof sql>) => {
    let total = 0;
    for (;;) {
      const rows = (await db.execute(statement)) as unknown as Array<{ id: string }>;
      total += rows.length;
      if (rows.length < batchSize) return total;
    }
  };

  const runCutoff = cutoffIso(RAW_RUN_OUTPUT_RETENTION_DAYS);
  const clearedRunOutputs = await inBatches(sql`
    UPDATE scraper_actor_runs SET raw_output = NULL WHERE id IN (
      SELECT id FROM scraper_actor_runs WHERE created_at < ${runCutoff}::timestamptz AND raw_output IS NOT NULL LIMIT ${batchSize}
    ) RETURNING id
  `);
  const payloadCutoff = cutoffIso(args.payloadRetentionDays ?? loadBackendEnv().unprocessedPayloadRetentionDays ?? 30);
  const deletedPayloads = await inBatches(sql`
    DELETE FROM unprocessed_scraper_payloads WHERE id IN (
      SELECT id FROM unprocessed_scraper_payloads WHERE created_at < ${payloadCutoff}::timestamptz LIMIT ${batchSize}
    ) RETURNING id
  `);

  console.log(JSON.stringify({ event: 'collection_copies_expired', clearedRunOutputs, deletedPayloads, durationMs: Date.now() - startedAt }));
  return { clearedRunOutputs, deletedPayloads };
}
