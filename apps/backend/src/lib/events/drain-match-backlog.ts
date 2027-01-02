import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { events, eventMatchCandidates, posts, schedules } from '@festgrid/database';
import {
  hasSharedEventLink,
  minScheduleDayDifference,
  selectRacePackNameInput,
  type CoreNameGate,
  type MatchDecision,
  type MatchTier,
  type MonthRuleCase,
  type MonthRuleGate,
  type MonthRuleSchedule,
} from '@festgrid/domain/events';
import { getDedupMonthPlaceholderMode, isDedupCoreNameClueOn, type DedupMonthPlaceholderMode } from '../../env.js';
import { dedupPort } from '../ports/dedup.js';
import { DATE_WINDOW_DAYS, resolveOrganizerMatch } from './match-event-to-existing.js';
import { EventMergeInvalidStateError, mergeEvents } from './merge-events.js';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * AD-30 Rule 7 (amended 2026-10-25) -- drains the `event_match_candidates` backlog that built up
 * before the mid-to-high promotion rule existed. Every pending suggestion is re-evaluated with the
 * exact decision ingestion uses today (`decideMatchTier`, fed by the stored events), and the pairs
 * ingestion would now auto-link are accepted through `mergeEvents()` -- the same call the
 * moderator's accept button makes (existing event wins, the suggested event is the loser), so every
 * merge is journaled in `event_merges` and reversible with `undoEventMerge`.
 *
 * Runs on stored data, so it is idempotent: an accepted row is no longer pending, and a pair whose
 * events were merged or deleted since is skipped as stale.
 */

export interface BacklogEventSummary {
  id: string;
  slug: string;
  eventName: string;
}

export interface BacklogEvaluation {
  suggestionId: string;
  storedScore: number;
  newEvent: BacklogEventSummary;
  candidate: BacklogEventSummary;
  decision: MatchDecision;
  nameSimilarity: number;
  /** `Infinity` when there is no usable date pair. */
  minDayDiff: number;
  organizerMatch: boolean;
  sharedLink: boolean;
  /** Story 11.30: pg_trgm similarity of the two core inputs (the trimmed core name, else the raw name). Always measured, whatever the switch. */
  coreNameSimilarity: number;
  /** The with-clue tier is above today's tier, whatever the switch (a pair queued by the clue reads `tier: low` here with the switch off). */
  coreLift: boolean;
  /** The first gate the clue failed; `null` when every gate held. */
  coreGate: CoreNameGate | null;
  /** The tier today's rules give and the tier with the clue; `decision.tier` is the one the switch selects. */
  todayTier: MatchTier;
  withClueTier: MatchTier;
  /**
   * Story 11.35 (rule M): the month case of the pair (`m1`, `m2`, `m3`; `null` when none), the first failing gate or `name-weak`, and the
   * name and place facts, reported whatever the mode. Codes and booleans only.
   */
  monthCase: MonthRuleCase | null;
  monthGate: MonthRuleGate | null;
  monthNameOnly: boolean;
  monthPlaceAnchor: boolean;
  /** Rule M lifted the pair above the tier today's decision (with the clue, when it is on) gives, whatever the mode. A pair is a rule-M lift only when this is true. */
  monthLift: boolean;
  /** The tier today's decision used before rule M: with the core-name clue on it is the with-clue tier, else `todayTier`. Rule M's tier is measured against this one. */
  monthTodayTier: MatchTier;
  /** The tier rule M gives after the cap, `max(monthTodayTier, min(rule M, mid))`; `decision.tier` is this only when the mode acts. */
  monthTier: MatchTier;
  /** The mode the evaluation read from its own process environment (`off`, `place`, `all`). */
  monthMode: DedupMonthPlaceholderMode;
}

export type BacklogRowResult = { kind: 'stale'; suggestionId: string; reason: string } | ({ kind: 'evaluated' } & BacklogEvaluation);

