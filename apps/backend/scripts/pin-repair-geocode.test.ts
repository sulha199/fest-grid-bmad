import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import fsModule from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { LocationDetails } from '@festgrid/shared-types';
import type { GeolocationQuery } from '@festgrid/domain/geolocation';
import { GeolocationApiError, GeolocationNotFoundError } from '../src/lib/geolocation/geoapify-client.js';
import { buildPinQueryTuple, pinQueryKey, readPinAnswer, readPinAnswers } from '../src/lib/pin-repair/pin-answer.js';
import { importSpecifiers } from '../src/lib/test-support/source-scan.js';
import type { PinRow } from '../src/lib/pin-repair/select-pin-rows.js';
import { EXIT_FAILED, EXIT_OK, EXIT_REFUSED, SOURCE_ENV_VAR, databaseIdentity, runPinRepairGeocode, type PinRepairGeocodeIO } from './pin-repair-geocode.js';

/** Story 11.16, Task 7.3 -- the geocoding operator script with a stubbed lookup and a fake source. No network, no database; made-up places only. */
const NOW = new Date('2033-03-10T00:00:00.000Z');
const FOUND: LocationDetails = { coordinates: { latitude: -6.2, longitude: 106.8 }, city: 'Kota Contohan', confidence: 1, matchType: 'full_match' };
const BIAS_A: LocationDetails = { coordinates: { latitude: -7, longitude: 110 }, countryCode: 'id' };
const BIAS_B: LocationDetails = { coordinates: { latitude: -2, longitude: 105 }, countryCode: 'id' };

let counter = 0;
function row(text: string | null, over: Partial<PinRow> = {}): PinRow {
  counter += 1;
  return {
    scheduleId: `s-${counter}`,
    eventId: `e-${counter}`,
    postId: null,
    postAccountId: null,
    decidingAccount: null,
    decidingAccountUnreadable: false,
    accountDefaultLocation: null,
    source: text === null ? null : { text, keywords: null, from: 'schedule' },
    storedDetails: { coordinates: { latitude: -7, longitude: 110 } },
    latitude: -7,
    longitude: 110,
    locationResolution: null,
    scheduleLocation: text,
    scheduleLocationKeywords: null,
    eventLocation: null,
    eventLocationKeywords: null,
    unguardable: false,
    protectedByCorrection: false,
    ...over,
  };
}

function setup(rows: PinRow[], answer: (query: GeolocationQuery, call: number) => LocationDetails | 'not-found' | Error = () => FOUND) {
  const answers = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-geocode-'));
  const out: string[] = [];
  const err: string[] = [];
  const queries: GeolocationQuery[] = [];
  const spent = { count: 0 };
  const env: Record<string, string | undefined> = {
    [SOURCE_ENV_VAR]: 'postgres://reader@prod-db.example.invalid:5432/prod',
    DATABASE_URL: 'postgres://postgres@localhost:5432/local',
    PIN_REPAIR_ANSWERS_DIR: answers,
    DEFAULT_COUNTRY_CODE: 'ID',
  };
  const io = (argv: string[], over: Partial<PinRepairGeocodeIO> = {}): PinRepairGeocodeIO => ({
    argv,
    env,
    readSourceRows: async () => ({ rows, activeSchedules: rows.length, nullResolutionWithoutPin: 0 }),
    lookup: async (query, options) => {
      // Like the adapter: a cache miss pays (the cap may refuse it), a fixed answer for the rest.
      options.beforeGeocode();
      spent.count += 1;
      queries.push(query);
      const result = answer(query, queries.length - 1);
      if (result === 'not-found') throw new GeolocationNotFoundError();
      if (result instanceof Error) throw result;
      return result;
    },
    now: () => NOW,
    log: (line) => out.push(line),
    error: (line) => err.push(line),
    ...over,
  });
  return { answers, out, err, queries, env, io, text: () => [...out, ...err].join('\n'), cleanup: () => fs.rmSync(answers, { recursive: true, force: true }) };
}

