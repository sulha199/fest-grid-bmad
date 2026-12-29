import { and, asc, desc, eq, inArray, isNull, isNotNull, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { eventGroups, events } from '@festgrid/database';
import { EVENT_GROUP_REVIEW_SOURCES, groupNeedsReview, type EventGroupKind, type EventGroupSource, type EventGroupStatus } from '@festgrid/domain/events';
import type { db as appDb } from '../../db/client.js';

/** The reads need `select` and `execute` only, so the moderation bridge's read-only executor fits too. */
type DbExecutor = Pick<typeof appDb, 'select' | 'execute'>;
import { DAY_RANGE_LATERAL, FACT_COLUMNS, MAIN_SCHEDULE_LATERAL } from './event-fact-sql.js';

/**
 * Story 13.1 part A (AD-63 Rule 10, Q3): the ONE read of event groups for review. `Query.moderatorEventGroups`, `Query.moderatorEventGroup`
 * and the `event-groups` queue of the moderation bridge all read through here (never a second copy). The members of a whole page are read
 * in ONE batched query, never one per group.
 */
export interface EventGroupReview {
  id: string;
  name: string;
  kind: EventGroupKind;
  status: EventGroupStatus;
  source: EventGroupSource;
  confidence: number;
  windowStartDate: string | null;
  windowEndDate: string | null;
  /** ACTIVE, not yet reviewed, and from a less certain source (cross-account or containment). */
  needsReview: boolean;
  reviewedAt: Date | null;
  createdAt: Date;
  anchorEventId: string | null;
  /** The ids of the active members (the ACTIVITY anchor is not one), ordered by id. */
  memberEventIds: string[];
  memberCount: number;
}

type GroupRow = typeof eventGroups.$inferSelect;

function needsReviewCondition(): SQL {
  return and(eq(eventGroups.status, 'ACTIVE'), isNull(eventGroups.reviewedAt), inArray(eventGroups.source, [...EVENT_GROUP_REVIEW_SOURCES]))!;
}

async function withMembers(executor: DbExecutor, rows: GroupRow[]): Promise<EventGroupReview[]> {
  const memberRows = rows.length
    ? await executor
        .select({ id: events.id, groupId: events.groupId })
        .from(events)
        .where(and(inArray(events.groupId, rows.map((r) => r.id)), activeOnly(events)))
        .orderBy(asc(events.id))
    : [];
  const byGroup = new Map<string, string[]>();
  for (const member of memberRows) {
    const list = byGroup.get(member.groupId!) ?? [];
    list.push(member.id);
    byGroup.set(member.groupId!, list);
  }
  return rows.map((row) => {
    const memberEventIds = byGroup.get(row.id) ?? [];
    return {
      id: row.id,
      name: row.name,
      kind: row.kind,
      status: row.status,
      source: row.source as EventGroupSource,
      confidence: row.confidence,
      windowStartDate: row.windowStartDate,
      windowEndDate: row.windowEndDate,
      needsReview: row.status === 'ACTIVE' && row.reviewedAt === null && groupNeedsReview(row.source),
      reviewedAt: row.reviewedAt,
      createdAt: row.createdAt,
      anchorEventId: row.anchorEventId,
      memberEventIds,
      memberCount: memberEventIds.length,
    };
  });
}

/**
 * ACTIVE groups. `needsReview: true` is the review queue (oldest first); `false` the other active groups; `null` or omitted every active group
 * (newest first). Two queries for a page: the groups, then all their members at once.
 */
export async function readEventGroupsForReview(
  executor: DbExecutor,
  options: { limit: number; offset?: number; needsReview?: boolean | null; ids?: string[]; excludeIds?: string[] },
): Promise<{ groups: EventGroupReview[]; hasNextPage: boolean }> {
  // An explicit empty id list matches nothing: answer at once (an empty `inArray` is not valid SQL).
  if (options.ids && options.ids.length === 0) return { groups: [], hasNextPage: false };
  const offset = options.offset ?? 0;
  const condition =
    options.needsReview === true
      ? needsReviewCondition()
      : options.needsReview === false
        ? and(eq(eventGroups.status, 'ACTIVE'), or(isNotNull(eventGroups.reviewedAt), notInArray(eventGroups.source, [...EVENT_GROUP_REVIEW_SOURCES])))!
        : eq(eventGroups.status, 'ACTIVE');
  const extra = [
    ...(options.ids ? [inArray(eventGroups.id, options.ids)] : []),
    ...(options.excludeIds?.length ? [notInArray(eventGroups.id, options.excludeIds)] : []),
  ];
  const rows = await executor
    .select()
    .from(eventGroups)
    .where(and(condition, ...extra))
    .orderBy(...(options.needsReview === true ? [asc(eventGroups.createdAt), asc(eventGroups.id)] : [desc(eventGroups.createdAt), asc(eventGroups.id)]))
    .limit(options.limit + 1)
    .offset(offset);
  const page = rows.slice(0, options.limit);
  return { groups: await withMembers(executor, page), hasNextPage: rows.length > options.limit };
}

/** One group by id, in any status (a moderator may open a dissolved one). */
export async function readEventGroupById(executor: DbExecutor, id: string): Promise<EventGroupReview | null> {
  const rows = await executor.select().from(eventGroups).where(eq(eventGroups.id, id));
  return (await withMembers(executor, rows))[0] ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Evidence for the moderation bridge
// ---------------------------------------------------------------------------------------------------------------------------------

export const EVENT_GROUP_EVIDENCE_MEMBER_CAP = 20;

export interface EventGroupEvidenceEvent {
  id: string;
  eventName: string;
  /** The stored core name (the name a `rename` would use); null when none. */
  storedCoreName: string | null;
  firstDate: string | null;
  lastDate: string | null;
  placeText: string | null;
  /** Whether the posting account is the one of the first listed member. No account name or id ever leaves the server. */
  sameAccount: boolean;
  organizerName: string | null;
}

export interface EventGroupEvidence {
  id: string;
  kind: EventGroupKind;
  source: EventGroupSource;
  confidence: number;
  windowStartDate: string | null;
  windowEndDate: string | null;
  createdDate: string;
  anchor: EventGroupEvidenceEvent | null;
  members: EventGroupEvidenceEvent[];
  memberCount: number;
  /** True when the group has more members than `members` lists: the reviewer has not seen all of them. */
  membersTruncated: boolean;
}

interface EvidenceRow {
  id: string;
  account_id: string | null;
  event_name: string;
  core_event_name: string | null;
  organizer_name: string | null;
  first_date: string | null;
  last_date: string | null;
  place: string | null;
}

/**
 * Deterministic evidence for the review queue (no "now"): each group with its anchor and at most 20 members, read for ALL groups of the
 * page in one query. Event text only; no account username or id, no caption, no email (the repository is public).
 */
export async function readEventGroupEvidence(executor: DbExecutor, groups: readonly EventGroupReview[]): Promise<EventGroupEvidence[]> {
  const shown = new Map<string, string[]>();
  for (const group of groups) shown.set(group.id, group.memberEventIds.slice(0, EVENT_GROUP_EVIDENCE_MEMBER_CAP));
  const ids = [...new Set(groups.flatMap((g) => [...(shown.get(g.id) ?? []), ...(g.anchorEventId ? [g.anchorEventId] : [])]))];
  const rows = ids.length
    ? ((await executor.execute(
        sql`SELECT ${FACT_COLUMNS} FROM events e LEFT JOIN posts p ON p.id = e.post_id ${DAY_RANGE_LATERAL} ${MAIN_SCHEDULE_LATERAL} WHERE e.id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`,
      )) as unknown as EvidenceRow[])
    : [];
  const byId = new Map(rows.map((row) => [row.id, row]));
  return groups.map((group) => {
    const memberIds = shown.get(group.id) ?? [];
    const first = byId.get(memberIds[0]);
    const toEvent = (id: string): EventGroupEvidenceEvent | null => {
      const row = byId.get(id);
      if (!row) return null;
      return {
        id: row.id,
        eventName: row.event_name,
        storedCoreName: row.core_event_name,
        firstDate: row.first_date,
        lastDate: row.last_date,
        placeText: row.place,
        sameAccount: first?.account_id != null && row.account_id === first.account_id,
        organizerName: row.organizer_name,
      };
    };
    return {
      id: group.id,
      kind: group.kind,
      source: group.source,
      confidence: group.confidence,
      windowStartDate: group.windowStartDate,
      windowEndDate: group.windowEndDate,
      createdDate: group.createdAt.toISOString().slice(0, 10),
      anchor: group.anchorEventId ? toEvent(group.anchorEventId) : null,
      members: memberIds.map(toEvent).filter((e): e is EventGroupEvidenceEvent => e !== null),
      memberCount: group.memberCount,
      membersTruncated: group.memberEventIds.length > memberIds.length,
    };
  });
}
