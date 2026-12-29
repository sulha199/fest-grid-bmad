import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { eventGroups, events } from '@festgrid/database';
import {
  EVENT_GROUP_DAILY_CAP,
  EVENT_GROUP_NAME_MAX_LENGTH,
  EVENT_GROUP_SOURCES,
  normalizeEventGroupName,
  type EventGroupKind,
  type EventGroupSource,
} from '@festgrid/domain/events';
import type { DbExecutor } from '../events/set-event-primary-post.js';

/**
 * Story 13.1 part A (AD-63 Rule 5): the ONE module that writes `event_groups` and `events.group_id`. A ratchet
 * (`event-group-writer.ratchet.test.ts`) fails when any other non-test file under `apps/backend/src` writes either; the merge path calls
 * the two named helpers at the end of this file.
 *
 * Every function takes the caller's executor and never opens a transaction of its own (the `DbExecutor` composition pattern of
 * `mergeEvents`). Creation and attach take one transaction-scoped advisory lock (`pg_advisory_xact_lock`, which works through the
 * transaction pooler on port 6543; a session-level lock must not be used there), held to the end of the caller's transaction.
 * Volume is at most about 13 new groups a day, so one global key is enough.
 *
 * Group names are event text: they never go into an error message or a log line (project rule for event text).
 */

export const EVENT_GROUP_LOCK_KEY = 'event_groups.write';

/** The group or the event does not exist (or the event is in no group). */
export class EventGroupNotFoundError extends Error {}
/** The action does not fit the group's state (a dissolved group, a kind change to or from ACTIVITY). */
export class EventGroupInvalidStateError extends Error {}
/** The input is not acceptable (an empty or too long name, an ACTIVITY group with no anchor). */
export class EventGroupInvalidInputError extends Error {}

type GroupRow = typeof eventGroups.$inferSelect;

/**
 * Takes the group write lock (transaction-scoped; a second call in the same transaction is a no-op). LOCK ORDER: a transaction that will
 * write an `events` row and also use this lock (detection, `undoEventMerge`, the moderator actions) takes the lock FIRST, then the row
 * locks; the other order lets two transactions wait on each other (a deadlock that Postgres resolves by aborting one).
 */
export async function takeEventGroupWriteLock(executor: DbExecutor): Promise<void> {
  await executor.execute(sql`select pg_advisory_xact_lock(hashtextextended(${EVENT_GROUP_LOCK_KEY}, 0))`);
}
const takeGroupWriteLock = takeEventGroupWriteLock;

function cleanName(name: string): string {
  const clean = normalizeEventGroupName(name);
  if (clean === null) throw new EventGroupInvalidInputError(`A group name must be 1 to ${EVENT_GROUP_NAME_MAX_LENGTH} characters.`);
  return clean;
}

async function readGroup(executor: DbExecutor, groupId: string): Promise<GroupRow> {
  const [group] = await executor.select().from(eventGroups).where(eq(eventGroups.id, groupId));
  if (!group) throw new EventGroupNotFoundError('Event group not found.');
  return group;
}

async function readActiveGroup(executor: DbExecutor, groupId: string): Promise<GroupRow> {
  const group = await readGroup(executor, groupId);
  if (group.status !== 'ACTIVE') throw new EventGroupInvalidStateError('The event group is dissolved.');
  return group;
}

/**
 * Recomputes `window_start_date` and `window_end_date` from the active members' `day`-precision rows (rows of stage `event` first, all
 * `day` rows when a member has none). A group with no dated member keeps null.
 */
