/**
 * Story 0.55 -- the one harness for data-writing scripts (Epic 11 backfills, re-geocodes and
 * recomputes; Epic 12's retention sweep can reuse it). A script is a `DataScriptDefinition`: a name,
 * the tables it may change, and a `plan` step that returns the rows to change. The harness gives every
 * script the same behaviour:
 *
 *  - DRY RUN is the default (no flag, or `--dry-run`). The plan runs in a read-only transaction, so
 *    the database itself refuses a write. It prints counts and ids and writes nothing: no database
 *    write, no rollback file. It reads only `DATABASE_URL` (which may be a read-only role).
 *  - `--apply` needs the writer credential, `DATA_SCRIPT_WRITER_DATABASE_URL` (the connection string
 *    of a role that may write). Without it (missing or blank) the run is refused with exit code 2
 *    before any connection is opened and before any file is written, and `--apply` never falls back
 *    to `DATABASE_URL`. The variable is read from the injected environment only; it is not part of
 *    `src/env.ts` (the Lambda runtime environment) and must never exist there. `--apply` with
 *    `--dry-run` is a usage error.
 *  - Rollback copy: before the first update the harness writes a JSON file (mode 0600, default
 *    directory `apps/backend/.data-script-rollback/`, git-ignored, `--rollback-dir` overrides) with
 *    the before and after values of every row it will change, and prints its path. If that write
 *    fails the run stops with no data change.
 *  - One transaction, per-row guard: all updates run in one transaction; each update re-checks the
 *    values it planned from (`WHERE id = ? AND <planned columns still equal their before values>`), so
 *    a row edited since the plan is skipped and counted, never overwritten.
 *  - `--restore <file>` puts the "before" values back under the same rules (dry run by default, writer
 *    credential, guard on the file's "after" values, one transaction, its own rollback file, so a
 *    restore can itself be restored).
 *
 * Column types (verified by tests on the local database). The guard supports: text, date, number (integer,
 * double precision), boolean, jsonb and text arrays. A planned change on a `timestamp` / `timestamptz` column
 * (millisecond `Date` in JavaScript, microseconds in Postgres) or on a `json` (not `jsonb`) column is refused at
 * plan time, exit code 2, with an error that names the column and never a value. jsonb matches both stored forms:
 * the application's own drizzle write path stores an object as a jsonb STRING (double encoded; production
 * `schedules.location_details` holds only that form) and raw SQL stores a real jsonb object. A write keeps the
 * form the row has (a real object stays an object; a string or NULL gets the application's string form), so
 * apply then restore returns the stored form it started from. Whitespace differences inside a double-encoded
 * string make the guard skip that row (fail-safe, counted).
 *
 * Contract for a script's author:
 *  - A definition must write only through the executor the harness gives it, never through the module `db` of
 *    `src/db/client.ts`: that writes through `DATABASE_URL` and bypasses the writer credential and the rollback
 *    copy. The runner imports the definition module before any refusal check, so import-time side effects of
 *    that module also run before a refusal.
 *  - `--rollback-dir` outside `apps/backend/.data-script-rollback/` is not git-ignored; the file can hold real
 *    event values, so keep it out of the repository.
 *  - The runner `scripts/run-data-script.ts` has no test of its own (it is thin and holds no logic; accepted).
 *
 * v1 updates existing rows only (no insert, no delete); the file format carries a version number.
 * Output is counts by outcome, row ids (the first 50 per table) and the rollback path: never a
 * column value, a caption, a name or a connection string, and error text from the database is not
 * echoed (it can quote a value). Exit codes: 0 success (including a dry run), 2 refused (credential
 * missing, usage error), 1 any other failure.
 *
 * The core reads no `process.env`, never calls `process.exit`, and takes the argument list,
 * environment, connection factory, clock and rollback sink as parameters; `scripts/run-data-script.ts`
 * is the thin runner that supplies the real ones.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, eq, getTableColumns, is, isNull, sql } from 'drizzle-orm';
import { PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { db as appDb } from '../../db/client.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';
import {
  ROLLBACK_FILE_VERSION,
  RollbackFileError,
  canonicalize,
  decodeValue,
  encodeValue,
  parseRollbackFile,
  rollbackFileName,
  serializeRollbackFile,
  writeRollbackFileToDisk,
  type RollbackChange,
  type RollbackFile,
  type RollbackSink,
} from './rollback-file.js';

export const WRITER_ENV_VAR = 'DATA_SCRIPT_WRITER_DATABASE_URL';
export const READ_ENV_VAR = 'DATABASE_URL';
export const EXIT_OK = 0;
export const EXIT_FAILURE = 1;
export const EXIT_REFUSED = 2;
const ID_PRINT_CAP = 50;

type Database = Pick<typeof appDb, 'transaction'>;

export interface PlannedChange {
  /** A key of the definition's `tables` map. */
  table: string;
  id: string;
  /** Drizzle property names of the changed columns (not the primary key) and their current values. */
  before: Record<string, unknown>;
  /** The same keys, with the new values. */
  after: Record<string, unknown>;
}

