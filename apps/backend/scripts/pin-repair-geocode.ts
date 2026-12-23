/**
 * Story 11.16 (Task 7.2) -- the operator script that geocodes the never-attempted pins, ONCE PER DISTINCT QUERY TUPLE, and writes the
 * answers file the `regeocode-never-attempted-pins` data script reads (Design Decision 2, the shape of Story 11.15). Local, owner-run,
 * Geoapify only: no Gemini call, no `callVendor`, no new prompt (owner answer Q1 = A: stored keywords run the keyword ladder, a row
 * without runs the text ladder).
 *
 *   npx tsx scripts/pin-repair-geocode.ts --list                         counts only, writes nothing
 *   npx tsx scripts/pin-repair-geocode.ts --geocode --max-lookups <n> [--again]
 *
 * Two connections, as in Story 11.15: `PIN_REPAIR_SOURCE_DATABASE_URL` is a READ-ONLY production URL (the rows are selected there),
 * `DATABASE_URL` is the LOCAL database (the geocoder cache is written there). The run is refused when both name the same database, when
 * `DATABASE_URL` is not local, and `--geocode` without `--max-lookups`. The cap is a per-run cap on uncached Geoapify calls given on the
 * command line; the provider's budget settings and keys are never changed. The key is read from the backend environment by the adapter and never printed.
 * Resumable: a tuple with a valid answer is skipped unless `--again`; a `skipped` answer is retried. Output is counts only, never a text.
 *
 * This module imports no connection at load: the source connection and the lookup are injected (the entry point at the foot wires the real ones).
 */
import type { LocationDetails } from '@festgrid/shared-types';
import { buildLocationCacheKey, type GeolocationQuery } from '@festgrid/domain/geolocation';
import { parseCountryCode } from '../src/env.js';
import { resolveLocationSource } from '../src/lib/ai-processor/resolve-location-source.js';
import { GeocodeBudgetExhaustedError, createGeocodeSession } from '../src/lib/geolocation/geocode-session.js';
import { GeolocationApiError, GeolocationNotFoundError } from '../src/lib/geolocation/geoapify-client.js';
import {
  PIN_ANSWER_FORMAT,
  buildPinQueryTuple,
  pinAnswersDir,
  pinQueryKey,
  readPinAnswer,
  writePinAnswer,
  type PinAnswer,
  type PinAnswerResolution,
  type PinQueryTuple,
} from '../src/lib/pin-repair/pin-answer.js';
import type { PinRow, PinRowSelection } from '../src/lib/pin-repair/select-pin-rows.js';
import { needsPinLookup, storedCoordinatesOf } from '../src/lib/pin-repair/select-pin-rows.js';
import { isLocalDatabaseUrl } from '../src/lib/test-support/assert-local-database.js';

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;
export const SOURCE_ENV_VAR = 'PIN_REPAIR_SOURCE_DATABASE_URL';
/** This many lookups in a row that could not run (an outage, a bad key) stop the run: the rest would fail the same way. */
export const MAX_CONSECUTIVE_FAILURES = 5;

export interface PinRepairGeocodeIO {
  argv: string[];
  env: Record<string, string | undefined>;
  /** Opens the read-only source and returns the selection of rows; the real one reads production in a READ ONLY transaction. */
  readSourceRows(url: string, now: Date): Promise<PinRowSelection>;
  /** One lookup against the cache and the geocoder (the real one is `resolveLocation`). */
  lookup(query: GeolocationQuery, options: { beforeGeocode: () => void }): Promise<LocationDetails>;
  now(): Date;
  log(line: string): void;
  error(line: string): void;
}

interface Parsed {
  mode: 'list' | 'geocode';
  maxLookups?: number;
  again: boolean;
}

