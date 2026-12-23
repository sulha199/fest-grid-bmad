/**
 * Story 0.55 (Design Decision 6 and 7) -- the rollback copy of a data script: a versioned JSON file,
 * written (mode 0600, fsynced) before the first update, holding for each changed row its table, id and
 * the before and after values of the changed columns (plus its guard columns and outcome label). The file can hold real event
 * values, so it is git-ignored by default and its contents are never printed.
 *
 * Version 2 (Story 12.1b) adds INSERT entries (`kind: 'insert'`: table, id, the written `values`, the `parent` row guard)
 * for a script that creates rows with ids it made itself. An entry without `kind` is an update exactly as in version 1;
 * versions 1 and 2 are both read, and a version 1 file with an insert entry is malformed.
 *
 * Values must be JSON-safe: null, booleans, finite numbers, strings, arrays and plain objects of those,
 * and `Date` (stored as `{"$date": "<ISO>"}`). Anything else is rejected with a message that names the
 * column but never shows the value.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export const ROLLBACK_FILE_VERSION = 2;
export type RollbackFileVersion = 1 | 2;

export type EncodedValue = null | boolean | number | string | EncodedValue[] | { [key: string]: EncodedValue };

export interface RollbackColumnChange {
  before: EncodedValue;
  after: EncodedValue;
}

export interface RollbackUpdateChange {
  kind?: 'update';
  table: string;
  id: string;
  columns: Record<string, RollbackColumnChange>;
  /** Columns the new value was computed from: checked, never written. */
  guard?: Record<string, EncodedValue>;
  /** A row of ANOTHER table the new value was computed from (Story 11.16 review 2): checked at apply, never written, never used by a restore. */
  sourceGuard?: { table: string; id: string; guard: Record<string, EncodedValue> };
  outcome?: string;
}

/** A row the script inserts: its id was made by the script, so the plan can name it. */
export interface RollbackInsertChange {
  kind: 'insert';
  table: string;
  id: string;
  /** Every non-id column written. */
  values: Record<string, EncodedValue>;
  /** The row the values were computed from; checked inside the insert, never written. */
  parent?: { table: string; id: string; guard: Record<string, EncodedValue> };
  outcome?: string;
}

/** What a restore's own file records for a row it deletes (the rows an apply had inserted): the row as it was expected to be. */
export interface RollbackDeleteChange {
  kind: 'delete';
  table: string;
  id: string;
  values: Record<string, EncodedValue>;
  outcome?: string;
}

export type RollbackChange = RollbackUpdateChange | RollbackInsertChange | RollbackDeleteChange;

export function isInsertChange(change: RollbackChange): change is RollbackInsertChange {
  return change.kind === 'insert';
}

export function isUpdateChange(change: RollbackChange): change is RollbackUpdateChange {
  return change.kind === undefined || change.kind === 'update';
}

export interface RollbackFile {
  version: RollbackFileVersion;
  script: string;
  kind: 'apply' | 'restore';
  createdAt: string;
  /** Hash of the database the file was made on; a restore refuses another one. */
  target: string;
  changes: RollbackChange[];
}

/** Written after the commit: which planned rows (`table:id`) were updated, and which were skipped. */
export interface AppliedFile {
  version: RollbackFileVersion;
  /** Script, database hash and creation time of the rollback file this one belongs to; a restore refuses a mismatch. */
  script: string;
  target: string;
  createdAt: string;
  applied: string[];
  skipped: string[];
}

export class RollbackFileError extends Error {}

export function encodeValue(value: unknown, where: string): EncodedValue {
  if (value === null) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RollbackFileError(`${where}: a non-finite number is not supported`);
    return value;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new RollbackFileError(`${where}: an invalid Date is not supported`);
    return { $date: value.toISOString() };
  }
  if (Array.isArray(value)) return value.map((item) => encodeValue(item, where));
  if (typeof value === 'object' && value !== undefined) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new RollbackFileError(`${where}: only plain objects are supported`);
    const out: { [key: string]: EncodedValue } = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (key === '$date') throw new RollbackFileError(`${where}: an object key named "$date" is reserved`);
      out[key] = encodeValue(item, where);
    }
    return out;
  }
  throw new RollbackFileError(`${where}: a value of type ${typeof value} is not supported`);
}

