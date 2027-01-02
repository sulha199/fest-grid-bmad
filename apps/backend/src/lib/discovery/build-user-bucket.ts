import { and, eq, gte, sql } from 'drizzle-orm';
import { activeOnly } from '@festgrid/graphql-select';
import { favorites, calendarAdditions, eventViews, eventNotInterested, userLocations } from '@festgrid/database';
import {
  accumulateBucket,
  buildBucket,
  selectDemotedIds,
  selectSoonIds,
  DEFAULT_DISCOVERY_CONFIG,
  type BuildBucketInput,
  type DiscoveryCandidate,
  type DiscoveryLists,
  type DiscoverySignal,
} from '@festgrid/domain/discovery';
import { resolveTodayISO } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { EVENT_VIEW_RETENTION_DAYS } from './event-view-retention.js';
import { buildPipelineConditions, survivingIds, MERGE_CHAIN_DEPTH_CAP } from './read-pipeline.js';
import { readUserBucketPrevious } from './user-bucket-store.js';
import { readDiscoveredIds } from './user-discovery-state.js';
import type { DiscoveryListName } from './bucket-types.js';

/** What a build reads about the user (AD-64 rules 5 and 8, PRD FR149). Subscriptions are not an input. */
export type UserBuildInputs = Required<Pick<BuildBucketInput, 'signals' | 'notInterested' | 'discoveredIds' | 'openedIds' | 'areas'>>;

type Location = { latitude: number; longitude: number };
/** The lists of a rebuild and the new ids beyond free room each list has taken on that day (anytime, today, next 7 days), for the writer. */
export type BuiltUserLists = DiscoveryLists<string[]> & { dayAdded: number[] };
type Winner = { winnerId: string; categories: string[]; types: string[] };

const LISTS: ReadonlyArray<[keyof DiscoveryLists<unknown>, DiscoveryListName]> = [['anytime', 'ANYTIME'], ['today', 'TODAY'], ['next7', 'NEXT_7_DAYS']];

/**
 * Every given event id resolved to its merge winner (chain depth capped at `MERGE_CHAIN_DEPTH_CAP`; a longer chain is dropped), with the
 * winner's categories and types. A soft-deleted winner is left out (a deleted event is no signal); an ended one stays. One statement.
 * Story 15.3 and the read pipeline each have their own chain statement (a shared helper is a refactor of three files: `deferred-work.md`).
 */
async function resolveWinners(eventIds: string[]): Promise<Map<string, Winner>> {
  const unique = [...new Set(eventIds)];
  const result = new Map<string, Winner>();
  if (unique.length === 0) return result;
  const cap = sql.raw(String(MERGE_CHAIN_DEPTH_CAP));
  const rows = (await db.execute(sql`
    WITH RECURSIVE input AS (
      SELECT t.id FROM unnest(string_to_array(${unique.join(',')}, ',')::uuid[]) AS t(id)
    ), chain AS (
      SELECT i.id AS origin, e.id AS id, e.merged_into_event_id AS next_id, 0 AS depth
      FROM input i JOIN events e ON e.id = i.id
      UNION ALL
      SELECT c.origin, e.id, e.merged_into_event_id, c.depth + 1
      FROM chain c JOIN events e ON e.id = c.next_id WHERE c.depth < ${cap}
    )
    SELECT chain.origin AS origin, e.id AS winner_id, COALESCE(e.categories, '{}') AS categories, COALESCE(e.types, '{}') AS types
    FROM chain JOIN events e ON e.id = chain.id
    WHERE chain.next_id IS NULL AND e.deleted_at IS NULL
  `)) as unknown as Array<{ origin: string; winner_id: string; categories: string[] | null; types: string[] | null }>;
  for (const row of rows) result.set(row.origin, { winnerId: row.winner_id, categories: row.categories ?? [], types: row.types ?? [] });
  return result;
}

/**
 * Story 15.5 AC 8: the inputs of a build, statements in series. Signals from active favorites and calendar additions and from reads of
 * level 1 and 2 within 90 days; Not interested marks; the discovered ids (read only here, Story 15.9 writes); `openedIds` from every view
 * of any level (FR156: an open exempts from demotion); the active saved locations. Event ids resolved to merge winners. Nothing is logged.
 */
