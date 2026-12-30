#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 6 (AD-63 Rules 2 to 4): the group detectors run over stored data as the future group writer would, one event
 * after the other in the order of creation, with the numbers measured in steps 3 to 5. Nothing is written to production. Two commands:
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-detectors.ts read <private directory>
 *   LOCAL_DATABASE_URL=<localhost url> npx tsx scripts/measure-event-group-detectors.ts detect <private directory>
 *
 * `detect` scores keys on a local database. Names and URLs stay in the private directory; only counts are printed.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { venueTextsSamePlace } from '@festgrid/domain/events';
import { selectActiveEventIds } from '../src/lib/data-scripts/active-selector.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { seriesKey, seriesKeysLinked } from './event-group-series-key.js';
import { chunked, runPocScript } from './event-groups-poc-db.js';
import { countryCodeOf, countryReason, type MainScheduleRow } from './measure-event-group-country.js';
import { SCORE_MIN, scoreKeys, type KeyScore } from './measure-event-group-cross-similarity.js';
import { ACCOUNT_WINDOW_DAYS, CROSS_WINDOW_DAYS, readSeriesEvents, type SeriesEvent } from './measure-event-group-series-gaps.js';

/** Step 4: a logistics event joins its main event from this many days before the first day up to the last day. */
export const ACTIVITY_DAYS_BEFORE = 28;
/** Step 5: a score that links alone; below it (from SCORE_MIN) the organizer must be the same. */
export const CROSS_SCORE = 0.8;
export const SAMPLE_SIZE = 30;
export const MEMBERS_SHOWN = 5;
const SEED = 'epic13-step6';
const DAY_MS = 86_400_000;

export interface DetectorEvent extends SeriesEvent {
  organizer: string | null;
  /** The settled country of the main schedule (AD-63 Rule 4); null when unsettled. */
  country: string | null;
  active: boolean;
}

export type Detector = 'activity' | 'programme-title' | 'programme-place' | 'series-account' | 'series-cross';
export const DETECTORS: readonly Detector[] = ['activity', 'programme-title', 'programme-place', 'series-account', 'series-cross'];

export interface Link {
  detector: Detector | 'duplicate';
  /** ACTIVITY only: the id of the main event. */
  anchor?: string;
}

export interface Group {
  detector: Detector;
  anchor?: DetectorEvent;
  members: DetectorEvent[];
  createdAt: Date;
}

export interface Detection {
  eligible: number;
  groups: Group[];
  duplicates: number;
}

export type Scores = ReadonlyMap<string, number>;
export const scoreId = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const gapDays = (a: DetectorEvent, b: DetectorEvent) => Math.max(0, at(b.start!) - at(a.end ?? a.start!), at(a.start!) - at(b.end ?? b.start!)) / DAY_MS;
const isActivity = (event: DetectorEvent) => !!event.activity && event.activity !== 'NONE';
const named = (place: string | null) => !!place?.trim();
const differentPlaces = (a: DetectorEvent, b: DetectorEvent) => named(a.place) && named(b.place) && !venueTextsSamePlace(a.place, b.place);
const words = (text: string | null) => (text ?? '').toLowerCase().replace(/(?<=[a-z0-9])-(?=[a-z0-9])/g, '').match(/[a-z0-9]+/g) ?? [];

/** Step 5: every word of one organizer name is in the other, or both are the same letters; one shared word is not enough. */
export function sameOrganizer(a: string | null, b: string | null): boolean {
  const x = words(a);
  const y = words(b);
  if (!x.length || !y.length) return false;
  if (x.join('') === y.join('')) return true;
  const [smaller, larger] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)];
  return smaller.every((word) => larger.has(word));
}

export function crossNameMatch(a: DetectorEvent, b: DetectorEvent, scores: Scores): boolean {
  if (a.key === b.key) return true;
  const score = scores.get(scoreId(a.key, b.key)) ?? 0;
  return score >= CROSS_SCORE || (score >= SCORE_MIN && sameOrganizer(a.organizer, b.organizer));
}

