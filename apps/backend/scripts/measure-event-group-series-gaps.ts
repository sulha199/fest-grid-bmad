#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 3 (AD-63 Rule 3, series roll): the days between consecutive occurrences of one series key, for one account
 * and across accounts, over every event that is not deleted and not merged, ended ones included. Read only.
 *
 * Prints counts and date ranges only. The pairs near the start values (120 days one account, 30 across), which hold names and post
 * URLs, go to `series-gap-pairs.json` in the private directory for the owner to label.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-series-gaps.ts <private directory>
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, inArray, isNull } from 'drizzle-orm';
import { events, posts, schedules } from '@festgrid/database';
import { activeOnly } from '@festgrid/graphql-select';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { seriesKey } from './event-group-series-key.js';
import { chunked, runPocScript } from './event-groups-poc-db.js';

export const ACCOUNT_WINDOW_DAYS = 120;
export const CROSS_WINDOW_DAYS = 30;
const PAIRS_PER_SCOPE = 5;
const DAY_MS = 86_400_000;

export interface SeriesEvent {
  id: string;
  name: string;
  core?: string | null;
  key: string;
  stub: boolean;
  postId: string | null;
  /** The account of the primary post; null when the event has no primary post. */
  accountId: string | null;
  url: string | null;
  createdAt: Date;
  /** First `day`-precision date of the event (rows of stage `event` first); null when it has month rows only or none. */
  start: string | null;
  place: string | null;
  /** `activity_type`, upper case; null when empty. */
  activity?: string | null;
  /** Last day of the same rows `start` is read from. */
  end?: string | null;
}

export interface GapPair {
  gap: number;
  earlier: SeriesEvent;
  later: SeriesEvent;
}

