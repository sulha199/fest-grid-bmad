// Helpers that more than one resolver module uses.

import { readHighlightEntriesForEvents } from '../../lib/events/read-highlight-items.js';
import { db } from '../../db/client.js';
import { events, schedules } from '@festgrid/database';
import { buildOptimizedDrizzleSelect } from '@festgrid/graphql-select';
import { requireAuth, type GraphQLContext } from '../../lib/auth/context.js';
import { sql, inArray, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { takeUserBudget } from '../../lib/rate-limit/user-budget.js';
import { GraphQLError, type GraphQLResolveInfo } from 'graphql';
import type { FilterValidationIssue } from '@festgrid/domain/ai-event-filters';
import { type HighlightEntry } from '@festgrid/domain';

// Story 15.4 (AD-65 rule 2): the input limits of `Query.discovery`.
export const DISCOVERY_PAGE_LIMIT_MAX = 50;

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Story 9.3 (AC1) -- shared formatter used by every `BAD_USER_INPUT` branch below that rejects an
 * invalid `FilterNodeInput`/`expression` argument, so the message shape is consistent across
 * `Query.events`, `saveAIEventFilter`, `createWidget` and `updateWidget`.
 */
export function formatFilterValidationIssues(issues: FilterValidationIssue[]): string {
  return issues.map((i) => `${i.path.join('.')}: ${i.reason}`).join('; ');
}

/**
 * Story 2.7 — seam for the `Query.events` silent-auth probe. The resolver probes
 * auth via `requireAuth` in a try/catch that swallows only `UNAUTHENTICATED`
 * and re-throws anything else. `requireAuth` today can only ever throw the
 * `UNAUTHENTICATED` shape, so the re-throw branch is unreachable through a real
 * context; this setter lets a regression test inject a non-`UNAUTHENTICATED`
 * error and assert it propagates. Follows the repo's setter-based seam
 * convention (e.g. `setSendSqsMessage`). Defaults to the real `requireAuth`.
 */
// The request's "now". Tests pin it through `context.now` (honored only when NODE_ENV === 'test',
// never exposed as GraphQL input, so a real client cannot influence it) so a time-of-day boundary --
// the TODAY `!ended` rule, the BUG-096 past-event cutoff -- can be asserted deterministically.
export function resolveRequestNow(context: GraphQLContext): Date {
  const pinned = (context as GraphQLContext & { now?: Date })?.now;
  return process.env.NODE_ENV === 'test' && pinned instanceof Date ? pinned : new Date();
}

export let eventsAuthProbe = requireAuth;

export function setEventsAuthProbe(fn: typeof requireAuth): void {
  eventsAuthProbe = fn;
}

export function formatLocationDetails(details: any): any {
  if (!details) return null;
  return {
    ...details,
    coordinates: {
      lat: details.coordinates.latitude ?? details.coordinates.lat,
      lng: details.coordinates.longitude ?? details.coordinates.lng,
    }
  };
}

export function decodeActorRunCursor(cursor: string | null | undefined): number {
  if (!cursor) return 0;
  const decoded = parseInt(Buffer.from(cursor, 'base64').toString(), 10);
  if (!Number.isInteger(decoded) || decoded < 0) {
    throw new GraphQLError('Invalid cursor', { extensions: { code: 'BAD_REQUEST' } });
  }
  return decoded;
}

// A cursor names the position AFTER the edge it sits on: `after: <cursor of row i>` resumes at row i + 1,
// because the next page is read with `.offset(<decoded cursor>)`. Encoding the row's own index here (as
// these resolvers used to) made the last row of every page the first row of the next one.
// Every list paged with these cursors must end its ORDER BY in a unique key (the row's `id`): the sort keys
// (`createdAt`, `displayName`) are shared by many rows, and under LIMIT/OFFSET Postgres may break those ties
// differently for each page, so a row can show on two pages or on none. Rows written in one transaction share
// `defaultNow()`. Same rule, and same reason, as `Query.events` (project-context.md, BUG-090).
export function encodeActorRunCursor(positionAfterRow: number): string {
  return Buffer.from(positionAfterRow.toString()).toString('base64');
}

// Story 1.3j (AC3, AD-17 Rule 2) originated this batching inline inside the `events` list
// resolver only. Story 1.6c (AC1) extracts it into this shared, callable function so
// `event`/`eventBySlug` can reuse the exact same `IN (...)` batched-schedules query/grouping
// shape instead of a separate implementation — this is a regression-neutral refactor: the
// `events` resolver's own output is unchanged by this extraction (see resolvers.test.ts's
// existing `events` schedules assertions, re-run unmodified after this change).
//
// `virtualFields` is optional and caller-supplied so each call site controls exactly which
// computed schedule-level fields (e.g. `isAddedToCalendar`, gated on that caller's own `userId`)
// are added to the batched select — the `events` resolver passes none (its own scope, unchanged
// by this story), while `event`/`eventBySlug` pass an `isAddedToCalendar` entry (Story 1.6c
// Task 2).
export async function batchScheduleRowsForEvents({
  eventIds,
  info,
  path,
  virtualFields,
}: {
  eventIds: string[];
  info: GraphQLResolveInfo;
  path: string | string[];
  virtualFields?: Record<string, any>;
}): Promise<Map<string, any[]>> {
  const scheduleRows = await db.select({
    ...buildOptimizedDrizzleSelect(schedules, info, { path, virtualFields }),
    eventId: schedules.eventId,
  }).from(schedules).where(inArray(schedules.eventId, eventIds));

  const schedulesByEvent = new Map<string, any[]>();
  for (const row of scheduleRows) {
    const eventId = (row).eventId;
    const list = schedulesByEvent.get(eventId) ?? [];
    list.push(row);
    schedulesByEvent.set(eventId, list);
  }
  return schedulesByEvent;
}

// Story 12.6 Part B (AD-17 field map): `Event.fromPrice` is derived by a field resolver from the stored tiers and the event's timezone, so the
// select carries both only when `fromPrice` is requested (no extra query per row). The timezone is the first RESOLVED one of the event's
// schedules, the main schedule first; none means the default viewer zone (Asia/Jakarta). `eventTiers` itself is a plain column of `events`.
export const EVENT_FIELD_DEPENDENCIES: Record<string, Record<string, PgColumn | SQL>> = {
  fromPrice: {
    eventTiers: events.eventTiers,
    // Only a schedule with a usable zone counts; the display stage (`is_display`) and the `event` stage come before the main-schedule flag, so a
    // race-pack pickup or registration row in another zone cannot win when there is no main schedule.
    fromPriceTimezone: sql`(SELECT s.timezone FROM schedules s WHERE s.event_id = ${events.id} AND s.timezone_status = 'RESOLVED' AND s.timezone IS NOT NULL AND s.timezone <> '' ORDER BY s.is_display DESC, (s.stage = 'event') DESC, s.is_main_schedule DESC, s.event_start_date ASC, s.id ASC LIMIT 1)`,
  },
};

export const EVENT_SELECT_OPTIONS = { dependencies: EVENT_FIELD_DEPENDENCIES };

// Story 11.13 (AD-59 Rule 1, AD-17): `Event.highlightItems` is resolved from ONE batched read for the rows of the page, and only when the
// field is requested (like `Event.sourcePosts`, never a per-row query). The rows get it pre-populated; the field resolver reads it back.
// Story 11.25 (Task 12): `Event.highlightEntries` comes from the same read and the texts of `highlightItems` are derived from it, so the
// read runs when EITHER field is requested and the two never disagree.
export type HighlightRow = { id: string; highlightItems?: string[]; highlightEntries?: HighlightEntry[] };

export async function attachHighlightItems(rows: HighlightRow[], requested: boolean): Promise<void> {
  if (!requested || rows.length === 0) return;
  const byEvent = await readHighlightEntriesForEvents(rows.map((row) => row.id));
  for (const row of rows) {
    const entries = byEvent.get(row.id) ?? [];
    row.highlightEntries = entries;
    row.highlightItems = entries.map((entry) => entry.text);
  }
}

export const requestsHighlight = (fields: Set<string>): boolean => fields.has('highlightItems') || fields.has('highlightEntries');

/** True when this call may proceed (a moderator always may); a call that may proceed has spent one slot unless it is a moderator's. */
export async function takeUserActionSlot(
  authUser: { userId: string; role: 'user' | 'moderator' },
  operation: string,
  limits: { maxRequests: number; windowMinutes: number }
): Promise<boolean> {
  if (authUser.role === 'moderator') return true;
  return (await takeUserBudget({ operation, userId: authUser.userId, limits })).allowed;
}