/** The umbrella of an "Umbrella - Activity" title, as a key of two words or more; null for any other title. */
export function umbrellaOf(name: string): string | null {
  const parts = name.split(/\s+[-–—]\s+/);
  if (parts.length < 2) return null;
  const key = seriesKey(parts[0]);
  return key.split(' ').length >= 2 ? key : null;
}

function mainOf(member: DetectorEvent, main: DetectorEvent): boolean {
  const start = at(member.start!);
  return start >= at(main.start!) - ACTIVITY_DAYS_BEFORE * DAY_MS && start <= at(main.end ?? main.start!);
}

export function linkOf(a: DetectorEvent, b: DetectorEvent, scores: Scores): Link | null {
  if (a.country !== b.country || !a.start || !b.start) return null;
  const sameAccount = !!a.accountId && a.accountId === b.accountId;
  const namesMatch = sameAccount ? seriesKeysLinked(a.key, b.key) : crossNameMatch(a, b, scores);

  if (isActivity(a) || isActivity(b)) {
    if (isActivity(a) && isActivity(b)) return null;
    const [member, main] = isActivity(a) ? [a, b] : [b, a];
    return namesMatch && mainOf(member, main) ? { detector: 'activity', anchor: main.id } : null;
  }

  const gap = gapDays(a, b);
  if (!sameAccount) {
    // AD-63 Rule 3 across accounts: different places only; the same place is a possible duplicate, left to AD-30 Rule 7.
    return gap <= CROSS_WINDOW_DAYS && differentPlaces(a, b) && namesMatch ? { detector: 'series-cross' } : null;
  }
  const together = gap === 0 && !differentPlaces(a, b);
  const sameTitle = seriesKey(a.name) === seriesKey(b.name);
  const umbrella = umbrellaOf(a.name);
  if (together && !sameTitle && umbrella && umbrella === umbrellaOf(b.name)) return { detector: 'programme-title' };
  if (!namesMatch) return null;
  if (together) return { detector: sameTitle ? 'duplicate' : 'programme-place' };
  return gap <= ACCOUNT_WINDOW_DAYS ? { detector: 'series-account' } : null;
}

/** The pairs worth testing: one account's events, and events of equal or scored keys. */
function neighbours(list: readonly DetectorEvent[], scores: Scores): (event: DetectorEvent) => Set<DetectorEvent> {
  const byAccount = new Map<string, DetectorEvent[]>();
  const byKey = new Map<string, DetectorEvent[]>();
  const add = <K>(map: Map<K, DetectorEvent[]>, key: K, event: DetectorEvent) => (map.get(key) ?? map.set(key, []).get(key)!).push(event);
  for (const event of list) {
    if (event.accountId) add(byAccount, event.accountId, event);
    add(byKey, event.key, event);
  }
  const keysNear = new Map<string, string[]>();
  for (const id of scores.keys()) {
    const [a, b] = id.split('|');
    (keysNear.get(a) ?? keysNear.set(a, []).get(a)!).push(b);
    (keysNear.get(b) ?? keysNear.set(b, []).get(b)!).push(a);
  }
  return (event) =>
    new Set([...(event.accountId ? byAccount.get(event.accountId)! : []), ...[event.key, ...(keysNear.get(event.key) ?? [])].flatMap((key) => byKey.get(key) ?? [])]);
}

/**
 * The writer, simulated: events arrive in creation order. An event joins at most one group, a group never merges with another, the main
 * event of an ACTIVITY group is not a member of it, and a series takes an event only within its window of the series' latest date.
 */
