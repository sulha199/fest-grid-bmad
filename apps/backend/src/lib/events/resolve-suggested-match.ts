import { and, eq, inArray } from 'drizzle-orm';
import { eventMatchCandidates, events, schedules } from '@festgrid/database';
import { isMonthOnlySchedules, parseDedupDecisionClues, parseDedupDecisionNote, type DedupDecisionClue } from '@festgrid/domain/events';
import { assertResolutionSource, mergeEvents, type ResolutionSource } from './merge-events.js';
import type { DbExecutor } from './set-event-primary-post.js';
import { isOrganizerAuthoredPost } from '../posts/is-organizer-authored-post.js';

/**
 * AD-30 Rule 9 -- the one place a pending `event_match_candidates` suggestion is accepted or
 * rejected. `Mutation.resolveSuggestedEventMatch` calls it (and so will any operator or automated
 * reviewer), so every path applies the same checks and writes the same rows.
 *
 * ACCEPT merges the pair through `mergeEvents()`, which also flips the suggestion to `accepted` and journals the merge. As a rule the
 * suggestion's `candidateEventId` (the existing event) is the winner and its `eventId` (the newly ingested event) the loser.
 * **Winner rule (Story 11.35, no switch; narrowed by the owner 2026-12-25):** the NEW event wins only when the CANDIDATE is a month-only
 * STUB (every schedule row `month`; its primary post is not organizer-authored, i.e. roundup- or curator-sourced, or it has none) and the
 * new event is dated (at least one row, and not month-only). Then the dated new event keeps its primary post, slug, `detail_level` and
 * `notified_at` and absorbs the placeholder (an M1 pair). In every other combination the candidate wins as before: a month-only
 * ORGANIZER-authored candidate stays the winner (it receives the date and notifies, Story 11.33); a month-only NEW event, stub or not,
 * loses to a dated candidate; both month-only, both dated, or a new event with no schedule row at all, the candidate wins.
 * `winnerEventId` in the result is the real winner. REJECT records a dismissal and nothing else.
 *
 * The caller owns the transaction (as `drainMatchBacklog` does): this function never opens one, so
 * a caller can roll the whole thing back (a dry run) or wrap several decisions. The suggestion row
 * is locked (`FOR UPDATE`) before its status is read, so two moderators, or a moderator and a
 * script, cannot both act on one pending row: the second waits, then sees it is no longer pending.
 *
 * Why it was resolved (spec-dedup-decision-clues): optional `clues` (codes of the closed list in `packages/domain`)
 * and `note` (free text, at most 200 characters) are validated first, before any database access, and written
 * with the resolution: `resolution_clues` and `resolution_note`. The note is stored and never printed anywhere;
 * only the in-app resolution passes one (the apply bridge's input is public). An invalid value throws
 * `DedupDecisionClueError` (the resolver maps it to BAD_REQUEST) and writes nothing.
 *
 * Thrown errors are typed so each caller maps them to its own surface (the resolver maps them to
 * GraphQL codes). An `EventMergeInvalidStateError` from `mergeEvents()` passes through unchanged.
 */

export type SuggestedMatchAction = 'ACCEPT' | 'REJECT';

export interface ResolveSuggestedMatchInput {
  id: string;
  action: SuggestedMatchAction;
  /** `users.id` recorded as the resolver on the suggestion and on the `event_merges` journal row. */
  moderatorId: string;
  /**
   * Who decided: `moderator` (default) or `ai_skill`. Recorded as `resolved_via` on the suggestion and
   * `performed_via` on the journal row. Only server code passes it: the GraphQL resolver never does.
   */
  via?: ResolutionSource;
  /** Clue codes behind the decision; omitted, null or empty records none. Validated by `parseDedupDecisionClues`. */
  clues?: readonly string[] | null;
  /** The moderator's own words (in-app only); never printed. Validated by `parseDedupDecisionNote`. */
  note?: string | null;
}

export interface ResolveSuggestedMatchResult {
  /** The `event_merges` journal id for ACCEPT (for `undoEventMerge`); null for REJECT. */
  mergeId: string | null;
  /** Story 11.33: for ACCEPT, the winner and whether the merge gave it its first displayed `day` row (the moderator accept notifies post-commit). */
  winnerEventId?: string;
  gainedFirstDisplayedDayRow?: boolean;
}

