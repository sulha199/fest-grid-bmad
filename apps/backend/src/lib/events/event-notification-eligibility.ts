import { and, eq } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { DATE_PRECISIONS, type DatePrecision } from '@festgrid/shared-types';
import { isOrganizerAuthoredPost } from '../posts/is-organizer-authored-post.js';
import type { DbExecutor } from './set-event-primary-post.js';

/**
 * Story 11.33 (AD-30 planned amendment 5, Rule 10): when is a new-event notification owed for a event whose dates may be month-only?
 * Eligibility stays the caller's decision (`notifyNewEvent` only claims and sends); this file is the one place that answers it for the
 * ingestion insert path, the enrich path and the moderator accept.
 *
 * A notification needs a DAY to name: an event with `month` rows and no displayed `day` row (Story 11.34 will store them) is not announced.
 * Such an event is announced when it first has a displayed `day` row. An event with no rows, or with `day` rows only, behaves as before. The trigger is TRANSITION based: it fires only in the write that took a month-only event
 * to its first displayed `day` row (`gainedFirstDayRowFromMonth`: the event must have held a `month` row), or made it organizer-authored
 * (the rule before this story), never for an old organizer-authored event whose `notified_at` is null for another reason (a released
 * claim, BUG-073; events stored before migration 0065; an event with no displayed row at all).
 * Change from before this story, on the enrich path: the send is also refused for a stub, for an event with `notified_at` set and for a
 * primary post that is not organizer-authored, whichever trigger fired (before, `becameOrganizerAuthored` alone decided; `notifyNewEvent`
 * claims `notified_at` atomically, so the `notified_at` check only avoids a pointless claim).
 */

/** A schedule row as the eligibility reads it. */
export interface NotificationScheduleFacts {
  isDisplay: boolean;
  datePrecision?: DatePrecision;
}

/** True when at least one row is a displayed `day` row (`datePrecision` absent means `day`). */
export function hasDisplayedDayRowIn(rows: readonly NotificationScheduleFacts[]): boolean {
  return rows.some((row) => row.isDisplay && (row.datePrecision ?? DATE_PRECISIONS[0]) === DATE_PRECISIONS[0]);
}

/** The same question answered from the stored rows (after `refreshEventDerivedFields`, so `is_display` is current). */
export async function readHasDisplayedDayRow(executor: DbExecutor, eventId: string): Promise<boolean> {
  const rows = await executor
    .select({ isDisplay: schedules.isDisplay, datePrecision: schedules.datePrecision })
    .from(schedules)
    .where(and(eq(schedules.eventId, eventId), eq(schedules.isDisplay, true), eq(schedules.datePrecision, DATE_PRECISIONS[0])))
    .limit(1);
  return rows.length > 0;
}

/**
 * True when the event holds a `month` row and no displayed `day` row: it has no day to announce. An event with no rows at all, or with
 * `day` rows only (every stored row today), is not month-only, so nothing changes for it.
 */
export function isMonthOnly(rows: readonly NotificationScheduleFacts[]): boolean {
  return rows.some((row) => row.datePrecision === 'month') && !hasDisplayedDayRowIn(rows);
}

/**
 * The notification transition of Story 11.33 (review round): the write gave a MONTH-ONLY event its first displayed `day` row. `before` is
 * the pre-write snapshot of the event's rows, `hasDisplayedDayRowAfter` the answer after `refreshEventDerivedFields`. The event must have
 * held a `month` row: an old organizer event with no displayed row at all (registration-blocked rows, a released claim, an event stored
 * before migration 0065) is NOT a month teaser, so its next enrich is no transition.
 */
export function gainedFirstDayRowFromMonth(before: readonly NotificationScheduleFacts[], hasDisplayedDayRowAfter: boolean): boolean {
  return isMonthOnly(before) && hasDisplayedDayRowAfter;
}

export async function readIsMonthOnly(executor: DbExecutor, eventId: string): Promise<boolean> {
  const rows = await executor.select({ isDisplay: schedules.isDisplay, datePrecision: schedules.datePrecision }).from(schedules).where(eq(schedules.eventId, eventId));
  return isMonthOnly(rows);
}

export interface NotificationTransition {
  /** The write made the event organizer-authored (primary selection flipped it): the rule before Story 11.33. */
  becameOrganizerAuthored: boolean;
  /** The event was month-only (a `month` row, no displayed `day` row) before the write and has a displayed `day` row after it. */
  gainedFirstDisplayedDayRow: boolean;
}

/**
 * After an enrich or a merge, in the caller's transaction (the send itself stays after the commit): is a notification owed for this
 * event? Needs a transition, a day to announce (not month-only), an organizer-authored primary post, a non-stub event and `notified_at` null.
 */
export async function isNotificationOwedAfterWrite(executor: DbExecutor, eventId: string, transition: NotificationTransition): Promise<boolean> {
  if (!transition.becameOrganizerAuthored && !transition.gainedFirstDisplayedDayRow) return false;
  const [event] = await executor
    .select({ postId: events.postId, notifiedAt: events.notifiedAt, detailLevel: events.detailLevel })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event || event.notifiedAt !== null || event.detailLevel === 'stub') return false;
  if (!event.postId || !(await isOrganizerAuthoredPost(event.postId, executor))) return false;
  return !(await readIsMonthOnly(executor, eventId));
}