type EventRow = typeof events.$inferSelect;
type PendingRow = Pick<typeof eventMatchCandidates.$inferSelect, 'id' | 'eventId' | 'candidateEventId' | 'postId' | 'score'>;

/** Re-scores one pending suggestion from the stored events. Performs no writes. */
export async function evaluateBacklogRow(executor: DbExecutor, row: PendingRow): Promise<BacklogRowResult> {
  const [newEvent] = await executor.select().from(events).where(eq(events.id, row.eventId)).limit(1);
  const [candidate] = await executor.select().from(events).where(eq(events.id, row.candidateEventId)).limit(1);

  if (!newEvent || !candidate) {
    return { kind: 'stale', suggestionId: row.id, reason: 'an event no longer exists' };
  }
  for (const [label, event] of [['suggested event', newEvent], ['existing event', candidate]] as const) {
    if (event.deletedAt !== null || event.mergedIntoEventId !== null) {
      return { kind: 'stale', suggestionId: row.id, reason: `the ${label} is already deleted or merged` };
    }
  }

  // Ingestion counts the posting account as the organizer unless the new item was a roundup or
  // curator post (a stub event). The tagged-handle leg is not stored, so a pair that only matched
  // through it is evaluated without it: the drain can miss a pair, never over-reach.
  let organizerMatch = false;
  if (newEvent.detailLevel !== 'stub') {
    const [sourcePost] = await executor.select({ accountId: posts.accountId }).from(posts).where(eq(posts.id, row.postId)).limit(1);
    if (sourcePost) {
      organizerMatch = await resolveOrganizerMatch(executor, candidate.id, sourcePost.accountId, null);
    }
  }

  const evaluation = await evaluateStoredPair(executor, newEvent, candidate, organizerMatch);
  return { kind: 'evaluated', suggestionId: row.id, storedScore: row.score, ...evaluation };
}

/**
 * Story 11.30: the tier decision of two stored events, with no suggestion row. `evaluateBacklogRow` (the drain, the AI review export)
 * and the shadow evaluation mode both call it, and it calls the one helper (`decideMatchTierWithCoreName`), so no reader derives a tier
 * on its own. The decision used follows the switch: with the clue on, the with-clue tier; off, today's (the with-clue fields are
 * still reported). `options.coreNameClueOn` overrides the environment. Performs no writes.
 */
