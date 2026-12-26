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
 * A notification needs a DAY to name: an event with `month` rows and no displayed `day` row (extraction stores them through `applyMonthPrecision`, Story 11.34, once its replay gate has passed) is not announced.
 * Such an event is announced when it first has a displayed `day` row. An event with no rows, or with `day` rows only, behaves as before. The trigger is TRANSITION based: it fires only in the write that took a month-only event
 * to its first displayed `day` row (`gainedFirstDayRowFromMonth`: the event must have held a `month` row), or made it organizer-authored
 * (the rule before this story), never for an old organizer-authored event whose `notified_at` is null for another reason (a released
 * claim, BUG-073; events stored before migration 0065; an event with no displayed row at all).
 * The `becameOrganizerAuthored` trigger decides alone, as before this story (still not for a month-only event); the stub, `notified_at`
 * and organizer-authored checks apply only to the month-origin trigger (`gainedFirstDisplayedDayRow`). `notifyNewEvent` claims
 * `notified_at` atomically, so a repeated send is harmless.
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
 * event? Two triggers, two rules (owner, 2026-12-24):
 * - `becameOrganizerAuthored` decides alone, as before Story 11.33 (a roundup stub taken over by an organizer post, or an event with
 *   `notified_at` set, is still passed on; `notifyNewEvent` claims `notified_at` atomically). The only addition: not for a month-only event.
 * - `gainedFirstDisplayedDayRow` (new, month origin) also needs a non-stub event, `notified_at` null, an organizer-authored primary post
 *   and a displayed day row.
 */
export async function isNotificationOwedAfterWrite(executor: DbExecutor, eventId: string, transition: NotificationTransition): Promise<boolean> {
  if (transition.becameOrganizerAuthored) return !(await readIsMonthOnly(executor, eventId));
  if (!transition.gainedFirstDisplayedDayRow) return false;
  const [event] = await executor
    .select({ postId: events.postId, notifiedAt: events.notifiedAt, detailLevel: events.detailLevel })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  if (!event || event.notifiedAt !== null || event.detailLevel === 'stub') return false;
  if (!event.postId || !(await isOrganizerAuthoredPost(event.postId, executor))) return false;
  return !(await readIsMonthOnly(executor, eventId));
}
