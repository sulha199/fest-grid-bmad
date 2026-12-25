import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { getQueueDepth } from '../aws/poll-and-drain-queue.js';

/**
 * Story 15.11 (AD-67 rule 2): the wait rule of the daily rebuild. Until 05:30 UTC a tick waits while the day's scrape is not settled.
 * The names are what a tick logs as `waitingFor`.
 */
export type DailyScrapeCondition = 'batch' | 'actorRuns' | 'extraction' | 'ingestionQueue';

export type DailyScrapeState = { waitingFor: DailyScrapeCondition[] };

type GateRow = { batch_started_at: string | null; batch_completed_at: string | null; pending_runs: string | number; unextracted_posts: string | number };

const ISO_SQL = (column: string) => sql.raw(`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);

/**
 * The three database conditions (a), (b), (c) as ONE statement (`backend-database.md`: one connection per Lambda, never several queries in flight).
 * `now` and the UTC day start are bound parameters computed here from the injected `now`, never `now()` in SQL, so a test pins them.
 * `posts.queued_for_extraction_at` has no index: one scan of `posts` per waiting tick (at most 12 a day).
 */
async function readDatabaseConditions(now: Date): Promise<DailyScrapeCondition[]> {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const nowIso = now.toISOString();
  const rows = (await db.execute(sql`
    SELECT
      (SELECT ${ISO_SQL('started_at')} FROM scraper_batch_runs WHERE started_at >= ${dayStart}::timestamptz ORDER BY started_at DESC LIMIT 1) AS batch_started_at,
      (SELECT ${ISO_SQL('completed_at')} FROM scraper_batch_runs WHERE started_at >= ${dayStart}::timestamptz ORDER BY started_at DESC LIMIT 1) AS batch_completed_at,
      (SELECT count(*) FROM scraper_actor_runs WHERE status = 'PENDING'
        AND started_at >= (SELECT started_at FROM scraper_batch_runs WHERE started_at >= ${dayStart}::timestamptz ORDER BY started_at DESC LIMIT 1)) AS pending_runs,
      (SELECT count(*) FROM posts WHERE queued_for_extraction_at >= ${nowIso}::timestamptz - interval '24 hours' AND is_extracted = false) AS unextracted_posts
  `)) as unknown as GateRow[];
  const row = rows[0];
  const held: DailyScrapeCondition[] = [];
  if (!row || row.batch_started_at === null || row.batch_completed_at === null) held.push('batch');
  if (row && Number(row.pending_runs) > 0) held.push('actorRuns');
  if (row && Number(row.unextracted_posts) > 0) held.push('extraction');
  return held;
}

/** (d): the `DataIngestionQueue` holds any message. A missing URL, a thrown call or an unreadable depth count as "not empty" (fail closed: the 05:30 limit bounds the wait). */
async function ingestionQueueHeld(): Promise<boolean> {
  const queueUrl = process.env.DATA_INGESTION_QUEUE_URL;
  if (!queueUrl) {
    console.error(JSON.stringify({ event: 'discovery_rebuild_gate_queue_unreadable', reason: 'url_missing' }));
    return true;
  }
  try {
    const depth = await getQueueDepth(queueUrl);
    if (Number.isNaN(depth)) {
      console.error(JSON.stringify({ event: 'discovery_rebuild_gate_queue_unreadable', reason: 'depth_unreadable' }));
      return true;
    }
    return depth > 0;
  } catch (error) {
    console.error(JSON.stringify({ event: 'discovery_rebuild_gate_queue_unreadable', reason: 'depth_call_failed', message: error instanceof Error ? error.name : 'error' }));
    return true;
  }
}

async function queryDailyScrapeState({ now }: { now: Date }): Promise<DailyScrapeState> {
  const waitingFor = await readDatabaseConditions(now);
  if (await ingestionQueueHeld()) waitingFor.push('ingestionQueue');
  return { waitingFor };
}

let gate = queryDailyScrapeState;

/** Which of the four conditions hold at `now`. Empty `waitingFor`: the day's scrape is settled. */
export function readDailyScrapeState(args: { now: Date }): Promise<DailyScrapeState> {
  return gate(args);
}

/** Test seam for the tick tests; the SQL itself is tested directly on the test database. */
export function setDailyScrapeGateForTest(fn: typeof queryDailyScrapeState | null): void {
  gate = fn ?? queryDailyScrapeState;
}
