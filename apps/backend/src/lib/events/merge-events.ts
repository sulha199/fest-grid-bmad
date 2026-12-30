import { eq, and, inArray, notExists, sql } from 'drizzle-orm';
import { refreshEventDerivedFields } from './refresh-event-derived-fields.js';
import {
  events,
  schedules,
  favorites,
  calendarAdditions,
  reports,
  eventPosts,
  eventSlugAliases,
  eventMatchCandidates,
  eventMerges,
  registrationOptions,
  resolutionSourceEnum,
} from '@festgrid/database';
import { normalizeEventLinkUrl } from '@festgrid/domain/events';
import { activeOnly } from '@festgrid/graphql-select';
import type { DbExecutor } from './set-event-primary-post.js';
import { gainedFirstDayRowFromMonth, readHasDisplayedDayRow } from './event-notification-eligibility.js';
import { findScheduleByStartDate } from './schedule-date-match.js';
import { releaseMembershipForMerge, restoreMembershipAfterUndo, takeEventGroupWriteLock } from '../event-groups/event-group-writer.js';

/** Who decided a dedup: `moderator` (a person) or `ai_skill` (the AI reviewer). */
export type ResolutionSource = (typeof resolutionSourceEnum.enumValues)[number];

/** `via` is not one of the `resolution_source` values (a caller passed null or a stray string). */
export class InvalidResolutionSourceError extends Error {}

/** TypeScript checks `via` only at compile time; a decisions file or script can still hand over anything, and the database would fail late and unclearly. */
export function assertResolutionSource(via: unknown): asserts via is ResolutionSource {
  if (!(resolutionSourceEnum.enumValues as readonly unknown[]).includes(via)) {
    throw new InvalidResolutionSourceError('via must be "moderator" or "ai_skill"');
  }
}

type EventRow = typeof events.$inferSelect;
type ScheduleRow = typeof schedules.$inferSelect;
type EventMergeRow = typeof eventMerges.$inferSelect;

/** AD-30 Rule 9 -- thrown when a merge is requested against a winner/loser pair that cannot be
 * merged (same event on both sides, either side already soft-deleted, or either side already
 * itself the loser of a prior merge). */
export class EventMergeInvalidStateError extends Error {}

/** Thrown by `undoEventMerge` when the journal row named by `mergeId` does not exist. */
export class EventMergeNotFoundError extends Error {}

/** Thrown by `undoEventMerge` when the journal row named by `mergeId` was already undone once --
 * undo-after-undo is rejected (Task 2's own test list). */
export class EventMergeAlreadyUndoneError extends Error {}

async function assertMergeable(executor: DbExecutor, winnerId: string, loserId: string): Promise<{ winner: EventRow; loser: EventRow }> {
  if (winnerId === loserId) {
    throw new EventMergeInvalidStateError('An event cannot be merged into itself.');
  }

  const rows = await executor.select().from(events).where(inArray(events.id, [winnerId, loserId]));
  const winner = rows.find((r) => r.id === winnerId);
  const loser = rows.find((r) => r.id === loserId);

  if (!winner) {
    throw new EventMergeInvalidStateError(`Winner event ${winnerId} not found.`);
  }
  if (!loser) {
    throw new EventMergeInvalidStateError(`Loser event ${loserId} not found.`);
  }
  // A merged event is never itself a valid winner or loser again (AD-30 Rule 9) -- `
  // mergedIntoEventId` being non-null already implies `deletedAt` is also set (the only writer
  // of either field sets both together, both here and in the undo path), so checking either
  // column alone is sufficient, but both are checked for defense-in-depth against a row that
  // somehow drifted (e.g. a future direct restore bypassing this module).
  if (winner.deletedAt !== null || winner.mergedIntoEventId !== null) {
    throw new EventMergeInvalidStateError(`Winner event ${winnerId} is already deleted or merged.`);
  }
  if (loser.deletedAt !== null || loser.mergedIntoEventId !== null) {
    throw new EventMergeInvalidStateError(`Loser event ${loserId} is already deleted or merged.`);
  }

  return { winner, loser };
}

