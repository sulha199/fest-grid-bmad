#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 8 (AD-63 Rule 12, Q8): the baseline of the duplicate sweep gate, `recall-classes.sql` of PR 87 restated for
 * today's schema. A pair is two events of one source account with one normalised name. Class 4, the reachable pairs, excludes pairs of
 * one post, pairs made before the first suggestion existed (legacy), pairs more than 2 days apart and pairs whose venues all differ
 * (AD-38 Rule 6). A reachable pair is handled when merged, dismissed, or holding a pending suggestion at most 7 days old. Unlike the old
 * query, merged events are counted, and only equal date precisions are paired. Read only; prints counts only.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-duplicate-pairs.ts
 */
import { inArray, isNotNull, isNull, or } from 'drizzle-orm';
import { eventMatchCandidates, eventPosts, events, schedules } from '@festgrid/database';
import { venueTextsSamePlace } from '@festgrid/domain/events';
import { selectActiveEventIds } from '../src/lib/data-scripts/active-selector.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { chunked, runPocScript } from './event-groups-poc-db.js';
import { countryCodeOf } from './measure-event-group-country.js';

const DAY_MS = 86_400_000;
export const DATE_WINDOW_DAYS = 2;
export const FRESH_DAYS = 7;

export interface PairEvent {
  id: string;
  account: string | null;
  name: string;
  createdAt: Date;
  mergedInto: string | null;
  postId: string | null;
  /** Posts linked through `event_posts`. */
  posts: string[];
  dates: Array<{ start: string; precision: string }>;
  places: Array<{ text: string; country: string | null }>;
}

export interface Suggestion {
  a: string;
  b: string;
  status: string;
  createdAt: Date;
}

export const PAIR_CLASSES = ['1 same post', '2 legacy', '3 dates apart', '3b different places', '4 reachable'] as const;
export type PairClass = (typeof PAIR_CLASSES)[number];
export const PAIR_STATES = ['merged', 'dismissed', 'fresh suggestion', 'old suggestion', 'expired suggestion', 'no suggestion'] as const;
export type PairState = (typeof PAIR_STATES)[number];
const HANDLED: readonly PairState[] = ['merged', 'dismissed', 'fresh suggestion'];

export interface Pair {
  a: string;
  b: string;
  kind: PairClass;
  state: PairState;
  /** Merged pairs only: the event both stand for. */
  root?: string;
}

export const oldName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const datesClose = (a: PairEvent, b: PairEvent) =>
  a.dates.some((x) => b.dates.some((y) => x.precision === y.precision && Math.abs(Date.parse(x.start) - Date.parse(y.start)) <= DATE_WINDOW_DAYS * DAY_MS));

/** AD-38 Rule 6 (b): both sides name venues and no venue of one is a venue of the other. */
const placesDiffer = (a: PairEvent, b: PairEvent) =>
  a.places.length > 0 &&
  b.places.length > 0 &&
  a.places.every((x) => b.places.every((y) => (!!x.country && !!y.country && x.country !== y.country) || (x.text.toLowerCase() !== y.text.toLowerCase() && !venueTextsSamePlace(x.text, y.text))));

