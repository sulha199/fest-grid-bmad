/**
 * Story 0.55 -- the one harness for data-writing scripts (Epic 11 backfills, re-geocodes and
 * recomputes; Epic 12's retention sweep can reuse it). A script is a `DataScriptDefinition`: a name,
 * the tables it may change, and a `plan` step that returns the rows to change. The harness gives every
 * script the same behaviour:
 *
 *  - DRY RUN is the default (no flag, or `--dry-run`). The plan runs in a read-only transaction, so
 *    the database itself refuses a write. It prints counts and ids, the target database (a hash of its name and
 *    oid, never of the network address) and a PLAN FINGERPRINT (which also covers the order of the changes), checks every planned row against the same guard the apply uses, and writes nothing.
 *    It reads only `DATABASE_URL`, a role that can read the tables: with `BYPASSRLS` (see below), read-only is fine.
 *  - `--apply` needs the writer credential, `DATA_SCRIPT_WRITER_DATABASE_URL`, and
 *    `--expect-plan <fingerprint>` from the dry run that was reviewed. Without either the run is
 *    refused (exit 2) before any connection is opened. The plan is computed again and the run is
 *    refused, with no write, when it differs from the reviewed one (other rows, other values, or
 *    another database). `--apply` never falls back to `DATABASE_URL`. The variable is read from the
 *    injected environment only; it is not part of `src/env.ts` and must never exist there.
 *  - Both transactions set `row_security = off`: a role that row level security would filter gets an
 *    error instead of silently seeing no rows. The role needs BYPASSRLS (or must own the tables).
 *  - Rollback copy: before the first update the harness writes a JSON file (mode 0600 where the
 *    platform supports it, NOT on Windows; default directory `apps/backend/.data-script-rollback/`,
 *    git-ignored, `--rollback-dir` overrides) with the before and after values of every planned row.
 *    After the commit it writes a second file, `<name>.applied.json`, listing the rows actually
 *    updated and the rows skipped.
 *  - One transaction, per-row guard: each update re-checks the values it planned from, plus the
 *    `guard` columns the new value was computed from, so a row edited since the plan is skipped and
 *    counted, never overwritten. An update matching more than one row aborts the whole run.
 *  - `--restore <rollback-file>` puts the "before" values of the APPLIED rows back, in reverse order,
 *    under the same rules (dry run by default, fingerprint, writer credential, guard, one transaction,
 *    its own files). Without the `.applied.json` file the outcome of that run is unknown and restore
 *    refuses; `--all-planned` restores every planned row after the operator has checked.
 *
 * Column types the guard supports (each verified by a test): text, varchar, uuid, enum, date, time,
 * integer, double precision, boolean, jsonb and text arrays. Anything else (timestamps: millisecond
 * `Date` against microseconds; `json`: no `=`; ...) is refused at plan time, naming the column and never
 * a value. A jsonb value must be null, an object or an array (a string would be encoded twice). jsonb
 * matches both stored forms: the application's drizzle write path stores an object as a jsonb STRING
 * (double encoded; production `schedules.location_details` holds only that form) and raw SQL stores a
 * real object. A write keeps the form the row has; a string or NULL gets the application's string form.
 * Whitespace or key order differences inside a double-encoded string make the guard skip that row,
 * which the dry run reports as `would-skip`.
 *
 * Contract for a script's author:
 *  - A definition must write only through the executor the harness gives it, never through the module
 *    `db` of `src/db/client.ts`: that writes through `DATABASE_URL` and bypasses the writer credential
 *    and the rollback copy. The runner imports the definition module before any refusal check, so
 *    import-time side effects of that module also run before a refusal.
 *  - Planned values must be the same on a second run over unchanged data (no clock, no random value),
 *    or the fingerprint never matches.
 *  - Put in `guard` every column of the same row that the new value was computed from.
 *  - `outcome` is a short label (`replaced`, `cleared`); it is printed, so it never carries a value.
 *  - `--rollback-dir` outside `apps/backend/.data-script-rollback/` is not git-ignored; the file can
 *    hold real event values, so keep it out of the repository.
 *
 * v1 updates existing rows only (no insert, no delete); the file format carries a version number.
 * Output is counts, outcome labels, row ids (the first 50 per table) and file paths: never a column
 * value, a caption, a name or a connection string, and error text from the database is not echoed (it
 * can quote a value). Exit codes: 0 success (including a dry run), 2 refused, 1 any other failure.
 *
 * The core reads no `process.env`, never calls `process.exit`, and takes the argument list,
 * environment, connection factory, clock and file sink as parameters; `scripts/run-data-script.ts` is
 * the thin runner that supplies the real ones.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, eq, getTableColumns, is, isNull, sql } from 'drizzle-orm';
import { PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { db as appDb } from '../../db/client.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';
import {
  ROLLBACK_FILE_VERSION,
  RollbackFileError,
  appliedFilePath,
  canonicalize,
  decodeValue,
  encodeValue,
  parseAppliedFile,
  parseRollbackFile,
  rollbackFileName,
  serializeAppliedFile,
  serializeRollbackFile,
  writeRollbackFileToDisk,
  type EncodedValue,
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
const OUTCOME_LABEL = /^[a-z][a-z0-9-]{0,39}$/;
const SUPPORTED_SQL_TYPES = new Set(['text', 'uuid', 'date', 'time', 'integer', 'double precision', 'boolean', 'jsonb', 'text[]']);

type Database = Pick<typeof appDb, 'transaction'>;

export interface PlannedChange {
  /** A key of the definition's `tables` map. */
  table: string;
  id: string;
  /** Drizzle property names of the changed columns (not the primary key) and their current values. */
  before: Record<string, unknown>;
  /** The same keys, with the new values. */
  after: Record<string, unknown>;
  /** Other columns of the row the new value was computed from, with their current values. Checked, never written. */
  guard?: Record<string, unknown>;
  /** A short label counted in the output, for example `replaced` or `cleared`. */
  outcome?: string;
}

