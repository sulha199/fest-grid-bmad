import { and, eq, inArray, sql } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { events, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../../db/client.js';
import type { EventParent } from '../graphql-mappers.js';
import { buildEventFieldMap, eventListRowProjection } from '../events/event-list-conditions.js';
import { MERGE_CHAIN_DEPTH_CAP, type DiscoveryItemsHooks } from './read-pipeline.js';
import { EVENT_VIEW_RETENTION_DAYS } from './event-view-retention.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CURSOR_PATTERN = new RegExp(`^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z)\\|(${UUID})$`, 'i');

export type ViewHistoryCursor = { lastViewedAt: string; eventId: string };

/** The cursor is the string `<lastViewedAt>|<eventId>` of the last item the client holds (contracts section 3). `null` when it is not exactly that. */
export function parseViewHistoryCursor(raw: string): ViewHistoryCursor | null {
  const match = CURSOR_PATTERN.exec(raw);
  if (!match) return null;
  const time = new Date(match[1]);
  if (Number.isNaN(time.getTime()) || time.toISOString() !== match[1]) return null;
  // PostgreSQL rejects year 0 (and JavaScript round-trips it); no view can predate 1970, so a lower year is malformed.
  if (time.getUTCFullYear() < 1970) return null;
  return { lastViewedAt: match[1], eventId: match[2].toLowerCase() };
}

export type ViewHistoryPage = { items: EventParent[]; hasMore: boolean; totalCount: number };

/**
 * Story 15.3 (AD-68 rule 4): the caller's History page, two statements in series (never concurrent), then the batch hydration of the list.
 * (a) the page of ids: the caller's `event_views` of the last 90 days, every viewed id resolved to its merge winner (chain depth capped at
 * `MERGE_CHAIN_DEPTH_CAP`, a longer chain dropped), grouped by winner at the later view, the winner not soft-deleted and not reported by the
 * caller, ordered `last viewed DESC, winner id`, keyset after the cursor, `LIMIT limit + 1`. Ended events stay; a Not interested mark does not
 * hide an event. The walk is written here because `read-pipeline.ts` is not edited by this story (contracts section 2.3).
 * (b) the rows: the list's own projection for those ids, put back in page order, each carrying `lastViewedAt` (ISO UTC).
 * Read-only; `totalCount` is 0 (no count statement). Logs nothing.
 */
export async function readViewHistoryPage(args: {
  userId: string;
  now: Date;
  limit: number;
  cursor: ViewHistoryCursor | null;
  items: DiscoveryItemsHooks;
}): Promise<ViewHistoryPage> {
  const cutoffIso = new Date(args.now.getTime() - EVENT_VIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const cap = sql.raw(String(MERGE_CHAIN_DEPTH_CAP));
  const afterCursor = args.cursor
    ? sql`AND (w.viewed_at < ${args.cursor.lastViewedAt}::timestamptz OR (w.viewed_at = ${args.cursor.lastViewedAt}::timestamptz AND w.id > ${args.cursor.eventId}::uuid))`
    : sql``;
  const pageRows = (await db.execute(sql`
    WITH RECURSIVE viewed AS (
      SELECT ev.event_id, date_trunc('milliseconds', ev.last_viewed_at) AS viewed_at
      FROM event_views ev
      WHERE ev.user_id = ${args.userId}::uuid AND ev.last_viewed_at >= ${cutoffIso}::timestamptz
    ), chain AS (
      SELECT v.viewed_at, e.id AS id, e.merged_into_event_id AS next_id, 0 AS depth
      FROM viewed v JOIN events e ON e.id = v.event_id
      UNION ALL
      SELECT c.viewed_at, e.id, e.merged_into_event_id, c.depth + 1
      FROM chain c JOIN events e ON e.id = c.next_id WHERE c.depth < ${cap}
    ), w AS (
      SELECT chain.id AS id, max(chain.viewed_at) AS viewed_at FROM chain WHERE chain.next_id IS NULL GROUP BY chain.id
    )
    SELECT w.id AS id, to_char(w.viewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS viewed_at
    FROM w JOIN events e ON e.id = w.id
    WHERE e.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.reporter_user_id = ${args.userId}::uuid AND r.event_id = e.id)
      ${afterCursor}
    ORDER BY w.viewed_at DESC, w.id ASC
    LIMIT ${args.limit + 1}
  `)) as unknown as Array<{ id: string; viewed_at: string }>;

  const hasMore = pageRows.length > args.limit;
  const page = hasMore ? pageRows.slice(0, args.limit) : pageRows;
  if (page.length === 0) {
    await args.items.hydrate([]);
    return { items: [], hasMore: false, totalCount: 0 };
  }

  const fieldMap = buildEventFieldMap({ userId: args.userId, pastCutoff: { instant: args.now.toISOString(), hidePastEventsAfterDays: 0 } });
  const rows = (await db
    .select({ ...args.items.select(fieldMap), ...eventListRowProjection })
    .from(events)
    .leftJoin(posts, eq(events.postId, posts.id))
    .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
    .where(and(inArray(events.id, page.map((row) => row.id)), activeOnly(events)))) as EventParent[];
  const byId = new Map(rows.map((row) => [row.id, row]));
  const items: EventParent[] = [];
  for (const entry of page) {
    const item = byId.get(entry.id);
    if (!item) continue;
    (item as EventParent & { lastViewedAt?: string }).lastViewedAt = entry.viewed_at;
    items.push(item);
  }
  await args.items.hydrate(items);
  // Every entry of the page dropped between the two statements: the client has no last item to build a cursor from, so it cannot continue.
  return { items, hasMore: items.length > 0 && hasMore, totalCount: 0 };
}