export async function evaluateStoredPair(
  executor: DbExecutor,
  newEvent: EventRow,
  candidate: EventRow,
  organizerMatch: boolean,
  options: { coreNameClueOn?: boolean; monthPlaceholderMode?: DedupMonthPlaceholderMode } = {}
): Promise<Omit<BacklogEvaluation, 'suggestionId' | 'storedScore'>> {
  const clueOn = options.coreNameClueOn ?? isDedupCoreNameClueOn();
  const newSchedules = await executor.select().from(schedules).where(eq(schedules.eventId, newEvent.id)).orderBy(asc(schedules.eventStartDate));
  const candidateSchedules = await executor.select().from(schedules).where(eq(schedules.eventId, candidate.id)).orderBy(asc(schedules.eventStartDate));

  // The same pg_trgm similarity() findMatchingEvent reads, so the name signal is identical; the second one reads the core inputs.
  const newCoreInput = selectRacePackNameInput(newEvent);
  const candidateCoreInput = selectRacePackNameInput(candidate);
  const [similarityRow] = (await executor.execute(
    sql`SELECT similarity(${newEvent.eventName}, ${candidate.eventName}) AS name_similarity, similarity(${newCoreInput}, ${candidateCoreInput}) AS core_similarity`
  )) as unknown as Array<{ name_similarity: number | string; core_similarity: number | string }>;

  const sharedLink = hasSharedEventLink(newEvent.links, candidate.links);
  const minDayDiff = minScheduleDayDifference(newSchedules, candidateSchedules);
  const similarity = Number(similarityRow.name_similarity);
  const coreNameSimilarity = Number(similarityRow.core_similarity);

  const [result] = await dedupPort.decidePairs([{
    organizerMatch,
    sharedLink,
    nameSimilarity: similarity,
    minDayDiff,
    newEventName: newEvent.eventName,
    candidateEventName: candidate.eventName,
    newVenues: newSchedules,
    candidateVenues: candidateSchedules,
    windowDays: DATE_WINDOW_DAYS,
    newCoreName: newEvent.coreEventName,
    candidateCoreName: candidate.coreEventName,
    newActivityType: newEvent.activityType,
    candidateActivityType: candidate.activityType,
    coreNameSimilarity,
  }]);
  const todayUsed: MatchDecision = clueOn ? { ...result.today, tier: result.withClue.tier, score: result.withClue.score } : result.today;

  // Story 11.35: rule M, through the one helper. Reported whatever the mode; its tier is used only when the mode acts (`place`: a place
  // anchor is needed; `all`: the name-only branch too). Like the clue, the mode is read from this process's own environment.
  const monthMode = options.monthPlaceholderMode ?? getDedupMonthPlaceholderMode();
  const [month] = await dedupPort.decideMonthPlaceholders([{
    today: { tier: todayUsed.tier, score: todayUsed.score },
    newSide: monthRuleSide(newEvent, newSchedules),
    candidate: monthRuleSide(candidate, candidateSchedules),
    coreNameSimilarity,
  }]);
  const monthActs = month.lift && (monthMode === 'all' || (monthMode === 'place' && month.placeAnchor));
  const ruleMDecision: MatchDecision = monthActs ? { ...todayUsed, tier: month.final } : todayUsed;
  // Story 13.1 (AD-63 Rule 1, 9): two events that are members of the same group are siblings of one series or programme, never duplicates, so
  // automatic merging never pairs them: `low`. `events.group_id` is set only for an ACTIVE group (a dissolve clears it), so equality is enough
  // and no `event_groups` read is needed (the roles that run this have no grant on that table). A moderator's own merge in the app stays allowed.
  const sameGroup = newEvent.groupId !== null && newEvent.groupId === candidate.groupId;
  const decision: MatchDecision = sameGroup ? { ...ruleMDecision, tier: 'low' } : ruleMDecision;

  return {
    newEvent: { id: newEvent.id, slug: newEvent.slug, eventName: newEvent.eventName },
    candidate: { id: candidate.id, slug: candidate.slug, eventName: candidate.eventName },
    decision,
    nameSimilarity: similarity,
    minDayDiff,
    organizerMatch,
    sharedLink,
    coreNameSimilarity,
    coreLift: result.coreLift,
    coreGate: result.coreGate,
    todayTier: result.today.tier,
    withClueTier: result.withClue.tier,
    monthCase: month.case,
    monthGate: month.gate,
    monthNameOnly: month.nameOnly,
    monthPlaceAnchor: month.placeAnchor,
    monthLift: month.lift && TIER_RANK[month.final] > TIER_RANK[todayUsed.tier],
    monthTodayTier: todayUsed.tier,
    monthTier: month.final,
    monthMode,
  };
}

const TIER_RANK: Record<MatchTier, number> = { low: 0, mid: 1, high: 2 };

/** The rule-M facts of one stored event and its schedule rows (plain data for the pure helper). */
function monthRuleSide(event: EventRow, rows: Array<typeof schedules.$inferSelect>) {
  return {
    id: event.id,
    eventName: event.eventName,
    coreEventName: event.coreEventName,
    activityType: event.activityType,
    createdAt: event.createdAt,
    schedules: rows.map(
      (row): MonthRuleSchedule => ({
        eventStartDate: row.eventStartDate,
        eventEndDate: row.eventEndDate,
        datePrecision: row.datePrecision,
        location: row.location,
        latitude: row.latitude,
        longitude: row.longitude,
        locationDetails: row.locationDetails,
        locationResolution: row.locationResolution,
      })
    ),
  };
}

