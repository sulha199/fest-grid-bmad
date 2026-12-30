#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 7 (AD-63 Rule 13, Q9): upcoming active events whose schedules hold several places. Two venue texts are one
 * place when `venueTextsSamePlace` says so and their geocoded countries do not differ. Only active (not over) schedule rows with a venue
 * text count; an `online` row is no place. Read only; prints counts, and writes the sample for the owner to a private directory.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-multi-place.ts <private directory>
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { venueTextsSamePlace } from '@festgrid/domain/events';
import { selectActiveEventIds, selectActiveScheduleIds } from '../src/lib/data-scripts/active-selector.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { chunked, readPostUrls, runPocScript } from './event-groups-poc-db.js';
import { countryCodeOf } from './measure-event-group-country.js';

export const SAMPLE_SIZE = 20;
const SEED = 'epic13-step7';

export interface PlaceRow {
  location: string | null;
  locationDetails: unknown;
  locationResolution: string | null;
  stage: string | null;
  start: string;
  end: string | null;
}

export interface Place {
  text: string;
  country: string | null;
  dates: string[];
}

export interface MultiPlaceEvent {
  id: string;
  name: string;
  stub: boolean;
  postId: string | null;
  places: Place[];
}

/** The distinct places of one event's schedule rows. */
export function placesOf(rows: readonly PlaceRow[]): Place[] {
  const places: Array<Place & { texts: string[] }> = [];
  const ordered = [...rows].sort((a, b) => a.start.localeCompare(b.start) || (a.location ?? '').localeCompare(b.location ?? ''));
  for (const row of ordered) {
    const text = row.location?.trim();
    if (!text || row.locationResolution === 'online') continue;
    const country = countryCodeOf(row.locationDetails);
    const same = places.find(
      (p) => (!p.country || !country || p.country === country) && p.texts.some((t) => t.toLowerCase() === text.toLowerCase() || venueTextsSamePlace(t, text))
    );
    if (same) {
      same.texts.push(text);
      same.country ??= country;
      if (!same.dates.includes(row.start)) same.dates.push(row.start);
    } else places.push({ text, country, dates: [row.start], texts: [text] });
  }
  return places.map(({ text, country, dates }) => ({ text, country, dates }));
}

export interface MultiPlace {
  active: number;
  /** Events with several places over every stage. */
  anyStage: number;
  /** Events with several places over their `event` stage rows: the ones Story 13.3 would split. */
  events: MultiPlaceEvent[];
}

export async function readMultiPlace(executor: DbExecutor, now: Date): Promise<MultiPlace> {
  const ids = await selectActiveEventIds(executor, { now });
  const activeSchedules = new Set(await selectActiveScheduleIds(executor, { now }));
  const rows = new Map<string, PlaceRow[]>();
  const info = new Map<string, { name: string; stub: boolean; postId: string | null }>();
  for (const part of chunked(ids)) {
    for (const row of await executor.select({ id: events.id, name: events.eventName, level: events.detailLevel, postId: events.postId }).from(events).where(inArray(events.id, part))) {
      info.set(row.id, { name: row.name, stub: row.level === 'stub', postId: row.postId });
    }
    const found = await executor
      .select({
        id: schedules.id,
        eventId: schedules.eventId,
        location: schedules.location,
        locationDetails: schedules.locationDetails,
        locationResolution: schedules.locationResolution,
        stage: schedules.stage,
        start: schedules.eventStartDate,
        end: schedules.eventEndDate,
      })
      .from(schedules)
      .where(inArray(schedules.eventId, part));
    for (const row of found) if (activeSchedules.has(row.id)) (rows.get(row.eventId!) ?? rows.set(row.eventId!, []).get(row.eventId!)!).push(row);
  }
  const result: MultiPlace = { active: ids.length, anyStage: 0, events: [] };
  for (const id of ids) {
    const all = rows.get(id) ?? [];
    if (placesOf(all).length > 1) result.anyStage += 1;
    const places = placesOf(all.filter((r) => r.stage === 'event'));
    if (places.length > 1) result.events.push({ id, ...info.get(id)!, places });
  }
  return result;
}

const rank = (text: string) => createHash('sha256').update(`${SEED}:${text}`).digest('hex');

export function sampleEvents<T extends { id: string }>(list: readonly T[], size = SAMPLE_SIZE): T[] {
  return [...list].sort((a, b) => rank(a.id).localeCompare(rank(b.id))).slice(0, size);
}

export function formatMultiPlace({ active, anyStage, events: list }: MultiPlace): string[] {
  const by = (n: (places: number) => boolean) => list.filter((e) => n(e.places.length)).length;
  return [
    `active events: ${active}`,
    `several places, every stage: ${anyStage}`,
    `several places, event stage only: ${list.length} (stubs ${list.filter((e) => e.stub).length})`,
    `places per event: 2: ${by((n) => n === 2)}, 3-5: ${by((n) => n >= 3 && n <= 5)}, 6 or more: ${by((n) => n >= 6)}`,
  ];
}

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory || path.basename(path.resolve(directory)) !== 'private') {
    console.error('usage: measure-event-group-multi-place.ts <directory named private/>');
    process.exit(2);
  }
  void runPocScript('measure-event-group-multi-place', async (executor) => {
    const now = new Date();
    console.log(`measured at ${now.toISOString()}`);
    const result = await readMultiPlace(executor, now);
    for (const line of formatMultiPlace(result)) console.log(line);
    const sample = sampleEvents(result.events);
    const urls = await readPostUrls(executor, sample.flatMap((e) => (e.postId ? [e.postId] : [])));
    const file = path.join(directory, 'multi-place-sample.json');
    fs.writeFileSync(file, JSON.stringify(sample.map((e) => ({ ...e, url: e.postId ? (urls.get(e.postId) ?? null) : null })), null, 1));
    console.log(`sample ${sample.length}, multi-place-sample.json sha256 ${createHash('sha256').update(fs.readFileSync(file)).digest('hex')}`);
  });
}
