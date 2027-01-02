import { and, count, eq, inArray, notInArray, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { events, posts, socialMediaAccountProfiles, eventNotInterested } from '@festgrid/database';
import { activeOnly, buildDrizzleWhere } from '@festgrid/graphql-select';
import { buildEventsQueryCondition, resolveTodayISO } from '@festgrid/domain/events';
import { DEFAULT_DISCOVERY_CONFIG, rotateBySeen } from '@festgrid/domain/discovery';
import type { QueryCondition } from '@festgrid/domain/query';
import { db } from '../../db/client.js';
import { isPersonalizationOnFor } from './personalization-access.js';
import type { EventParent } from '../graphql-mappers.js';
import {
  buildDefaultEventDateOrder,
  buildEventFieldMap,
  buildEventListVisibilityConditions,
  eventListRowProjection,
} from '../events/event-list-conditions.js';
import { readOwnBucket } from './read-own-bucket.js';
import type { DiscoveryListName, StoredDiscoveryBucket } from './bucket-types.js';
import { readAnonymousBucket } from './read-anonymous-bucket.js';
import { orderAnonymousByLocation } from './order-anonymous-by-location.js';
import { cachedSharedRead } from './anonymous-read-cache.js';

/** AD-64 rule 1: a merge chain is followed at most this many hops; a longer one is dropped, never served half resolved. */
export const MERGE_CHAIN_DEPTH_CAP = 5;
/** AD-65 rule 3: a user's stored list holds at most this many ids, and one answer carries at most this many (the shared list holds more). */
export const DISCOVERY_STORED_LIST_MAX = 600;

export type DiscoveryReadInput = {
  list: DiscoveryListName;
  ids?: string[] | null;
  excludeIds?: string[] | null;
  personalized?: boolean | null;
  /** The keys of the events this device has shown, oldest first. Used to order the shared list on a first call; never stored or logged. */
  seen?: string[] | null;
};

export type DiscoverySourceName = 'OWN' | 'MERGED' | 'ANONYMOUS' | 'DATE';
export type DiscoveryCallKind = 'ids' | 'first' | 'continuation';

type EventFieldMap = ReturnType<typeof buildEventFieldMap>;

/** What the resolver hands over to build the items query: the requested-field select and the batch hydration (schedules, highlight). */
export type DiscoveryItemsHooks = {
  select: (fieldMap: EventFieldMap) => Record<string, PgColumn | SQL>;
  hydrate: (items: EventParent[]) => Promise<void>;
};

export type DiscoveryReadArgs = {
  userId: string | null;
  input: DiscoveryReadInput;
  limit: number;
  offset: number;
  now: Date;
  /** The viewer's IANA zone (decides the day of `TODAY` and `NEXT_7_DAYS`). */
  timezone: string;
  /** The viewer's day, `yyyy-mm-dd` (the default order's "upcoming" boundary). */
  today: string;
  wantsTotalCount: boolean;
  /** Story 15.6 AC 7: the visitor's location, sent with the first call; used for that request only (never stored, never logged). */
  location?: { latitude: number; longitude: number } | null;
  items: DiscoveryItemsHooks;
};

export type DiscoveryPage = {
  items: EventParent[];
  hasMore: boolean;
  totalCount: number;
  discovery: { ids: string[]; generatedAt: string | null; stale: boolean; source: DiscoverySourceName };
  /** Story 15.9 (contracts 2.3): switch on and the user's setting on, decided at most once per call; false for a signed-out caller. Internal, not in the GraphQL schema. */
  personalizationOn: boolean;
};

/** AD-65 rule 3, read from the arguments: ids sent, first call, or the date continuation. */
export function classifyDiscoveryCall(input: DiscoveryReadInput, offset: number): DiscoveryCallKind {
  if (input.ids != null) return 'ids';
  if (offset === 0 && input.excludeIds == null) return 'first';
  return 'continuation';
}

/**
 * The caller's Not interested marks (AD-64 rule 1, AD-68 rule 5): an event is out when the caller marked it, or marked an event merged into it
 * (a row on a merged loser excludes its winner), the chain followed to the same depth cap. `null` for a signed-out caller. Used by every read.
 */
function notInterestedCondition(userId: string | null): SQL | undefined {
  if (!userId) return undefined;
  // One uncorrelated set, built once per statement: the caller's marked events and the winners above them (walking up `merged_into_event_id`,
  // primary-key lookups, same depth cap). An event is out when it is in that set; `events.merged_into_event_id` has no index, so the
  // walk goes up, never down per event row.
  return sql`${events.id} NOT IN (
    WITH RECURSIVE marked(id, next_id, depth) AS (
      SELECT e.id, e.merged_into_event_id, 0
      FROM ${eventNotInterested} ni JOIN events e ON e.id = ni.event_id
      WHERE ni.user_id = ${userId}
      UNION ALL
      SELECT e2.id, e2.merged_into_event_id, marked.depth + 1
      FROM marked JOIN events e2 ON e2.id = marked.next_id WHERE marked.depth < ${sql.raw(String(MERGE_CHAIN_DEPTH_CAP))}
    )
    SELECT id FROM marked
  )`;
}

/**
 * The rule set every Discovery read applies to an event row (AD-64 rule 1, steps 3 and 4): not soft-deleted, the caller's Not interested out,
 * the default visibility with past events hidden at once whatever the user's "hide after N days" setting (`hidePastEventsAfterDays: 0`), and
 * for `TODAY` and `NEXT_7_DAYS` the time window of the list's own date condition (AD-64 rule 9, in the viewer's zone).
 */
export function buildPipelineConditions(args: Pick<DiscoveryReadArgs, 'userId' | 'now' | 'timezone'> & { list: DiscoveryListName; extraCondition?: QueryCondition }) {
  // Step 3: the caller's Not interested events.
  const notInterested = notInterestedCondition(args.userId);
  // Steps 4 and 5: default visibility, then the time window.
  const fieldMap = buildEventFieldMap({ userId: args.userId, pastCutoff: { instant: args.now.toISOString(), hidePastEventsAfterDays: 0 }, excludesDeletedEvents: true });
  const conditions: QueryCondition[] = [...buildEventListVisibilityConditions({ hidePastEventsAfterDays: 0, userId: args.userId, now: args.now })];
  if (args.list !== 'ANYTIME') {
    const window = buildEventsQueryCondition({ temporalFilter: args.list, currentDate: args.now, timezone: args.timezone });
    if (window) conditions.push(window);
  }
  if (args.extraCondition) conditions.push(args.extraCondition);
  const visibility = buildDrizzleWhere({ operator: 'and', conditions }, fieldMap);
  const where = and(activeOnly(events), notInterested, visibility) as SQL;
  return { fieldMap, where };
}

export type PipelineConditions = ReturnType<typeof buildPipelineConditions>;

/** Steps 1 and 2 of the pipeline in SQL: merged ids resolved to their winners (chain depth capped), duplicates dropped (first position wins). */
function winnersOfIdsSql(ids: string[]): SQL {
  // One text parameter turned into a uuid[] (the pooler runs `prepare: false`; ids were checked as UUIDs, so they hold no comma).
  const csv = ids.join(',');
  const cap = sql.raw(String(MERGE_CHAIN_DEPTH_CAP));
  return sql`
    WITH RECURSIVE input AS (
      SELECT t.id, t.ord FROM unnest(string_to_array(${csv}, ',')::uuid[]) WITH ORDINALITY AS t(id, ord)
    ), chain AS (
      SELECT i.ord, e.id AS id, e.merged_into_event_id AS next_id, 0 AS depth
      FROM input i JOIN events e ON e.id = i.id
      UNION ALL
      SELECT c.ord, e.id, e.merged_into_event_id, c.depth + 1
      FROM chain c JOIN events e ON e.id = c.next_id WHERE c.depth < ${cap}
    ), winners AS (
      SELECT chain.id AS id, min(chain.ord) AS ord FROM chain WHERE chain.next_id IS NULL GROUP BY chain.id
    )`;
}

/** Steps 1 to 5 for a list of ids (stored or sent): the surviving ids, in the order of their first position. One statement. */
export async function survivingIds(ids: string[], conditions: PipelineConditions): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = (await db.execute(sql`
    ${winnersOfIdsSql(ids)}
    SELECT events.id AS id FROM winners JOIN events ON events.id = winners.id
    WHERE ${conditions.where}
    ORDER BY winners.ord ASC
  `)) as unknown as Array<{ id: string }>;
  return rows.map((row) => row.id);
}