export function decodeValue(value: EncodedValue): unknown {
  if (Array.isArray(value)) return value.map(decodeValue);
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 1 && keys[0] === '$date' && typeof value.$date === 'string') return new Date(value.$date);
    return Object.fromEntries(keys.map((key) => [key, decodeValue(value[key])]));
  }
  return value;
}

/** Key-sorted JSON of an encoded value: equal values give equal strings. */
export function canonicalize(value: EncodedValue): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseInsertEntry(entry: Record<string, unknown>, index: number, version: RollbackFileVersion): RollbackInsertChange | RollbackDeleteChange {
  const where = `change #${index + 1}`;
  if (version < 2) throw new RollbackFileError(`${where} is an insert or delete, which a version 1 file cannot hold`);
  if (!isRecord(entry.values) || Object.keys(entry.values).length === 0) throw new RollbackFileError(`${where} has no values`);
  let parent: RollbackInsertChange['parent'];
  if (entry.kind === 'delete') {
    if (entry.parent !== undefined) throw new RollbackFileError(`${where} has a malformed parent`);
  } else if (entry.parent !== undefined) {
    const raw = entry.parent;
    if (!isRecord(raw) || typeof raw.table !== 'string' || typeof raw.id !== 'string' || !isRecord(raw.guard)) throw new RollbackFileError(`${where} has a malformed parent`);
    parent = { table: raw.table, id: raw.id, guard: raw.guard as Record<string, EncodedValue> };
  }
  return {
    kind: entry.kind as 'insert' | 'delete',
    table: entry.table as string,
    id: entry.id as string,
    values: entry.values as Record<string, EncodedValue>,
    ...(parent ? { parent } : {}),
    ...(entry.outcome !== undefined ? { outcome: entry.outcome as string } : {}),
  } as RollbackInsertChange | RollbackDeleteChange;
}