test('--list prints counts only and writes nothing', async () => {
  const s = setup([
    row('Gedung Satu', { source: { text: 'Gedung Satu', keywords: ['Gedung Satu', 'Kota Contohan'], from: 'schedule' } }),
    row('Gedung Dua'),
    row(null),
    row('Zoom Meeting'),
    row('Gedung Tiga', { latitude: 40, longitude: -70 }),
    row('Gedung Terlindung', { protectedByCorrection: true }),
    row('Gedung Dicoba', { locationResolution: 'kw1' }),
  ]);
  const code = await runPinRepairGeocode(s.io(['--list']));
  assert.equal(code, EXIT_OK, s.text());
  const printed = s.text();
  assert.match(printed, /never-attempted pins selected: 6, outside an Indonesia box \(approximate\): 1/);
  assert.match(printed, /rows needing a lookup: 3, distinct texts: 3, distinct query tuples: 3/);
  assert.match(printed, /rows with stored keywords: 1, without: 2/);
  assert.match(printed, /rows without text: 1/);
  assert.match(printed, /tuples already answered: 0, still to look up: 3/);
  assert.ok(!/Gedung|Zoom/.test(printed));
  assert.equal(s.queries.length, 0, 'no lookup');
  assert.deepEqual(fs.readdirSync(s.answers), []);
  s.cleanup();
});

test('--geocode looks up once per distinct tuple and stores every answer under a hash name', async () => {
  const rows = [
    row('Gedung Satu', { accountDefaultLocation: BIAS_A }),
    row('gedung  satu', { accountDefaultLocation: BIAS_A }), // same text, same proximity: one lookup
    row('Gedung Satu', { accountDefaultLocation: BIAS_B }), // same text, another proximity: another tuple
    row('Gedung Dua'),
  ];
  const s = setup(rows);
  const code = await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '10']));
  assert.equal(code, EXIT_OK, s.text());
  assert.equal(s.queries.length, 3, 'one lookup per tuple');
  const files = fs.readdirSync(s.answers);
  assert.equal(files.length, 3);
  for (const file of files) assert.match(file, /^[0-9a-f]{64}\.json$/);
  const key = pinQueryKey(buildPinQueryTuple(rows[3], 'ID')!);
  assert.deepEqual(readPinAnswer(s.answers, key)?.details, FOUND);
  assert.equal(readPinAnswer(s.answers, key)?.resolution, 'fb1');
  assert.match(s.text(), /tuples: 3, already answered \(left alone\): 0, looked up now: 3, not reached: 0/);
  assert.ok(!/Gedung/.test(s.text()));
  s.cleanup();
});

test('"not found" everywhere is stored as none; a lookup that failed is stored as skipped and never read as a result', async () => {
  const none = setup([row('Gedung Satu')], () => 'not-found');
  assert.equal(await runPinRepairGeocode(none.io(['--geocode', '--max-lookups', '10'])), EXIT_OK);
  assert.equal([...readPinAnswers(none.answers).answers.values()][0].resolution, 'none');
  none.cleanup();

  const outage = setup([row('Gedung Satu')], () => new Error('outage'));
  // Every lookup of the run failed: a failure exit, never a quiet 0 (review patch).
  assert.equal(await runPinRepairGeocode(outage.io(['--geocode', '--max-lookups', '10'])), EXIT_FAILED);
  assert.match(outage.err.join('\n'), /every lookup of this run could not run/);
  assert.equal([...readPinAnswers(outage.answers).answers.values()][0].resolution, 'skipped');
  // A skipped answer is retried by the next run, never treated as done.
  outage.queries.length = 0;
  const retry = outage.io(['--geocode', '--max-lookups', '10'], { lookup: async () => FOUND });
  assert.equal(await runPinRepairGeocode(retry), EXIT_OK);
  assert.equal([...readPinAnswers(outage.answers).answers.values()][0].resolution, 'fb1');
  outage.cleanup();
});

test('a spent cap stops the run and leaves the rest unanswered; the next run takes up there', async () => {
  const rows = [row('Gedung Satu'), row('Gedung Dua'), row('Gedung Tiga')];
  const s = setup(rows);
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '2'])), EXIT_OK, s.text());
  assert.equal(fs.readdirSync(s.answers).length, 2);
  assert.match(s.text(), /not reached: 1/);
  assert.match(s.text(), /uncached geocoder calls spent: 2 of 2/);
  s.out.length = 0;
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '2'])), EXIT_OK);
  assert.equal(fs.readdirSync(s.answers).length, 3);
  assert.match(s.text(), /already answered \(left alone\): 2, looked up now: 1/);
  s.cleanup();
});

test('resumable: a tuple with a valid answer is skipped unless --again', async () => {
  const s = setup([row('Gedung Satu')]);
  await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5']));
  assert.equal(s.queries.length, 1);
  await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5']));
  assert.equal(s.queries.length, 1, 'left alone');
  await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5', '--again']));
  assert.equal(s.queries.length, 2, 'looked up again');
  s.cleanup();
});