export function detect(list: readonly DetectorEvent[], scores: Scores): Detection {
  const eligible = list
    .filter((e) => !e.stub && e.country && e.key && e.start)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const near = neighbours(eligible, scores);
  const arrived = new Set<string>();
  const groups: Group[] = [];
  const memberOf = new Map<string, Group>();
  const activityOf = new Map<string, Group>();
  let duplicates = 0;

  const join = (group: Group, event: DetectorEvent) => {
    group.members.push(event);
    memberOf.set(event.id, group);
  };
  const open = (detector: Detector, createdAt: Date, members: DetectorEvent[], anchor?: DetectorEvent) => {
    const group: Group = { detector, anchor, members: [], createdAt };
    groups.push(group);
    for (const member of members) join(group, member);
    if (anchor) activityOf.set(anchor.id, group);
    return group;
  };
  const addActivity = (member: DetectorEvent, main: DetectorEvent, now: Date) => {
    const group = activityOf.get(main.id);
    if (group) join(group, member);
    else open('activity', now, [member], main);
  };

  for (const event of eligible) {
    const linked = [...near(event)]
      .filter((other) => other.id !== event.id && arrived.has(other.id))
      .flatMap((other) => {
        const link = linkOf(event, other, scores);
        return link ? [{ other, link, gap: gapDays(event, other) }] : [];
      })
      .sort((x, y) => x.gap - y.gap || x.other.id.localeCompare(y.other.id));
    arrived.add(event.id);
    duplicates += linked.filter((l) => l.link.detector === 'duplicate').length;

    if (isActivity(event)) {
      const main = linked.find((l) => l.link.detector === 'activity');
      if (main) addActivity(event, main.other, event.createdAt);
      continue;
    }
    for (const { other, link } of linked) {
      if (link.detector === 'activity' && !memberOf.has(other.id)) addActivity(other, event, event.createdAt);
    }

    for (const detectors of [['programme-title', 'programme-place'], ['series-account', 'series-cross']] as const) {
      if (memberOf.has(event.id)) break;
      const candidates = linked.filter((l) => (detectors as readonly string[]).includes(l.link.detector));
      const programme = detectors[0] === 'programme-title';
      const open_ = candidates.find((l) => {
        const group = memberOf.get(l.other.id);
        if (!group || group.detector === 'activity' || group.detector.startsWith('programme') !== programme) return false;
        if (programme) return true;
        const latest = group.members.reduce((a, b) => (a.start! > b.start! ? a : b));
        const sameAccount = group.members.some((m) => m.accountId === event.accountId);
        return gapDays(event, latest) <= (sameAccount ? ACCOUNT_WINDOW_DAYS : CROSS_WINDOW_DAYS);
      });
      if (open_) join(memberOf.get(open_.other.id)!, event);
      else {
        const free = candidates.find((l) => !memberOf.has(l.other.id));
        if (free) open(free.link.detector as Detector, event.createdAt, [free.other, event]);
      }
    }
  }
  return { eligible: eligible.length, groups, duplicates };
}

/** The group name (owner Q7): the stored core name of the anchor, else of the earliest member, else its event name. */
export function groupName(group: Group): string {
  const source = group.anchor ?? group.members[0];
  return source.core?.trim() || source.name;
}

export function distinctPlaces(members: readonly DetectorEvent[]): number {
  const places: string[] = [];
  for (const { place } of members) if (named(place) && !places.some((p) => venueTextsSamePlace(p, place))) places.push(place!);
  return places.length;
}

const rank = (text: string) => createHash('sha256').update(`${SEED}:${text}`).digest('hex');
const groupId = (group: Group) => [group.anchor?.id ?? '', ...group.members.map((m) => m.id)].sort().join('|');

/** Up to `size` groups, taken in turns from the detectors, in an order set by the fixed seed. */
export function sampleGroups(groups: readonly Group[], size = SAMPLE_SIZE): Group[] {
  const queues = DETECTORS.map((detector) => groups.filter((g) => g.detector === detector).sort((a, b) => rank(groupId(a)).localeCompare(rank(groupId(b)))));
  const picked: Group[] = [];
  while (picked.length < size && queues.some((q) => q.length)) {
    for (const queue of queues) if (queue.length && picked.length < size) picked.push(queue.shift()!);
  }
  return picked.sort((a, b) => rank(`order:${groupId(a)}`).localeCompare(rank(`order:${groupId(b)}`)));
}