export interface DataScriptContext {
  /** One instant for the whole run. */
  now: Date;
}

export interface DataScriptDefinition {
  name: string;
  /** The tables the script may change, by the name used in `PlannedChange.table`. Each needs a unique `id` column. */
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
  /** Defaults to writing the file to disk. Used for the rollback file and the applied-rows file. */
  writeRollbackFile?: RollbackSink;
  /** Defaults to reading the file from disk. */
  readRollbackFile?: (filePath: string) => Promise<string>;
}

export type ParsedArgs =
  | { ok: true; mode: 'dry-run' | 'apply'; restoreFile?: string; rollbackDir?: string; expectPlan?: string; allPlanned: boolean }
  | { ok: false; error: string };

export function parseDataScriptArgs(argv: string[]): ParsedArgs {
  let apply = false;
  let dryRun = false;
  let allPlanned = false;
  let restoreFile: string | undefined;
  let rollbackDir: string | undefined;
  let expectPlan: string | undefined;
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eqIndex = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const flag = eqIndex >= 0 ? arg.slice(0, eqIndex) : arg;
    const inline = eqIndex >= 0 ? arg.slice(eqIndex + 1) : undefined;
    // A flag given twice is a typo or a paste error; the last one winning silently could pick another file or directory.
    if (arg.startsWith('--') && seen.has(flag)) return { ok: false, error: `${flag} was given twice` };
    seen.add(flag);
    if (flag === '--apply' && inline === undefined) apply = true;
    else if (flag === '--dry-run' && inline === undefined) dryRun = true;
    else if (flag === '--all-planned' && inline === undefined) allPlanned = true;
    else if (flag === '--restore' || flag === '--rollback-dir' || flag === '--expect-plan') {
      const value = inline !== undefined ? inline : argv[++i];
      if (value === undefined || value === '' || value.startsWith('--')) return { ok: false, error: `${flag} needs a value` };
      if (flag === '--restore') restoreFile = value;
      else if (flag === '--rollback-dir') rollbackDir = value;
      else expectPlan = value;
    } else {
      return { ok: false, error: arg.startsWith('--') ? `unknown option ${flag}` : 'unexpected argument' };
    }
  }
  if (apply && dryRun) return { ok: false, error: '--apply and --dry-run cannot be used together' };
  if (expectPlan !== undefined && !apply) return { ok: false, error: '--expect-plan only works with --apply' };
  if (allPlanned && restoreFile === undefined) return { ok: false, error: '--all-planned only works with --restore' };
  return { ok: true, mode: apply ? 'apply' : 'dry-run', restoreFile, rollbackDir, expectPlan, allPlanned };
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
  guard: Record<string, unknown>;
  outcome?: string;
}

