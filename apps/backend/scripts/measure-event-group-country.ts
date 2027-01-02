#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 2 (AD-63 Q2): how many active events have a settled country. Settled means the main schedule's geocoded
 * `countryCode`, with `location_resolution` neither `online` nor `account_default`. Read only; prints counts only.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-country.ts
 */
import { and, eq, inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { selectActiveEventIds } from '../src/lib/data-scripts/active-selector.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { chunked, runPocScript } from './event-groups-poc-db.js';

export interface MainScheduleRow {
  location: string | null;
  /** As stored: the object, or a jsonb string holding its JSON text (production, double-encoded). */
  locationDetails: unknown;
  locationResolution: string | null;
}

export const COUNTRY_REASONS = [
  'settled',
  'no main schedule',
  'resolution online',
  'resolution account_default',
  'no location text',
  'never geocoded (resolution null)',
  'geocoding found nothing (none)',
  'geocoding skipped',
  'no details, resolution kw/fb',
  'details without a country code',
] as const;
export type CountryReason = (typeof COUNTRY_REASONS)[number];

export function countryCodeOf(details: unknown): string | null {
  let value = details;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  const code = (value as { countryCode?: unknown } | null)?.countryCode;
  return typeof code === 'string' && code.trim() !== '' ? code.trim().toLowerCase() : null;
}

/** The first reason that applies, in the order an owner would fix them: the two excluded resolutions win over stored details. */
export function countryReason(row: MainScheduleRow | undefined): CountryReason {
  if (!row) return 'no main schedule';
  if (row.locationResolution === 'online') return 'resolution online';
  if (row.locationResolution === 'account_default') return 'resolution account_default';
  if (countryCodeOf(row.locationDetails) !== null) return 'settled';
  if (row.locationDetails !== null && row.locationDetails !== undefined) return 'details without a country code';
  if ((row.location ?? '').trim() === '') return 'no location text';
  if (row.locationResolution === null) return 'never geocoded (resolution null)';
  if (row.locationResolution === 'none') return 'geocoding found nothing (none)';
  if (row.locationResolution === 'skipped') return 'geocoding skipped';
  return 'no details, resolution kw/fb';
}

export async function measureCountryCoverage(executor: DbExecutor, now: Date, only?: ReadonlySet<string>): Promise<Map<CountryReason, number>> {
  const ids = (await selectActiveEventIds(executor, { now })).filter((id) => !only || only.has(id));
  const main = new Map<string, MainScheduleRow>();
  for (const part of chunked(ids)) {
    const rows = await executor
      .select({ eventId: schedules.eventId, location: schedules.location, locationDetails: schedules.locationDetails, locationResolution: schedules.locationResolution })
      .from(schedules)
      .where(and(inArray(schedules.eventId, part), eq(schedules.isMainSchedule, true)));
    for (const row of rows) main.set(row.eventId, row);
  }
  const counts = new Map<CountryReason, number>(COUNTRY_REASONS.map((reason) => [reason, 0]));
  for (const id of ids) {
    const reason = countryReason(main.get(id));
    counts.set(reason, counts.get(reason)! + 1);
  }
  return counts;
}

/** The same count over the stub events only: a stub joins no group (AD-63 Rule 4), whatever its country. */
export async function measureStubCoverage(executor: DbExecutor, now: Date): Promise<Map<CountryReason, number>> {
  const stubs = new Set<string>();
  for (const part of chunked(await selectActiveEventIds(executor, { now }))) {
    for (const row of await executor.select({ id: events.id }).from(events).where(and(inArray(events.id, part), eq(events.detailLevel, 'stub')))) stubs.add(row.id);
  }
  return measureCountryCoverage(executor, now, stubs);
}

export function formatCountryCoverage(counts: ReadonlyMap<CountryReason, number>): string[] {
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const share = (n: number) => (total === 0 ? '-' : `${((100 * n) / total).toFixed(1)}%`);
  return [`active events: ${total}`, ...COUNTRY_REASONS.map((reason) => `${reason}: ${counts.get(reason) ?? 0} (${share(counts.get(reason) ?? 0)})`)];
}

if (require.main === module) {
  void runPocScript('measure-event-group-country', async (executor) => {
    const now = new Date();
    console.log(`measured at ${now.toISOString()}`);
    for (const line of formatCountryCoverage(await measureCountryCoverage(executor, now))) console.log(line);
    console.log('stubs only:');
    for (const line of formatCountryCoverage(await measureStubCoverage(executor, now))) console.log(line);
  });
}