/**
 * Groups of the whole history that the sample of active events does not hold: half the room for the largest (where chaining would show),
 * half for cross-account groups of one equal key (outside the range step 5 labelled).
 */
export function extraGroups(all: readonly Group[], sampled: readonly Group[], room: number): Array<{ from: 'largest' | 'equal-key'; group: Group }> {
  const taken = new Set(sampled.map(groupId));
  const free = all.filter((g) => !taken.has(groupId(g)));
  const largest = [...free].sort((a, b) => b.members.length - a.members.length || rank(groupId(a)).localeCompare(rank(groupId(b)))).slice(0, Math.ceil(room / 2));
  const equal = free
    .filter((g) => g.detector === 'series-cross' && !largest.includes(g) && g.members.every((m) => m.key === g.members[0].key))
    .sort((a, b) => rank(groupId(a)).localeCompare(rank(groupId(b))))
    .slice(0, room - largest.length);
  return [...largest.map((group) => ({ from: 'largest' as const, group })), ...equal.map((group) => ({ from: 'equal-key' as const, group }))];
}

const spread = (values: readonly number[], buckets: ReadonlyArray<readonly [string, number]>) =>
  buckets.map(([label, max], i) => `${label}: ${values.filter((v) => v <= max && v > (i ? buckets[i - 1][1] : -1)).length}`).join(', ');
const SIZES = [['1', 1], ['2', 2], ['3-5', 5], ['6-10', 10], ['>10', Infinity]] as const;
const COUNTS = [['0', 0], ['1', 1], ['2', 2], ['3-5', 5], ['>5', Infinity]] as const;

export function formatDetection(label: string, detection: Detection): string[] {
  const { groups } = detection;
  const lines = [`${label}: eligible events ${detection.eligible}, groups ${groups.length}, grouped events ${groups.reduce((n, g) => n + g.members.length, 0)}, duplicate links left out ${detection.duplicates}`];
  for (const detector of DETECTORS) {
    const of = groups.filter((g) => g.detector === detector);
    lines.push(`  ${detector}: groups ${of.length}, members ${of.reduce((n, g) => n + g.members.length, 0)}, largest ${Math.max(0, ...of.map((g) => g.members.length))}, sizes ${spread(of.map((g) => g.members.length), SIZES)}`);
  }
  const series = groups.filter((g) => g.detector.startsWith('series'));
  lines.push(`  series places per group ${spread(series.map((g) => distinctPlaces(g.members)), COUNTS)}`);
  lines.push(`  series dates per group ${spread(series.map((g) => new Set(g.members.map((m) => m.start)).size), COUNTS)}`);
  return lines;
}

/** Groups created per day over the `days` full days before `today`. */
export function perDay(groups: readonly Group[], today: string, days = 30): { mean: number; median: number; p95: number; max: number } {
  const counts = Array.from({ length: days }, (_, i) => {
    const day = new Date(at(today) - (i + 1) * DAY_MS).toISOString().slice(0, 10);
    return groups.filter((g) => g.createdAt.toISOString().slice(0, 10) === day).length;
  }).sort((a, b) => a - b);
  const pick = (q: number) => counts[Math.min(days - 1, Math.ceil(q * days) - 1)];
  return { mean: Math.round((counts.reduce((a, b) => a + b, 0) / days) * 10) / 10, median: pick(0.5), p95: pick(0.95), max: counts[days - 1] };
}