class HarnessUsageError extends Error {}
class AmbiguousRowError extends Error {}

function columnsOf(tableDef: PgTable): Record<string, PgColumn> {
  return getTableColumns(tableDef) as Record<string, PgColumn>;
}

function isJsonb(column: PgColumn): boolean {
  return column.getSQLType() === 'jsonb';
}

function isSupportedType(column: PgColumn): boolean {
  const sqlType = column.getSQLType();
  return SUPPORTED_SQL_TYPES.has(sqlType) || (sqlType.startsWith('varchar') && !sqlType.endsWith('[]')) || column.columnType === 'PgEnumColumn';
}

/** Checks one column and value of a planned change; throws with the column name, never the value. */
function checkValue(columns: Record<string, PgColumn>, table: string, column: string, value: unknown): EncodedValue {
  if (column === 'id' || !Object.prototype.hasOwnProperty.call(columns, column)) {
    throw new HarnessUsageError(`"${table}.${column}" is not a changeable column`);
  }
  const where = `${table}.${column}`;
  if (!isSupportedType(columns[column])) {
    throw new HarnessUsageError(`"${where}" is a ${columns[column].getSQLType()} column, which the per-row guard cannot compare reliably, so the harness does not change it`);
  }
  const encoded = encodeValue(value, where);
  if (isJsonb(columns[column]) && value !== null && (typeof value !== 'object' || value instanceof Date)) {
    throw new HarnessUsageError(`"${where}" is jsonb: pass null, an object or an array, not an already encoded string or a scalar`);
  }
  return encoded;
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
    if (change.outcome !== undefined && !OUTCOME_LABEL.test(change.outcome)) {
      throw new HarnessUsageError(`an outcome label on "${change.table}" must be a short lower-case word (letters, digits, "-")`);
    }
    let differs = false;
    for (const column of beforeKeys) {
      const before = checkValue(columns, change.table, column, change.before[column]);
      const after = checkValue(columns, change.table, column, change.after[column]);
      if (canonicalize(before) !== canonicalize(after)) differs = true;
    }
    const guard = change.guard ?? {};
    for (const column of Object.keys(guard)) {
      if (beforeKeys.includes(column)) throw new HarnessUsageError(`"${change.table}.${column}" is changed already, so it cannot also be a guard column`);
      checkValue(columns, change.table, column, guard[column]);
    }
    if (!differs) {
      unchanged++;
      continue;
    }
    changes.push({ table: change.table, tableDef, id: change.id, before: change.before, after: change.after, guard, outcome: change.outcome });
  }
  return { changes, unchanged };
}

const refOf = (change: { table: string; id: string }): string => `${change.table}:${change.id}`;

function toRollbackChanges(changes: PreparedChange[]): RollbackChange[] {
  return changes.map((change) => {
    const guard = Object.entries(change.guard).map(([column, value]) => [column, encodeValue(value, `${change.table}.${column}`)] as const);
    return {
      table: change.table,
      id: change.id,
      columns: Object.fromEntries(
        Object.keys(change.before).map((column) => [
          column,
          { before: encodeValue(change.before[column], `${change.table}.${column}`), after: encodeValue(change.after[column], `${change.table}.${column}`) },
        ])
      ),
      ...(guard.length > 0 ? { guard: Object.fromEntries(guard) } : {}),
      ...(change.outcome !== undefined ? { outcome: change.outcome } : {}),
    };
  });
}

/**
 * A restore's changes, last change first (a value that moved between two rows can only be put back in that order): the
 * file's "after" values (and its guard columns) are the guard, its "before" values are written back.
 */
function changesFromRollbackFile(definition: DataScriptDefinition, file: RollbackFile, only: Set<string> | undefined): PreparedChange[] {
  const planned: PlannedChange[] = file.changes
    .filter((change) => !only || only.has(refOf(change)))
    .reverse()
    .map((change) => ({
      table: change.table,
      id: change.id,
      before: Object.fromEntries(Object.entries(change.columns).map(([column, value]) => [column, decodeValue(value.after)])),
      after: Object.fromEntries(Object.entries(change.columns).map(([column, value]) => [column, decodeValue(value.before)])),
      guard: Object.fromEntries(Object.entries(change.guard ?? {}).map(([column, value]) => [column, decodeValue(value)])),
      outcome: change.outcome,
    }));
  return prepareChanges(definition, planned).changes;
}