export interface DataScriptContext {
  /** One instant for the whole run, so a script's dry-run list and apply list agree. */
  now: Date;
}

export interface DataScriptDefinition {
  name: string;
  /** The tables the script may change, by the name used in `PlannedChange.table`. Each needs an `id` column. */
  tables: Record<string, PgTable>;
  plan(executor: DbExecutor, context: DataScriptContext): Promise<PlannedChange[]>;
}

export interface DataScriptConnection {
  db: Database;
  close(): Promise<void>;
}

export interface DataScriptIO {
  /** The flags only (no node path, no script path). */
  argv: string[];
  env: Record<string, string | undefined>;
  connect(connectionString: string): Promise<DataScriptConnection>;
  now(): Date;
  log(line: string): void;
  error(line: string): void;
  defaultRollbackDir: string;
  /** Defaults to writing the file to disk. */
  writeRollbackFile?: RollbackSink;
  /** Defaults to reading the file from disk. */
  readRollbackFile?: (filePath: string) => Promise<string>;
}

export type ParsedArgs =
  | { ok: true; mode: 'dry-run' | 'apply'; restoreFile?: string; rollbackDir?: string }
  | { ok: false; error: string };

export function parseDataScriptArgs(argv: string[]): ParsedArgs {
  let apply = false;
  let dryRun = false;
  let restoreFile: string | undefined;
  let rollbackDir: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eqIndex = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eqIndex >= 0 ? arg.slice(0, eqIndex) : arg;
    const inline = eqIndex >= 0 ? arg.slice(eqIndex + 1) : undefined;
    if (flag === '--apply' && inline === undefined) apply = true;
    else if (flag === '--dry-run' && inline === undefined) dryRun = true;
    else if (flag === '--restore' || flag === '--rollback-dir') {
      const value = inline !== undefined ? inline : argv[++i];
      if (value === undefined || value === '' || value.startsWith('--')) return { ok: false, error: `${flag} needs a value` };
      if (flag === '--restore') restoreFile = value;
      else rollbackDir = value;
    } else {
      return { ok: false, error: arg.startsWith('--') ? `unknown option ${flag}` : 'unexpected argument' };
    }
  }
  if (apply && dryRun) return { ok: false, error: '--apply and --dry-run cannot be used together' };
  return { ok: true, mode: apply ? 'apply' : 'dry-run', restoreFile, rollbackDir };
}

/** The writer credential from the injected environment; `undefined` when missing or blank. */
export function readWriterCredential(env: Record<string, string | undefined>): string | undefined {
  const value = env[WRITER_ENV_VAR];
  return value !== undefined && value.trim() !== '' ? value : undefined;
}

