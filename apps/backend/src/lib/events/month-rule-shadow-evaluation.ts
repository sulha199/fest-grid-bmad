import { eq, sql } from 'drizzle-orm';
import { events, posts } from '@festgrid/database';
import type { MatchTier, MonthRuleCase } from '@festgrid/domain/events';
import { evaluateStoredPair } from './drain-match-backlog.js';
import { resolveOrganizerMatch } from './match-event-to-existing.js';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 11.35 (AC 7): the read-only evaluation mode of the drain script (`--month-rule-shadow --evaluate-only`). It re-scores the active
 * pairs of events that rule M (the month-placeholder match) describes: an event with a `month` row against an event with a `day` row in
 * that month (M1, M2), and two events with a `month` row of one month (M3), the names trigram-similar. Each pair is evaluated as ingestion
 * would with the switch at `all`, and the report gives counts by case, by gate and by tier change plus the lifted pairs BY EVENT ID ONLY (the
 * repository is public and Actions logs are world-readable: no name, slug, URL or core name is ever printed). SELECT only. No session runs
 * it against production.
 */

export const MONTH_SHADOW_PAIR_CAP = 5000;
// The same floor the candidate queries use.
const NAME_SIMILARITY_FLOOR = 0.3;

export interface MonthShadowLiftedPair {
  newEventId: string;
  candidateEventId: string;
  monthCase: MonthRuleCase;
  nameOnly: boolean;
  placeAnchor: boolean;
  todayTier: MatchTier;
  monthTier: MatchTier;
}

export interface MonthShadowReport {
  pairs: number;
  /** The pair cap in force. */
  cap: number;
  /** True when the cap was reached: the counts cover the first `MONTH_SHADOW_PAIR_CAP` pairs only. */
  capped: boolean;
  /** Counts by case (`m1`, `m2`, `m3`). */
  byCase: Record<string, number>;
  /** Counts by first failing gate; `none` counts the pairs rule M lifts, `name-weak` the pairs whose gates held but whose name was not enough. */
  byGate: Record<string, number>;
  /** Counts by `today tier -> rule M tier` (the tier today's decision gives, then the one after the cap). */
  byTierChange: Record<string, number>;
  /** Pairs rule M lifts above today's tier, ids and codes only. */
  lifted: MonthShadowLiftedPair[];
}

const TIER_RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };

function bump(counts: Record<string, number>, key: string): void {
  counts[key] = (counts[key] ?? 0) + 1;
}

/**
 * The candidate pairs: two active, unmerged events, not from one source post, with trigram-similar raw names or core inputs, where one has a
 * `month` row and the other a `day` row inside that month (the month row's stored range), or both have a `month` row of the same month.
 * The newer event plays "new". Bare columns are not needed here (a one-off read-only scan, not an ingestion query).
 */
async function listPairs(executor: DbExecutor, cap: number): Promise<Array<{ newId: string; candidateId: string }>> {
  const coreOf = (alias: string) => sql.raw(`COALESCE(NULLIF(btrim(${alias}.core_event_name), ''), ${alias}.event_name)`);
  const rows = (await executor.execute(sql`
    SELECT DISTINCT n.id AS new_id, c.id AS candidate_id, n.created_at AS new_created_at
    FROM events n
    JOIN events c ON (n.created_at, n.id) > (c.created_at, c.id)
    JOIN schedules ns ON ns.event_id = n.id
    JOIN schedules cs ON cs.event_id = c.id
    WHERE n.deleted_at IS NULL AND n.merged_into_event_id IS NULL
      AND c.deleted_at IS NULL AND c.merged_into_event_id IS NULL
      AND (
        (ns.date_precision = 'month' AND cs.date_precision = 'day' AND cs.event_start_date BETWEEN ns.event_start_date AND ns.event_end_date)
        OR (cs.date_precision = 'month' AND ns.date_precision = 'day' AND ns.event_start_date BETWEEN cs.event_start_date AND cs.event_end_date)
        OR (ns.date_precision = 'month' AND cs.date_precision = 'month' AND date_trunc('month', ns.event_start_date) = date_trunc('month', cs.event_start_date))
      )
      AND (
        similarity(n.event_name, c.event_name) > ${NAME_SIMILARITY_FLOOR}
        OR similarity(${coreOf('n')}, ${coreOf('c')}) > ${NAME_SIMILARITY_FLOOR}
      )
      AND NOT EXISTS (
        SELECT 1 FROM event_posts a JOIN event_posts b ON a.post_id = b.post_id WHERE a.event_id = n.id AND b.event_id = c.id
      )
    ORDER BY new_created_at, new_id, candidate_id
    LIMIT ${cap + 1}
  `)) as unknown as Array<{ new_id: string; candidate_id: string }>;
  return rows.map((row) => ({ newId: row.new_id, candidateId: row.candidate_id }));
}