/** The winners of the ids a continuation leaves out (AD-65 rule 3): the ids themselves and what they were merged into. One statement. */
export async function excludedWithWinners(excludeIds: string[]): Promise<string[]> {
  if (excludeIds.length === 0) return [];
  const rows = (await db.execute(sql`
    ${winnersOfIdsSql(excludeIds)}
    SELECT id FROM winners
  `)) as unknown as Array<{ id: string }>;
  return [...new Set([...excludeIds, ...rows.map((row) => row.id)])];
}

function itemsBaseQuery(select: Record<string, PgColumn | SQL>) {
  return db
    .select({ ...select, ...eventListRowProjection })
    .from(events)
    .leftJoin(posts, eq(events.postId, posts.id))
    .leftJoin(socialMediaAccountProfiles, eq(posts.accountId, socialMediaAccountProfiles.id))
    .$dynamic();
}

/**
 * Which stored order serves this call (AD-64 rule 1 sources); `null` means the date order. `personalized: false` first, then the shared list for
 * everyone who is not personalized (signed out, not under the switch; or signed in with the switch or the user's setting off, FR154), then the
 * user's own list.
 */
async function resolveStoredBucket(args: DiscoveryReadArgs, personalizationOn: () => Promise<boolean>): Promise<StoredDiscoveryBucket | null> {
  if (args.input.personalized === false) return null;
  // AD-69 rule 1: the anonymous bucket is not under the server switch (FR154, AD-67 rule 3), so a signed-out caller is decided before it.
  if (!args.userId || !(await personalizationOn())) return readAnonymousBucket(args.input.list, { now: args.now });
  try {
    return await readOwnBucket(args.userId, args.input.list, { now: args.now, timezone: args.timezone, location: args.location ?? null, allowBuild: true });
  } catch (error) {
    // AD-66 rule 2 spirit: a failed bucket read serves the date order, never an error. Counts only in the log, no id.
    console.error(JSON.stringify({ event: 'discovery_read_bucket_failed', source: 'OWN', list: args.input.list, message: error instanceof Error ? error.name : 'error' }));
    return null;
  }
}

