import { eq, sql } from 'drizzle-orm';
import { events, posts } from '@festgrid/database';
import { DATE_WINDOW_DAYS } from '@festgrid/domain/events';
import type { MatchTier } from '@festgrid/domain/events';
import { evaluateStoredPair } from './drain-match-backlog.js';
import { CANDIDATE_LIMIT, resolveOrganizerMatch } from './match-event-to-existing.js';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 11.30 (AC 8): the read-only evaluation mode of the drain script (`--core-name-shadow --evaluate-only`). It re-scores the active
 * pairs of existing events whose schedules are inside `DATE_WINDOW_DAYS` as ingestion would with the clue ON, and reports counts by
 * `coreGate` and by tier change plus the lifted pairs BY EVENT ID ONLY (the repository is public and Actions logs are world-readable:
 * no name, slug, URL or core name is ever printed). SELECT only. No session runs it against production.
 */

export const CORE_SHADOW_PAIR_CAP = 5000;
// The same floor the candidate query uses; below it the raw name leg does not admit a pair.
const NAME_SIMILARITY_FLOOR = 0.3;

export type CoreShadowTierChange = `${MatchTier | 'none'}->${MatchTier | 'none'}`;

export interface CoreShadowLiftedPair {
  newEventId: string;
  candidateEventId: string;
  todayTier: MatchTier | 'none';
  withClueTier: MatchTier | 'none';
  coreGate: string | null;
}

export interface CoreShadowReport {
  pairs: number;
  /** The pair cap in force. */
  cap: number;
  /** True when the pair cap was reached: the counts cover the first `CORE_SHADOW_PAIR_CAP` pairs only. */
  capped: boolean;
  /** Counts by first failing gate; the key `none` counts the pairs for which every gate held. */
  byCoreGate: Record<string, number>;
  byTierChange: Record<string, number>;
  /** Pairs the clue lifts (a higher tier than today's, or a pair today's name leg would not find at all), ids and codes only. */
  lifted: CoreShadowLiftedPair[];
}

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

/** The candidate pairs: two active, unmerged events with schedules inside the window, raw names or core inputs trigram-similar, not from one source post. The newer event plays "new". */
async function listPairs(executor: DbExecutor, cap: number): Promise<Array<{ newId: string; candidateId: string }>> {
  // Per new event only the candidates the switch-on query would keep: today's raw-admitted ones first in today's order (raw similarity,
  // oldest, id), then the core-only ones by core similarity, at most `CANDIDATE_LIMIT` (AC 4). The same ordering as `buildCoreNameRowsQuery`.
  const coreOf = (alias: string) => sql.raw(`COALESCE(NULLIF(btrim(${alias}.core_event_name), ''), ${alias}.event_name)`);
  const rows = (await executor.execute(sql`
    WITH pairs AS (
      SELECT DISTINCT n.id AS new_id, c.id AS candidate_id, n.created_at AS new_created_at, c.created_at AS candidate_created_at,
        similarity(n.event_name, c.event_name) AS raw_sim,
        similarity(${coreOf('n')}, ${coreOf('c')}) AS core_sim
      FROM events n
      JOIN events c ON (n.created_at, n.id) > (c.created_at, c.id)
      JOIN schedules ns ON ns.event_id = n.id
      JOIN schedules cs ON cs.event_id = c.id
      WHERE n.deleted_at IS NULL AND n.merged_into_event_id IS NULL
        AND c.deleted_at IS NULL AND c.merged_into_event_id IS NULL
        AND ns.event_start_date BETWEEN (cs.event_start_date - INTERVAL '${sql.raw(String(DATE_WINDOW_DAYS))} days') AND (cs.event_start_date + INTERVAL '${sql.raw(String(DATE_WINDOW_DAYS))} days')
        AND ns.date_precision = cs.date_precision
        AND (
          similarity(n.event_name, c.event_name) > ${NAME_SIMILARITY_FLOOR}
          OR similarity(${coreOf('n')}, ${coreOf('c')}) > ${NAME_SIMILARITY_FLOOR}
        )
        AND NOT EXISTS (
          SELECT 1 FROM event_posts a JOIN event_posts b ON a.post_id = b.post_id WHERE a.event_id = n.id AND b.event_id = c.id
        )
    ), ranked AS (
      SELECT *, row_number() OVER (
        PARTITION BY new_id
        ORDER BY (raw_sim > ${NAME_SIMILARITY_FLOOR}) DESC,
          CASE WHEN raw_sim > ${NAME_SIMILARITY_FLOOR} THEN raw_sim ELSE core_sim END DESC,
          candidate_created_at, candidate_id
      ) AS rn
      FROM pairs
    )
    SELECT new_id, candidate_id FROM ranked
    WHERE rn <= ${CANDIDATE_LIMIT}
    ORDER BY new_created_at, new_id, candidate_id
    LIMIT ${cap + 1}
  `)) as unknown as Array<{ new_id: string; candidate_id: string }>;
  return rows.map((row) => ({ newId: row.new_id, candidateId: row.candidate_id }));
}