/** Evaluates every listed pair with the switch at `all` and tallies the report. Performs no writes. */
export async function evaluateMonthRuleShadow(
  executor: DbExecutor,
  // `evaluate` is a test seam (default: the real `evaluateStoredPair`), so a test can hand the report a pair whose used tier differs from the clue-free one.
  options: { cap?: number; evaluate?: typeof evaluateStoredPair } = {},
): Promise<MonthShadowReport> {
  const evaluate = options.evaluate ?? evaluateStoredPair;
  const cap = options.cap ?? MONTH_SHADOW_PAIR_CAP;
  const listed = await listPairs(executor, cap);
  const capped = listed.length > cap;
  const pairs = capped ? listed.slice(0, cap) : listed;
  const report: MonthShadowReport = { pairs: pairs.length, cap, capped, byCase: {}, byGate: {}, byTierChange: {}, lifted: [] };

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

    const evaluation = await evaluate(executor, newEvent, candidate, organizerMatch, { monthPlaceholderMode: 'all' });
    if (evaluation.monthCase === null) continue; // listed by the SQL shape but not a rule-M case (the helper decides)
    bump(report.byCase, evaluation.monthCase);
    bump(report.byGate, evaluation.monthGate ?? 'none');
    // "Today" is the tier the decision gives with rule M not acting, the core-name clue included when it is on (`monthTodayTier`), not the
    // clue-free `todayTier`: a pair the clue already made `mid` is `mid->mid`, never `low->mid`.
    const todayTier = evaluation.monthTodayTier;
    bump(report.byTierChange, `${todayTier}->${evaluation.monthTier}`);
    if (evaluation.monthLift && TIER_RANK[evaluation.monthTier] > TIER_RANK[todayTier]) {
      report.lifted.push({
        newEventId: newEvent.id,
        candidateEventId: candidate.id,
        monthCase: evaluation.monthCase,
        nameOnly: evaluation.monthNameOnly,
        placeAnchor: evaluation.monthPlaceAnchor,
        todayTier,
        monthTier: evaluation.monthTier,
      });
    }
  }
  return report;
}

function sortedCounts(counts: Record<string, number>): string[] {
  const keys = Object.keys(counts).sort();
  return keys.length === 0 ? ['    (none)'] : keys.map((key) => `    ${key}: ${counts[key]}`);
}

/** The printable report: counts, codes and event ids only. */
export function formatMonthRuleShadowReport(report: MonthShadowReport): string[] {
  const lines = [
    'MONTH-PLACEHOLDER RULE (RULE M) EVALUATION (read only, switch at all, nothing written):',
    `  pairs evaluated: ${report.pairs}${report.capped ? ` (capped at ${report.cap}: the counts cover the first ${report.cap} pairs only)` : ''}`,
    '  by case:',
    ...sortedCounts(report.byCase),
    '  by gate (none = rule M lifts the pair, name-weak = every gate held, the name was not enough):',
    ...sortedCounts(report.byGate),
    '  by tier change (today -> rule M):',
    ...sortedCounts(report.byTierChange),
    `  pairs rule M lifts: ${report.lifted.length}`,
  ];
  for (const pair of report.lifted) {
    lines.push(
      `    new ${pair.newEventId} -> existing ${pair.candidateEventId}: ${pair.monthCase}, ${pair.todayTier} -> ${pair.monthTier}, ${pair.placeAnchor ? 'place anchor' : 'no place anchor'}${pair.nameOnly ? ', name only' : ''}`
    );
  }
  return lines;
}