function parseArgs(argv: string[]): Parsed | string {
  let mode: Parsed['mode'] | undefined;
  let maxLookups: number | undefined;
  let again = false;
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eq >= 0 ? arg.slice(0, eq) : arg;
    if (seen.has(flag)) return `${flag} was given twice`;
    seen.add(flag);
    if (flag === '--list' && eq < 0) mode = mode === undefined || mode === 'list' ? 'list' : mode;
    else if (flag === '--geocode' && eq < 0) mode = 'geocode';
    else if (flag === '--again' && eq < 0) again = true;
    else if (flag === '--max-lookups') {
      const value = eq >= 0 ? arg.slice(eq + 1) : argv[++i];
      if (value === undefined || !/^[1-9]\d{0,6}$/.test(value)) return '--max-lookups needs a whole number of at least 1';
      maxLookups = Number(value);
    } else return arg.startsWith('--') ? `unknown option ${flag}` : 'unexpected argument';
  }
  if (seen.has('--list') && seen.has('--geocode')) return '--list and --geocode cannot be used together';
  if (!mode) return 'give --list or --geocode';
  if (mode === 'list' && (again || maxLookups !== undefined)) return '--again and --max-lookups only work with --geocode';
  if (mode === 'geocode' && maxLookups === undefined) return '--geocode needs --max-lookups <n> (a per-run cap on uncached Geoapify calls)';
  return { mode, maxLookups, again };
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

/**
 * `host:port/database` of a connection string, for "do these name the same database". Loopback aliases are one host. A URL with no host
 * connects to `PGHOST` / `PGPORT` (postgres.js), so those name its host; without them it is the local socket default. null when it cannot be read.
 */
export function databaseIdentity(url: string, env: Record<string, string | undefined> = {}): string | null {
  try {
    const parsed = new URL(url);
    const host = (parsed.hostname || env.PGHOST?.trim() || 'localhost').toLowerCase();
    const port = parsed.port || env.PGPORT?.trim() || '5432';
    return `${LOOPBACK_HOSTS.has(host) ? 'localhost' : host}:${port}${parsed.pathname}`;
  } catch {
    return null;
  }
}

/**
 * A failure that says nothing about the next tuple's query is not a reason to stop the run: the provider refused THIS query (a 4xx other than
 * a bad key, a refused plan, a timeout request or a rate limit, which are provider-wide). An outage, a bad or missing key, a spent budget,
 * a rate limit and a network error are provider-wide and count toward the circuit breaker.
 */
export function isProviderWideFailure(error: unknown): boolean {
  if (error instanceof GeolocationApiError) {
    return !(error.status >= 400 && error.status < 500) || [401, 402, 403, 408, 429].includes(error.status);
  }
  return true;
}

