/**
 * Story 11.16 (Task 2.3, owner step P2) -- READ-ONLY measurement of the city check (AC 2): how many ACTIVE pins that were found by a keyword
 * step (`kw1` / `kw2`) the check would reject today. It reads stored data only (the stored `location_details` carries the picked
 * candidate's city and province) and makes no Geoapify call and no write. The owner reads the number BEFORE the check is released.
 *
 *   npx tsx scripts/measure-city-check.ts        (DATABASE_URL = the read-only production URL, the `backup_ro` role)
 *
 * Output: counts by resolution step and verdict, and the schedule ids that would be rejected (the first 50), never a text, a name or a place.
 *
 * This module imports no connection at load: the reader is injected (the entry point at the foot wires the real one).
 */
import { normalizeLocationKeywords } from '@festgrid/domain/events';
import { checkCandidateCity, type CityCheckVerdict } from '@festgrid/domain/geolocation';
import type { PinRowSelection } from '../src/lib/pin-repair/select-pin-rows.js';

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;
const ID_PRINT_CAP = 50;

export interface CityMeasurement {
  activePins: number;
  byStep: Record<'kw1' | 'kw2', Record<CityCheckVerdict, number>>;
  /** kw1/kw2 pins whose keywords are not stored on the row (nothing to compare against). */
  withoutKeywords: number;
  unguardable: number;
  rejectedIds: string[];
}

export function measureCityCheck(selection: PinRowSelection): CityMeasurement {
  const empty = (): Record<CityCheckVerdict, number> => ({ match: 0, mismatch: 0, 'no-signal': 0 });
  const result: CityMeasurement = { activePins: selection.rows.length, byStep: { kw1: empty(), kw2: empty() }, withoutKeywords: 0, unguardable: 0, rejectedIds: [] };
  for (const row of selection.rows) {
    if (row.locationResolution !== 'kw1' && row.locationResolution !== 'kw2') continue;
    if (row.unguardable || !row.storedDetails) {
      result.unguardable += 1;
      continue;
    }
    // The same cleaning as the live ladder (`resolveLocationSource`): duplicates and generic entries dropped, the cap applied. The check reads
    // the count and the position of the keywords (the last of three is the province), so raw keywords could give another verdict than production.
    const keywords = normalizeLocationKeywords(row.source?.keywords);
    if (!keywords) result.withoutKeywords += 1;
    const verdict = checkCandidateCity(row.storedDetails, keywords);
    result.byStep[row.locationResolution][verdict] += 1;
    if (verdict === 'mismatch') result.rejectedIds.push(row.scheduleId);
  }
  result.rejectedIds.sort();
  return result;
}

export function printCityMeasurement(measurement: CityMeasurement, log: (line: string) => void): void {
  const total = (step: 'kw1' | 'kw2') => measurement.byStep[step].match + measurement.byStep[step].mismatch + measurement.byStep[step]['no-signal'];
  log(`active pins: ${measurement.activePins}`);
  for (const step of ['kw1', 'kw2'] as const) {
    const counts = measurement.byStep[step];
    log(`${step} pins: ${total(step)}, the check would reject: ${counts.mismatch}, keep: ${counts.match}, no signal (no candidate city or no listed city among the keywords): ${counts['no-signal']}`);
  }
  log(`kw1/kw2 pins without stored keywords (already inside "no signal" above, never rejected): ${measurement.withoutKeywords}, unreadable stored pins (in no count above): ${measurement.unguardable}`);
  const shown = measurement.rejectedIds.slice(0, ID_PRINT_CAP);
  log(`rejected schedule ids (${shown.length === measurement.rejectedIds.length ? 'all' : `first ${ID_PRINT_CAP} of`} ${measurement.rejectedIds.length}): ${shown.join(', ')}`);
}

export interface MeasureIO {
  env: Record<string, string | undefined>;
  readRows(url: string, now: Date): Promise<PinRowSelection>;
  now(): Date;
  log(line: string): void;
  error(line: string): void;
}

export async function runMeasureCityCheck(io: MeasureIO): Promise<number> {
  const url = io.env.DATABASE_URL?.trim();
  if (!url) {
    io.error('Refused: DATABASE_URL (a read-only URL) is not set.');
    return EXIT_REFUSED;
  }
  let selection: PinRowSelection;
  try {
    selection = await io.readRows(url, io.now());
  } catch {
    io.error('Failed: the rows could not be read.');
    return EXIT_FAILED;
  }
  printCityMeasurement(measureCityCheck(selection), io.log);
  return EXIT_OK;
}

if (require.main === module) {
  void (async () => {
    const { default: postgres } = await import('postgres');
    const { drizzle } = await import('drizzle-orm/postgres-js');
    const { sql } = await import('drizzle-orm');
    const schema = await import('@festgrid/database');
    const { selectPinRows } = await import('../src/lib/pin-repair/select-pin-rows.js');
    process.exitCode = await runMeasureCityCheck({
      env: process.env,
      async readRows(url, now) {
        const client = postgres(url, { max: 1, prepare: false });
        try {
          return await drizzle(client, { schema }).transaction(async (tx) => {
            await tx.execute(sql`set transaction read only`);
            await tx.execute(sql`select set_config('row_security', 'off', true)`);
            return selectPinRows(tx as never, { now });
          });
        } finally {
          await client.end();
        }
      },
      now: () => new Date(),
      log: (line) => console.log(line),
      error: (line) => console.error(line),
    });
    process.exit(process.exitCode);
  })().catch(() => {
    console.error('measure-city-check failed.');
    process.exit(EXIT_FAILED);
  });
}
