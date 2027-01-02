/**
 * The evidence of each moderation queue, and the actions that are open for each item. The export prints these; the
 * apply side rebuilds the same item and compares its hash, so a decision made on evidence that has changed is refused.
 *
 * Everything here is read-only. No reporter, editor or moderator identity is selected.
 */
import { and, asc, eq, inArray, isNotNull, isNull, notInArray, sql, desc } from 'drizzle-orm';
import {
  accountTypeClassificationReviews,
  defaultLocationChangeRequests,
  eventPosts,
  events,
  posts,
  reports,
  schedules,
  socialMediaAccountProfiles,
  unprocessedScraperPayloads,
} from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import { isNonPostRecord } from '@festgrid/domain/scraper';
import type { LocationDetails } from '@festgrid/shared-types';
import type { db as appDb } from '../../db/client.js';
import { eventIsOver } from '../events/event-over.js';
import { normalizeEventGroupName } from '@festgrid/domain/events';
import { readEventGroupEvidence, readEventGroupsForReview } from '../event-groups/read-event-groups.js';
import { hashEvidence, MODERATION_ACTIONS, type ModerationAction, type ModerationQueue } from './contract.js';

export type ModerationExecutor = Pick<typeof appDb, 'select' | 'execute'>;

export interface ModerationItem {
  id: string;
  evidenceHash: string;
  allowedActions: ModerationAction[];
  evidence: Record<string, unknown>;
}

export interface ModerationListOptions {
  /** Only these items (the apply side). */
  ids?: string[];
  skipIds?: string[];
  limit: number;
  /** Tests only: the run's date (`YYYY-MM-DD`) that decides which events are over; default the current UTC date. */
  today?: string;
}

const POSTS_PER_ACCOUNT = 10;
const LOCATION_CANDIDATES = 8;

const cut = (value: string | null | undefined, max: number): string | null =>
  value == null ? null : value.length > max ? `${value.slice(0, max)}…[cut]` : value;

function item(id: string, allowedActions: ModerationAction[], evidence: Record<string, unknown>): ModerationItem {
  return { id, allowedActions, evidence, evidenceHash: hashEvidence(evidence) };
}

function idFilter(column: Parameters<typeof inArray>[0], options: ModerationListOptions) {
  return [
    ...(options.ids ? [inArray(column, options.ids)] : []),
    ...(options.skipIds?.length ? [notInArray(column, options.skipIds)] : []),
  ];
}

async function loadAccount(executor: ModerationExecutor, accountId: string) {
  const [account] = await executor
    .select({
      platform: socialMediaAccountProfiles.platform,
      username: socialMediaAccountProfiles.username,
      displayName: socialMediaAccountProfiles.displayName,
      description: socialMediaAccountProfiles.description,
      accountType: socialMediaAccountProfiles.accountType,
      accountTypeStatus: socialMediaAccountProfiles.accountTypeStatus,
      defaultLocation: socialMediaAccountProfiles.defaultLocation,
    })
    .from(socialMediaAccountProfiles)
    .where(eq(socialMediaAccountProfiles.id, accountId));
  return account;
}

async function loadRecentPosts(executor: ModerationExecutor, accountId: string) {
  const rows = await executor
    .select({ url: posts.postUrl, caption: posts.content, locationName: posts.locationName, publishedAt: posts.publishedAt })
    .from(posts)
    .where(eq(posts.accountId, accountId))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(POSTS_PER_ACCOUNT);
  return rows.map((row) => ({ ...row, caption: cut(row.caption, 600), publishedAt: row.publishedAt.toISOString() }));
}

export interface LocationCandidate {
  scheduleId: string;
  eventCount: number;
  location: LocationDetails;
}

/** The places the account's own events were held, most used first. A correction may only copy one of these. */
export async function loadLocationCandidates(executor: ModerationExecutor, accountId: string): Promise<LocationCandidate[]> {
  const rows = await executor
    .select({ scheduleId: schedules.id, eventId: events.id, location: schedules.locationDetails })
    .from(posts)
    .innerJoin(eventPosts, eq(eventPosts.postId, posts.id))
    .innerJoin(events, and(eq(events.id, eventPosts.eventId), activeOnly(events)))
    .innerJoin(schedules, and(eq(schedules.eventId, events.id), isNotNull(schedules.locationDetails)))
    .where(eq(posts.accountId, accountId))
    .orderBy(asc(schedules.id));

  const places = new Map<string, { scheduleId: string; events: Set<string>; location: LocationDetails }>();
  for (const row of rows) {
    const location = row.location as LocationDetails;
    if (!location.coordinates) continue;
    const key = location.placeId ?? location.formattedAddress ?? `${location.coordinates.latitude},${location.coordinates.longitude}`;
    const place = places.get(key) ?? { scheduleId: row.scheduleId, events: new Set<string>(), location };
    place.events.add(row.eventId);
    places.set(key, place);
  }
  return [...places.values()]
    .sort((a, b) => b.events.size - a.events.size || a.scheduleId.localeCompare(b.scheduleId))
    .slice(0, LOCATION_CANDIDATES)
    .map((place) => ({ scheduleId: place.scheduleId, eventCount: place.events.size, location: place.location }));
}