/**
 * Story 15.4 (AD-64 rule 1, AD-65): the ONE function every Discovery read runs (stored ids, date order, continuation, personalization off).
 * The stages, in this order, are named so a later one (Epic 13's series collapse, Story 13.4) is added without moving the others:
 * 1. merged ids resolved to the winner (chain depth capped), 2. duplicates dropped (first position wins), 3. the caller's Not interested out,
 * 4. default visibility (past events out at once) and 5. the time window of the list. Steps 1 and 2 are `winnersOfIdsSql`; steps 3 to 5 are
 * `buildPipelineConditions`, applied to a list of ids by `survivingIds` and to the date order by the `WHERE` of the page and the count.
 * The statements run one after another (one connection per Lambda). Read-only, except the one shared row that a first call may claim and build (Story 15.6).
 * The shared list is ordered for the visit on top of the pipeline: by the location, then by what the device has seen (`rotateBySeen`).
 */
export async function readDiscoveryPage(args: DiscoveryReadArgs): Promise<DiscoveryPage> {
  const startedAt = Date.now();
  const callKind = classifyDiscoveryCall(args.input, args.offset);
  const conditions = buildPipelineConditions({ userId: args.userId, now: args.now, timezone: args.timezone, list: args.input.list });
  const select = args.items.select(conditions.fieldMap);

  let source: DiscoverySourceName = 'DATE';
  let generatedAt: string | null = null;
  let storedSurvivors: string[] = [];
  let pageItems: EventParent[];
  let hasMore = false;
  let stale = false;
  let totalCount = 0;

  // Story 15.9 (contracts 2.3): "is personalization on for this caller" is decided at most once per call, lazily (no statement for a signed-out
  // caller or with the switch off). The stored-bucket choice, the `ids` label and `recordDiscoveryRead` all use this one answer.
  let personalizationAnswer: Promise<boolean> | null = null;
  const personalizationOn = (): Promise<boolean> => {
    if (!args.userId) return Promise.resolve(false);
    // A failed settings read never fails the list (AD-66 rule 2 spirit; a record problem never fails it): the answer is `false` (the shared list,
    // as for a signed-out caller, and nothing recorded). The catch is inside the cached promise, so every later `await` gets `false`, never a re-thrown rejection. Error name only.
    personalizationAnswer ??= isPersonalizationOnFor(args.userId).catch((error: unknown) => {
      console.error(JSON.stringify({ event: 'discovery_personalization_check_failed', list: args.input.list, message: error instanceof Error ? error.name : 'error' }));
      return false;
    });
    return personalizationAnswer;
  };

  /** `recheck`: the ids may come from the cache, so the cards are filtered by the pipeline's rules again. */
  async function loadByIds(pageIds: string[], { recheck = false }: { recheck?: boolean } = {}): Promise<EventParent[]> {
    if (pageIds.length === 0) return [];
    const byPageIds = inArray(events.id, pageIds);
    const rows = (await itemsBaseQuery(select).where(recheck ? and(conditions.where, byPageIds) : byPageIds)) as EventParent[];
    const byId = new Map(rows.map((row) => [row.id, row]));
    return pageIds.map((id) => byId.get(id)).filter((row): row is EventParent => row !== undefined);
  }

  async function loadDatePage(exclusion: string[]): Promise<void> {
    const where = exclusion.length > 0 ? and(conditions.where, notInArray(events.id, exclusion)) : conditions.where;
    const fetched = (await itemsBaseQuery(select)
      .where(where)
      // The list's own default order, ending in the unique `events.id` (AD-65 rule 3; `events-default-order-tiebreak.test.ts`).
      .orderBy(buildDefaultEventDateOrder(args.today))
      .limit(args.limit + 1)
      .offset(args.offset)) as EventParent[];
    hasMore = fetched.length > args.limit;
    pageItems = hasMore ? fetched.slice(0, args.limit) : fetched;
  }

  async function countAll(): Promise<number> {
    const [row] = await db.select({ count: count() }).from(events).where(conditions.where);
    return row?.count ?? 0;
  }

  if (callKind === 'ids') {
    // The caller pins ids it was given before: they are served exactly, in the order sent, after the same rules. A short page is normal.
    // Story 15.6 AC 9: the label says which list the ids came from. `DATE` with `personalized: false`; `OWN` for a signed-in caller with the
    // server switch and the user's setting on; `ANONYMOUS` (the shared list) for everyone else. The access check runs on every signed-in call (once).
    if (args.input.personalized === false) source = 'DATE';
    else source = (await personalizationOn()) ? 'OWN' : 'ANONYMOUS';
    const surviving = await survivingIds(args.input.ids ?? [], conditions);
    pageItems = await loadByIds(surviving);
  } else if (callKind === 'continuation') {
    const exclusion = await excludedWithWinners(args.input.excludeIds ?? []);
    pageItems = [];
    await loadDatePage(exclusion);
  } else {
    const bucket = await resolveStoredBucket(args, personalizationOn);
    // Story 15.5: the flag survives the `DATE` fallback below, so the client still asks for a rebuild (contracts 2.3).
    stale = bucket?.stale ?? false;
    const shared = bucket?.source === 'ANONYMOUS';
    // The shared list's filter result, count and location fields are the same for every signed-out caller of one list, zone and day, so they are
    // kept 60 s per Lambda. A signed-in caller has own rules (Not interested) and is never served from the cache.
    let cacheKey: string | undefined;
    if (bucket && shared && !args.userId) {
      cacheKey = `${args.input.list}|${args.timezone}|${resolveTodayISO(args.now, args.timezone)}|${bucket.generatedAt.toISOString()}`;
    }
    if (bucket) {
      const storedMax = shared ? DEFAULT_DISCOVERY_CONFIG.maxSharedListSize : DISCOVERY_STORED_LIST_MAX;
      const filter = () => survivingIds(bucket.ids.slice(0, storedMax), conditions);
      storedSurvivors = cacheKey ? await cachedSharedRead(`ids|${cacheKey}`, filter) : await filter();
    }
    if (bucket && storedSurvivors.length > 0) {
      // AD-65 rule 6: the anonymous list is reordered by the visitor's location before the first response (never an own bucket).
      if (bucket.source === 'ANONYMOUS' && args.location) {
        // A reorder failure never fails the list (AD-66 rule 2, review of 15.6): the stored order is served. Error name only, no coordinate.
        try {
          storedSurvivors = await orderAnonymousByLocation({ ids: storedSurvivors, location: args.location, now: args.now, timezone: args.timezone, list: args.input.list, cacheKey });
        } catch (error) {
          console.error(JSON.stringify({ event: 'discovery_anonymous_reorder_failed', message: error instanceof Error ? error.name : 'error' }));
        }
      }
      // FR154: what this device has not seen comes first, with the share of events starting soon; then the list is cut to one answer's size.
      if (shared) {
        storedSurvivors = rotateBySeen({ ids: storedSurvivors, soonIds: new Set(bucket.soonIds), seenKeys: args.input.seen ?? [] }).slice(0, DISCOVERY_STORED_LIST_MAX);
      }
      source = bucket.source;
      generatedAt = bucket.generatedAt.toISOString();
      pageItems = await loadByIds(storedSurvivors.slice(0, args.limit), { recheck: shared });
    } else {
      // No row, an empty list, or no stored id left after the pipeline (owner, 2026-12-25): the date order, as if there were no bucket.
      pageItems = [];
      await loadDatePage([]);
    }
    if (args.wantsTotalCount) {
      totalCount = cacheKey && source === 'ANONYMOUS' ? await cachedSharedRead(`count|${cacheKey}`, countAll) : await countAll();
    }
  }

  await args.items.hydrate(pageItems);
  // A continuation call reads no setting itself; the record needs the answer, so it is asked here (still once, still no statement when signed out or switch off).
  const personalizationIsOn = await personalizationOn();

  console.log(JSON.stringify({
    event: 'discovery_read',
    source,
    list: args.input.list,
    callKind,
    survivors: storedSurvivors.length,
    items: pageItems.length,
    durationMs: Date.now() - startedAt,
  }));

  return { items: pageItems, hasMore, totalCount, discovery: { ids: storedSurvivors, generatedAt, stale, source }, personalizationOn: personalizationIsOn };
}