export async function readDetectorEvents(executor: DbExecutor, now: Date): Promise<DetectorEvent[]> {
  const list = await readSeriesEvents(executor);
  const organizers = new Map<string, string | null>();
  const main = new Map<string, MainScheduleRow>();
  for (const part of chunked(list.map((e) => e.id))) {
    for (const row of await executor.select({ id: events.id, organizer: events.organizerName }).from(events).where(inArray(events.id, part))) organizers.set(row.id, row.organizer);
    const rows = await executor
      .select({ eventId: schedules.eventId, location: schedules.location, locationDetails: schedules.locationDetails, locationResolution: schedules.locationResolution })
      .from(schedules)
      .where(and(inArray(schedules.eventId, part), eq(schedules.isMainSchedule, true)));
    for (const row of rows) main.set(row.eventId, row);
  }
  const active = new Set(await selectActiveEventIds(executor, { now }));
  return list.map((event) => {
    const row = main.get(event.id);
    return { ...event, organizer: organizers.get(event.id) ?? null, country: countryReason(row) === 'settled' ? countryCodeOf(row!.locationDetails) : null, active: active.has(event.id) };
  });
}

function privateDirectory(value: string | undefined): string {
  if (!value || path.basename(path.resolve(value)) !== 'private') {
    console.error('usage: measure-event-group-detectors.ts read|detect <directory named private/>');
    process.exit(2);
  }
  return value;
}

async function runDetect(directory: string): Promise<void> {
  const url = process.env.LOCAL_DATABASE_URL?.trim();
  if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    console.error('Refused: LOCAL_DATABASE_URL must name a database on localhost.');
    process.exit(2);
  }
  const file = path.join(directory, 'detector-events.json');
  const list = (JSON.parse(fs.readFileSync(file, 'utf8')) as DetectorEvent[]).map((e) => ({ ...e, createdAt: new Date(e.createdAt) }));
  const today = fs.statSync(file).mtime.toISOString().slice(0, 10);
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  let keyScores: KeyScore[];
  try {
    keyScores = await scoreKeys(sql, list.filter((e) => !e.stub && e.country).map((e) => e.key), 1);
  } finally {
    await sql.end();
  }
  const scores = new Map(keyScores.map((s) => [scoreId(s.a, s.b), s.score]));
  const active = detect(list.filter((e) => e.active), scores);
  const all = detect(list, scores);
  for (const line of formatDetection('active events', active)) console.log(line);
  for (const line of formatDetection('all events', all)) console.log(line);
  console.log(`groups created per day, last 30 full days (all events): ${JSON.stringify(perDay(all.groups, today))}`);
  const random = sampleGroups(active.groups);
  const sample = [...random.map((group) => ({ from: 'active' as const, group })), ...extraGroups(all.groups, random, SAMPLE_SIZE - random.length)].map(({ from, group }) => ({
    from,
    detector: group.detector,
    name: groupName(group),
    size: group.members.length,
    anchor: group.anchor ?? null,
    members: [...group.members].sort((a, b) => rank(a.id).localeCompare(rank(b.id))).slice(0, MEMBERS_SHOWN),
  }));
  const out = path.join(directory, 'detector-groups.json');
  fs.writeFileSync(out, JSON.stringify(sample, null, 1));
  console.log(`sample ${sample.length}: ${(['active', 'largest', 'equal-key'] as const).map((f) => `${f} ${sample.filter((g) => g.from === f).length}`).join(', ')}; ${DETECTORS.map((d) => `${d} ${sample.filter((g) => g.detector === d).length}`).join(', ')}`);
  console.log(`detector-groups.json sha256 ${createHash('sha256').update(fs.readFileSync(out)).digest('hex')}`);
}

if (require.main === module) {
  const [command, target] = process.argv.slice(2);
  const directory = privateDirectory(target);
  if (command === 'detect') void runDetect(directory);
  else if (command === 'read') {
    void runPocScript('measure-event-group-detectors', async (executor) => {
      const list = await readDetectorEvents(executor, new Date());
      fs.writeFileSync(path.join(directory, 'detector-events.json'), JSON.stringify(list));
      console.log(`events read: ${list.length}, active ${list.filter((e) => e.active).length}, with a settled country ${list.filter((e) => e.country).length}`);
    });
  } else privateDirectory(undefined);
}