const utcToday = () => new Date().toISOString().slice(0, 10);

/**
 * A report item with nothing left to decide: the event is over and every pending report on it says `cancelled`.
 * `dangerous` and `personal` reports are reviewed whatever the date, because a finished event's page stays public.
 * A `HAVING` condition over the pending reports grouped by event.
 */
const mootReports = (today: string) => sql`(bool_and(${reports.reason} = 'cancelled') and ${eventIsOver(reports.eventId, today)})`;

/** The events the report queue leaves out as moot. Their reports stay pending; nothing is written for them. */
export async function listFinishedCancelledReportEventIds(executor: ModerationExecutor, today: string = utcToday()): Promise<string[]> {
  const rows = await executor
    .select({ eventId: reports.eventId })
    .from(reports)
    .where(eq(reports.status, 'pending'))
    .groupBy(reports.eventId)
    .having(mootReports(today))
    .orderBy(asc(reports.eventId));
  return rows.map((row) => row.eventId);
}

async function listReports(executor: ModerationExecutor, options: ModerationListOptions): Promise<ModerationItem[]> {
  // The moot ones are filtered in the query, so they never use up the limit.
  const oldest = await executor
    .select({ eventId: reports.eventId, first: sql<string>`min(${reports.createdAt})` })
    .from(reports)
    .where(and(eq(reports.status, 'pending'), ...idFilter(reports.eventId, options)))
    .groupBy(reports.eventId)
    .having(sql`not ${mootReports(options.today ?? utcToday())}`)
    .orderBy(sql`min(${reports.createdAt})`, asc(reports.eventId))
    .limit(options.limit);

  const items: ModerationItem[] = [];
  for (const { eventId } of oldest) {
    const [event] = await executor.select().from(events).where(eq(events.id, eventId));
    const rows = await executor
      .select({ reportId: reports.id, reason: reports.reason, details: reports.details, createdAt: reports.createdAt, reporter: reports.reporterUserId })
      .from(reports)
      .where(and(eq(reports.eventId, eventId), eq(reports.status, 'pending')))
      .orderBy(asc(reports.createdAt), asc(reports.id));
    // The reporter is a number within this item, never an id.
    const reporters = [...new Set(rows.map((row) => row.reporter))];
    const scheduleRows = await executor
      .select({
        startDate: schedules.eventStartDate,
        endDate: schedules.eventEndDate,
        startTime: schedules.eventStartTime,
        title: schedules.title,
        location: schedules.location,
      })
      .from(schedules)
      .where(eq(schedules.eventId, eventId))
      .orderBy(asc(schedules.eventStartDate), asc(schedules.id));
    const sourcePosts = await executor
      .select({ url: posts.postUrl, caption: posts.content, publishedAt: posts.publishedAt, accountUsername: socialMediaAccountProfiles.username })
      .from(eventPosts)
      .innerJoin(posts, eq(posts.id, eventPosts.postId))
      .innerJoin(socialMediaAccountProfiles, eq(socialMediaAccountProfiles.id, posts.accountId))
      .where(eq(eventPosts.eventId, eventId))
      .orderBy(asc(posts.publishedAt), asc(posts.postUrl))
      .limit(5);

    const hidden = event.deletedAt !== null;
    const merged = event.mergedIntoEventId !== null;
    const allowed: ModerationAction[] = ['dismiss', 'uphold'];
    if (!hidden) allowed.push('uphold-hide');
    // Restoring a merged-away event would bring back an empty event: that is `undoEventMerge`'s job.
    if (hidden && !merged) allowed.push('restore');

    items.push(
      item(eventId, allowed, {
        event: {
          slug: event.slug,
          name: event.eventName,
          description: cut(event.description, 1500),
          organizerName: event.organizerName,
          location: event.location,
          hidden,
          mergedAway: merged,
          schedules: scheduleRows,
        },
        reports: rows.map((row) => ({
          reportId: row.reportId,
          reason: row.reason,
          details: cut(row.details, 1000),
          createdAt: row.createdAt.toISOString(),
          reporter: reporters.indexOf(row.reporter) + 1,
        })),
        sourcePosts: sourcePosts.map((post) => ({ ...post, caption: cut(post.caption, 1200), publishedAt: post.publishedAt.toISOString() })),
      })
    );
  }
  return items;
}

/**
 * Two kinds of item: a pending change request (its id), and a venue account that has no default location and no
 * pending request but whose own events name a place (the account's id).
 */
