import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { LocationDetails } from '@festgrid/shared-types';
import { importSpecifiers } from '../src/lib/test-support/source-scan.js';
import type { PinRow, PinRowSelection } from '../src/lib/pin-repair/select-pin-rows.js';
import { EXIT_FAILED, EXIT_OK, EXIT_REFUSED, measureCityCheck, runMeasureCityCheck } from './measure-city-check.js';

/** Story 11.16, Task 2.3 -- the read-only measurement over stored pins, with fake rows (made-up places). No database, no network. */
const KEYWORDS = ['Gedung Fiktif', 'Kota Contohan', 'Provinsi Rekaan'];
const at = (city?: string): LocationDetails => ({ coordinates: { latitude: -7, longitude: 110 }, ...(city ? { city } : {}) });
let n = 0;
function row(resolution: PinRow['locationResolution'], details: LocationDetails | null, keywords: string[] | null = KEYWORDS, over: Partial<PinRow> = {}): PinRow {
  n += 1;
  return {
    scheduleId: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`,
    eventId: 'e',
    postId: null,
    postAccountId: null,
    decidingAccount: null,
    decidingAccountUnreadable: false,
    accountDefaultLocation: null,
    source: { text: 'Gedung Fiktif', keywords, from: 'schedule' },
    storedDetails: details,
    latitude: -7,
    longitude: 110,
    locationResolution: resolution,
    scheduleLocation: 'Gedung Fiktif',
    scheduleLocationKeywords: keywords,
    eventLocation: null,
    eventLocationKeywords: null,
    unguardable: false,
    protectedByCorrection: false,
    ...over,
  };
}
const selection = (rows: PinRow[]): PinRowSelection => ({ rows, activeSchedules: rows.length, nullResolutionWithoutPin: 0 });

test('counts, per keyword step, what the check would reject, keep and cannot judge; other steps are not measured', () => {
  const rows = [
    row('kw1', at('Contohan')),
    row('kw1', at('Kota Lainnya')),
    row('kw1', at()),
    row('kw2', at('Kota Lainnya')),
    row('kw2', at('Kota Lainnya'), null, { source: null }),
    row('fb1', at('Kota Lainnya')),
    row('none', null),
    row(null, at('Kota Lainnya')),
    row('kw1', null, KEYWORDS, { unguardable: true }),
  ];
  const result = measureCityCheck(selection(rows));
  assert.equal(result.activePins, rows.length);
  assert.deepEqual(result.byStep.kw1, { match: 1, mismatch: 1, 'no-signal': 1 });
  assert.deepEqual(result.byStep.kw2, { match: 0, mismatch: 1, 'no-signal': 1 });
  assert.equal(result.withoutKeywords, 1);
  assert.equal(result.unguardable, 1);
  assert.deepEqual(result.rejectedIds, [rows[1].scheduleId, rows[3].scheduleId]);
});

test('the keywords are cleaned like the live ladder before the check: a generic entry shifts the verdict (review round 2)', () => {
  // Raw, 'Lokasi' sits in the city position (the last of three is the province) and the pin's city would read as a mismatch; the live ladder
  // drops the generic entry first, so the same keywords are venue + city and the pin is kept.
  const keywords = ['Gedung Fiktif', 'Lokasi', 'Kota Contohan'];
  const result = measureCityCheck(selection([row('kw1', at('Contohan'), keywords), row('kw1', at('Contohan'), ['Gedung Fiktif', 'Kota Contohan', 'Kota Contohan', 'Provinsi Rekaan'])]));
  assert.deepEqual(result.byStep.kw1, { match: 2, mismatch: 0, 'no-signal': 0 });
  assert.deepEqual(result.rejectedIds, []);
});

test('the run prints counts and ids only, never a text, and reads through an injected reader', async () => {
  const out: string[] = [];
  const code = await runMeasureCityCheck({
    env: { DATABASE_URL: 'postgres://reader@db.example.invalid/x' },
    readRows: async () => selection([row('kw1', at('Kota Lainnya')), row('kw1', at('Contohan'))]),
    now: () => new Date('2033-03-10T00:00:00.000Z'),
    log: (line) => out.push(line),
    error: () => undefined,
  });
  assert.equal(code, EXIT_OK);
  const printed = out.join('\n');
  assert.match(printed, /kw1 pins: 2, the check would reject: 1, keep: 1, no signal/);
  assert.match(printed, /rejected schedule ids \(all 1\)/);
  assert.ok(!/Lainnya|Contohan|Fiktif|Rekaan/.test(printed));
});

test('more than 50 rejected ids print the first 50 and say so', async () => {
  const out: string[] = [];
  await runMeasureCityCheck({
    env: { DATABASE_URL: 'x' },
    readRows: async () => selection(Array.from({ length: 51 }, () => row('kw1', at('Kota Lainnya')))),
    now: () => new Date(),
    log: (line) => out.push(line),
    error: () => undefined,
  });
  assert.match(out.join('\n'), /first 50 of 51/);
});

test('refuses without DATABASE_URL and fails quietly when the read fails', async () => {
  const err: string[] = [];
  const io = { now: () => new Date(), log: () => undefined, error: (line: string) => err.push(line) };
  assert.equal(await runMeasureCityCheck({ ...io, env: {}, readRows: async () => selection([]) }), EXIT_REFUSED);
  assert.equal(await runMeasureCityCheck({ ...io, env: { DATABASE_URL: 'x' }, readRows: async () => { throw new Error('password=secret'); } }), EXIT_FAILED);
  assert.ok(!err.join('\n').includes('secret'));
});

test('the module imports no connection at load and writes nothing', () => {
  const source = fs.readFileSync(path.join(__dirname, 'measure-city-check.ts'), 'utf8');
  const atLoad = source.split('if (require.main === module)')[0];
  assert.ok(source.includes('if (require.main === module)'));
  assert.ok(!/db\/client|postgres|adapter/.test(importSpecifiers(atLoad).join('\n')));
  assert.ok(!/\.(insert|update|delete)\(/.test(source));
});