/** Parses and validates a rollback file's text. Error messages never contain a value from the file. */
export function parseRollbackFile(text: string): RollbackFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RollbackFileError('the rollback file is not valid JSON');
  }
  if (!isRecord(raw)) throw new RollbackFileError('the rollback file is not an object');
  if (raw.version !== 1 && raw.version !== 2) throw new RollbackFileError('unsupported rollback file version (expected 1 or 2)');
  const version: RollbackFileVersion = raw.version;
  if (typeof raw.script !== 'string' || raw.script === '') throw new RollbackFileError('the rollback file has no script name');
  if (raw.kind !== 'apply' && raw.kind !== 'restore') throw new RollbackFileError('the rollback file has an unknown kind');
  if (typeof raw.createdAt !== 'string') throw new RollbackFileError('the rollback file has no creation time');
  if (typeof raw.target !== 'string' || raw.target === '') throw new RollbackFileError('the rollback file does not name its database');
  if (!Array.isArray(raw.changes)) throw new RollbackFileError('the rollback file has no changes list');
  const changes: RollbackChange[] = raw.changes.map((entry: unknown, index: number) => {
    if (!isRecord(entry) || typeof entry.table !== 'string' || typeof entry.id !== 'string') throw new RollbackFileError(`change #${index + 1} is malformed`);
    if (entry.outcome !== undefined && typeof entry.outcome !== 'string') throw new RollbackFileError(`change #${index + 1} has a malformed outcome`);
    if (entry.kind !== undefined && entry.kind !== 'update' && entry.kind !== 'insert' && entry.kind !== 'delete') throw new RollbackFileError(`change #${index + 1} has an unknown kind`);
    if (entry.kind === 'insert' || entry.kind === 'delete') return parseInsertEntry(entry, index, version);
    if (!isRecord(entry.columns)) throw new RollbackFileError(`change #${index + 1} is malformed`);
    const columns: Record<string, RollbackColumnChange> = {};
    for (const [column, change] of Object.entries(entry.columns)) {
      if (!isRecord(change) || !('before' in change) || !('after' in change)) {
        throw new RollbackFileError(`change #${index + 1}, column ${column}: before and after are required`);
      }
      columns[column] = { before: change.before as EncodedValue, after: change.after as EncodedValue };
    }
    if (Object.keys(columns).length === 0) throw new RollbackFileError(`change #${index + 1} has no columns`);
    if (entry.guard !== undefined && !isRecord(entry.guard)) throw new RollbackFileError(`change #${index + 1} has a malformed guard`);
    let sourceGuard: RollbackUpdateChange['sourceGuard'];
    if (entry.sourceGuard !== undefined) {
      const raw = entry.sourceGuard;
      if (!isRecord(raw) || typeof raw.table !== 'string' || typeof raw.id !== 'string' || !isRecord(raw.guard)) throw new RollbackFileError(`change #${index + 1} has a malformed source guard`);
      sourceGuard = { table: raw.table, id: raw.id, guard: raw.guard as Record<string, EncodedValue> };
    }
    return {
      table: entry.table,
      id: entry.id,
      columns,
      ...(entry.guard !== undefined ? { guard: entry.guard as Record<string, EncodedValue> } : {}),
      ...(sourceGuard ? { sourceGuard } : {}),
      ...(entry.outcome !== undefined ? { outcome: entry.outcome } : {}),
    };
  });
  return { version, script: raw.script, kind: raw.kind, createdAt: raw.createdAt, target: raw.target, changes };
}

export function appliedFilePath(rollbackFilePath: string): string {
  return `${rollbackFilePath.replace(/\.json$/, '')}.applied.json`;
}

export function serializeAppliedFile(file: AppliedFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

export function parseAppliedFile(text: string): AppliedFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new RollbackFileError('the applied-rows file is not valid JSON');
  }
  const isList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');
  if (
    !isRecord(raw) || (raw.version !== 1 && raw.version !== 2) || !isList(raw.applied) || !isList(raw.skipped) ||
    typeof raw.script !== 'string' || typeof raw.target !== 'string' || typeof raw.createdAt !== 'string'
  ) {
    throw new RollbackFileError('the applied-rows file is malformed');
  }
  return { version: raw.version, script: raw.script, target: raw.target, createdAt: raw.createdAt, applied: raw.applied, skipped: raw.skipped };
}

export function serializeRollbackFile(file: RollbackFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** `<script>-<apply|restore>-<UTC timestamp>.json`; the script name is reduced to a safe file-name part. */
export function rollbackFileName(script: string, kind: RollbackFile['kind'], now: Date): string {
  const safe = script.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'script';
  const stamp = now.toISOString().replace(/[:]/g, '').replace('.', '-');
  return `${safe}-${kind}-${stamp}.json`;
}

export type RollbackSink = (filePath: string, contents: string) => Promise<void>;

/**
 * The default sink: creates the directory (0700), writes the file exclusively (`wx`, so an existing
 * file, such as the one a restore reads, is never overwritten) with mode 0600, fsyncs, closes. A
 * partial file is removed when the write fails. Windows has no POSIX modes: there the file gets the folder's
 * permissions, so keep the rollback folder in a place only the operator can read.
 */
export const writeRollbackFileToDisk: RollbackSink = async (filePath, contents) => {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const handle = await fs.promises.open(filePath, 'wx', 0o600);
  try {
    await handle.writeFile(contents, 'utf8');
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => undefined);
    await fs.promises.rm(filePath, { force: true }).catch(() => undefined);
    throw error;
  }
  await handle.close();
};