async function listDefaultLocations(executor: ModerationExecutor, options: ModerationListOptions): Promise<ModerationItem[]> {
  const pendingStatuses = ['PENDING_REVIEW', 'AWAITING_APPROVAL'] as const;
  const requests = await executor
    .select()
    .from(defaultLocationChangeRequests)
    .where(and(inArray(defaultLocationChangeRequests.status, [...pendingStatuses]), ...idFilter(defaultLocationChangeRequests.id, options)))
    .orderBy(asc(defaultLocationChangeRequests.createdAt), asc(defaultLocationChangeRequests.id))
    .limit(options.limit);

  const items: ModerationItem[] = [];
  for (const request of requests) {
    const account = await loadAccount(executor, request.accountId);
    const candidates = await loadLocationCandidates(executor, request.accountId);
    const allowed: ModerationAction[] = request.status === 'AWAITING_APPROVAL' ? ['approve', 'reject'] : ['accept', 'revert'];
    if (candidates.length > 0) allowed.push('correct');
    items.push(
      item(request.id, allowed, {
        kind: 'change-request',
        status: request.status,
        changeSource: request.changeSource,
        confidenceScore: request.confidenceScore,
        previousLocation: request.previousLocation,
        newLocation: request.newLocation,
        account,
        locationCandidates: candidates,
        recentPosts: await loadRecentPosts(executor, request.accountId),
      })
    );
  }

  const room = options.limit - items.length;
  if (room <= 0) return items;
  const missing = await executor
    .select({ id: socialMediaAccountProfiles.id })
    .from(socialMediaAccountProfiles)
    .where(
      and(
        eq(socialMediaAccountProfiles.accountType, 'ORGANIZER_VENUE_EVENT'),
        // A cleared location is a JSON null, a never-set one is SQL NULL.
        sql`(${socialMediaAccountProfiles.defaultLocation} is null or jsonb_typeof(${socialMediaAccountProfiles.defaultLocation}) = 'null')`,
        sql`not exists (select 1 from ${defaultLocationChangeRequests} r where r.account_id = ${socialMediaAccountProfiles.id} and r.status in ('PENDING_REVIEW', 'AWAITING_APPROVAL'))`,
        sql`exists (select 1 from ${posts} p join ${eventPosts} ep on ep.post_id = p.id join ${events} e on e.id = ep.event_id and e.deleted_at is null join ${schedules} s on s.event_id = e.id and s.location_details is not null where p.account_id = ${socialMediaAccountProfiles.id})`,
        ...idFilter(socialMediaAccountProfiles.id, options)
      )
    )
    .orderBy(asc(socialMediaAccountProfiles.id))
    .limit(room);

  for (const { id } of missing) {
    const candidates = await loadLocationCandidates(executor, id);
    if (candidates.length === 0) continue;
    items.push(
      item(id, ['set'], {
        kind: 'missing-location',
        account: await loadAccount(executor, id),
        locationCandidates: candidates,
        recentPosts: await loadRecentPosts(executor, id),
      })
    );
  }
  return items;
}

async function listAccountTypes(executor: ModerationExecutor, options: ModerationListOptions): Promise<ModerationItem[]> {
  const rows = await executor
    .select()
    .from(accountTypeClassificationReviews)
    .where(and(isNull(accountTypeClassificationReviews.reviewedAt), ...idFilter(accountTypeClassificationReviews.id, options)))
    .orderBy(asc(accountTypeClassificationReviews.createdAt), asc(accountTypeClassificationReviews.id))
    .limit(options.limit);

  const items: ModerationItem[] = [];
  for (const review of rows) {
    items.push(
      item(review.id, [...MODERATION_ACTIONS['account-types']], {
        proposedAccountType: review.proposedAccountType,
        confidenceScore: review.confidenceScore,
        failureReason: review.failureReason,
        account: await loadAccount(executor, review.accountId),
        recentPosts: await loadRecentPosts(executor, review.accountId),
      })
    );
  }
  return items;
}

async function listUnprocessedPayloads(executor: ModerationExecutor, options: ModerationListOptions): Promise<ModerationItem[]> {
  const rows = await executor
    .select()
    .from(unprocessedScraperPayloads)
    .where(and(activeOnly(unprocessedScraperPayloads), ...idFilter(unprocessedScraperPayloads.id, options)))
    .orderBy(asc(unprocessedScraperPayloads.createdAt), asc(unprocessedScraperPayloads.id))
    .limit(options.limit);

  return rows.map((row) =>
    item(row.id, [...MODERATION_ACTIONS['unprocessed-payloads']], {
      createdAt: row.createdAt.toISOString(),
      context: row.context,
      validationError: cut(JSON.stringify(row.validationError), 1500),
      rawPayload: cut(JSON.stringify(row.rawPayload), 3000),
    })
  );
}