export interface MergeEventsResult {
  merge: EventMergeRow;
  winner: EventRow;
  /**
   * Story 11.33: the winner was month-only before the merge (a `month` row, no displayed `day` row) and has a displayed `day` row after it. A caller that notifies (the moderator
   * accept, post-commit) passes it to `isNotificationOwedAfterWrite`; the bulk tools and the AI-review apply never notify.
   */
  gainedFirstDisplayedDayRow: boolean;
}

/**
 * AC1/AC2/AC9 -- merges `loserId` (B) into `winnerId` (A): repoints/dedupes every link table,
 * records every change in a new `event_merges` journal row (so `undoEventMerge` below can
 * reverse it), and soft-deletes B. Caller is responsible for running this inside its own
 * `db.transaction(...)` (same injected-`executor` composition pattern as
 * `enrichAndPromoteEvent`/`setEventPrimaryPost`) -- this function never opens its own
 * transaction.
 *
 * `via` records who decided the merge, on the journal row and on the suggestion it resolves:
 * `moderator` (the default; a person, in the UI or through an operator script) or `ai_skill` (the AI
 * reviewer). Only `resolveSuggestedMatch` passes it.
 */
export async function mergeEvents(
  executor: DbExecutor,
  winnerId: string,
  loserId: string,
  moderatorId: string,
  suggestionId: string | null,
  via: ResolutionSource = 'moderator'
): Promise<MergeEventsResult> {
  assertResolutionSource(via);
  const { winner, loser } = await assertMergeable(executor, winnerId, loserId);

  // Step 1: both events' current schedules (loser's never deleted by this function -- a merge
  // only repoints what references a schedule, it never removes the schedule rows themselves).
  const loserSchedules = await executor.select().from(schedules).where(eq(schedules.eventId, loserId));
  const winnerSchedules: ScheduleRow[] = await executor.select().from(schedules).where(eq(schedules.eventId, winnerId));
  const winnerSchedulesBefore = [...winnerSchedules]; // the copy step pushes onto `winnerSchedules`

  // Step 2: favorites -- repoint, or dedupe-soft-delete when the winner already has an active
  // favorite for the same user (favorites.unique(userId, eventId)).
  const repointedFavoriteIds: string[] = [];
  const dedupedFavoriteIds: string[] = [];
  const loserFavorites = await executor.select().from(favorites).where(and(eq(favorites.eventId, loserId), activeOnly(favorites)));
  for (const fav of loserFavorites) {
    const [existingOnWinner] = await executor
      .select({ id: favorites.id })
      .from(favorites)
      .where(and(eq(favorites.eventId, winnerId), eq(favorites.userId, fav.userId), activeOnly(favorites)));
    if (existingOnWinner) {
      await executor.update(favorites).set({ deletedAt: new Date() }).where(eq(favorites.id, fav.id));
      dedupedFavoriteIds.push(fav.id);
    } else {
      await executor.update(favorites).set({ eventId: winnerId }).where(eq(favorites.id, fav.id));
      repointedFavoriteIds.push(fav.id);
    }
  }

  // Step 3: schedule mapping -- for each loser schedule, find a winner schedule sharing the same
  // eventStartDate (reusing the exact same date-match logic `mergeSchedules` already established,
  // via the shared `findScheduleByStartDate` helper), or insert a copy onto the winner when no
  // match exists. The winner's own schedule row is never mutated by this step (unlike
  // enrichment) -- both schedules remain independently readable until the loser is excluded by
  // `activeOnly`.
  const scheduleIdMap = new Map<string, string>();
  // Story 11.35 (owner answer 1): the ids of the rows copied onto the winner, journaled so an undo can remove a copied month row.
  const copiedScheduleIds: string[] = [];
  for (const loserSchedule of loserSchedules) {
    const match = findScheduleByStartDate(winnerSchedules, loserSchedule.eventStartDate, loserSchedule.datePrecision);
    if (match) {
      scheduleIdMap.set(loserSchedule.id, match.id);
      continue;
    }
    const [copy] = await executor
      .insert(schedules)
      .values({
        eventId: winnerId,
        isMainSchedule: false,
        // Story 11.4 (AC 8): the copy keeps the stage and where it came from (a moderator-set stage stays a moderator stage). Copying a
        // stored stage is not a new stage decision, so the stage switch does not govern it.
        stage: loserSchedule.stage,
        stageSource: loserSchedule.stageSource,
        // Story 11.33: a copied `month` row stays `month`, never silently a guessed first-of-month `day`.
        datePrecision: loserSchedule.datePrecision,
        eventStartDate: loserSchedule.eventStartDate,
        eventEndDate: loserSchedule.eventEndDate,
        eventStartTime: loserSchedule.eventStartTime,
        eventEndTime: loserSchedule.eventEndTime,
        title: loserSchedule.title,
        performers: loserSchedule.performers,
        location: loserSchedule.location,
        locationKeywords: loserSchedule.locationKeywords,
        ticketPrice: loserSchedule.ticketPrice,
        locationDetails: loserSchedule.locationDetails,
        locationResolution: loserSchedule.locationResolution,
        latitude: loserSchedule.latitude,
        longitude: loserSchedule.longitude,
        timezone: loserSchedule.timezone,
        timezoneStatus: loserSchedule.timezoneStatus,
        applicableDaysOfWeek: loserSchedule.applicableDaysOfWeek,
      })
      .returning();
    winnerSchedules.push(copy);
    copiedScheduleIds.push(copy.id);
    scheduleIdMap.set(loserSchedule.id, copy.id);
  }

  // Story 11.13 (AD-58 Rule 2): the winner's schedule set changed, so its flags, main row and highlight are derived again.
  await refreshEventDerivedFields(executor, winnerId);
  const gainedFirstDisplayedDayRow = gainedFirstDayRowFromMonth(winnerSchedulesBefore, await readHasDisplayedDayRow(executor, winnerId));

  // Step 4: calendar additions -- repoint to the mapped winner schedule, or dedupe-soft-delete
  // when the winner already has an active row for the same (userId, targetScheduleId)
  // (calendar_additions.unique(userId, scheduleId)).
  const repointedCalendarAdditionIds: Array<{ id: string; previousScheduleId: string }> = [];
  const dedupedCalendarAdditionIds: string[] = [];
  const loserCalendarAdditions = await executor
    .select()
    .from(calendarAdditions)
    .where(and(eq(calendarAdditions.eventId, loserId), activeOnly(calendarAdditions)));
  for (const addition of loserCalendarAdditions) {
    const targetScheduleId = scheduleIdMap.get(addition.scheduleId) ?? addition.scheduleId;
    const [existingOnWinner] = await executor
      .select({ id: calendarAdditions.id })
      .from(calendarAdditions)
      .where(and(eq(calendarAdditions.userId, addition.userId), eq(calendarAdditions.scheduleId, targetScheduleId), activeOnly(calendarAdditions)));
    if (existingOnWinner) {
      await executor.update(calendarAdditions).set({ deletedAt: new Date() }).where(eq(calendarAdditions.id, addition.id));
      dedupedCalendarAdditionIds.push(addition.id);
    } else {
      await executor
        .update(calendarAdditions)
        .set({ eventId: winnerId, scheduleId: targetScheduleId })
        .where(eq(calendarAdditions.id, addition.id));
      repointedCalendarAdditionIds.push({ id: addition.id, previousScheduleId: addition.scheduleId });
    }
  }

  // Step 5: reports -- always repoint, no dedup (reports carries no per-reporter uniqueness
  // constraint; see Story 3.6w Dev Notes "Why reports need no dedup logic").
  const repointedReportRows = await executor
    .update(reports)
    .set({ eventId: winnerId })
    .where(eq(reports.eventId, loserId))
    .returning({ id: reports.id });
  const repointedReportIds = repointedReportRows.map((r) => r.id);

  // Step 6: event_posts -- repoint only the posts the winner does not already link; a post both
  // sides already link is left exactly as-is on the soft-deleted loser (AD-30 Rule 9) -- no
  // `event_posts` row is ever deleted by a merge.
  const repointedEventPostIds: string[] = [];
  const loserEventPosts = await executor.select().from(eventPosts).where(eq(eventPosts.eventId, loserId));
  for (const link of loserEventPosts) {
    const [existingOnWinner] = await executor
      .select({ postId: eventPosts.postId })
      .from(eventPosts)
      .where(and(eq(eventPosts.eventId, winnerId), eq(eventPosts.postId, link.postId)));
    if (!existingOnWinner) {
      await executor
        .update(eventPosts)
        .set({ eventId: winnerId })
        .where(and(eq(eventPosts.eventId, loserId), eq(eventPosts.postId, link.postId)));
      repointedEventPostIds.push(link.postId);
    }
  }

  // Step 6b (Story 12.1, AD-55; phones Story 12.8): registration options -- move the loser's to the winner, except one the winner already has
  // (same type and normalized URL; a phone row: same type and `phone_e164`), which stays on the soft-deleted loser, unseen. Only ids are
  // journalled: never a URL, label or number.
  const repointedRegistrationOptionIds: string[] = [];
  const loserOptions = await executor.select().from(registrationOptions).where(eq(registrationOptions.eventId, loserId));
  if (loserOptions.length > 0) {
    const winnerOptions = await executor.select().from(registrationOptions).where(eq(registrationOptions.eventId, winnerId));
    // `null` when the row has neither a URL nor a number (a QR or file row): it has no duplicate test and always moves.
    const optionKey = (o: { type: string; url: string | null; phoneE164: string | null }): string | null => {
      if (o.url !== null) return `${o.type}|${normalizeEventLinkUrl(o.url)}`;
      if (o.phoneE164 !== null) return `${o.type}|phone|${o.phoneE164}`;
      return null;
    };
    const winnerOptionKeys = new Set(winnerOptions.map(optionKey).filter((key): key is string => key !== null));
    for (const option of loserOptions) {
      const key = optionKey(option);
      if (key !== null && winnerOptionKeys.has(key)) continue;
      await executor.update(registrationOptions).set({ eventId: winnerId }).where(eq(registrationOptions.id, option.id));
      repointedRegistrationOptionIds.push(option.id);
      if (key !== null) winnerOptionKeys.add(key);
    }
  }

  // Step 7: slug aliases -- the loser's own slug becomes a permanent alias of the winner; every
  // existing alias that targeted the loser is repointed to the winner too (no alias chains).
  await executor.insert(eventSlugAliases).values({ slug: loser.slug, eventId: winnerId });
  const repointedAliasRows = await executor
    .update(eventSlugAliases)
    .set({ eventId: winnerId })
    .where(eq(eventSlugAliases.eventId, loserId))
    .returning({ id: eventSlugAliases.id });
  const repointedAliasIds = repointedAliasRows.map((r) => r.id);

  // Step 8: notified_at -- keep the earlier non-null value between winner and loser.
  let winnerNotifiedAtChanged = false;
  const winnerPriorNotifiedAt = winner.notifiedAt;
  if (loser.notifiedAt !== null && (winner.notifiedAt === null || winner.notifiedAt > loser.notifiedAt)) {
    winnerNotifiedAtChanged = true;
    await executor.update(events).set({ notifiedAt: loser.notifiedAt }).where(eq(events.id, winnerId));
  }

  // Step 9: soft-delete the loser.
  await executor.update(events).set({ deletedAt: new Date(), mergedIntoEventId: winnerId }).where(eq(events.id, loserId));

  // Step 9b (Story 13.1, AD-63 Rule 9): the loser leaves its group (the survivor keeps its own); the group id is journaled so undo can restore it.
  const loserPriorGroupId = await releaseMembershipForMerge(executor, loserId);

  // Step 10: the journal row -- the single source of truth `undoEventMerge` reads from.
  const [merge] = await executor
    .insert(eventMerges)
    .values({
      winnerEventId: winnerId,
      loserEventId: loserId,
      suggestionId,
      performedByModeratorId: moderatorId,
      performedVia: via,
      loserPriorSlug: loser.slug,
      winnerNotifiedAtChanged,
      winnerPriorNotifiedAt,
      loserPriorNotifiedAt: loser.notifiedAt,
      repointedFavoriteIds,
      dedupedFavoriteIds,
      repointedCalendarAdditionIds,
      dedupedCalendarAdditionIds,
      repointedReportIds,
      repointedEventPostIds,
      repointedAliasIds,
      repointedRegistrationOptionIds,
      copiedScheduleIds,
      loserPriorGroupId,
    })
    .returning();

  // Step 11: flip the suggestion that drove this merge, when there is one.
  if (suggestionId !== null) {
    await executor
      .update(eventMatchCandidates)
      .set({ status: 'accepted', resolvedAt: new Date(), resolvedByModeratorId: moderatorId, resolvedVia: via })
      .where(eq(eventMatchCandidates.id, suggestionId));
  }

  // Step 12: the re-selected winner row reflects the notified_at change above, if any.
  const [updatedWinner] = await executor.select().from(events).where(eq(events.id, winnerId));

  return { merge, winner: updatedWinner, gainedFirstDisplayedDayRow };
}