test('online-only, protected, already attempted and unreadable rows are never looked up', async () => {
  const s = setup([row('Zoom Meeting'), row('Gedung Terlindung', { protectedByCorrection: true }), row('Gedung Dicoba', { locationResolution: 'kw1' }), row('Gedung Rusak', { unguardable: true }), row(null)]);
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5'])), EXIT_OK);
  assert.equal(s.queries.length, 0);
  s.cleanup();
});

test('refusals: same database, non-local DATABASE_URL, no cap, no source, bad arguments', async () => {
  const s = setup([row('Gedung Satu')]);
  const refuse = async (argv: string[], env: Record<string, string | undefined>) => {
    const messages: string[] = [];
    const code = await runPinRepairGeocode(s.io(argv, { env, error: (line) => messages.push(line) }));
    return { code, text: messages.join('\n') };
  };
  const base = s.env;
  const same = await refuse(['--geocode', '--max-lookups', '5'], { ...base, [SOURCE_ENV_VAR]: 'postgres://other@LOCALHOST:5432/local' });
  assert.equal(same.code, EXIT_REFUSED);
  assert.match(same.text, /two different databases/);
  // Loopback aliases are one host (review patch): 127.0.0.1 and [::1] are the same database as localhost.
  for (const alias of ['127.0.0.1', '[::1]', 'LocalHost']) {
    const aliased = await refuse(['--geocode', '--max-lookups', '5'], { ...base, [SOURCE_ENV_VAR]: `postgres://other@${alias}:5432/local` });
    assert.equal(aliased.code, EXIT_REFUSED, alias);
    assert.match(aliased.text, /two different databases/, alias);
  }
  assert.equal((await refuse(['--geocode', '--max-lookups', '5'], { ...base, DATABASE_URL: 'postgres://u@prod-db.example.invalid:5432/prod' })).code, EXIT_REFUSED);
  assert.equal((await refuse(['--geocode'], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['--geocode', '--max-lookups', '0'], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list'], { ...base, [SOURCE_ENV_VAR]: undefined })).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list'], { ...base, [SOURCE_ENV_VAR]: 'not a url' })).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list'], { ...base, PIN_REPAIR_ANSWERS_DIR: path.join(__dirname, 'inside') })).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list'], { ...base, DEFAULT_COUNTRY_CODE: 'INDONESIA' })).code, EXIT_REFUSED);
  assert.equal((await refuse([], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list', '--geocode', '--max-lookups', '1'], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list', '--again'], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['--list', '--list'], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['--bogus'], base)).code, EXIT_REFUSED);
  assert.equal((await refuse(['stray'], base)).code, EXIT_REFUSED);
  assert.equal(s.queries.length, 0, 'every refusal happens before any lookup');
  s.cleanup();
});

test('a source that cannot be read fails without echoing the error', async () => {
  const s = setup([]);
  const code = await runPinRepairGeocode(s.io(['--list'], { readSourceRows: async () => { throw new Error('password=secret'); } }));
  assert.equal(code, EXIT_FAILED);
  assert.ok(!s.text().includes('secret'));
  s.cleanup();
});

test('the module imports no connection at load and calls no Gemini', () => {
  const source = fs.readFileSync(path.join(__dirname, 'pin-repair-geocode.ts'), 'utf8');
  // Everything before the entry point is load time: static (also multi-line), dynamic and `require` imports alike. The entry block may load them lazily.
  const atLoad = source.split('if (require.main === module)')[0];
  assert.ok(source.includes('if (require.main === module)'));
  assert.ok(!/db\/client|adapter\.js|postgres/.test(importSpecifiers(atLoad).join('\n')));
  assert.ok(!/callVendor|gemini/i.test(source.replace(/^\s*\*.*$/gm, '').replace(/\/\/.*$/gm, '')));
});

test('cap accounting counts only the tuples still to look up, whatever sits between them (review patch)', async () => {
  const rows = [row('Gedung Satu'), row('Gedung Dua'), row('Gedung Tiga'), row('Gedung Empat')];
  const s = setup(rows);
  // Two tuples are answered first.
  const early = setup([rows[0], rows[2]]);
  await runPinRepairGeocode(early.io(['--geocode', '--max-lookups', '5']));
  for (const file of fs.readdirSync(early.answers)) fs.copyFileSync(path.join(early.answers, file), path.join(s.answers, file));
  early.cleanup();
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '1'])), EXIT_OK, s.text());
  assert.match(s.text(), /tuples: 4, already answered \(left alone\): 2, looked up now: 1, not reached: 1/);
  assert.match(s.text(), /Stopped: the per-run cap is spent/);
  s.cleanup();
});