/** Which database a transaction is on, from the server itself (not the connection string or the network path). Hashed before printing. */
async function readTarget(executor: DbExecutor): Promise<{ hash: string; database: string }> {
  const rows = await executor.execute(
    sql`select current_database() as database, (select oid::text from pg_database where datname = current_database()) as oid`
  );
  // The name and the oid of the database, not the server address or port: a unix socket, a TCP address, a pooler and a
  // replica reach the same database by different addresses, and the dry run and the apply may use different URLs.
  const row = rows[0] as { database: string; oid: string };
  const hash = createHash('sha256').update(`${row.database}|${row.oid}`).digest('hex').slice(0, 8);
  return { hash, database: row.database };
}

/** One short value that stands for "these rows, these values, this database". */
function planFingerprint(script: string, kind: RollbackFile['kind'], target: string, changes: PreparedChange[]): string {
  // In plan order, not sorted: the apply and the restore run in this order, so the reviewed order is part of the plan.
  const rows = toRollbackChanges(changes).map((change) => canonicalize(change as unknown as EncodedValue));
  return createHash('sha256').update(JSON.stringify([script, kind, target, rows])).digest('hex').slice(0, 12);
}

async function runReadOnly<T>(database: Database, work: (executor: DbExecutor) => Promise<T>): Promise<T> {
  return database.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    await tx.execute(sql`SET LOCAL search_path TO public, extensions`);
    await tx.execute(sql`SET LOCAL row_security = off`);
    return work(tx);
  });
}