export async function runPinRepairGeocode(io: PinRepairGeocodeIO): Promise<number> {
  const parsed = parseArgs(io.argv);
  if (typeof parsed === 'string') {
    io.error(`Refused: ${parsed}.`);
    return EXIT_REFUSED;
  }
  const sourceUrl = io.env[SOURCE_ENV_VAR]?.trim();
  const localUrl = io.env.DATABASE_URL?.trim();
  if (!sourceUrl) {
    io.error(`Refused: ${SOURCE_ENV_VAR} (a read-only production URL) is not set.`);
    return EXIT_REFUSED;
  }
  if (!localUrl || !isLocalDatabaseUrl(localUrl, io.env.PGHOST, io.env)) {
    io.error('Refused: DATABASE_URL must point at the LOCAL database (the geocoder cache is written there).');
    return EXIT_REFUSED;
  }
  const sourceIdentity = databaseIdentity(sourceUrl, io.env);
  if (sourceIdentity === null || sourceIdentity === databaseIdentity(localUrl, io.env)) {
    io.error(`Refused: ${SOURCE_ENV_VAR} and DATABASE_URL must name two different databases.`);
    return EXIT_REFUSED;
  }
  let folder: string;
  let defaultCountryCode: string | null;
  try {
    folder = pinAnswersDir(io.env as NodeJS.ProcessEnv);
    defaultCountryCode = parseCountryCode(io.env.DEFAULT_COUNTRY_CODE, 'ID');
  } catch (error) {
    io.error(`Refused: ${error instanceof Error ? error.message : 'invalid setting'}`);
    return EXIT_REFUSED;
  }

  let selection: PinRowSelection;
  try {
    selection = await io.readSourceRows(sourceUrl, io.now());
  } catch {
    io.error('Failed: the rows could not be read from the source database.');
    return EXIT_FAILED;
  }

  const wanted = selection.rows.filter((row) => row.locationResolution === null);
  const lookupRows = wanted.filter(needsPinLookup);
  // One entry per key, holding the TUPLE (the normalized text, the keywords and the point rounded to four decimals): the lookup is made from
  // the tuple itself, never from whichever row of the group came first, so two runs over the same data store the same answer for a key.
  const byKey = new Map<string, { tuple: PinQueryTuple; rows: PinRow[] }>();
  const texts = new Set<string>();
  for (const row of lookupRows) {
    const tuple = buildPinQueryTuple(row, defaultCountryCode);
    if (!tuple) continue;
    texts.add(tuple.text);
    const key = pinQueryKey(tuple);
    const group = byKey.get(key);
    if (group) group.rows.push(row);
    else byKey.set(key, { tuple, rows: [row] });
  }
  const keys = [...byKey.keys()].sort();
  // Each answer file is read once per run: the state BEFORE the run (a key is written at most once by it).
  const before = new Map<string, PinAnswer | null>();
  const existingAnswer = (key: string): PinAnswer | null => {
    if (!before.has(key)) before.set(key, readPinAnswer(folder, key));
    return before.get(key) ?? null;
  };
  const answered = (key: string) => {
    const existing = existingAnswer(key);
    return existing !== null && existing.resolution !== 'skipped';
  };

  if (parsed.mode === 'list') {
    const outside = wanted.filter((row) => {
      const point = storedCoordinatesOf(row);
      return point !== null && (point.latitude < -11.5 || point.latitude > 6.5 || point.longitude < 94.5 || point.longitude > 141.5);
    }).length;
    io.log(`never-attempted pins selected: ${wanted.length}, outside an Indonesia box (approximate): ${outside}`);
    io.log(`rows needing a lookup: ${lookupRows.length}, distinct texts: ${texts.size}, distinct query tuples: ${keys.length}`);
    io.log(`rows with stored keywords: ${lookupRows.filter((r) => r.source?.keywords).length}, without: ${lookupRows.filter((r) => !r.source?.keywords).length}`);
    io.log(`rows without text: ${wanted.filter((r) => r.source === null).length}, deciding account unreadable (left unresolved): ${wanted.filter((r) => r.decidingAccountUnreadable).length}`);
    io.log(`country hint used in the tuple keys: ${defaultCountryCode ?? 'none'} (DEFAULT_COUNTRY_CODE; the apply must run with the same value)`);
    io.log(`tuples already answered: ${keys.filter(answered).length}, still to look up: ${keys.filter((key) => !answered(key)).length}`);
    return EXIT_OK;
  }

  const session = createGeocodeSession({ budget: parsed.maxLookups });
  const counts: Record<PinAnswerResolution, number> = { kw1: 0, kw2: 0, fb1: 0, fb2: 0, none: 0, skipped: 0 };
  const todo = keys.filter((key) => parsed.again || !answered(key));
  const skippedAlready = keys.length - todo.length;
  let lookedUp = 0;
  let notReached = 0;
  let cityRejectedAnswers = 0;
  let keptExisting = 0;
  let consecutiveFailures = 0;
  let stoppedBy: 'cap' | 'failures' | null = null;
  const memo = new Map<string, Promise<LocationDetails>>();
  const summarize = () => {
    io.log(`tuples: ${keys.length}, already answered (left alone): ${skippedAlready}, looked up now: ${lookedUp}, not reached: ${notReached}`);
    io.log(`answers kept because the new lookup could not run (a stored result is never replaced by skipped): ${keptExisting}`);
    io.log(`answers by resolution: ${Object.entries(counts).map(([name, count]) => `${name}=${count}`).join(' ')}`);
    io.log(`answers where a keyword step was rejected for naming another city: ${cityRejectedAnswers}`);
    io.log(`uncached geocoder calls spent: ${session.spent} of ${parsed.maxLookups}`);
  };
  for (const [index, key] of todo.entries()) {
    const { tuple } = byKey.get(key)!;
    let failedBecauseOfBudget = false;
    let failures = 0;
    let cityRejected = false;
    const outcome = await resolveLocationSource(
      { text: tuple.text, keywords: tuple.keywords ?? undefined },
      {
        lookup: (query) => {
          // A result and a "not found" are memoized; a failure is not (a transient error must not be reused by the next tuple that shares the query).
          const cacheKey = buildLocationCacheKey(query);
          const known = memo.get(cacheKey);
          if (known) return known;
          const pending = io.lookup(query, { beforeGeocode: () => session.spend() });
          memo.set(cacheKey, pending);
          pending.catch((error: unknown) => {
            if (!(error instanceof GeolocationNotFoundError)) memo.delete(cacheKey);
          });
          return pending;
        },
        // The rounded point of the tuple; its country is the hint's (the tuple only carries a point that passed the same-country rule).
        defaultLocation: tuple.proximity ? { coordinates: tuple.proximity, ...(tuple.hintCode ? { countryCode: tuple.hintCode } : {}) } : undefined,
        defaultCountryCode,
        onFailure: (_address, error) => {
          if (isProviderWideFailure(error)) failures += 1;
          if (error instanceof GeocodeBudgetExhaustedError) failedBecauseOfBudget = true;
        },
        onCityRejected: () => {
          cityRejected = true;
        },
      },
    );
    if (failedBecauseOfBudget) {
      // The per-run cap is spent: the rest stays unanswered and the next run takes up here.
      stoppedBy = 'cap';
      notReached = todo.length - index;
      break;
    }
    try {
      // `--again` during an outage must not turn a paid-for result into `skipped`: the stored answer stays.
      const stored = existingAnswer(key);
      if (outcome.resolution === 'skipped' && stored !== null && stored.resolution !== 'skipped') keptExisting += 1;
      else {
        writePinAnswer(folder, {
          format: PIN_ANSWER_FORMAT,
          key,
          resolution: outcome.resolution as PinAnswerResolution,
          ...(outcome.details ? { details: outcome.details } : {}),
          ...(cityRejected ? { cityRejected: true } : {}),
        });
      }
    } catch {
      // A full disk or a refused rename (EPERM on Windows): `writePinAnswer` has removed its temporary file. The answers written so far stay.
      notReached = todo.length - index;
      summarize();
      io.error('Failed: an answer file could not be written (disk full or access refused); stopped. Answers written so far are kept; run again to continue.');
      return EXIT_FAILED;
    }
    lookedUp += 1;
    counts[outcome.resolution as PinAnswerResolution] += 1;
    if (cityRejected) cityRejectedAnswers += 1;
    consecutiveFailures = failures > 0 ? consecutiveFailures + 1 : 0;
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      stoppedBy = 'failures';
      notReached = todo.length - index - 1;
      break;
    }
  }
  summarize();
  if (stoppedBy === 'cap') io.log('Stopped: the per-run cap is spent; run again to take up where this one stopped.');
  if (stoppedBy === 'failures') {
    io.error(`Failed: ${MAX_CONSECUTIVE_FAILURES} lookups in a row could not run (a provider outage or a bad key); stopped. Answers stored as skipped are retried by the next run.`);
    return EXIT_FAILED;
  }
  if (lookedUp > 0 && counts.skipped === lookedUp) {
    io.error('Failed: every lookup of this run could not run (all answers are skipped).');
    return EXIT_FAILED;
  }
  return EXIT_OK;
}