/**
 * AC7 -- reverses a merge's full repoint set exactly, using the journal row `mergeEvents` wrote.
 * Caller is responsible for running this inside its own transaction, same convention as
 * `mergeEvents` above.
 */
export async function undoEventMerge(executor: DbExecutor, mergeId: string, _moderatorId: string): Promise<EventRow> {
  const [merge] = await executor.select().from(eventMerges).where(eq(eventMerges.id, mergeId));
  if (!merge) {
    throw new EventMergeNotFoundError(`Event merge ${mergeId} not found.`);
  }
  if (merge.undoneAt !== null) {
    throw new EventMergeAlreadyUndoneError(`Event merge ${mergeId} has already been undone.`);
  }

  // Lock order (Story 13.1): a loser that goes back into a group takes the group write lock BEFORE the row lock of the UPDATE below.
  if (merge.loserPriorGroupId !== null) await takeEventGroupWriteLock(executor);

  // Step 1: restore the loser -- un-delete, clear the merge pointer, restore its slug and
  // notified_at exactly as they were immediately before the merge.
  await executor
    .update(events)
    .set({
      deletedAt: null,
      mergedIntoEventId: null,
      slug: merge.loserPriorSlug,
      notifiedAt: merge.loserPriorNotifiedAt,
    })
    .where(eq(events.id, merge.loserEventId));

  // Step 1b (Story 13.1, AD-63 Rule 9): the loser goes back into the group it left, only while that group is still ACTIVE.
  await restoreMembershipAfterUndo(executor, merge.loserEventId, merge.loserPriorGroupId);

  // Step 2: restore the winner's notified_at, only if the merge actually changed it.
  if (merge.winnerNotifiedAtChanged) {
    await executor.update(events).set({ notifiedAt: merge.winnerPriorNotifiedAt }).where(eq(events.id, merge.winnerEventId));
  }

  // Step 3: remove the alias the merge created for the loser's own (now-live-again) slug.
  await executor
    .delete(eventSlugAliases)
    .where(and(eq(eventSlugAliases.slug, merge.loserPriorSlug), eq(eventSlugAliases.eventId, merge.winnerEventId)));

  // Step 4: every alias the merge repointed to the winner goes back to the loser.
  const repointedAliasIds = merge.repointedAliasIds ?? [];
  if (repointedAliasIds.length > 0) {
    await executor.update(eventSlugAliases).set({ eventId: merge.loserEventId }).where(inArray(eventSlugAliases.id, repointedAliasIds));
  }

  // Step 5: favorites -- repointed rows go back to the loser; deduped (soft-deleted) rows are
  // un-soft-deleted in place (they were never repointed, so their eventId is already correct).
  const repointedFavoriteIds = merge.repointedFavoriteIds ?? [];
  if (repointedFavoriteIds.length > 0) {
    await executor.update(favorites).set({ eventId: merge.loserEventId }).where(inArray(favorites.id, repointedFavoriteIds));
  }
  const dedupedFavoriteIds = merge.dedupedFavoriteIds ?? [];
  if (dedupedFavoriteIds.length > 0) {
    await executor.update(favorites).set({ deletedAt: null }).where(inArray(favorites.id, dedupedFavoriteIds));
  }

  // Step 6: calendar additions -- same repoint-vs-dedupe reversal, also restoring the original
  // (pre-merge) scheduleId for every repointed row.
  const repointedCalendarAdditionIds = merge.repointedCalendarAdditionIds ?? [];
  for (const { id, previousScheduleId } of repointedCalendarAdditionIds) {
    await executor
      .update(calendarAdditions)
      .set({ eventId: merge.loserEventId, scheduleId: previousScheduleId })
      .where(eq(calendarAdditions.id, id));
  }
  const dedupedCalendarAdditionIds = merge.dedupedCalendarAdditionIds ?? [];
  if (dedupedCalendarAdditionIds.length > 0) {
    await executor.update(calendarAdditions).set({ deletedAt: null }).where(inArray(calendarAdditions.id, dedupedCalendarAdditionIds));
  }

  // Step 7: reports -- always repoint back (no dedup branch existed on the way in).
  const repointedReportIds = merge.repointedReportIds ?? [];
  if (repointedReportIds.length > 0) {
    await executor.update(reports).set({ eventId: merge.loserEventId }).where(inArray(reports.id, repointedReportIds));
  }

  // Step 8: event_posts -- move each repointed link back to the loser.
  const repointedEventPostIds = merge.repointedEventPostIds ?? [];
  for (const postId of repointedEventPostIds) {
    await executor
      .update(eventPosts)
      .set({ eventId: merge.loserEventId })
      .where(and(eq(eventPosts.eventId, merge.winnerEventId), eq(eventPosts.postId, postId)));
  }

  // Step 8b (Story 12.1): registration options -- move the journalled ids back to the loser. A row that no longer exists (a later sweep
  // hard-deletes phones) or that is no longer on the winner simply matches nothing: no error. A journal row from before this story has [].
  const repointedRegistrationOptionIds = merge.repointedRegistrationOptionIds ?? [];
  if (repointedRegistrationOptionIds.length > 0) {
    await executor
      .update(registrationOptions)
      .set({ eventId: merge.loserEventId })
      .where(and(inArray(registrationOptions.id, repointedRegistrationOptionIds), eq(registrationOptions.eventId, merge.winnerEventId)));
  }

  // Step 9: the suggestion that drove this merge, if any, becomes reviewable again.
  if (merge.suggestionId !== null) {
    await executor
      .update(eventMatchCandidates)
      .set({ status: 'pending', resolvedAt: null, resolvedByModeratorId: null, resolvedVia: null, resolutionClues: null, resolutionNote: null })
      .where(eq(eventMatchCandidates.id, merge.suggestionId));
  }

  // Step 10: mark the journal row itself as undone -- guards against undo-after-undo.
  await executor.update(eventMerges).set({ undoneAt: new Date() }).where(eq(eventMerges.id, mergeId));

  // Step 11 (Story 11.35, owner answer 1): a schedule row the merge copied onto the winner is removed again only when it is still a
  // `month` row and nothing references it (no calendar addition, active or soft-deleted: `calendar_additions.schedule_id` cascades) and no merge not yet undone names it as a `previousScheduleId` of its journal.
  // A copied `day` row stays, as Story 3.6w decided (a user may have used it since); a journal row from before the column has [] and
  // leaves its copies. `schedules` has no `deleted_at`, so this is a hard delete, and it is the one `schedules` delete of the undo
  // (the owner role runs it; `dedup_review_apply` never undoes).
  const copiedScheduleIds = merge.copiedScheduleIds ?? [];
  if (copiedScheduleIds.length > 0) {
    await executor
      .delete(schedules)
      .where(
        and(
          inArray(schedules.id, copiedScheduleIds),
          eq(schedules.eventId, merge.winnerEventId),
          eq(schedules.datePrecision, 'month'),
          notExists(executor.select({ one: sql`1` }).from(calendarAdditions).where(eq(calendarAdditions.scheduleId, schedules.id))),
          // Round 3: a merge not yet undone that repointed an addition away from this row (`previousScheduleId`) restores it on its own
          // undo; the jsonb may be the double-encoded string of drizzle (BUG-063), hence the unwrap; deleting the row first would make that undo fail on the foreign key (merge B into A, then A into C, undo the first).
          sql`NOT EXISTS (
            SELECT 1 FROM ${eventMerges} AS later, jsonb_array_elements(CASE WHEN jsonb_typeof(later.repointed_calendar_addition_ids) = 'string' THEN (later.repointed_calendar_addition_ids #>> '{}')::jsonb ELSE later.repointed_calendar_addition_ids END) AS entry
            WHERE later.undone_at IS NULL AND later.id <> ${mergeId} AND entry ->> 'previousScheduleId' = ${schedules.id}::text
          )`
        )
      );
    // The winner's schedule set changed, so its flags, main row and highlight are derived again (AD-58 Rule 2).
    await refreshEventDerivedFields(executor, merge.winnerEventId);
  }

  const [restoredLoser] = await executor.select().from(events).where(eq(events.id, merge.loserEventId));
  return restoredLoser;
}