interface PreparedChange {
  table: string;
  tableDef: PgTable;
  id: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

class HarnessUsageError extends Error {}

/**
 * Column types the per-row guard cannot compare reliably, so a planned change on them is refused at plan time:
 * `timestamp` / `timestamptz` (postgres.js hands back a millisecond `Date`, Postgres stores microseconds, so the
 * guard could fail for every row) and `json` (no `=` operator; use `jsonb`).
 */
function unsupportedGuardType(column: PgColumn): string | undefined {
  const sqlType = column.getSQLType();
  if (sqlType.startsWith('timestamp')) return 'timestamp';
  if (sqlType === 'json') return 'json (not jsonb)';
  return undefined;
}

function isJsonb(column: PgColumn): boolean {
  return column.getSQLType() === 'jsonb';
}

function columnsOf(tableDef: PgTable): Record<string, PgColumn> {
  return getTableColumns(tableDef) as Record<string, PgColumn>;
}

/** Validates a script's plan: known tables, real non-id columns, matching keys, encodable values. No-ops are dropped. */
function prepareChanges(definition: DataScriptDefinition, planned: PlannedChange[]): { changes: PreparedChange[]; unchanged: number } {
  const changes: PreparedChange[] = [];
  const seen = new Set<string>();
  let unchanged = 0;
  for (const change of planned) {
    const tableDef = Object.prototype.hasOwnProperty.call(definition.tables, change.table) ? definition.tables[change.table] : undefined;
    if (!tableDef) throw new HarnessUsageError(`the plan names a table the script did not declare ("${change.table}")`);
    const columns = columnsOf(tableDef);
    if (!is(columns.id, PgColumn)) throw new HarnessUsageError(`table "${change.table}" has no id column`);
    const key = `${change.table} ${change.id}`;
    if (seen.has(key)) throw new HarnessUsageError(`the plan changes the same row twice (table "${change.table}")`);
    seen.add(key);
    const beforeKeys = Object.keys(change.before).sort();
    const afterKeys = Object.keys(change.after).sort();
    if (beforeKeys.length === 0 || beforeKeys.join(' ') !== afterKeys.join(' ')) {
      throw new HarnessUsageError(`a planned change on "${change.table}" needs the same non-empty column keys in before and after`);
    }
    let differs = false;
    for (const column of beforeKeys) {
      if (column === 'id' || !Object.prototype.hasOwnProperty.call(columns, column)) {
        throw new HarnessUsageError(`"${change.table}.${column}" is not a changeable column`);
      }
      const where = `${change.table}.${column}`;
      const unsupported = unsupportedGuardType(columns[column]);
      if (unsupported) throw new HarnessUsageError(`"${where}" is a ${unsupported} column, which the per-row guard cannot compare reliably, so the harness does not change it`);
      if (canonicalize(encodeValue(change.before[column], where)) !== canonicalize(encodeValue(change.after[column], where))) differs = true;
    }
    if (!differs) {
      unchanged++;
      continue;
    }
    changes.push({ table: change.table, tableDef, id: change.id, before: change.before, after: change.after });
  }
  return { changes, unchanged };
}

function toRollbackChanges(changes: PreparedChange[]): RollbackChange[] {
  return changes.map((change) => ({
    table: change.table,
    id: change.id,
    columns: Object.fromEntries(
      Object.keys(change.before).map((column) => [
        column,
        { before: encodeValue(change.before[column], `${change.table}.${column}`), after: encodeValue(change.after[column], `${change.table}.${column}`) },
      ])
    ),
  }));
}

/** A restore's changes: the file's "after" values are the guard, its "before" values are written back. */
function changesFromRollbackFile(definition: DataScriptDefinition, file: RollbackFile): PreparedChange[] {
  if (file.script !== definition.name) throw new HarnessUsageError('the rollback file belongs to a different script');
  const planned: PlannedChange[] = file.changes.map((change) => ({
    table: change.table,
    id: change.id,
    before: Object.fromEntries(Object.entries(change.columns).map(([column, value]) => [column, decodeValue(value.after)])),
    after: Object.fromEntries(Object.entries(change.columns).map(([column, value]) => [column, decodeValue(value.before)])),
  }));
  return prepareChanges(definition, planned).changes;
}

async function runReadOnly<T>(database: Database, work: (executor: DbExecutor) => Promise<T>): Promise<T> {
  return database.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    await tx.execute(sql`SET LOCAL search_path TO public, extensions`);
    return work(tx);
  });
}

async function runWrite<T>(database: Database, work: (executor: DbExecutor) => Promise<T>): Promise<T> {
  return database.transaction(
    async (tx) => {
      await tx.execute(sql`SET LOCAL search_path TO public, extensions`);
      await tx.execute(sql`SET LOCAL lock_timeout = '15s'`);
      await tx.execute(sql`SET LOCAL statement_timeout = '120s'`);
      return work(tx);
    },
    { isolationLevel: 'read committed' }
  );
}

/**
 * jsonb guard. The application's own drizzle write path stores an object as a jsonb STRING holding its JSON text
 * (double encoded; this is what production `schedules.location_details` holds), while a value written by raw SQL
 * is a real jsonb object. Both must match, so the guard accepts the real jsonb value or the double-encoded text.
 */
function jsonbGuard(column: PgColumn, value: unknown) {
  const text = JSON.stringify(value);
  return sql`(${column} = ${text}::text::jsonb OR ${column} = to_jsonb(${text}::text))`;
}

function guardCondition(change: PreparedChange) {
  const columns = columnsOf(change.tableDef);
  return and(
    eq(columns.id, change.id),
    ...Object.keys(change.before).map((column) => {
      const value = change.before[column];
      if (value === null) return isNull(columns[column]);
      return isJsonb(columns[column]) ? jsonbGuard(columns[column], value) : eq(columns[column], value);
    })
  );
}