export async function readSeriesEvents(executor: DbExecutor): Promise<SeriesEvent[]> {
  const base = await executor
    .select({ id: events.id, name: events.eventName, core: events.coreEventName, detailLevel: events.detailLevel, activityType: events.activityType, postId: events.postId, createdAt: events.createdAt })
    .from(events)
    .where(and(activeOnly(events), isNull(events.mergedIntoEventId)));

  const rowsBy = new Map<string, Array<{ start: string; end: string | null; stage: string; precision: string; main: boolean; location: string | null }>>();
  for (const part of chunked(base.map((row) => row.id))) {
    const rows = await executor
      .select({ eventId: schedules.eventId, start: schedules.eventStartDate, end: schedules.eventEndDate, stage: schedules.stage, precision: schedules.datePrecision, main: schedules.isMainSchedule, location: schedules.location })
      .from(schedules)
      .where(inArray(schedules.eventId, part));
    for (const row of rows) rowsBy.set(row.eventId, [...(rowsBy.get(row.eventId) ?? []), { ...row, start: String(row.start), end: row.end === null ? null : String(row.end) }]);
  }

  const postBy = new Map<string, { accountId: string; url: string }>();
  for (const part of chunked([...new Set(base.flatMap((row) => (row.postId ? [row.postId] : [])))])) {
    for (const row of await executor.select({ id: posts.id, accountId: posts.accountId, url: posts.postUrl }).from(posts).where(inArray(posts.id, part))) postBy.set(row.id, row);
  }

  return base.map((row) => {
    const rows = rowsBy.get(row.id) ?? [];
    const place = rows.find((s) => s.main)?.location ?? null;
    const days = rows.filter((s) => s.precision === 'day');
    const eventDays = days.filter((s) => s.stage === 'event');
    const used = eventDays.length > 0 ? eventDays : days;
    const starts = used.map((s) => s.start).sort();
    const ends = used.map((s) => s.end ?? s.start).sort();
    const post = row.postId ? postBy.get(row.postId) : undefined;
    return {
      id: row.id,
      name: row.name,
      core: row.core,
      key: seriesKey(row.core?.trim() ? row.core : row.name),
      stub: row.detailLevel === 'stub',
      postId: row.postId,
      accountId: post?.accountId ?? null,
      url: post?.url ?? null,
      createdAt: row.createdAt,
      start: starts[0] ?? null,
      place,
      activity: row.activityType?.trim().toUpperCase() || null,
      end: ends[ends.length - 1] ?? null,
    };
  });
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

/**
 * Consecutive occurrences by date: inside one (account, key) for `account`, and inside one key where the two neighbours have different
 * accounts for `cross`. Events without a date, a key or an account are left out.
 */
export function gapPairs(list: readonly SeriesEvent[], scope: 'account' | 'cross'): GapPair[] {
  const groups = new Map<string, SeriesEvent[]>();
  for (const event of list) {
    if (!event.start || !event.key || !event.accountId) continue;
    const group = scope === 'account' ? `${event.accountId}\n${event.key}` : event.key;
    groups.set(group, [...(groups.get(group) ?? []), event]);
  }
  const out: GapPair[] = [];
  for (const members of groups.values()) {
    const sorted = [...members].sort((a, b) => a.start!.localeCompare(b.start!) || a.id.localeCompare(b.id));
    for (let i = 1; i < sorted.length; i++) {
      const [earlier, later] = [sorted[i - 1], sorted[i]];
      if (scope === 'cross' && earlier.accountId === later.accountId) continue;
      out.push({ gap: dayNumber(later.start!) - dayNumber(earlier.start!), earlier, later });
    }
  }
  return out;
}

export const GAP_BUCKETS: ReadonlyArray<{ label: string; holds: (gap: number) => boolean }> = [
  { label: '0-7', holds: (gap) => gap <= 7 },
  { label: '8-30', holds: (gap) => gap >= 8 && gap <= 30 },
  { label: '31-60', holds: (gap) => gap >= 31 && gap <= 60 },
  { label: '61-120', holds: (gap) => gap >= 61 && gap <= 120 },
  { label: '>120', holds: (gap) => gap > 120 },
];

export function formatGaps(title: string, pairs: readonly GapPair[]): string {
  const buckets = GAP_BUCKETS.map((bucket) => `${bucket.label}: ${pairs.filter((pair) => bucket.holds(pair.gap)).length}`).join(', ');
  const sameDay = pairs.filter((pair) => pair.gap === 0);
  const samePost = sameDay.filter((pair) => pair.earlier.postId === pair.later.postId).length;
  return `${title}: pairs ${pairs.length} | ${buckets} | same day ${sameDay.length} (same post ${samePost})`;
}

/** The pairs closest to the window, from different posts and dates, at most `PAIRS_PER_SCOPE`; ties by a hash, not by name. */
export function boundaryPairs(pairs: readonly GapPair[], windowDays: number): GapPair[] {
  const hash = (pair: GapPair) => createHash('sha256').update(pair.earlier.id + pair.later.id).digest('hex');
  return pairs
    .filter((pair) => pair.gap > 7 && pair.earlier.postId !== pair.later.postId)
    .sort((a, b) => Math.abs(a.gap - windowDays) - Math.abs(b.gap - windowDays) || hash(a).localeCompare(hash(b)))
    .slice(0, PAIRS_PER_SCOPE);
}

function range(values: readonly string[]): string {
  if (values.length === 0) return 'none';
  const sorted = [...values].sort();
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  return `${sorted[0]} to ${sorted[sorted.length - 1]} (middle 90%: ${at(0.05)} to ${at(0.95)})`;
}

export function formatSeriesGaps(list: readonly SeriesEvent[]): string[] {
  const lines = [
    `events (not deleted, not merged): ${list.length}, of which stubs ${list.filter((e) => e.stub).length}`,
    `without a day-precision date: ${list.filter((e) => !e.start).length}; empty key: ${list.filter((e) => !e.key).length}; without a primary post: ${list.filter((e) => !e.accountId).length}`,
    `start dates: ${range(list.flatMap((e) => (e.start ? [e.start] : [])))}`,
    `events created: ${range(list.map((e) => e.createdAt.toISOString().slice(0, 10)))}`,
  ];
  for (const [title, subset] of [['all events', list], ['without stubs', list.filter((e) => !e.stub)]] as const) {
    lines.push(formatGaps(`${title}, one account`, gapPairs(subset, 'account')));
    lines.push(formatGaps(`${title}, across accounts`, gapPairs(subset, 'cross')));
    lines.push(formatGaps(`${title}, across accounts, keys of 2+ words`, gapPairs(subset, 'cross').filter((p) => p.earlier.key.includes(' '))));
  }
  return lines;
}

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory || path.basename(path.resolve(directory)) !== 'private') {
    console.error('usage: measure-event-group-series-gaps.ts <directory named private/>');
    process.exit(2);
  }
  void runPocScript('measure-event-group-series-gaps', async (executor) => {
    const list = await readSeriesEvents(executor);
    console.log(`measured at ${new Date().toISOString()}`);
    for (const line of formatSeriesGaps(list)) console.log(line);
    const real = list.filter((e) => !e.stub);
    const picked = [
      ...boundaryPairs(gapPairs(real, 'account'), ACCOUNT_WINDOW_DAYS).map((pair) => ({ scope: 'account', ...pair })),
      ...boundaryPairs(gapPairs(real, 'cross').filter((p) => p.earlier.key.includes(' ')), CROSS_WINDOW_DAYS).map((pair) => ({ scope: 'cross', ...pair })),
    ];
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'series-gap-pairs.json'), JSON.stringify(picked, null, 1));
    console.log(`boundary pairs written: ${picked.length}`);
  });
}