if (require.main === module) {
  void (async () => {
    // Loaded here, not at the top: the module itself imports no connection (tests inject the source and the lookup).
    const { default: postgres } = await import('postgres');
    const { drizzle } = await import('drizzle-orm/postgres-js');
    const { sql } = await import('drizzle-orm');
    const schema = await import('@festgrid/database');
    const { selectPinRows } = await import('../src/lib/pin-repair/select-pin-rows.js');
    const { resolveLocation } = await import('../src/lib/geolocation/adapter.js');
    process.exitCode = await runPinRepairGeocode({
      argv: process.argv.slice(2),
      env: process.env,
      async readSourceRows(url, now) {
        const client = postgres(url, { max: 1, prepare: false });
        try {
          const database = drizzle(client, { schema });
          // Read only, whatever the role can do; row level security off so a role it would filter gets an error, not an empty list.
          return await database.transaction(async (tx) => {
            await tx.execute(sql`set transaction read only`);
            await tx.execute(sql`select set_config('row_security', 'off', true)`);
            return selectPinRows(tx as never, { now, withDecidingAccount: true });
          });
        } finally {
          await client.end();
        }
      },
      lookup: (query, options) => resolveLocation(query, options),
      now: () => new Date(),
      log: (line) => console.log(line),
      error: (line) => console.error(line),
    });
    // The module `db` of the backend keeps a pool open (the geocoder cache); end the process explicitly.
    process.exit(process.exitCode);
  })().catch(() => {
    console.error('pin-repair-geocode failed.');
    process.exit(EXIT_FAILED);
  });
}