test('a keyword step rejected for naming another city is recorded in the answer and counted apart (review patch)', async () => {
  const keywords = ['Gedung Satu', 'Kota Contohan', 'Provinsi Rekaan'];
  const s = setup([row('Gedung Satu', { source: { text: 'Gedung Satu', keywords, from: 'schedule' } })], () => ({ ...FOUND, city: 'Kota Lainnya' }));
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '10'])), EXIT_OK, s.text());
  const [answer] = [...readPinAnswers(s.answers).answers.values()];
  assert.equal(answer.resolution, 'none');
  assert.equal(answer.cityRejected, true);
  assert.match(s.text(), /rejected for naming another city: 1/);
  s.cleanup();
});

test('five lookups in a row that could not run stop the run with a failure exit (circuit breaker, review patch)', async () => {
  const s = setup(Array.from({ length: 8 }, (_, i) => row(`Gedung ${i}`)), () => new Error('outage'));
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '50'])), EXIT_FAILED);
  assert.equal(s.queries.length, 5, 'stopped after five failures');
  assert.match(s.err.join('\n'), /5 lookups in a row could not run/);
  assert.match(s.text(), /not reached: 3/);
  s.cleanup();
});

test('--list leaves out rows whose deciding account could not be read and prints the country hint (review patch)', async () => {
  const s = setup([row('Gedung Satu'), row('Gedung Dua', { decidingAccountUnreadable: true })]);
  assert.equal(await runPinRepairGeocode(s.io(['--list'])), EXIT_OK);
  assert.match(s.text(), /rows needing a lookup: 1, distinct texts: 1, distinct query tuples: 1/);
  assert.match(s.text(), /deciding account unreadable \(left unresolved\): 1/);
  assert.match(s.text(), /country hint used in the tuple keys: ID/);
  s.cleanup();
});

test('the lookup of a key is made from the tuple, not from the first row of the group: any row order gives the same query (review round 2)', async () => {
  // Two rows, one key: the same text in two spellings and two default points that round to the same four decimals.
  const near = (latitude: number): LocationDetails => ({ coordinates: { latitude, longitude: 110.00001 }, countryCode: 'id' });
  const a = row('Gedung  Satu', { accountDefaultLocation: near(-7.00001) });
  const b = row('gedung satu', { accountDefaultLocation: near(-7.00003) });
  assert.equal(pinQueryKey(buildPinQueryTuple(a, 'ID')!), pinQueryKey(buildPinQueryTuple(b, 'ID')!), 'precondition: one key');
  const queries: string[] = [];
  for (const order of [[a, b], [b, a]]) {
    const s = setup(order);
    assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5'])), EXIT_OK, s.text());
    queries.push(JSON.stringify(s.queries));
    s.cleanup();
  }
  assert.equal(queries[0], queries[1], 'the first row no longer decides the query');
  assert.ok(queries[0].includes('"latitude":-7,'), 'the rounded point is used');
  assert.ok(!queries[0].includes('-7.00001') && !queries[0].includes('-7.00003'), 'never the unrounded point of a row');
});

test('an answer file that cannot be written ends the run with the counts so far, a failure exit and no temporary file (review round 2)', async () => {
  const rows = [row('Gedung Satu'), row('Gedung Dua')];
  const s = setup(rows);
  // A directory sits where the second answer file must go, so the rename fails (like EPERM on Windows).
  const keys = rows.map((r) => pinQueryKey(buildPinQueryTuple(r, 'ID')!)).sort();
  fs.mkdirSync(path.join(s.answers, `${keys[1]}.json`));
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5'])), EXIT_FAILED);
  assert.match(s.err.join(' '), /an answer file could not be written/);
  assert.match(s.out.join(' '), /tuples: 2, already answered \(left alone\): 0, looked up now: 1, not reached: 1/);
  assert.ok(readPinAnswer(s.answers, keys[0]), 'the first answer is kept');
  assert.deepEqual(fs.readdirSync(s.answers).filter((file) => file.endsWith('.tmp')), [], 'no temporary file is left');
  s.cleanup();
});

test('--again never replaces a stored result with skipped: an outage keeps the paid-for answer (review round 3)', async () => {
  const s = setup([row('Gedung Satu'), row('Gedung Dua')]);
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5'])), EXIT_OK, s.text());
  const before = new Map(fs.readdirSync(s.answers).map((file) => [file, fs.readFileSync(path.join(s.answers, file), 'utf8')]));
  assert.equal(before.size, 2);
  s.out.length = 0;
  const outage = s.io(['--geocode', '--max-lookups', '5', '--again'], { lookup: async () => { throw new Error('outage'); } });
  assert.equal(await runPinRepairGeocode(outage), EXIT_FAILED, 'the run still reports the failure');
  for (const [file, content] of before) assert.equal(fs.readFileSync(path.join(s.answers, file), 'utf8'), content, 'the stored answer is untouched');
  assert.match(s.text(), /never replaced by skipped\): 2/);
  s.cleanup();
});