/** Evaluates every listed pair with the clue on and tallies the report. Performs no writes. */
export async function evaluateCoreNameShadow(executor: DbExecutor, options: { cap?: number } = {}): Promise<CoreShadowReport> {
  const cap = options.cap ?? CORE_SHADOW_PAIR_CAP;
  const listed = await listPairs(executor, cap);
  const capped = listed.length > cap;
  const pairs = capped ? listed.slice(0, cap) : listed;
  const report: CoreShadowReport = { pairs: pairs.length, cap, capped, byCoreGate: {}, byTierChange: {}, lifted: [] };

  for (const pair of pairs) {
    const [newEvent] = await executor.select().from(events).where(eq(events.id, pair.newId)).limit(1);
    const [candidate] = await executor.select().from(events).where(eq(events.id, pair.candidateId)).limit(1);
    if (!newEvent || !candidate) continue;

    // The organizer signal follows `evaluateBacklogRow`: the new event's primary post account, no organizer weight for a stub.
    let organizerMatch = false;
    if (newEvent.detailLevel !== 'stub' && newEvent.postId) {
      const [sourcePost] = await executor.select({ accountId: posts.accountId }).from(posts).where(eq(posts.id, newEvent.postId)).limit(1);
      if (sourcePost) organizerMatch = await resolveOrganizerMatch(executor, candidate.id, sourcePost.accountId, null);
    }

    const evaluation = await evaluateStoredPair(executor, newEvent, candidate, organizerMatch, { coreNameClueOn: true });
    // A pair the raw name leg would not admit exists today only through the core leg: it has no "today" tier, and the clue may make it at most `mid`.
    const coreOnly = evaluation.nameSimilarity <= NAME_SIMILARITY_FLOOR;
    const todayTier: MatchTier | 'none' = coreOnly ? 'none' : evaluation.todayTier;
    const withClueTier: MatchTier | 'none' = coreOnly ? (evaluation.coreGate !== null ? 'none' : evaluation.withClueTier === 'high' ? 'mid' : evaluation.withClueTier) : evaluation.withClueTier;
    bump(report.byCoreGate, evaluation.coreGate ?? 'none');
    bump(report.byTierChange, `${todayTier}->${withClueTier}`);
    const rank = { none: -1, low: 0, mid: 1, high: 2 } as const;
    if (rank[withClueTier] > rank[todayTier] && !(todayTier === 'none' && withClueTier === 'low')) {
      report.lifted.push({ newEventId: newEvent.id, candidateEventId: candidate.id, todayTier, withClueTier, coreGate: evaluation.coreGate });
    }
  }
  return report;
}

function sortedCounts(counts: Record<string, number>): string[] {
  const keys = Object.keys(counts).sort();
  return keys.length === 0 ? ['    (none)'] : keys.map((key) => `    ${key}: ${counts[key]}`);
}

/** The printable report: counts, codes and event ids only. */
export function formatCoreNameShadowReport(report: CoreShadowReport): string[] {
  const lines = [
    'CORE-NAME CLUE EVALUATION (read only, clue ON, nothing written):',
    `  pairs evaluated: ${report.pairs}${report.capped ? ` (capped at ${report.cap}: the counts cover the first ${report.cap} pairs only)` : ''}`,
    '  by core gate (none = every gate held):',
    ...sortedCounts(report.byCoreGate),
    '  by tier change (today -> with clue; none = not a candidate today):',
    ...sortedCounts(report.byTierChange),
    `  pairs the clue lifts: ${report.lifted.length}`,
  ];
  for (const pair of report.lifted) {
    lines.push(`    new ${pair.newEventId} -> existing ${pair.candidateEventId}: ${pair.todayTier} -> ${pair.withClueTier}`);
  }
  return lines;
}