export interface DrainOptions {
  /** `users.id` recorded on every `event_merges` journal row. Required even when not merging. */
  moderatorId: string;
  /** false = evaluate only: no `mergeEvents()` call, so it also runs on a read-only role. */
  merge: boolean;
  /** Suggestion ids a reviewer wants left in the queue. */
  excludeSuggestionIds?: string[];
  /** Restricts the run to these suggestions (tests; the CLI always drains everything pending). */
  onlySuggestionIds?: string[];
}

export interface DrainReport {
  pending: number;
  stale: Array<{ suggestionId: string; reason: string }>;
  /** Suggestion ids left for a moderator because the reviewer excluded them. */
  excluded: string[];
  /** Pairs ingestion would auto-link now (tier `high`), oldest first. */
  qualifying: BacklogEvaluation[];
  /** Pairs that stay in the moderator queue. */
  remaining: number;
  /** Suggestions accepted through `mergeEvents()`; always 0 when `merge` is false. */
  merged: number;
  /** `event_merges` journal ids of the merges above, for `undoEventMerge`. */
  mergeIds: string[];
}

/**
 * Evaluates every pending suggestion (oldest first) and, when `merge` is true, accepts the
 * qualifying ones. Each row is evaluated right before it is merged, so a chain (B into A, then C
 * against B) sees the state the earlier merge left. The caller owns the transaction.
 */
export async function drainMatchBacklog(executor: DbExecutor, options: DrainOptions): Promise<DrainReport> {
  const excluded = new Set(options.excludeSuggestionIds ?? []);
  const pendingRows = await executor
    .select({
      id: eventMatchCandidates.id,
      eventId: eventMatchCandidates.eventId,
      candidateEventId: eventMatchCandidates.candidateEventId,
      postId: eventMatchCandidates.postId,
      score: eventMatchCandidates.score,
    })
    .from(eventMatchCandidates)
    .where(
      and(
        eq(eventMatchCandidates.status, 'pending'),
        options.onlySuggestionIds ? inArray(eventMatchCandidates.id, options.onlySuggestionIds) : undefined
      )
    )
    .orderBy(asc(eventMatchCandidates.createdAt), asc(eventMatchCandidates.id));

  const report: DrainReport = { pending: pendingRows.length, stale: [], excluded: [], qualifying: [], remaining: 0, merged: 0, mergeIds: [] };

  for (const row of pendingRows) {
    const result = await evaluateBacklogRow(executor, row);
    if (result.kind === 'stale') {
      report.stale.push({ suggestionId: result.suggestionId, reason: result.reason });
      continue;
    }
    if (result.decision.tier !== 'high') {
      report.remaining++;
      continue;
    }
    if (excluded.has(row.id)) {
      report.excluded.push(row.id);
      report.remaining++;
      continue;
    }

    report.qualifying.push(result);
    if (!options.merge) continue;

    try {
      const { merge } = await mergeEvents(executor, result.candidate.id, result.newEvent.id, options.moderatorId, row.id);
      report.merged++;
      report.mergeIds.push(merge.id);
    } catch (err) {
      // assertMergeable runs before any write, so this leaves the transaction untouched.
      if (!(err instanceof EventMergeInvalidStateError)) throw err;
      report.qualifying.pop();
      report.stale.push({ suggestionId: row.id, reason: err.message });
    }
  }

  return report;
}

export function formatBacklogEvaluation(e: BacklogEvaluation): string {
  const d = e.decision;
  const days = Number.isFinite(e.minDayDiff) ? `${e.minDayDiff}d` : 'n/a';
  const how = d.promotedByRule ? 'promoted' : 'scored-high';
  return [
    `${e.suggestionId} [${how}] score ${d.score.toFixed(2)} (stored ${e.storedScore.toFixed(2)}) name ${e.nameSimilarity.toFixed(2)} days ${days}`,
    `organizer=${e.organizerMatch} link=${e.sharedLink} venue=${d.venueMatch}`,
    `"${e.newEvent.eventName}" (${e.newEvent.slug}) -> "${e.candidate.eventName}" (${e.candidate.slug})`,
  ].join(' | ');
}