test('a tuple that had only a skipped answer is still overwritten by a result, and by skipped again (review round 3)', async () => {
  const s = setup([row('Gedung Satu')], () => new Error('outage'));
  await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5']));
  assert.equal([...readPinAnswers(s.answers).answers.values()][0].resolution, 'skipped');
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5'], { lookup: async () => FOUND })), EXIT_OK);
  assert.equal([...readPinAnswers(s.answers).answers.values()][0].resolution, 'fb1');
  s.cleanup();
});

test('lookups the provider refused for their own query do not trip the circuit breaker; provider-wide ones do (review round 3)', async () => {
  const own = setup(Array.from({ length: 7 }, (_, i) => row(`Gedung ${i}`)), () => new GeolocationApiError('odd characters', 422));
  assert.equal(await runPinRepairGeocode(own.io(['--geocode', '--max-lookups', '50'])), EXIT_FAILED, 'every answer skipped is still a failure exit');
  assert.equal(own.queries.length, 7, 'no early stop');
  assert.ok(!/lookups in a row/.test(own.text()));
  own.cleanup();
  const wide = setup(Array.from({ length: 7 }, (_, i) => row(`Gedung ${i}`)), () => new GeolocationApiError('bad key', 401));
  assert.equal(await runPinRepairGeocode(wide.io(['--geocode', '--max-lookups', '50'])), EXIT_FAILED);
  assert.equal(wide.queries.length, 5);
  assert.match(wide.text(), /5 lookups in a row/);
  wide.cleanup();
});

test('a failed lookup is not reused by a later tuple that shares the query (review round 3)', async () => {
  // Two tuples (the default points differ at four decimals) whose lookups share one cache key (the key rounds the point to 0.1 degree).
  const near = (latitude: number): LocationDetails => ({ coordinates: { latitude, longitude: 110 }, countryCode: 'id' });
  const rows = [row('Gedung Satu', { accountDefaultLocation: near(-7.01) }), row('Gedung Satu', { accountDefaultLocation: near(-7.03) })];
  assert.notEqual(pinQueryKey(buildPinQueryTuple(rows[0], 'ID')!), pinQueryKey(buildPinQueryTuple(rows[1], 'ID')!));
  const s = setup(rows, (_query, call) => (call === 0 ? new Error('transient') : FOUND));
  assert.equal(await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5'])), EXIT_OK, s.text());
  assert.equal(s.queries.length, 2, 'the second tuple asked again');
  assert.deepEqual([...readPinAnswers(s.answers).answers.values()].map((a) => a.resolution).sort(), ['fb1', 'skipped']);
  s.cleanup();
});

test('a host-less DATABASE_URL follows PGHOST: a remote PGHOST is refused, and it names the same database as a source with that host (review round 3)', async () => {
  const s = setup([row('Gedung Satu')]);
  const messages: string[] = [];
  const hostless = { ...s.env, DATABASE_URL: 'postgres:///local', PGHOST: 'prod-db.example.invalid' };
  assert.equal(await runPinRepairGeocode(s.io(['--list'], { env: hostless, error: (l) => messages.push(l) })), EXIT_REFUSED);
  assert.match(messages.join(' '), /LOCAL database/);
  assert.equal(databaseIdentity('postgres:///local', { PGHOST: 'Db.Example.invalid', PGPORT: '6543' }), 'db.example.invalid:6543/local');
  assert.equal(databaseIdentity('postgres:///local'), 'localhost:5432/local');
  s.cleanup();
});

test('each answer file is read once per run (review round 3)', async () => {
  const rows = [row('Gedung Satu'), row('Gedung Dua')];
  const s = setup(rows);
  await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5']));
  const reads: string[] = [];
  const original = fsModule.readFileSync;
  fsModule.readFileSync = ((file: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
    if (typeof file === 'string' && file.startsWith(s.answers)) reads.push(file);
    return (original as (...args: unknown[]) => unknown)(file, ...rest);
  }) as typeof fs.readFileSync;
  try {
    await runPinRepairGeocode(s.io(['--geocode', '--max-lookups', '5']));
  } finally {
    fsModule.readFileSync = original;
  }
  assert.equal(reads.length, 2, 'two tuples, one read each');
  s.cleanup();
});