/**
 * The SET values. A jsonb column keeps the form it has: a row holding a real jsonb object or array gets one back,
 * anything else (a string, or NULL) gets the application's double-encoded form, so apply then restore returns the
 * stored form it started from.
 */
function setValues(change: PreparedChange): Record<string, unknown> {
  const columns = columnsOf(change.tableDef);
  return Object.fromEntries(
    Object.entries(change.after).map(([name, value]) => {
      const column = columns[name];
      if (value === null || !isJsonb(column)) return [name, value];
      const text = JSON.stringify(value);
      return [name, sql`CASE WHEN jsonb_typeof(${column}) IN ('object', 'array') THEN ${text}::text::jsonb ELSE to_jsonb(${text}::text) END`];
    })
  );
}

/** Does the row's current state still equal the change's "before" values? Used by the restore dry run. */
async function rowStillMatches(executor: DbExecutor, change: PreparedChange): Promise<boolean> {
  const rows = (await executor.select().from(change.tableDef).where(eq(columnsOf(change.tableDef).id, change.id))) as Record<string, unknown>[];
  const row = rows[0];
  if (!row) return false;
  return Object.keys(change.before).every(
    (column) => canonicalize(encodeValue(row[column], `${change.table}.${column}`)) === canonicalize(encodeValue(change.before[column], `${change.table}.${column}`))
  );
}

interface ApplyResult {
  applied: number;
  skipped: number;
  appliedRefs: string[];
  skippedRefs: string[];
}

/** Guarded updates in the given transaction: `applied` or `skipped-changed-since-plan` per row. */
async function applyChanges(executor: DbExecutor, changes: PreparedChange[]): Promise<ApplyResult> {
  const result: ApplyResult = { applied: 0, skipped: 0, appliedRefs: [], skippedRefs: [] };
  for (const change of changes) {
    const updated = await executor
      .update(change.tableDef)
      .set(setValues(change))
      .where(guardCondition(change))
      .returning({ id: columnsOf(change.tableDef).id });
    if (updated.length === 1) {
      result.applied++;
      result.appliedRefs.push(`${change.table}:${change.id}`);
    } else {
      result.skipped++;
      result.skippedRefs.push(`${change.table}:${change.id}`);
    }
  }
  return result;
}

function printCounts(io: DataScriptIO, outcomes: Record<string, number>): void {
  for (const [outcome, count] of Object.entries(outcomes)) io.log(`${outcome}: ${count}`);
}

function printIds(io: DataScriptIO, label: string, refs: string[]): void {
  const byTable = new Map<string, string[]>();
  for (const ref of refs) {
    const separator = ref.indexOf(':');
    const table = ref.slice(0, separator);
    byTable.set(table, [...(byTable.get(table) ?? []), ref.slice(separator + 1)]);
  }
  for (const [table, ids] of byTable) {
    const shown = ids.slice(0, ID_PRINT_CAP);
    io.log(`${label} ${table} ids (${shown.length === ids.length ? 'all' : `first ${ID_PRINT_CAP} of`} ${ids.length}): ${shown.join(', ')}`);
  }
}

function safeErrorSummary(error: unknown): string {
  // Database error text can quote a value ("Key (col)=(value)"), so only the class and the SQLSTATE code are printed.
  const rawCode = (error as { code?: unknown } | null)?.code;
  const code = typeof rawCode === 'string' ? ` (code ${rawCode})` : '';
  return `${error instanceof Error ? error.constructor.name : 'Error'}${code}`;
}

