#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 4 (AD-63 Rule 6, the ACTIVITY window): the days between a logistics event and its possible main event, over
 * every event that is not deleted and not merged, ended ones included. A main event has the same account (of the primary post), passes
 * the containment link and has no activity type. Read only.
 *
 * Prints counts only. The pairs (each logistics event with its nearest candidate), which hold names and post URLs, go to
 * `activity-pairs.json` in the private directory for the owner to label.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-activity-window.ts <private directory>
 *
 * It also repeats the pairing with logistics events found by NAME (most stored events have no activity type). That is a supplement
 * beyond the runbook's definition, written to `activity-pairs-by-name.json`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { seriesKeysLinked } from './event-group-series-key.js';
import { runPocScript } from './event-groups-poc-db.js';
import { readSeriesEvents, type SeriesEvent } from './measure-event-group-series-gaps.js';

export const LOGISTICS_TYPES = ['RACE_PACK_COLLECTION', 'TECHNICAL_MEETING', 'AWARDING', 'REGISTRATION', 'ANNOUNCEMENT'] as const;
const DAY_MS = 86_400_000;

export interface ActivityPair {
  /** 0 inside the main event's dates, negative days before its first day, positive days after its last day. */
  distance: number;
  candidates: number;
  activity: SeriesEvent;
  main: SeriesEvent;
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

export function distanceToSpan(day: string, start: string, end: string): number {
  if (day < start) return dayNumber(day) - dayNumber(start);
  if (day > end) return dayNumber(day) - dayNumber(end);
  return 0;
}

type Predicate = (event: SeriesEvent) => boolean;
const isTyped: Predicate = (event) => (LOGISTICS_TYPES as readonly string[]).includes(event.activity ?? '');
const hasNoType: Predicate = (event) => (event.activity ?? 'NONE') === 'NONE';
export const LOGISTICS_NAME = /race\s*-?\s*pack|\brpc\b|technical\s+meeting|\bawarding\b|pengumuman|announcement|pendaftaran|registrasi|registration/i;
export const isLogisticsByName: Predicate = (event) => LOGISTICS_NAME.test(`${event.name}\n${event.core ?? ''}`);

export function activityPairs(list: readonly SeriesEvent[], isLogistics: Predicate = isTyped): ActivityPair[] {
  const isMain: Predicate = (event) => !event.stub && hasNoType(event) && !isLogistics(event);
  const mains = new Map<string, SeriesEvent[]>();
  for (const event of list) if (isMain(event) && event.accountId && event.start) mains.set(event.accountId, [...(mains.get(event.accountId) ?? []), event]);
  const out: ActivityPair[] = [];
  for (const activity of list) {
    if (activity.stub || !isLogistics(activity) || !activity.accountId || !activity.start) continue;
    const found = (mains.get(activity.accountId) ?? [])
      .filter((main) => seriesKeysLinked(activity.key, main.key))
      .map((main) => ({ main, distance: distanceToSpan(activity.start!, main.start!, main.end ?? main.start!) }))
      .sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance) || a.main.id.localeCompare(b.main.id));
    if (found.length > 0) out.push({ activity, ...found[0], candidates: found.length });
  }
  return out.sort((a, b) => a.distance - b.distance || a.activity.id.localeCompare(b.activity.id));
}

export const DISTANCE_BUCKETS: ReadonlyArray<{ label: string; from: number; to: number }> = [
  { label: 'more than 60 before', from: -Infinity, to: -61 },
  { label: '31-60 before', from: -60, to: -31 },
  { label: '8-30 before', from: -30, to: -8 },
  { label: '1-7 before', from: -7, to: -1 },
  { label: 'inside', from: 0, to: 0 },
  { label: '1-7 after', from: 1, to: 7 },
  { label: '8-30 after', from: 8, to: 30 },
  { label: 'more than 30 after', from: 31, to: Infinity },
];

function formatPairs(pairs: readonly ActivityPair[]): string[] {
  const count = (holds: (pair: ActivityPair) => boolean) => pairs.filter(holds).length;
  return [
    `pairs (nearest candidate): ${pairs.length}; same post ${count((p) => p.activity.postId === p.main.postId)}; more than one candidate ${count((p) => p.candidates > 1)}`,
    DISTANCE_BUCKETS.map((b) => `${b.label}: ${count((p) => p.distance >= b.from && p.distance <= b.to)}`).join(', '),
  ];
}

export function formatActivity(list: readonly SeriesEvent[]): string[] {
  const logistics = list.filter(isTyped);
  const pairs = activityPairs(list);
  const count = <T>(items: readonly T[], holds: (item: T) => boolean) => items.filter(holds).length;
  return [
    ...LOGISTICS_TYPES.map((type) => {
      const of = logistics.filter((e) => e.activity === type);
      return `${type}: ${of.length} events (stubs ${count(of, (e) => e.stub)}, no date ${count(of, (e) => !e.stub && !e.start)}), with a main candidate ${count(pairs, (p) => p.activity.activity === type)}`;
    }),
    ...formatPairs(pairs),
    `events with any activity type: ${count(list, (e) => !!e.activity)} of ${list.length}, of which not NONE ${count(list, (e) => !hasNoType(e))}`,
    `found by name: ${count(list, isLogisticsByName)} events (stubs ${count(list, (e) => isLogisticsByName(e) && e.stub)}, with a type ${count(list, (e) => isLogisticsByName(e) && !hasNoType(e))})`,
    ...formatPairs(activityPairs(list, isLogisticsByName)),
  ];
}

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory || path.basename(path.resolve(directory)) !== 'private') {
    console.error('usage: measure-event-group-activity-window.ts <directory named private/>');
    process.exit(2);
  }
  void runPocScript('measure-event-group-activity-window', async (executor) => {
    const list = await readSeriesEvents(executor);
    console.log(`measured at ${new Date().toISOString()}`);
    for (const line of formatActivity(list)) console.log(line);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'activity-pairs.json'), JSON.stringify(activityPairs(list), null, 1));
    fs.writeFileSync(path.join(directory, 'activity-pairs-by-name.json'), JSON.stringify(activityPairs(list, isLogisticsByName), null, 1));
  });
}