export async function loadUserBuildInputs({ userId, now }: { userId: string; now: Date }): Promise<UserBuildInputs> {
  const since = new Date(now.getTime() - EVENT_VIEW_RETENTION_DAYS * 86_400_000);
  const favoriteRows = await db.select({ eventId: favorites.eventId, at: favorites.createdAt }).from(favorites)
    .where(and(eq(favorites.userId, userId), activeOnly(favorites)));
  const calendarRows = await db.select({ eventId: calendarAdditions.eventId, at: calendarAdditions.createdAt }).from(calendarAdditions)
    .where(and(eq(calendarAdditions.userId, userId), activeOnly(calendarAdditions)));
  const viewRows = await db.select({ eventId: eventViews.eventId, level: eventViews.readLevel, at: eventViews.lastViewedAt }).from(eventViews)
    .where(and(eq(eventViews.userId, userId), gte(eventViews.lastViewedAt, since)));
  const markRows = await db.select({ eventId: eventNotInterested.eventId, at: eventNotInterested.createdAt }).from(eventNotInterested)
    .where(eq(eventNotInterested.userId, userId));
  const discoveredRaw = await readDiscoveredIds(userId);
  const locationRows = await db.select({ latitude: userLocations.latitude, longitude: userLocations.longitude, radius: userLocations.radius }).from(userLocations)
    .where(and(eq(userLocations.userId, userId), activeOnly(userLocations)));

  const winners = await resolveWinners([
    ...favoriteRows.map((r) => r.eventId),
    ...calendarRows.map((r) => r.eventId),
    ...viewRows.map((r) => r.eventId),
    ...markRows.map((r) => r.eventId),
    ...discoveredRaw,
  ]);

  // One signal per (winner, kind), the latest `at` kept: a merged pair counts once (AC 8).
  const signalByKey = new Map<string, DiscoverySignal>();
  const addSignal = (eventId: string, kind: DiscoverySignal['kind'], at: Date) => {
    const winner = winners.get(eventId);
    if (!winner) return;
    const key = `${winner.winnerId}:${kind}`;
    const held = signalByKey.get(key);
    if (held && held.at >= at.toISOString()) return;
    signalByKey.set(key, { eventId: winner.winnerId, categories: winner.categories, types: winner.types, kind, at: at.toISOString() });
  };
  for (const row of favoriteRows) addSignal(row.eventId, 'FAVORITE', row.at);
  for (const row of calendarRows) addSignal(row.eventId, 'CALENDAR', row.at);
  const opened = new Set<string>();
  for (const row of viewRows) {
    const winner = winners.get(row.eventId);
    if (winner) opened.add(winner.winnerId);
    if (row.level === 1) addSignal(row.eventId, 'READ_5S', row.at);
    else if (row.level === 2) addSignal(row.eventId, 'READ_10S', row.at);
  }
  const notInterested = markRows.flatMap((row) => {
    const winner = winners.get(row.eventId);
    return winner ? [{ eventId: winner.winnerId, categories: winner.categories, markedAt: row.at.toISOString() }] : [];
  });

  return {
    signals: [...signalByKey.values()],
    notInterested,
    // Resolved to merge winners like the other event ids (AC 8); an id with no live winner is dropped.
    discoveredIds: [...new Set(discoveredRaw.flatMap((id) => { const winner = winners.get(id); return winner ? [winner.winnerId] : []; }))],
    openedIds: [...opened],
    areas: locationRows.map((row) => ({ latitude: row.latitude, longitude: row.longitude, radiusKm: row.radius / 1000 })),
  };
}

/**
 * Story 15.5 AC 7 (AD-64 rules 1, 2 and 6): the three lists of a rebuild. Per list: Not interested candidates dropped, `buildBucket` (mode
 * `USER`), the previous list read here and filtered through the one pipeline (`survivingIds`), the demoted (discovered) ids chosen, then
 * `accumulateBucket`. It works with candidates loaded for `userId: null`. `inputs` may be passed when the caller already loaded them (to time
 * the parts). Statements run in series.
 *
 * A build fills the free room of a list completely (discovered events count as room); a list with no room takes at most
 * `maxNewIdsPerDayWhenFull` new ids per viewer day, and events starting soon are not pushed out.
 */
export async function buildUserLists(args: {
  userId: string;
  now: Date;
  timezone: string;
  candidates: DiscoveryLists<DiscoveryCandidate[]>;
  browserLocation: Location | null;
  inputs?: UserBuildInputs;
}): Promise<BuiltUserLists> {
  const { userId, now, timezone, browserLocation } = args;
  const inputs = args.inputs ?? (await loadUserBuildInputs({ userId, now }));
  const refused = new Set(inputs.notInterested.map((mark) => mark.eventId));
  const candidates: DiscoveryLists<DiscoveryCandidate[]> = {
    anytime: args.candidates.anytime.filter((c) => !refused.has(c.id)),
    today: args.candidates.today.filter((c) => !refused.has(c.id)),
    next7: args.candidates.next7.filter((c) => !refused.has(c.id)),
  };
  const built = buildBucket({
    mode: 'USER',
    candidates,
    signals: inputs.signals,
    notInterested: inputs.notInterested,
    discoveredIds: inputs.discoveredIds,
    openedIds: inputs.openedIds,
    areas: inputs.areas,
    browserLocation,
    userSeed: userId,
    now,
    timeZone: timezone,
    limit: DEFAULT_DISCOVERY_CONFIG.maxListSize,
  });
  const previous = await readUserBucketPrevious(userId);
  const today = resolveTodayISO(now, timezone);
  const protectedIds = new Set(selectSoonIds([...candidates.anytime, ...candidates.today, ...candidates.next7], today));
  const signalEventIds = [
    ...inputs.signals.filter((s) => s.kind === 'FAVORITE' || s.kind === 'CALENDAR').map((s) => s.eventId),
    ...(inputs.openedIds ?? []),
  ];
  const result: BuiltUserLists = { anytime: [], today: [], next7: [], dayAdded: [] };
  for (const [index, [key, list]] of LISTS.entries()) {
    const conditions = buildPipelineConditions({ userId, now, timezone, list });
    const previousKept = await survivingIds(previous.lists[key], conditions);
    const demotedIds = selectDemotedIds({ discoveredIds: inputs.discoveredIds, candidates: candidates[key], signalEventIds, today, config: DEFAULT_DISCOVERY_CONFIG });
    const used = previous.forDay === today ? (previous.dayAdded[index] ?? 0) : 0;
    const grown = accumulateBucket({ mode: 'USER', previous: previousKept, today: built[key], demotedIds, protectedIds, dayAdded: used });
    result[key] = grown.ids;
    result.dayAdded.push(used + grown.added);
  }
  return result;
}