/**
 * Stored posts that hold nothing: an empty caption, no media, and no permalink identity. `profile-page` ones are what
 * a vendor error item left behind before the mappers skipped them (their rule, `isNonPostRecord`, picks them out);
 * `empty-permalink` ones point at a post but hold nothing of it, and need a look. No action is offered.
 */
async function listGhostPosts(executor: ModerationExecutor, options: ModerationListOptions): Promise<ModerationItem[]> {
  // An empty string only: a NULL caption was cleared for privacy.
  const rows = await executor
    .select({
      id: posts.id,
      postUrl: posts.postUrl,
      publishedAt: posts.publishedAt,
      isExtracted: posts.isExtracted,
      additionalImageUrls: posts.additionalImageUrls,
      username: socialMediaAccountProfiles.username,
    })
    .from(posts)
    .innerJoin(socialMediaAccountProfiles, eq(socialMediaAccountProfiles.id, posts.accountId))
    .where(and(eq(posts.content, ''), isNull(posts.imageUrl), isNull(posts.videoUrl), isNull(posts.platformPostId), ...idFilter(posts.id, options)))
    .orderBy(asc(posts.publishedAt), asc(posts.id));

  const found = rows
    .filter((row) => !row.additionalImageUrls?.length)
    .map((row) => ({ row, kind: isNonPostRecord({ postUrl: row.postUrl, hasPostData: false }) ? 'profile-page' : 'empty-permalink' }))
    // The certain ones first (a stable sort keeps the date order within a kind).
    .sort((a, b) => Number(b.kind === 'profile-page') - Number(a.kind === 'profile-page'))
    .slice(0, options.limit);
  if (found.length === 0) return [];

  const links = await executor
    .select({ postId: eventPosts.postId, deletedAt: events.deletedAt })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(inArray(eventPosts.postId, found.map(({ row }) => row.id)));

  return found.map(({ row, kind }) => {
    const own = links.filter((link) => link.postId === row.id);
    return item(row.id, [], {
      kind,
      postUrl: row.postUrl,
      username: row.username,
      publishedAt: row.publishedAt.toISOString(),
      isExtracted: row.isExtracted,
      events: own.length,
      liveEvents: own.filter((link) => link.deletedAt === null).length,
    });
  });
}

/**
 * Story 13.1 (AD-63 Q3, owner 2026-12-27): the group review queue. The ACTIVE, not yet reviewed groups whose source is the less certain
 * `SERIES_CROSS_ACCOUNT` or `SERIES_CONTAINMENT`, oldest first. It reads through `readEventGroupsForReview`, the one function the moderator
 * resolvers use too (never a second copy). Evidence is event text only: no account username or id, no caption, no email; the group and event
 * names are event text and never go into an error message, a log line, a decision or an issue body.
 */
async function listEventGroups(executor: ModerationExecutor, options: ModerationListOptions): Promise<ModerationItem[]> {
  const { groups } = await readEventGroupsForReview(executor, {
    limit: options.limit,
    needsReview: true,
    ids: options.ids,
    excludeIds: options.skipIds,
  });
  const evidence = await readEventGroupEvidence(executor, groups);
  return evidence.map((entry) => {
    // The server withholds every action that only judges or marks the group as reviewed (`keep`, `to-series`, `to-programme`, `rename`)
    // for a group whose members past the cap of 20 were not listed: those members were not seen. `detach` (of a listed member) and
    // `dissolve` stay. `apply` re-lists the item, so a decision with a withheld action is skipped as `action-not-allowed`.
    const truncated = entry.membersTruncated;
    const actions: ModerationAction[] = truncated ? ['dissolve'] : ['keep', 'dissolve'];
    if (entry.members.length > 0) actions.push('detach');
    if (!truncated) actions.push(entry.kind === 'SERIES' ? 'to-programme' : 'to-series');
    // `rename` only for a stored core name the mutation accepts (trimmed, 1 to 120 characters): never one that would fail with BAD_USER_INPUT.
    if (!truncated && entry.members.some((member) => normalizeEventGroupName(member.storedCoreName) !== null)) actions.push('rename');
    const { id, ...rest } = entry;
    return item(id, actions, { groupId: id, ...rest });
  });
}

const LISTERS: Record<ModerationQueue, (executor: ModerationExecutor, options: ModerationListOptions) => Promise<ModerationItem[]>> = {
  reports: listReports,
  'default-locations': listDefaultLocations,
  'account-types': listAccountTypes,
  'unprocessed-payloads': listUnprocessedPayloads,
  'ghost-posts': listGhostPosts,
  'event-groups': listEventGroups,
};

export function listModerationItems(executor: ModerationExecutor, queue: ModerationQueue, options: ModerationListOptions): Promise<ModerationItem[]> {
  return LISTERS[queue](executor, options);
}