export function classifyPairs(list: readonly PairEvent[], suggestions: readonly Suggestion[], now: Date): Pair[] {
  const byId = new Map(list.map((e) => [e.id, e]));
  const root = (event: PairEvent) => {
    const seen = new Set<string>();
    let current = event;
    while (current.mergedInto && !seen.has(current.id)) {
      seen.add(current.id);
      const next = byId.get(current.mergedInto);
      if (!next) return current.mergedInto;
      current = next;
    }
    return current.id;
  };
  const first = suggestions.length ? Math.min(...suggestions.map((s) => s.createdAt.getTime())) : Infinity;
  const found = new Map<string, Suggestion[]>();
  for (const s of suggestions) (found.get(pairKey(s.a, s.b)) ?? found.set(pairKey(s.a, s.b), []).get(pairKey(s.a, s.b))!).push(s);

  const groups = new Map<string, PairEvent[]>();
  for (const event of list) {
    const name = oldName(event.name);
    if (!event.account || !name) continue;
    const key = `${event.account}\n${name}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(event);
  }

  const out: Pair[] = [];
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const merged = root(a) === root(b);
        // A merged event stands for its winner: its pair with an event of another winner is that winner's pair.
        if (!merged && (a.mergedInto || b.mergedInto)) continue;
        const samePost = (!!a.postId && a.postId === b.postId) || (!merged && a.posts.some((p) => b.posts.includes(p)));
        const kind: PairClass = samePost
          ? '1 same post'
          : Math.max(a.createdAt.getTime(), b.createdAt.getTime()) < first
            ? '2 legacy'
            : !datesClose(a, b)
              ? '3 dates apart'
              : placesDiffer(a, b)
                ? '3b different places'
                : '4 reachable';
        const rows = found.get(pairKey(a.id, b.id)) ?? [];
        const state: PairState = merged
          ? 'merged'
          : rows.some((s) => s.status === 'rejected')
            ? 'dismissed'
            : rows.some((s) => s.status === 'pending' && now.getTime() - s.createdAt.getTime() <= FRESH_DAYS * DAY_MS)
              ? 'fresh suggestion'
              : rows.some((s) => s.status === 'pending')
                ? 'old suggestion'
                : rows.some((s) => s.status === 'expired')
                  ? 'expired suggestion'
                  : 'no suggestion';
        out.push({ a: a.id, b: b.id, kind, state, ...(merged ? { root: root(a) } : {}) });
      }
    }
  }
  return out;
}

export interface Measured {
  pairs: Pair[];
  suggestions: Suggestion[];
  active: Set<string>;
}

export async function readDuplicatePairs(executor: DbExecutor, now: Date): Promise<Measured> {
  const rows = await executor
    .select({
      id: events.id,
      account: events.sourceSocialMediaAccountId,
      name: events.eventName,
      createdAt: events.createdAt,
      mergedInto: events.mergedIntoEventId,
      postId: events.postId,
    })
    .from(events)
    .where(or(isNull(events.deletedAt), isNotNull(events.mergedIntoEventId)));
  const list: PairEvent[] = rows.map((r) => ({ ...r, posts: [], dates: [], places: [] }));
  const byId = new Map(list.map((e) => [e.id, e]));
  for (const part of chunked(list.map((e) => e.id))) {
    for (const row of await executor.select({ eventId: eventPosts.eventId, postId: eventPosts.postId }).from(eventPosts).where(inArray(eventPosts.eventId, part))) {
      byId.get(row.eventId)!.posts.push(row.postId);
    }
    const found = await executor
      .select({ eventId: schedules.eventId, start: schedules.eventStartDate, precision: schedules.datePrecision, location: schedules.location, details: schedules.locationDetails })
      .from(schedules)
      .where(inArray(schedules.eventId, part));
    for (const row of found) {
      const event = byId.get(row.eventId!)!;
      event.dates.push({ start: row.start, precision: row.precision });
      if (row.location?.trim()) event.places.push({ text: row.location.trim(), country: countryCodeOf(row.details) });
    }
  }
  const suggestions = await executor
    .select({ a: eventMatchCandidates.eventId, b: eventMatchCandidates.candidateEventId, status: eventMatchCandidates.status, createdAt: eventMatchCandidates.createdAt })
    .from(eventMatchCandidates);
  return { pairs: classifyPairs(list, suggestions, now), suggestions, active: new Set(await selectActiveEventIds(executor, { now })) };
}

export function formatDuplicatePairs({ pairs, suggestions, active }: Measured, now: Date): string[] {
  const share = (n: number, of: number) => (of === 0 ? '-' : `${((100 * n) / of).toFixed(1)}%`);
  const states = (list: readonly Pair[]) => PAIR_STATES.map((s) => `${s} ${list.filter((p) => p.state === s).length}`).join(', ');
  const lines: string[] = [`same-account, same-name pairs: ${pairs.length}`];
  for (const kind of PAIR_CLASSES) {
    const of = pairs.filter((p) => p.kind === kind);
    const handled = of.filter((p) => HANDLED.includes(p.state)).length;
    lines.push(`class ${kind}: ${of.length}, handled ${handled} (${share(handled, of.length)}); ${states(of)}`);
  }
  const open = pairs.filter((p) => p.kind === '4 reachable' && !HANDLED.includes(p.state));
  lines.push(`reachable and not handled: ${open.length}, with both events active ${open.filter((p) => active.has(p.a) && active.has(p.b)).length}`);
  // A merge cluster of n events makes n(n-1)/2 pairs; counted once per merged-away event it makes n-1.
  const reachable = pairs.filter((p) => p.kind === '4 reachable');
  const merged = reachable.filter((p) => p.state === 'merged');
  const once = new Set(merged.flatMap((p) => [p.a, p.b])).size - new Set(merged.map((p) => p.root)).size;
  const other = reachable.filter((p) => p.state !== 'merged');
  const done = once + other.filter((p) => HANDLED.includes(p.state)).length;
  lines.push(`reachable, a merged cluster counted once per merged event: handled ${done} of ${once + other.length} (${share(done, once + other.length)})`);
  const pending = suggestions.filter((s) => s.status === 'pending');
  const ages = pending.map((s) => Math.floor((now.getTime() - s.createdAt.getTime()) / DAY_MS));
  const between = (min: number, max: number) => ages.filter((a) => a >= min && a <= max).length;
  lines.push(
    `pending suggestions: ${pending.length}, with both events active ${pending.filter((s) => active.has(s.a) && active.has(s.b)).length}; age in days 0-7: ${between(0, 7)}, 8-30: ${between(8, 30)}, over 30: ${between(31, Infinity)}, oldest ${Math.max(0, ...ages)}`
  );
  lines.push(`resolved suggestions: accepted ${suggestions.filter((s) => s.status === 'accepted').length}, rejected ${suggestions.filter((s) => s.status === 'rejected').length}, expired ${suggestions.filter((s) => s.status === 'expired').length}`);
  return lines;
}

if (require.main === module) {
  void runPocScript('measure-event-group-duplicate-pairs', async (executor) => {
    const now = new Date();
    console.log(`measured at ${now.toISOString()}`);
    for (const line of formatDuplicatePairs(await readDuplicatePairs(executor, now), now)) console.log(line);
  });
}