async function runWrite<T>(database: Database, work: (executor: DbExecutor) => Promise<T>): Promise<T> {
  return database.transaction(
    async (tx) => {
      await tx.execute(sql`SET LOCAL search_path TO public, extensions`);
      await tx.execute(sql`SET LOCAL row_security = off`);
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

/** The row, with every planned "before" value and guard value still in place. Used by both the update and the dry runs. */
function guardCondition(change: PreparedChange) {
  const columns = columnsOf(change.tableDef);
  return and(
    eq(columns.id, change.id),
    ...Object.entries({ ...change.guard, ...change.before }).map(([name, value]) => {
      if (value === null) return isNull(columns[name]);
      return isJsonb(columns[name]) ? jsonbGuard(columns[name], value) : eq(columns[name], value);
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

/** Dry runs: which planned rows would the update's own guard match right now? */
async function matchingRows(executor: DbExecutor, changes: PreparedChange[]): Promise<boolean[]> {
  const flags: boolean[] = [];
  for (const change of changes) {
    const rows = await executor.select({ id: columnsOf(change.tableDef).id }).from(change.tableDef).where(guardCondition(change));
    // Like the apply: a non-unique id aborts instead of reading as a skip.
    if (rows.length > 1) throw new AmbiguousRowError(`the id of a row in "${change.table}" matches more than one row`);
    flags.push(rows.length === 1);
  }
  return flags;
}

interface ApplyResult {
  applied: PreparedChange[];
  skipped: PreparedChange[];
}

/** Guarded updates in the given transaction: applied or skipped-changed-since-plan per row. */
async function applyChanges(executor: DbExecutor, changes: PreparedChange[]): Promise<ApplyResult> {
  const result: ApplyResult = { applied: [], skipped: [] };
  for (const change of changes) {
    const updated = await executor
      .update(change.tableDef)
      .set(setValues(change))
      .where(guardCondition(change))
      .returning({ id: columnsOf(change.tableDef).id });
    // More than one row means `id` is not unique: abort, so that nothing of this run is committed.
    if (updated.length > 1) throw new AmbiguousRowError(`an update on "${change.table}" matched more than one row`);
    (updated.length === 1 ? result.applied : result.skipped).push(change);
  }
  return result;
}

function printCounts(io: DataScriptIO, counts: Record<string, number>): void {
  for (const [name, count] of Object.entries(counts)) io.log(`${name}: ${count}`);
}

function printOutcomes(io: DataScriptIO, prefix: string, changes: PreparedChange[]): void {
  const byOutcome = new Map<string, number>();
  for (const change of changes) {
    if (change.outcome !== undefined) byOutcome.set(change.outcome, (byOutcome.get(change.outcome) ?? 0) + 1);
  }
  for (const [outcome, count] of [...byOutcome].sort()) io.log(`${prefix} ${outcome}: ${count}`);
}

function printIds(io: DataScriptIO, label: string, changes: PreparedChange[]): void {
  const byTable = new Map<string, string[]>();
  for (const change of changes) {
    const ids = byTable.get(change.table);
    if (ids) ids.push(change.id);
    else byTable.set(change.table, [change.id]);
  }
  for (const [table, ids] of byTable) {
    const shown = ids.slice(0, ID_PRINT_CAP);
    io.log(`${label} ${table} ids (${shown.length === ids.length ? 'all' : `first ${ID_PRINT_CAP} of`} ${ids.length}): ${shown.join(', ')}`);
  }
}

function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

function safeErrorSummary(error: unknown): string {
  // Database error text can quote a value ("Key (col)=(value)"), so only the class and the SQLSTATE code are printed.
  const code = errorCode(error);
  const hint = code === '42501' ? '; the role lacks a privilege or is filtered by row level security (it needs BYPASSRLS)' : '';
  return `${error instanceof Error ? error.constructor.name : 'Error'}${code ? ` (code ${code}${hint})` : ''}`;
}

/** Runs one data script. Returns the process exit code; never throws, never exits. */
export async function runDataScript(definition: DataScriptDefinition, io: DataScriptIO): Promise<number> {
  const parsed = parseDataScriptArgs(io.argv);
  if (!parsed.ok) {
    io.error(
      `Usage error: ${parsed.error}. Flags: [--dry-run | --apply --expect-plan <fingerprint>] [--restore <rollback-file> [--all-planned]] [--rollback-dir <dir>]`
    );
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
    if (parsed.expectPlan === undefined) {
      io.error('Refused: --apply needs --expect-plan <fingerprint>, printed by the dry run you reviewed. Nothing was changed.');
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
  const kind: RollbackFile['kind'] = restoreFile ? 'restore' : 'apply';
  const rollbackDir = path.resolve(parsed.rollbackDir ?? io.defaultRollbackDir);
  const writeFile = io.writeRollbackFile ?? writeRollbackFileToDisk;
  const readFile = io.readRollbackFile ?? ((filePath: string) => fs.promises.readFile(filePath, 'utf8'));
  let connection: DataScriptConnection | undefined;
  try {
    io.log(apply ? `APPLY${restoreFile ? ' (restore)' : ''}: ${definition.name}` : `DRY RUN: nothing was written (${definition.name}${restoreFile ? ', restore' : ''})`);
    const now = io.now();

    // A restore reads its files before connecting, so a bad file is refused without a connection.
    let source: { file: RollbackFile; only: Set<string> | undefined } | undefined;
    if (restoreFile) {
      const file = parseRollbackFile(await readFile(restoreFile));
      if (file.script !== definition.name) throw new HarnessUsageError('the rollback file belongs to a different script');
      let only: Set<string> | undefined;
      if (!parsed.allPlanned) {
        let text: string;
        try {
          text = await readFile(appliedFilePath(restoreFile));
        } catch (error) {
          if (errorCode(error) !== 'ENOENT') {
            throw new HarnessUsageError('the applied-rows file next to the rollback file could not be read; fix that (permissions, a directory in its place) and run again');
          }
          throw new HarnessUsageError(
            'there is no applied-rows file next to the rollback file, so it is not known which rows that run changed. Check the rows, then use --all-planned to restore every planned row'
          );
        }
        const appliedFile = parseAppliedFile(text);
        if (appliedFile.script !== file.script || appliedFile.target !== file.target || appliedFile.createdAt !== file.createdAt) {
          throw new HarnessUsageError('the applied-rows file belongs to another run than this rollback file (renamed or copied files?)');
        }
        only = new Set(appliedFile.applied);
      }
      source = { file, only };
    }

    connection = await io.connect(connectionString);
    const database = connection.db;

    // One snapshot for the plan and, in a dry run, for the check of every row against the real guard, so the printed
    // counts and the fingerprint describe the same moment.
    const { changes, unchanged, target, matching } = await runReadOnly(database, async (executor) => {
      const where = await readTarget(executor);
      let prepared: { changes: PreparedChange[]; unchanged: number };
      if (source) {
        if (source.file.target !== where.hash) throw new HarnessUsageError('the rollback file was made on a different database');
        prepared = { changes: changesFromRollbackFile(definition, source.file, source.only), unchanged: 0 };
      } else {
        prepared = prepareChanges(definition, await definition.plan(executor, { now }));
      }
      return { ...prepared, target: where, matching: apply ? [] : await matchingRows(executor, prepared.changes) };
    });

    const fingerprint = planFingerprint(definition.name, kind, target.hash, changes);
    io.log(`Target: ${target.hash} (database ${target.database})`);
    const extra: Record<string, number> = unchanged > 0 ? { 'already-up-to-date': unchanged } : {};
    if (source?.only) {
      const left = source.file.changes.filter((change) => !source.only!.has(refOf(change))).length;
      if (left > 0) extra['not-applied-by-that-run'] = left;
    }

    if (!apply) {
      const matched = changes.filter((_, i) => matching[i]);
      const missed = changes.filter((_, i) => !matching[i]);
      printCounts(io, { planned: matched.length, 'would-skip': missed.length, ...extra });
      printOutcomes(io, 'planned', matched);
      printIds(io, restoreFile ? 'would restore' : 'planned', matched);
      printIds(io, 'would skip', missed);
      io.log(`Plan fingerprint: ${fingerprint}`);
      io.log(`Nothing was written. To apply exactly this plan: --apply --expect-plan ${fingerprint} (with the writer credential).`);
      return EXIT_OK;
    }

    if (fingerprint !== parsed.expectPlan) {
      io.error(
        `Refused: this plan (${fingerprint}) is not the reviewed one (${parsed.expectPlan}): the rows, the values or the database differ. Run the dry run again. Nothing was changed.`
      );
      return EXIT_REFUSED;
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
      kind,
      createdAt: now.toISOString(),
      target: target.hash,
      changes: toRollbackChanges(changes),
    };
    const filePath = path.join(rollbackDir, rollbackFileName(definition.name, kind, now));
    try {
      await writeFile(filePath, serializeRollbackFile(file));
    } catch (error) {
      io.error(`Stopped: the rollback file could not be written (${safeErrorSummary(error)}). Nothing was changed.`);
      return EXIT_FAILURE;
    }
    io.log(`Rollback file: ${filePath}`);

    let result: ApplyResult;
    let updatesFinished = false;
    try {
      result = await runWrite(database, async (executor) => {
        const done = await applyChanges(executor, changes);
        updatesFinished = true;
        return done;
      });
    } catch (error) {
      if (updatesFinished) {
        io.error(
          `Failed: the OUTCOME IS UNKNOWN (${safeErrorSummary(error)}): every update ran, but the commit was not confirmed. Check the rows before running anything. Keep the rollback file; restore it with --all-planned only if they changed.`
        );
        return EXIT_FAILURE;
      }
      const reason = error instanceof AmbiguousRowError ? error.message : safeErrorSummary(error);
      io.error(`Failed: the transaction was rolled back, nothing was changed (${reason}). The rollback file above lists the rows that were planned.`);
      return EXIT_FAILURE;
    }

    printCounts(io, { planned: changes.length, applied: result.applied.length, 'skipped-changed-since-plan': result.skipped.length, ...extra });
    printOutcomes(io, 'applied', result.applied);
    printIds(io, 'applied', result.applied);
    printIds(io, 'skipped', result.skipped);

    const appliedPath = appliedFilePath(filePath);
    try {
      await writeFile(
        appliedPath,
        serializeAppliedFile({ version: ROLLBACK_FILE_VERSION, script: definition.name, target: target.hash, createdAt: file.createdAt, applied: result.applied.map(refOf), skipped: result.skipped.map(refOf) })
      );
    } catch (error) {
      io.error(`The changes are committed, but the applied-rows file could not be written (${safeErrorSummary(error)}). Every applied row follows.`);
      for (const change of result.applied) io.error(`applied ${refOf(change)}`);
      return EXIT_FAILURE;
    }
    io.log(`Applied-rows file: ${appliedPath}`);
    return EXIT_OK;
  } catch (error) {
    if (error instanceof HarnessUsageError || error instanceof RollbackFileError) {
      io.error(`Refused: ${error.message}. Nothing was changed.`);
      return EXIT_REFUSED;
    }
    io.error(`Failed: ${error instanceof AmbiguousRowError ? error.message : safeErrorSummary(error)}. ${apply ? 'No change was committed.' : 'Nothing was written.'}`);
    return EXIT_FAILURE;
  } finally {
    await connection?.close().catch(() => undefined);
  }
}