/** Runs one data script. Returns the process exit code; never throws, never exits. */
export async function runDataScript(definition: DataScriptDefinition, io: DataScriptIO): Promise<number> {
  const parsed = parseDataScriptArgs(io.argv);
  if (!parsed.ok) {
    io.error(`Usage error: ${parsed.error}. Flags: [--dry-run | --apply] [--restore <rollback-file>] [--rollback-dir <dir>]`);
    return EXIT_REFUSED;
  }
  const apply = parsed.mode === 'apply';

  // Refusals come first: no connection is opened and no file is written before them.
  let connectionString: string | undefined;
  if (apply) {
    connectionString = readWriterCredential(io.env);
    if (!connectionString) {
      io.error(`Refused: --apply needs the writer credential, the environment variable ${WRITER_ENV_VAR} (missing or blank). Nothing was changed.`);
      return EXIT_REFUSED;
    }
  } else {
    connectionString = io.env[READ_ENV_VAR];
    if (connectionString === undefined || connectionString.trim() === '') {
      io.error(`Refused: the dry run needs the environment variable ${READ_ENV_VAR} (missing or blank). Nothing was changed.`);
      return EXIT_REFUSED;
    }
  }

  const restoreFile = parsed.restoreFile !== undefined ? path.resolve(parsed.restoreFile) : undefined;
  const rollbackDir = path.resolve(parsed.rollbackDir ?? io.defaultRollbackDir);
  const writeFile = io.writeRollbackFile ?? writeRollbackFileToDisk;
  const readFile = io.readRollbackFile ?? ((filePath: string) => fs.promises.readFile(filePath, 'utf8'));
  let connection: DataScriptConnection | undefined;
  try {
    io.log(apply ? `APPLY${restoreFile ? ' (restore)' : ''}: ${definition.name}` : `DRY RUN: nothing was written (${definition.name}${restoreFile ? ', restore' : ''})`);
    const now = io.now();

    let changes: PreparedChange[] = [];
    let unchanged = 0;
    if (restoreFile) changes = changesFromRollbackFile(definition, parseRollbackFile(await readFile(restoreFile)));

    connection = await io.connect(connectionString);
    const database = connection.db;

    if (!restoreFile) {
      const planned = await runReadOnly(database, (executor) => definition.plan(executor, { now }));
      const prepared = prepareChanges(definition, planned);
      changes = prepared.changes;
      unchanged = prepared.unchanged;
    }
    const extra: Record<string, number> = unchanged > 0 ? { 'already-up-to-date': unchanged } : {};
    const refs = changes.map((change) => `${change.table}:${change.id}`);

    if (!apply) {
      if (restoreFile) {
        const matching = await runReadOnly(database, async (executor) => {
          const flags: boolean[] = [];
          for (const change of changes) flags.push(await rowStillMatches(executor, change));
          return flags;
        });
        printCounts(io, { planned: matching.filter(Boolean).length, 'would-skip': matching.filter((flag) => !flag).length });
        printIds(io, 'would restore', refs.filter((_, i) => matching[i]));
        printIds(io, 'would skip', refs.filter((_, i) => !matching[i]));
      } else {
        printCounts(io, { planned: changes.length, ...extra });
        printIds(io, 'planned', refs);
      }
      io.log('Pass --apply (with the writer credential) to write. No rollback file was created.');
      return EXIT_OK;
    }

    if (changes.length === 0) {
      printCounts(io, { planned: 0, applied: 0, 'skipped-changed-since-plan': 0, ...extra });
      io.log('Nothing to change: no rollback file was written.');
      return EXIT_OK;
    }

    // The rollback copy comes before the first update; a failed write stops the run here.
    const file: RollbackFile = {
      version: ROLLBACK_FILE_VERSION,
      script: definition.name,
      kind: restoreFile ? 'restore' : 'apply',
      createdAt: now.toISOString(),
      changes: toRollbackChanges(changes),
    };
    const filePath = path.join(rollbackDir, rollbackFileName(definition.name, file.kind, now));
    try {
      await writeFile(filePath, serializeRollbackFile(file));
    } catch (error) {
      io.error(`Stopped: the rollback file could not be written (${safeErrorSummary(error)}). Nothing was changed.`);
      return EXIT_FAILURE;
    }
    io.log(`Rollback file: ${filePath}`);

    let result: ApplyResult;
    try {
      result = await runWrite(database, (executor) => applyChanges(executor, changes));
    } catch (error) {
      io.error(`Failed: the transaction was rolled back, nothing was changed (${safeErrorSummary(error)}). The rollback file above lists the rows that were planned.`);
      return EXIT_FAILURE;
    }
    printCounts(io, { planned: changes.length, applied: result.applied, 'skipped-changed-since-plan': result.skipped, ...extra });
    printIds(io, 'applied', result.appliedRefs);
    printIds(io, 'skipped', result.skippedRefs);
    return EXIT_OK;
  } catch (error) {
    if (error instanceof HarnessUsageError || error instanceof RollbackFileError) {
      io.error(`Refused: ${error.message}. Nothing was changed.`);
      return EXIT_REFUSED;
    }
    io.error(`Failed: ${safeErrorSummary(error)}. ${apply ? 'No change was committed.' : 'Nothing was written.'}`);
    return EXIT_FAILURE;
  } finally {
    await connection?.close().catch(() => undefined);
  }
}