/** No suggestion has this id. */
export class SuggestedMatchNotFoundError extends Error {}

/** The suggestion is already accepted or rejected. */
export class SuggestedMatchNotPendingError extends Error {}

/** The action is neither ACCEPT nor REJECT. Checked after the pending check, as the resolver always did. */
export class SuggestedMatchInvalidActionError extends Error {}

/**
 * The merge winner of an accepted pair: the new (dated) event only when the candidate is a month-only STUB and the new event is not
 * month-only; otherwise the candidate (today's rule). A month-only side is a stub when its primary post is missing or is not organizer-authored
 * (`isOrganizerAuthoredPost`, the predicate the notification eligibility uses).
 */
async function chooseWinnerEventId(tx: DbExecutor, candidateEventId: string, newEventId: string): Promise<string> {
  const rows = await tx
    .select({ eventId: schedules.eventId, datePrecision: schedules.datePrecision })
    .from(schedules)
    .where(inArray(schedules.eventId, [candidateEventId, newEventId]));
  const candidateMonthOnly = isMonthOnlySchedules(rows.filter((row) => row.eventId === candidateEventId));
  const newRows = rows.filter((row) => row.eventId === newEventId);
  // The new side must have at least one row, and only `day` rows count as "dated": a schedule-less new event never absorbs the candidate.
  const newIsDated = newRows.length > 0 && !isMonthOnlySchedules(newRows);
  if (!candidateMonthOnly || !newIsDated) return candidateEventId;
  const [candidate] = await tx.select({ postId: events.postId }).from(events).where(eq(events.id, candidateEventId)).limit(1);
  const candidateIsStub = !candidate?.postId || !(await isOrganizerAuthoredPost(candidate.postId, tx));
  return candidateIsStub ? newEventId : candidateEventId;
}

export async function resolveSuggestedMatch(tx: DbExecutor, input: ResolveSuggestedMatchInput): Promise<ResolveSuggestedMatchResult> {
  const { id, action, moderatorId, via = 'moderator' } = input;
  assertResolutionSource(via);
  const clues: DedupDecisionClue[] | null = parseDedupDecisionClues(input.clues);
  const note = parseDedupDecisionNote(input.note);

  const [suggestion] = await tx.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.id, id)).for('update');
  if (!suggestion) {
    throw new SuggestedMatchNotFoundError('Suggested event match not found');
  }
  if (suggestion.status !== 'pending') {
    throw new SuggestedMatchNotPendingError('This suggestion has already been resolved');
  }

  if (action === 'ACCEPT') {
    const winnerEventId = await chooseWinnerEventId(tx, suggestion.candidateEventId, suggestion.eventId);
    const loserEventId = winnerEventId === suggestion.candidateEventId ? suggestion.eventId : suggestion.candidateEventId;
    const { merge, gainedFirstDisplayedDayRow } = await mergeEvents(tx, winnerEventId, loserEventId, moderatorId, suggestion.id, via);
    // `mergeEvents` flips the suggestion to accepted; the reason is written right after, in the same transaction.
    // Always written, null included: a row the owner reopened by SQL must not keep a stale reason into its new resolution.
    await tx.update(eventMatchCandidates).set({ resolutionClues: clues, resolutionNote: note }).where(and(eq(eventMatchCandidates.id, id), eq(eventMatchCandidates.status, 'accepted')));
    return { mergeId: merge.id, winnerEventId, gainedFirstDisplayedDayRow };
  }

  if (action === 'REJECT') {
    await tx
      .update(eventMatchCandidates)
      .set({ status: 'rejected', resolvedAt: new Date(), resolvedByModeratorId: moderatorId, resolvedVia: via, resolutionClues: clues, resolutionNote: note })
      .where(and(eq(eventMatchCandidates.id, id), eq(eventMatchCandidates.status, 'pending')));
    return { mergeId: null };
  }

  throw new SuggestedMatchInvalidActionError('Invalid action');
}