async function recomputeWindow(executor: DbExecutor, groupId: string): Promise<void> {
  await executor.execute(sql`
    UPDATE event_groups g SET
      window_start_date = w.first_date,
      window_end_date = w.last_date,
      updated_at = now()
    FROM (
      SELECT min(s.event_start_date) AS first_date, max(COALESCE(s.event_end_date, s.event_start_date)) AS last_date
      FROM events e
      JOIN schedules s ON s.event_id = e.id AND s.date_precision = 'day'
        AND (s.stage = 'event' OR NOT EXISTS (SELECT 1 FROM schedules s2 WHERE s2.event_id = e.id AND s2.date_precision = 'day' AND s2.stage = 'event'))
      WHERE e.group_id = ${groupId} AND e.deleted_at IS NULL
    ) w
    WHERE g.id = ${groupId}
  `);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Creation and attach (detectors)
// ---------------------------------------------------------------------------------------------------------------------------------

export interface CreateGroupInput {
  name: string;
  kind: EventGroupKind;
  source: EventGroupSource;
  confidence: number;
  /** Required for ACTIVITY; the anchor is NOT a member. */
  anchorEventId: string | null;
  memberEventIds: string[];
  /** The event that triggered the creation: the group is created only if it is still free under the lock (a group never forms without it). */
  requiredMemberId?: string;
  /** The detectors pass `true` (the daily cap of 20 applies); a split (Story 13.3) is not capped by this function. */
  enforceDailyCap: boolean;
  now?: Date;
}

export type CreateGroupResult =
  | { status: 'created'; groupId: string; memberEventIds: string[] }
  | { status: 'cap-reached' }
  | { status: 'members-unavailable' }
  /** An ACTIVE ACTIVITY group already exists for this anchor (a concurrent activity made it): attach to it instead. */
  | { status: 'activity-group-exists'; groupId: string };

/**
 * Creates a group and attaches its members under the write lock. An event that is deleted, already in a group or detached by a moderator
 * is not recruited; a group that would be left with too few members (two for a SERIES or PROGRAMME, one for an ACTIVITY) is not created.
 * The daily cap counts the groups created on the current UTC day by a detector source.
 */
export async function createGroupWithMembers(executor: DbExecutor, input: CreateGroupInput): Promise<CreateGroupResult> {
  const name = cleanName(input.name);
  if (input.kind === 'ACTIVITY' && input.anchorEventId === null) {
    throw new EventGroupInvalidInputError('An ACTIVITY group needs an anchor event.');
  }
  await takeGroupWriteLock(executor);

  // Re-checked under the lock: two concurrent activities of one main event must not make two ACTIVE ACTIVITY groups for one anchor.
  if (input.kind === 'ACTIVITY') {
    const [existing] = await executor
      .select({ id: eventGroups.id })
      .from(eventGroups)
      .where(and(eq(eventGroups.anchorEventId, input.anchorEventId!), eq(eventGroups.kind, 'ACTIVITY'), eq(eventGroups.status, 'ACTIVE')));
    if (existing) return { status: 'activity-group-exists', groupId: existing.id };
  }

  if (input.enforceDailyCap) {
    const now = input.now ?? new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const [{ count }] = await executor
      .select({ count: sql<number>`count(*)::int` })
      .from(eventGroups)
      .where(and(sql`${eventGroups.createdAt} >= ${dayStart.toISOString()}::timestamptz`, inArray(eventGroups.source, [...EVENT_GROUP_SOURCES])));
    if (count >= EVENT_GROUP_DAILY_CAP) return { status: 'cap-reached' };
  }

  if (input.memberEventIds.length === 0) return { status: 'members-unavailable' };
  const free = await executor
    .select({ id: events.id })
    .from(events)
    .where(
      and(
        inArray(events.id, input.memberEventIds),
        isNull(events.groupId),
        activeOnly(events),
        or(isNull(events.groupDetectionState), ne(events.groupDetectionState, 'DETACHED')),
      ),
    );
  const minimum = input.kind === 'ACTIVITY' ? 1 : 2;
  if (free.length < minimum) return { status: 'members-unavailable' };
  if (input.requiredMemberId !== undefined && !free.some((row) => row.id === input.requiredMemberId)) return { status: 'members-unavailable' };

  const [group] = await executor
    .insert(eventGroups)
    .values({ name, kind: input.kind, source: input.source, confidence: input.confidence, anchorEventId: input.anchorEventId })
    .returning({ id: eventGroups.id });
  const memberEventIds = free.map((row) => row.id);
  await executor.update(events).set({ groupId: group.id, groupDetectionState: 'EVALUATED' }).where(inArray(events.id, memberEventIds));
  await recomputeWindow(executor, group.id);
  return { status: 'created', groupId: group.id, memberEventIds };
}

export type AttachMemberResult = { status: 'attached' } | { status: 'group-unavailable' } | { status: 'event-unavailable' };

/** Attaches one event to an ACTIVE group under the write lock. Attaching is never capped. */
export async function attachMember(executor: DbExecutor, groupId: string, eventId: string): Promise<AttachMemberResult> {
  await takeGroupWriteLock(executor);
  const [group] = await executor.select({ status: eventGroups.status }).from(eventGroups).where(eq(eventGroups.id, groupId));
  if (!group || group.status !== 'ACTIVE') return { status: 'group-unavailable' };
  const updated = await executor
    .update(events)
    .set({ groupId, groupDetectionState: 'EVALUATED' })
    .where(
      and(
        eq(events.id, eventId),
        isNull(events.groupId),
        activeOnly(events),
        or(isNull(events.groupDetectionState), ne(events.groupDetectionState, 'DETACHED')),
      ),
    )
    .returning({ id: events.id });
  if (updated.length === 0) return { status: 'event-unavailable' };
  await recomputeWindow(executor, groupId);
  return { status: 'attached' };
}

/** Marks an event as looked at by the detectors (`EVALUATED`) without grouping it; a DETACHED event stays DETACHED. */
export async function markEventEvaluated(executor: DbExecutor, eventId: string): Promise<void> {
  await executor
    .update(events)
    .set({ groupDetectionState: 'EVALUATED' })
    .where(and(eq(events.id, eventId), or(isNull(events.groupDetectionState), ne(events.groupDetectionState, 'DETACHED'))));
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Moderator actions (each is a reversal, never a gate on display; each also counts as a review of the group)
// ---------------------------------------------------------------------------------------------------------------------------------

async function memberCount(executor: DbExecutor, groupId: string): Promise<number> {
  const [{ count }] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(events)
    .where(and(eq(events.groupId, groupId), activeOnly(events)));
  return count;
}

/**
 * `lockMembers` is true for an explicit dissolve: every member is restored (group_id NULL) and marked DETACHED so no detector recruits it
 * again. It is false for the automatic dissolve after a detach (owner, 2026-12-29): the members left were never judged by a moderator, so
 * they are only restored and keep their state (a later sibling can regroup them). Nothing is deleted.
 */
async function dissolveInPlace(executor: DbExecutor, groupId: string, moderatorId: string, lockMembers: boolean): Promise<GroupRow> {
  await executor
    .update(events)
    .set(lockMembers ? { groupId: null, groupDetectionState: 'DETACHED' } : { groupId: null })
    .where(eq(events.groupId, groupId));
  const [group] = await executor
    .update(eventGroups)
    .set({ status: 'DISSOLVED', reviewedAt: new Date(), reviewedByUserId: moderatorId, updatedAt: new Date() })
    .where(and(eq(eventGroups.id, groupId), eq(eventGroups.status, 'ACTIVE')))
    .returning();
  return group;
}

export interface DetachResult {
  group: GroupRow;
  /** True when the detach left too few members and the group was dissolved in the same transaction. */
  dissolved: boolean;
}

/**
 * Removes one event from its group (AD-63 Rule 10). A SERIES or PROGRAMME left with fewer than two active members, or an ACTIVITY group
 * left with none, is dissolved in the same transaction. Only the detached event is marked DETACHED (no detector puts it back); the members
 * the automatic dissolve releases stay as they were, because no moderator judged them.
 */
export async function detachMember(executor: DbExecutor, eventId: string, moderatorId: string): Promise<DetachResult> {
  await takeGroupWriteLock(executor);
  const [event] = await executor.select({ groupId: events.groupId }).from(events).where(eq(events.id, eventId));
  if (!event || event.groupId === null) throw new EventGroupNotFoundError('The event is in no group.');
  const group = await readGroup(executor, event.groupId);
  await executor.update(events).set({ groupId: null, groupDetectionState: 'DETACHED' }).where(eq(events.id, eventId));

  const remaining = await memberCount(executor, group.id);
  const needed = group.kind === 'ACTIVITY' ? 1 : 2;
  if (remaining < needed) return { group: await dissolveInPlace(executor, group.id, moderatorId, false), dissolved: true };

  await recomputeWindow(executor, group.id);
  const [reviewed] = await executor
    .update(eventGroups)
    .set({ reviewedAt: new Date(), reviewedByUserId: moderatorId, updatedAt: new Date() })
    .where(and(eq(eventGroups.id, group.id), eq(eventGroups.status, 'ACTIVE')))
    .returning();
  return { group: reviewed, dissolved: false };
}

/** Renames an ACTIVE group (trimmed, 1 to 120 characters). */
export async function renameGroup(executor: DbExecutor, groupId: string, name: string, moderatorId: string): Promise<GroupRow> {
  const clean = cleanName(name);
  await takeGroupWriteLock(executor);
  await readActiveGroup(executor, groupId);
  const [group] = await executor
    .update(eventGroups)
    .set({ name: clean, reviewedAt: new Date(), reviewedByUserId: moderatorId, updatedAt: new Date() })
    .where(and(eq(eventGroups.id, groupId), eq(eventGroups.status, 'ACTIVE')))
    .returning();
  return group;
}

/** Changes an ACTIVE group between SERIES and PROGRAMME. A change to or from ACTIVITY is refused (ACTIVITY needs an anchor): dissolve instead. */
export async function changeGroupKind(executor: DbExecutor, groupId: string, kind: EventGroupKind, moderatorId: string): Promise<GroupRow> {
  await takeGroupWriteLock(executor);
  const current = await readActiveGroup(executor, groupId);
  if (kind === 'ACTIVITY' || current.kind === 'ACTIVITY') {
    throw new EventGroupInvalidInputError('A group cannot be changed to or from the ACTIVITY kind.');
  }
  const [group] = await executor
    .update(eventGroups)
    .set({ kind, reviewedAt: new Date(), reviewedByUserId: moderatorId, updatedAt: new Date() })
    .where(and(eq(eventGroups.id, groupId), eq(eventGroups.status, 'ACTIVE')))
    .returning();
  return group;
}

/** Dissolves an ACTIVE group: every member is restored, the status becomes DISSOLVED, nothing is deleted. */
export async function dissolveGroup(executor: DbExecutor, groupId: string, moderatorId: string): Promise<GroupRow> {
  await takeGroupWriteLock(executor);
  await readActiveGroup(executor, groupId);
  return dissolveInPlace(executor, groupId, moderatorId, true);
}

/** Marks an ACTIVE group as reviewed (the `keep` of the review queue). */
export async function markGroupReviewed(executor: DbExecutor, groupId: string, moderatorId: string): Promise<GroupRow> {
  await takeGroupWriteLock(executor);
  await readActiveGroup(executor, groupId);
  const [group] = await executor
    .update(eventGroups)
    .set({ reviewedAt: new Date(), reviewedByUserId: moderatorId, updatedAt: new Date() })
    .where(and(eq(eventGroups.id, groupId), eq(eventGroups.status, 'ACTIVE')))
    .returning();
  return group;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Merge interaction (AD-63 Rule 9)
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * `mergeEvents`: clears the loser's membership and returns the group it left (to be journaled in `event_merges.loser_prior_group_id`), or
 * `null` when it was in none. It runs `UPDATE events` only: it writes no `event_groups` row and adds no auto-dissolve, because the merge
 * runs in production as the `dedup_review_apply` role, which has no write on `event_groups`. A group left with one active member is
 * accepted.
 */
export async function releaseMembershipForMerge(executor: DbExecutor, loserEventId: string): Promise<string | null> {
  const [loser] = await executor.select({ groupId: events.groupId }).from(events).where(eq(events.id, loserEventId));
  if (!loser || loser.groupId === null) return null;
  await executor.update(events).set({ groupId: null }).where(eq(events.id, loserEventId));
  return loser.groupId;
}

/** `undoEventMerge`: puts the loser back into the group it left, only while that group is still ACTIVE. Returns whether it did. */
export async function restoreMembershipAfterUndo(executor: DbExecutor, eventId: string, priorGroupId: string | null): Promise<boolean> {
  if (priorGroupId === null) return false;
  await takeGroupWriteLock(executor);
  const [group] = await executor.select({ status: eventGroups.status }).from(eventGroups).where(eq(eventGroups.id, priorGroupId));
  if (!group || group.status !== 'ACTIVE') return false;
  const updated = await executor
    .update(events)
    .set({ groupId: priorGroupId })
    .where(and(eq(events.id, eventId), isNull(events.groupId)))
    .returning({ id: events.id });
  if (updated.length === 0) return false;
  await recomputeWindow(executor, priorGroupId);
  return true;
}
