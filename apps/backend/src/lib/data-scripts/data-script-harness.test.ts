import test from 'node:test';
import * as assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray, like, sql } from 'drizzle-orm';
import { integer, json, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import * as schema from '@festgrid/database';
import { events, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import {
  EXIT_FAILURE,
  EXIT_OK,
  EXIT_REFUSED,
  WRITER_ENV_VAR,
  parseDataScriptArgs,
  readWriterCredential,
  runDataScript,
  type DataScriptConnection,
  type DataScriptDefinition,
  type DataScriptIO,
  type PlannedChange,
  type PlannedUpdate,
} from './data-script-harness.js';
import { appliedFilePath, parseAppliedFile, parseRollbackFile, type RollbackUpdateChange } from './rollback-file.js';

/**
 * Story 0.55 -- the data-script harness, on the LOCAL database only. Every run uses a synthetic
 * environment: the "connection strings" are made-up markers that the injected connection factory maps
 * to the local test database, so no real credential is read, and a marker that reaches the output
 * would be caught. Fixtures are made up (2033, name prefix), and every row, file and directory the
 * tests create is removed afterwards.
 */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const READ_MARKER = 'synthetic-read-connection-marker';
const WRITER_MARKER = 'synthetic-writer-connection-marker';
const PREFIX = 'data-script-harness ';
const BEFORE_CAPTION = 'CAPTION-LIKE-BEFORE-MARKER';
const AFTER_CAPTION = 'CAPTION-LIKE-AFTER-MARKER';
const NEW_END_DATE = '2034-05-05';
const DETAILS_MARKER = 'LOCATION-DETAILS-MARKER';
const BASE_TIME = Date.parse('2033-03-10T17:30:00.000Z');

type Snapshot = { id: string; title: string | null; eventEndDate: string | null; slug: string }[];

test('parseDataScriptArgs and readWriterCredential', async (t) => {
  await t.test('no flag is a dry run; --apply is apply; --restore and --rollback-dir take a value', () => {
    const defaults = { ok: true, restoreFile: undefined, rollbackDir: undefined, expectPlan: undefined, allPlanned: false };
    assert.deepStrictEqual(parseDataScriptArgs([]), { ...defaults, mode: 'dry-run' });
    assert.deepStrictEqual(parseDataScriptArgs(['--dry-run']), { ...defaults, mode: 'dry-run' });
    assert.deepStrictEqual(parseDataScriptArgs(['--apply', '--restore', 'a.json', '--rollback-dir=out', '--expect-plan', 'abc', '--all-planned']), {
      ok: true, mode: 'apply', restoreFile: 'a.json', rollbackDir: 'out', expectPlan: 'abc', allPlanned: true,
    });
  });

  await t.test('--apply with --dry-run, an unknown flag, a stray argument and a missing value are usage errors', () => {
    for (const argv of [['--apply', '--dry-run'], ['--force'], ['stray'], ['--restore'], ['--rollback-dir', '--apply'], ['--apply=yes'], ['--all-planned'], ['--expect-plan']]) {
      assert.strictEqual(parseDataScriptArgs(argv).ok, false, argv.join(' '));
    }
  });

  await t.test('a flag given twice, and --expect-plan without --apply, are usage errors', () => {
    for (const argv of [['--restore', 'a', '--restore', 'b'], ['--rollback-dir', 'a', '--rollback-dir=b'], ['--apply', '--expect-plan', 'a', '--expect-plan', 'b'], ['--expect-plan', 'abc'], ['--apply', '--apply'], ['--dry-run', '--dry-run']]) {
      assert.strictEqual(parseDataScriptArgs(argv).ok, false, argv.join(' '));
    }
  });

  await t.test('the writer credential is missing or blank unless a non-blank value is present', () => {
    assert.strictEqual(readWriterCredential({}), undefined);
    assert.strictEqual(readWriterCredential({ [WRITER_ENV_VAR]: '' }), undefined);
    assert.strictEqual(readWriterCredential({ [WRITER_ENV_VAR]: '  \t ' }), undefined);
    assert.strictEqual(readWriterCredential({ DATABASE_URL: 'x' }), undefined, 'DATABASE_URL is never a fallback');
    assert.strictEqual(readWriterCredential({ [WRITER_ENV_VAR]: 'value' }), 'value');
  });
});

test('the data-script harness (local database)', async (t) => {
  const tempDirs: string[] = [];
  const output: string[] = [];
  let eventId = '';
  let ids: string[] = [];
  let clock = 0;

  function tempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-script-harness-'));
    tempDirs.push(dir);
    return dir;
  }

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const [event] = await db.insert(events).values({ eventName: `${PREFIX}fixture`, location: 'Test City' }).returning();
  eventId = event.id;
  const inserted = await db
    .insert(schedules)
    .values([1, 2, 3].map((n) => ({ eventId, isMainSchedule: n === 1, eventStartDate: '2033-04-01', eventEndDate: '2033-04-02', title: `${BEFORE_CAPTION}-${n}` })))
    .returning({ id: schedules.id });
  ids = inserted.map((row) => row.id).sort();

  t.after(async () => {
    await db.delete(events).where(eq(events.id, eventId));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
    const left = await db.select({ id: schedules.id }).from(schedules).where(eq(schedules.eventId, eventId));
    assert.strictEqual(left.length, 0, 'fixture schedules are removed with their event');
  });

  async function snapshot(): Promise<Snapshot> {
    return db
      .select({ id: schedules.id, title: schedules.title, eventEndDate: schedules.eventEndDate, slug: schedules.slug })
      .from(schedules)
      .where(inArray(schedules.id, ids))
      .orderBy(schedules.id);
  }

  interface DefinitionOptions {
    /** Runs inside the plan step, after the rows were read (used to edit a row between plan and apply, or to try a write). */
    afterRead?: (executor: Parameters<DataScriptDefinition['plan']>[0]) => Promise<void>;
    transform?: (changes: PlannedChange[]) => PlannedChange[];
  }

  function makeDefinition(options: DefinitionOptions = {}): DataScriptDefinition {
    return {
      name: 'test-shift-end-date',
      tables: { schedules },
      async plan(executor) {
        const rows = await executor
          .select({ id: schedules.id, title: schedules.title, eventEndDate: schedules.eventEndDate })
          .from(schedules)
          .where(inArray(schedules.id, ids))
          .orderBy(schedules.id);
        await options.afterRead?.(executor);
        const changes: PlannedChange[] = rows.map((row) => ({
          table: 'schedules',
          id: row.id,
          before: { eventEndDate: row.eventEndDate, title: row.title },
          after: { eventEndDate: NEW_END_DATE, title: `${AFTER_CAPTION}-${row.id.slice(0, 4)}` },
        }));
        return options.transform ? options.transform(changes) : changes;
      },
    };
  }

  interface RunResult {
    code: number;
    out: string[];
    err: string[];
    connectCalls: string[];
  }

  interface RunOptions {
    env?: Record<string, string | undefined>;
    definition?: DataScriptDefinition;
    /** What the reviewing dry run uses; set it when `definition` edits rows between plan and apply. */
    reviewDefinition?: DataScriptDefinition;
    rollbackDir?: string;
    io?: Partial<DataScriptIO>;
    neverConnect?: boolean;
  }

  /** Like an operator: an `--apply` is preceded by the dry run whose fingerprint it passes on. */
  async function run(argv: string[], opts: RunOptions = {}): Promise<RunResult> {
    if (!argv.includes('--apply') || argv.includes('--expect-plan') || argv.includes('--dry-run') || opts.neverConnect) return runOnce(argv, opts);
    const review = await runOnce(argv.filter((arg) => arg !== '--apply'), { ...opts, definition: opts.reviewDefinition ?? opts.definition });
    // A review that was refused gives no fingerprint; a made-up one lets the apply reach its own validation.
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) ?? '000000000000';
    return runOnce([...argv, '--expect-plan', fingerprint], opts);
  }

  async function runOnce(argv: string[], opts: RunOptions): Promise<RunResult> {
    const out: string[] = [];
    const err: string[] = [];
    const connectCalls: string[] = [];
    const io: DataScriptIO = {
      argv,
      env: opts.env ?? { DATABASE_URL: READ_MARKER, [WRITER_ENV_VAR]: WRITER_MARKER },
      async connect(connectionString: string): Promise<DataScriptConnection> {
        if (opts.neverConnect) assert.fail('a connection was opened although the run had to be refused first');
        connectCalls.push(connectionString === WRITER_MARKER ? 'writer' : connectionString === READ_MARKER ? 'read' : 'unknown');
        const client = postgres(LOCAL_URL, { max: 1, prepare: false });
        return { db: drizzle(client, { schema }), close: () => client.end() };
      },
      now: () => new Date(BASE_TIME + 1000 * clock++),
      log: (line) => out.push(line),
      error: (line) => err.push(line),
      defaultRollbackDir: opts.rollbackDir ?? path.join(tempDir(), 'default-rollback'),
      ...opts.io,
    };
    const code = await runDataScript(opts.definition ?? makeDefinition(), io);
    output.push(...out, ...err);
    return { code, out, err, connectCalls };
  }

  /** The rollback files only (each apply also leaves an `.applied.json`). */
  function filesIn(dir: string): string[] {
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => !name.endsWith('.applied.json')).sort() : [];
  }

  // (a), (b)
  await t.test('--apply without the writer credential is refused before any connection or file', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const before = await snapshot();
    const result = await run(['--apply', '--rollback-dir', dir], { env: { DATABASE_URL: READ_MARKER }, neverConnect: true });
    assert.strictEqual(result.code, EXIT_REFUSED);
    assert.ok(result.err.join('\n').includes(WRITER_ENV_VAR), 'the message names the variable');
    assert.ok(!fs.existsSync(dir));
    assert.deepStrictEqual(await snapshot(), before);
  });

  await t.test('a blank writer credential is refused like a missing one', async () => {
    const dir = path.join(tempDir(), 'rollback');
    for (const blank of ['', '   ']) {
      const result = await run(['--apply', '--rollback-dir', dir], { env: { DATABASE_URL: READ_MARKER, [WRITER_ENV_VAR]: blank }, neverConnect: true });
      assert.strictEqual(result.code, EXIT_REFUSED);
      assert.ok(result.err.join('\n').includes(WRITER_ENV_VAR));
    }
    assert.ok(!fs.existsSync(dir));
  });

  await t.test('--restore --apply without the credential is refused before reading the file or connecting', async () => {
    const result = await run(['--apply', '--restore', path.join(tempDir(), 'missing.json')], { env: { DATABASE_URL: READ_MARKER }, neverConnect: true });
    assert.strictEqual(result.code, EXIT_REFUSED);
  });

  await t.test('--apply together with --dry-run, or an unknown flag, is a usage error with no connection', async () => {
    assert.strictEqual((await run(['--apply', '--dry-run'], { neverConnect: true })).code, EXIT_REFUSED);
    assert.strictEqual((await run(['--wat'], { neverConnect: true })).code, EXIT_REFUSED);
  });

  await t.test('a dry run needs no writer credential and --apply never uses DATABASE_URL', async () => {
    const dry = await run([], { env: { DATABASE_URL: READ_MARKER } });
    assert.strictEqual(dry.code, EXIT_OK);
    assert.deepStrictEqual(dry.connectCalls, ['read']);
    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--rollback-dir', dir], { definition: makeDefinition({ transform: () => [] }) });
    assert.strictEqual(applied.code, EXIT_OK);
    assert.deepStrictEqual(applied.connectCalls, ['writer']);
  });

  // (c)
  await t.test('a dry run writes nothing: rows unchanged, no rollback file, and the database refuses a write inside it', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const before = await snapshot();
    let writeAttempt: { failed: boolean; code?: string } = { failed: false };
    const definition = makeDefinition({
      afterRead: async (executor) => {
        try {
          // A savepoint keeps the failed statement from aborting the whole dry-run transaction.
          const nested = executor as unknown as { transaction: (fn: (tx: typeof db) => Promise<void>) => Promise<void> };
          await nested.transaction(async (tx) => {
            await tx.update(schedules).set({ title: 'attempted write' }).where(eq(schedules.id, ids[0]));
          });
        } catch (error) {
          const cause = (error as { cause?: { code?: string }; code?: string });
          writeAttempt = { failed: true, code: cause.cause?.code ?? cause.code };
        }
      },
    });
    const result = await run([], { definition, rollbackDir: dir });
    assert.strictEqual(result.code, EXIT_OK);
    assert.ok(result.out.some((line) => line.startsWith('DRY RUN: nothing was written')));
    assert.ok(result.out.includes('planned: 3'));
    assert.deepStrictEqual(await snapshot(), before);
    assert.ok(!fs.existsSync(dir), 'no rollback directory or file');
    assert.strictEqual(writeAttempt.failed, true, 'the write attempted inside the dry run failed');
    assert.strictEqual(writeAttempt.code, '25006', 'it failed at the database (read_only_sql_transaction)');
  });

  // (d)
  await t.test('rollback round trip: apply changes the rows, the file holds before and after, restore (dry run, then apply) puts every row back', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const original = await snapshot();

    const applied = await run(['--apply', '--rollback-dir', dir]);
    assert.strictEqual(applied.code, EXIT_OK);
    assert.ok(applied.out.includes('applied: 3'));
    const changed = await snapshot();
    assert.ok(changed.every((row) => row.eventEndDate === NEW_END_DATE && row.title?.startsWith(AFTER_CAPTION)));

    const [applyFileName] = filesIn(dir);
    assert.strictEqual(filesIn(dir).length, 1);
    assert.ok(applied.out.some((line) => line === `Rollback file: ${path.join(dir, applyFileName)}`), 'the path is printed');
    const applyFilePath = path.join(dir, applyFileName);
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(applyFilePath).mode & 0o777, 0o600);
    assert.deepStrictEqual(parseAppliedFile(fs.readFileSync(appliedFilePath(applyFilePath), 'utf8')).applied.sort(), ids.map((id) => `schedules:${id}`));
    const applyFileText = fs.readFileSync(applyFilePath, 'utf8');
    const file = parseRollbackFile(applyFileText);
    assert.strictEqual(file.script, 'test-shift-end-date');
    assert.strictEqual(file.kind, 'apply');
    assert.deepStrictEqual(file.changes.map((change) => change.id).sort(), ids);
    for (const change of file.changes as RollbackUpdateChange[]) {
      const row = original.find((candidate) => candidate.id === change.id)!;
      assert.deepStrictEqual(change.columns.eventEndDate, { before: row.eventEndDate, after: NEW_END_DATE });
      assert.strictEqual(change.columns.title.before, row.title);
      assert.ok(String(change.columns.title.after).startsWith(AFTER_CAPTION));
    }

    const restoreDry = await run(['--restore', applyFilePath], { rollbackDir: dir });
    assert.strictEqual(restoreDry.code, EXIT_OK);
    assert.ok(restoreDry.out.includes('planned: 3'));
    assert.ok(restoreDry.out.includes('would-skip: 0'));
    assert.deepStrictEqual(await snapshot(), changed, 'the restore dry run wrote nothing');
    assert.strictEqual(filesIn(dir).length, 1, 'and no rollback file');

    const restored = await run(['--apply', '--restore', applyFilePath, '--rollback-dir', dir]);
    assert.strictEqual(restored.code, EXIT_OK);
    assert.ok(restored.out.includes('applied: 3'));
    assert.deepStrictEqual(await snapshot(), original, 'every row is back to its original values');
    assert.strictEqual(filesIn(dir).length, 2, 'the restore wrote its own rollback file');
    assert.strictEqual(fs.readFileSync(applyFilePath, 'utf8'), applyFileText, 'and left the old one untouched');
    const restoreFileName = filesIn(dir).find((name) => name !== applyFileName)!;
    assert.strictEqual(parseRollbackFile(fs.readFileSync(path.join(dir, restoreFileName), 'utf8')).kind, 'restore');

    // The restore can itself be undone.
    const undone = await run(['--apply', '--restore', path.join(dir, restoreFileName), '--rollback-dir', dir]);
    assert.strictEqual(undone.code, EXIT_OK);
    assert.deepStrictEqual(await snapshot(), changed);
    const putBack = await run(['--apply', '--restore', applyFilePath, '--rollback-dir', dir]);
    assert.strictEqual(putBack.code, EXIT_OK);
    assert.deepStrictEqual(await snapshot(), original);
  });

  // (e)
  await t.test('per-row guard on apply: a row edited between plan and apply is skipped and counted, never overwritten', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const original = await snapshot();
    const definition = makeDefinition({
      afterRead: async () => {
        await db.update(schedules).set({ title: 'EDITED-SINCE-PLAN' }).where(eq(schedules.id, ids[1]));
      },
    });
    const result = await run(['--apply', '--rollback-dir', dir], { definition, reviewDefinition: makeDefinition() });
    assert.strictEqual(result.code, EXIT_OK);
    assert.ok(result.out.includes('applied: 2'));
    assert.ok(result.out.includes('skipped-changed-since-plan: 1'));
    const after = await snapshot();
    assert.strictEqual(after[1].title, 'EDITED-SINCE-PLAN', 'the edited row keeps its edit');
    assert.strictEqual(after[1].eventEndDate, original[1].eventEndDate);
    assert.strictEqual(after[0].eventEndDate, NEW_END_DATE);
    assert.strictEqual(after[2].eventEndDate, NEW_END_DATE);
    // put the fixture back for the next test
    await db.update(schedules).set({ title: original[1].title }).where(eq(schedules.id, ids[1]));
    const [fileName] = filesIn(dir);
    const restoreAll = await run(['--apply', '--restore', path.join(dir, fileName), '--rollback-dir', dir]);
    assert.strictEqual(restoreAll.code, EXIT_OK);
    assert.ok(restoreAll.out.includes('applied: 2') && restoreAll.out.includes('not-applied-by-that-run: 1'));
    assert.deepStrictEqual(await snapshot(), original);
  });

  await t.test('per-row guard on restore: a row edited after the apply is skipped and counted, never overwritten', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const original = await snapshot();
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir])).code, EXIT_OK);
    const [fileName] = filesIn(dir);
    await db.update(schedules).set({ title: 'EDITED-AFTER-APPLY' }).where(eq(schedules.id, ids[2]));

    const dry = await run(['--restore', path.join(dir, fileName)]);
    assert.ok(dry.out.includes('planned: 2'));
    assert.ok(dry.out.includes('would-skip: 1'));

    const restored = await run(['--apply', '--restore', path.join(dir, fileName), '--rollback-dir', dir]);
    assert.strictEqual(restored.code, EXIT_OK);
    assert.ok(restored.out.includes('applied: 2'));
    assert.ok(restored.out.includes('skipped-changed-since-plan: 1'));
    const after = await snapshot();
    assert.strictEqual(after[2].title, 'EDITED-AFTER-APPLY');
    assert.strictEqual(after[2].eventEndDate, NEW_END_DATE, 'the skipped row was not touched');
    assert.deepStrictEqual(after.slice(0, 2), original.slice(0, 2));
    await db.update(schedules).set({ title: original[2].title, eventEndDate: original[2].eventEndDate }).where(eq(schedules.id, ids[2]));
    assert.deepStrictEqual(await snapshot(), original);
  });

  // (f)
  await t.test('a failed rollback-file write stops the run with no data change', async () => {
    const original = await snapshot();
    const throwing = await run(['--apply'], {
      io: {
        writeRollbackFile: async () => {
          throw new Error(`disk full ${BEFORE_CAPTION}`);
        },
      },
    });
    assert.strictEqual(throwing.code, EXIT_FAILURE);
    assert.deepStrictEqual(await snapshot(), original);

    // The real sink too: a "directory" that sits under a regular file cannot be created.
    const blocker = path.join(tempDir(), 'a-file');
    fs.writeFileSync(blocker, 'x');
    const real = await run(['--apply', '--rollback-dir', path.join(blocker, 'sub')]);
    assert.strictEqual(real.code, EXIT_FAILURE);
    assert.ok(real.err.join('\n').includes('rollback file could not be written'));
    assert.deepStrictEqual(await snapshot(), original);
  });

  // (g)
  await t.test('a failure inside the transaction rolls every update back', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const original = await snapshot();
    // The first update is valid; the second sets a slug to another row's slug (unique violation).
    const definition = makeDefinition({
      transform: (changes) => [
        changes[0],
        { table: 'schedules', id: ids[1], before: { slug: original[1].slug }, after: { slug: original[2].slug } },
      ],
    });
    const result = await run(['--apply', '--rollback-dir', dir], { definition });
    assert.strictEqual(result.code, EXIT_FAILURE);
    assert.ok(result.err.join('\n').includes('rolled back'));
    assert.deepStrictEqual(await snapshot(), original, 'the first, valid update was rolled back too');
    assert.strictEqual(filesIn(dir).length, 1, 'the rollback file exists, written before the first update');
  });

  // plan validation
  await t.test('a plan naming an undeclared table, an id column, an unknown column or an unsupported value is refused with no write', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const original = await snapshot();
    const bad: PlannedChange[][] = [
      [{ table: 'events', id: ids[0], before: { eventName: 'a' }, after: { eventName: 'b' } }],
      [{ table: 'schedules', id: ids[0], before: { id: ids[0] }, after: { id: ids[1] } }],
      [{ table: 'schedules', id: ids[0], before: { nope: 1 }, after: { nope: 2 } }],
      [{ table: 'schedules', id: ids[0], before: { title: 'a' }, after: { title: (() => 'x') as unknown } }],
      [{ table: 'schedules', id: ids[0], before: { title: 'a' }, after: {} }],
      [
        { table: 'schedules', id: ids[0], before: { title: 'a' }, after: { title: 'b' } },
        { table: 'schedules', id: ids[0], before: { title: 'a' }, after: { title: 'c' } },
      ],
    ];
    for (const changes of bad) {
      const result = await run(['--apply', '--rollback-dir', dir], { definition: makeDefinition({ transform: () => changes }) });
      assert.strictEqual(result.code, EXIT_REFUSED);
    }
    assert.ok(!fs.existsSync(dir));
    assert.deepStrictEqual(await snapshot(), original);
  });

  await t.test('a planned change that changes nothing is dropped and counted, and writes no file when nothing is left', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const definition = makeDefinition({ transform: (changes) => (changes as PlannedUpdate[]).map((change) => ({ ...change, after: { ...change.before } })) });
    const result = await run(['--apply', '--rollback-dir', dir], { definition });
    assert.strictEqual(result.code, EXIT_OK);
    assert.ok(result.out.includes('already-up-to-date: 3'));
    assert.ok(!fs.existsSync(dir));
  });

  await t.test('a rollback file of another script, or a damaged one, is refused', async () => {
    const dir = tempDir();
    const damaged = path.join(dir, 'damaged.json');
    fs.writeFileSync(damaged, '{ not json');
    assert.strictEqual((await run(['--restore', damaged])).code, EXIT_REFUSED);
    const other = path.join(dir, 'other.json');
    fs.writeFileSync(other, JSON.stringify({ version: 1, script: 'another-script', kind: 'apply', createdAt: new Date(BASE_TIME).toISOString(), target: 'abcd1234', changes: [] }));
    assert.strictEqual((await run(['--restore', other])).code, EXIT_REFUSED);
  });


  // Review decision (Story 0.55): column types the per-row guard supports, and the two it refuses.
  await t.test('a planned change on a timestamp/timestamptz or a json (not jsonb) column is refused at plan time, naming the column and never a value', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const original = await snapshot();
    const jsonTable = pgTable('harness_json_probe', { id: uuid('id').primaryKey(), payload: json('payload') });
    const timestampValue = new Date('2033-06-01T10:20:30.456Z');
    const cases: { column: string; definition: DataScriptDefinition; kind: string }[] = [
      {
        column: 'schedules.updatedAt',
        kind: 'timestamp',
        definition: {
          name: 'test-timestamp-refusal',
          tables: { schedules },
          plan: async () => [{ table: 'schedules', id: ids[0], before: { updatedAt: timestampValue }, after: { updatedAt: new Date('2033-07-02T00:00:00.000Z') } }],
        },
      },
      {
        column: 'schedules.createdAt',
        kind: 'timestamp',
        definition: {
          name: 'test-timestamp-refusal',
          tables: { schedules },
          plan: async () => [{ table: 'schedules', id: ids[0], before: { createdAt: timestampValue }, after: { createdAt: new Date('2033-07-02T00:00:00.000Z') } }],
        },
      },
      {
        column: 'probe.payload',
        kind: 'json',
        definition: {
          name: 'test-json-refusal',
          tables: { probe: jsonTable },
          plan: async () => [{ table: 'probe', id: ids[0], before: { payload: { secret: 'JSON-VALUE-MARKER' } }, after: { payload: { secret: 'JSON-NEW-MARKER' } } }],
        },
      },
    ];
    for (const { column, definition, kind } of cases) {
      for (const argv of [[], ['--apply', '--rollback-dir', dir]]) {
        const result = await run(argv, { definition });
        assert.strictEqual(result.code, EXIT_REFUSED, `${column} ${argv.join(' ')}`);
        const text = result.err.join('\n');
        assert.ok(text.includes(`"${column}"`), 'the error names the column');
        assert.ok(text.includes(kind), 'and the type');
        for (const value of ['2033-06-01', '456', '2033-07-02', 'JSON-VALUE-MARKER', 'JSON-NEW-MARKER']) assert.ok(!text.includes(value), 'a value leaked into the error');
      }
    }
    assert.ok(!fs.existsSync(dir), 'no rollback file');
    assert.deepStrictEqual(await snapshot(), original);
  });

  interface TypeCase {
    type: string;
    column: keyof typeof schedules.$inferSelect;
    start: unknown;
    next: unknown;
    edit: unknown;
  }
  const typeCases: TypeCase[] = [
    { type: 'text', column: 'title', start: 'plain text', next: 'other text', edit: 'edited text' },
    { type: 'date', column: 'eventEndDate', start: '2033-04-02', next: '2033-04-09', edit: '2033-04-20' },
    { type: 'number (double precision)', column: 'latitude', start: -7.25, next: 12.5, edit: 3.75 },
    { type: 'boolean', column: 'isMainSchedule', start: true, next: false, edit: false },
    { type: 'text array', column: 'performers', start: ['perf-a', 'perf-b'], next: ['perf-c'], edit: ['perf-d', 'perf-e'] },
    { type: 'enum', column: 'timezoneStatus', start: 'RESOLVED', next: 'NEEDS_CLARIFICATION', edit: null },
    { type: 'time', column: 'eventStartTime', start: '09:00:00', next: '10:30:00', edit: '11:45:00' },
    { type: 'jsonb (object)', column: 'locationDetails', start: { formattedAddress: `${DETAILS_MARKER} one`, coordinates: { latitude: 1.5, longitude: 2.5 } }, next: { formattedAddress: `${DETAILS_MARKER} two` }, edit: { formattedAddress: `${DETAILS_MARKER} edited` } },
  ];

  function columnDefinition(column: string, next: unknown, afterRead?: () => Promise<void>): DataScriptDefinition {
    return {
      name: 'test-column-type',
      tables: { schedules },
      async plan(executor) {
        const [row] = (await executor.select().from(schedules).where(eq(schedules.id, ids[0]))) as Record<string, unknown>[];
        await afterRead?.();
        return [{ table: 'schedules', id: ids[0], before: { [column]: row[column] }, after: { [column]: next } }];
      },
    };
  }
  async function readColumn(column: string): Promise<unknown> {
    const [row] = (await db.select().from(schedules).where(eq(schedules.id, ids[0]))) as Record<string, unknown>[];
    return row[column];
  }
  async function writeColumn(column: string, value: unknown): Promise<void> {
    await db.update(schedules).set({ [column]: value }).where(eq(schedules.id, ids[0]));
  }

  for (const { type, column, start, next, edit } of typeCases) {
    await t.test(`guard column type ${type}: apply, restore and the guard skipping a changed row`, async () => {
      const dir = path.join(tempDir(), 'rollback');
      // At most one main schedule per event is allowed, so no other fixture row may be main while this one toggles.
      if (column === 'isMainSchedule') await db.update(schedules).set({ isMainSchedule: false }).where(eq(schedules.eventId, eventId));
      await writeColumn(column, start);
      assert.deepStrictEqual(await readColumn(column), start, 'fixture written');

      const applied = await run(['--apply', '--rollback-dir', dir], { definition: columnDefinition(column, next) });
      assert.strictEqual(applied.code, EXIT_OK);
      assert.ok(applied.out.includes('applied: 1'), `${type}: apply`);
      assert.deepStrictEqual(await readColumn(column), next);

      const [fileName] = filesIn(dir);
      const restoreDry = await run(['--restore', path.join(dir, fileName)], { definition: columnDefinition(column, next) });
      assert.ok(restoreDry.out.includes('planned: 1') && restoreDry.out.includes('would-skip: 0'), `${type}: restore dry run`);
      const restored = await run(['--apply', '--restore', path.join(dir, fileName), '--rollback-dir', dir], { definition: columnDefinition(column, next) });
      assert.ok(restored.out.includes('applied: 1'), `${type}: restore`);
      assert.deepStrictEqual(await readColumn(column), start);

      const guarded = await run(['--apply', '--rollback-dir', dir], { definition: columnDefinition(column, next, () => writeColumn(column, edit)), reviewDefinition: columnDefinition(column, next) });
      assert.strictEqual(guarded.code, EXIT_OK);
      assert.ok(guarded.out.includes('skipped-changed-since-plan: 1') && guarded.out.includes('applied: 0'), `${type}: guard skips the changed row`);
      assert.deepStrictEqual(await readColumn(column), edit, 'the edited value was not overwritten');
      await writeColumn(column, start);
      if (column === 'isMainSchedule') assert.strictEqual(await readColumn(column), true);
    });
  }

  // The column Stories 11.16 and 11.21 change. Production holds only jsonb STRINGS (double encoded) there.
  const DETAILS_A = { formattedAddress: `${DETAILS_MARKER} A`, coordinates: { latitude: -7.5, longitude: 110.25 } };
  const DETAILS_B = { formattedAddress: `${DETAILS_MARKER} B`, coordinates: { latitude: 1.25, longitude: 2.5 } };
  const DETAILS_C = { formattedAddress: `${DETAILS_MARKER} C` };
  async function storedForm(): Promise<string | null> {
    const rows = await db.execute(sql`select jsonb_typeof(location_details) as form from schedules where id = ${ids[0]}`);
    return (rows[0] as { form: string | null }).form;
  }
  async function writeRealObject(value: unknown): Promise<void> {
    await db.execute(sql`update schedules set location_details = ${JSON.stringify(value)}::text::jsonb where id = ${ids[0]}`);
  }

  await t.test('schedules.location_details stored as a jsonb string (the application write path): apply to a value and to NULL, guard, restore keep the same form', async () => {
    const dir = path.join(tempDir(), 'rollback');
    await writeColumn('locationDetails', DETAILS_A);
    assert.strictEqual(await storedForm(), 'string', 'the application write path stores a jsonb string');

    // apply to a new value, restore
    const toValue = await run(['--apply', '--rollback-dir', dir], { definition: columnDefinition('locationDetails', DETAILS_B) });
    assert.ok(toValue.out.includes('applied: 1'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_B);
    assert.strictEqual(await storedForm(), 'string');
    let [fileName] = filesIn(dir);
    const restoreValue = await run(['--apply', '--restore', path.join(dir, fileName), '--rollback-dir', dir], { definition: columnDefinition('locationDetails', null) });
    assert.ok(restoreValue.out.includes('applied: 1'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_A);
    assert.strictEqual(await storedForm(), 'string', 'restore returns the same stored form');

    // apply to NULL, restore
    const dirNull = path.join(tempDir(), 'rollback');
    const toNull = await run(['--apply', '--rollback-dir', dirNull], { definition: columnDefinition('locationDetails', null) });
    assert.ok(toNull.out.includes('applied: 1'));
    assert.strictEqual(await readColumn('locationDetails'), null);
    assert.strictEqual(await storedForm(), null, 'a SQL NULL, not a jsonb null');
    [fileName] = filesIn(dirNull);
    const restoreNull = await run(['--apply', '--restore', path.join(dirNull, fileName), '--rollback-dir', dirNull], { definition: columnDefinition('locationDetails', null) });
    assert.ok(restoreNull.out.includes('applied: 1'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_A);
    assert.strictEqual(await storedForm(), 'string');

    // a NULL row is changed to a value, restore puts NULL back
    await writeColumn('locationDetails', null);
    const dirFromNull = path.join(tempDir(), 'rollback');
    assert.ok((await run(['--apply', '--rollback-dir', dirFromNull], { definition: columnDefinition('locationDetails', DETAILS_B) })).out.includes('applied: 1'));
    assert.strictEqual(await storedForm(), 'string');
    [fileName] = filesIn(dirFromNull);
    assert.ok((await run(['--apply', '--restore', path.join(dirFromNull, fileName), '--rollback-dir', dirFromNull], { definition: columnDefinition('locationDetails', null) })).out.includes('applied: 1'));
    assert.strictEqual(await readColumn('locationDetails'), null);
    await writeColumn('locationDetails', DETAILS_A);

    // the guard skips a row changed between plan and apply
    const guarded = await run(['--apply', '--rollback-dir', dir], { definition: columnDefinition('locationDetails', DETAILS_B, () => writeColumn('locationDetails', DETAILS_C)), reviewDefinition: columnDefinition('locationDetails', DETAILS_B) });
    assert.ok(guarded.out.includes('skipped-changed-since-plan: 1') && guarded.out.includes('applied: 0'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_C);
    assert.strictEqual(await storedForm(), 'string');
    await writeColumn('locationDetails', null);
  });

  await t.test('schedules.location_details stored as a real jsonb object: apply, guard and restore keep the object form', async () => {
    const dir = path.join(tempDir(), 'rollback');
    await writeRealObject(DETAILS_A);
    assert.strictEqual(await storedForm(), 'object');
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_A);

    const toValue = await run(['--apply', '--rollback-dir', dir], { definition: columnDefinition('locationDetails', DETAILS_B) });
    assert.ok(toValue.out.includes('applied: 1'), 'the guard matches a real jsonb object');
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_B);
    assert.strictEqual(await storedForm(), 'object', 'a real object stays a real object');
    const [fileName] = filesIn(dir);
    const restoreDry = await run(['--restore', path.join(dir, fileName)], { definition: columnDefinition('locationDetails', null) });
    assert.ok(restoreDry.out.includes('planned: 1') && restoreDry.out.includes('would-skip: 0'));
    const restored = await run(['--apply', '--restore', path.join(dir, fileName), '--rollback-dir', dir], { definition: columnDefinition('locationDetails', null) });
    assert.ok(restored.out.includes('applied: 1'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_A);
    assert.strictEqual(await storedForm(), 'object', 'restore returns the same stored form');

    // apply to NULL: the column is NULL. A NULL carries no form, so restoring from NULL writes the application's
    // string form (production holds no object form); the value is the same.
    const dirNull = path.join(tempDir(), 'rollback');
    assert.ok((await run(['--apply', '--rollback-dir', dirNull], { definition: columnDefinition('locationDetails', null) })).out.includes('applied: 1'));
    assert.strictEqual(await storedForm(), null);
    const [nullFile] = filesIn(dirNull);
    assert.ok((await run(['--apply', '--restore', path.join(dirNull, nullFile), '--rollback-dir', dirNull], { definition: columnDefinition('locationDetails', null) })).out.includes('applied: 1'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_A);
    assert.strictEqual(await storedForm(), 'string');

    // the guard skips an object-form row changed between plan and apply
    await writeRealObject(DETAILS_A);
    const guarded = await run(['--apply', '--rollback-dir', dir], { definition: columnDefinition('locationDetails', DETAILS_B, () => writeRealObject(DETAILS_C)), reviewDefinition: columnDefinition('locationDetails', DETAILS_B) });
    assert.ok(guarded.out.includes('skipped-changed-since-plan: 1') && guarded.out.includes('applied: 0'));
    assert.deepStrictEqual(await readColumn('locationDetails'), DETAILS_C);
    assert.strictEqual(await storedForm(), 'object');
    await writeColumn('locationDetails', null);
  });

  // Layered review of Story 0.55 (2026-11-29): one test per fix.
  const endDateOnly = (options: { guard?: boolean; outcome?: string; afterRead?: () => Promise<void> } = {}): DataScriptDefinition => ({
    name: 'test-review-fixes',
    tables: { schedules },
    async plan(executor) {
      const rows = await executor.select({ id: schedules.id, title: schedules.title, eventEndDate: schedules.eventEndDate }).from(schedules).where(inArray(schedules.id, ids)).orderBy(schedules.id);
      await options.afterRead?.();
      return rows.map((row) => ({
        table: 'schedules',
        id: row.id,
        before: { eventEndDate: row.eventEndDate },
        after: { eventEndDate: NEW_END_DATE },
        ...(options.guard ? { guard: { title: row.title } } : {}),
        ...(options.outcome ? { outcome: options.outcome } : {}),
      }));
    },
  });
  const resetFixtures = async () => {
    for (const [n, id] of ids.entries()) await db.update(schedules).set({ title: `${BEFORE_CAPTION}-r${n}`, eventEndDate: '2033-04-02' }).where(eq(schedules.id, id));
  };
  const fingerprintOf = (result: { out: string[] }) => result.out.find((line) => line.startsWith('Plan fingerprint: '))!.slice('Plan fingerprint: '.length);

  await t.test('apply needs the fingerprint of the reviewed plan, and refuses when the plan changed since', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    const missing = await run(['--apply', '--rollback-dir', dir, '--dry-run'], { neverConnect: true });
    assert.strictEqual(missing.code, EXIT_REFUSED);
    const none = await run(['--apply', '--rollback-dir', dir], { neverConnect: true });
    assert.strictEqual(none.code, EXIT_REFUSED);
    assert.ok(none.err.join('\n').includes('--expect-plan'));

    const review = await run([], { definition: endDateOnly() });
    const fingerprint = fingerprintOf(review);
    assert.strictEqual(fingerprintOf(await run([], { definition: endDateOnly() })), fingerprint, 'the same data gives the same fingerprint');
    await db.update(schedules).set({ eventEndDate: '2033-04-30' }).where(eq(schedules.id, ids[0]));
    const stale = await run(['--apply', '--expect-plan', fingerprint, '--rollback-dir', dir], { definition: endDateOnly() });
    assert.strictEqual(stale.code, EXIT_REFUSED);
    assert.ok(stale.err.join('\n').includes('not the reviewed one'));
    assert.ok(!fs.existsSync(dir), 'no file and no write');
    assert.ok((await snapshot()).slice(1).every((row) => row.eventEndDate === '2033-04-02'));
    await resetFixtures();
  });

  await t.test('restore leaves alone a row the apply skipped, even when that row already holds the planned value', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    const someoneElse = () => db.update(schedules).set({ eventEndDate: NEW_END_DATE }).where(eq(schedules.id, ids[0])).then(() => undefined);
    const applied = await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly({ afterRead: someoneElse }), reviewDefinition: endDateOnly() });
    assert.ok(applied.out.includes('applied: 2') && applied.out.includes('skipped-changed-since-plan: 1'));
    const file = path.join(dir, filesIn(dir)[0]);
    const restored = await run(['--apply', '--restore', file, '--rollback-dir', dir], { definition: endDateOnly() });
    assert.ok(restored.out.includes('applied: 2') && restored.out.includes('not-applied-by-that-run: 1'));
    const after = await snapshot();
    assert.strictEqual(after[0].eventEndDate, NEW_END_DATE, "the other writer's value is kept");
    assert.ok(after.slice(1).every((row) => row.eventEndDate === '2033-04-02'));
    await resetFixtures();
  });

  await t.test('without the applied-rows file a restore is refused unless --all-planned is given', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly() })).code, EXIT_OK);
    const file = path.join(dir, filesIn(dir)[0]);
    fs.rmSync(appliedFilePath(file));
    const refused = await run(['--restore', file], { definition: endDateOnly() });
    assert.strictEqual(refused.code, EXIT_REFUSED);
    assert.ok(refused.err.join('\n').includes('--all-planned'));
    const forced = await run(['--apply', '--restore', file, '--all-planned', '--rollback-dir', dir], { definition: endDateOnly() });
    assert.ok(forced.out.includes('applied: 3'));
    assert.ok((await snapshot()).every((row) => row.eventEndDate === '2033-04-02'));
  });

  await t.test('a restore file made on another database is refused', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly() })).code, EXIT_OK);
    const file = path.join(dir, filesIn(dir)[0]);
    const content = JSON.parse(fs.readFileSync(file, 'utf8')) as { target: string };
    fs.writeFileSync(file, JSON.stringify({ ...content, target: 'ffffffff' }));
    const appliedContent = JSON.parse(fs.readFileSync(appliedFilePath(file), 'utf8')) as object;
    fs.writeFileSync(appliedFilePath(file), JSON.stringify({ ...appliedContent, target: 'ffffffff' }));
    const refused = await run(['--restore', file], { definition: endDateOnly() });
    assert.strictEqual(refused.code, EXIT_REFUSED);
    assert.ok(refused.err.join('\n').includes('different database'));
    await resetFixtures();
  });

  await t.test('a guard column that changed since the plan skips the row; guard columns are never written', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    const editInput = () => db.update(schedules).set({ title: 'EDITED-SINCE-PLAN' }).where(eq(schedules.id, ids[1])).then(() => undefined);
    const result = await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly({ guard: true, afterRead: editInput }), reviewDefinition: endDateOnly({ guard: true }) });
    assert.ok(result.out.includes('applied: 2') && result.out.includes('skipped-changed-since-plan: 1'));
    assert.strictEqual((await snapshot())[1].eventEndDate, '2033-04-02', 'the value computed from the old input is not written');
    const both = await run([], { definition: { name: 'x', tables: { schedules }, plan: async () => [{ table: 'schedules', id: ids[0], before: { title: 'a' }, after: { title: 'b' }, guard: { title: 'a' } }] } });
    assert.strictEqual(both.code, EXIT_REFUSED);
    await resetFixtures();
  });

  await t.test('outcome labels are counted, and a label that is not a short word is refused without being echoed', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    assert.ok((await run([], { definition: endDateOnly({ outcome: 'replaced' }) })).out.includes('planned replaced: 3'));
    assert.ok((await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly({ outcome: 'replaced' }) })).out.includes('applied replaced: 3'));
    const bad = await run([], { definition: endDateOnly({ outcome: 'Jalan Contoh No. 1' }) });
    assert.strictEqual(bad.code, EXIT_REFUSED);
    assert.ok(![...bad.out, ...bad.err].join('\n').includes('Contoh'));
    await resetFixtures();
  });

  await t.test('the dry run reports would-skip for a row its own guard cannot match (spaced double-encoded jsonb)', async () => {
    await db.execute(sql`update schedules set location_details = to_jsonb(${'{ "formattedAddress": "spaced" }'}::text) where id = ${ids[0]}`);
    const result = await run([], { definition: columnDefinition('locationDetails', DETAILS_B) });
    assert.ok(result.out.includes('planned: 0') && result.out.includes('would-skip: 1'));
    await writeColumn('locationDetails', null);
  });

  await t.test('a jsonb value that is already a string, or a scalar, is refused', async () => {
    for (const next of [JSON.stringify(DETAILS_B), 5, true]) {
      const result = await run([], { definition: columnDefinition('locationDetails', next) });
      assert.strictEqual(result.code, EXIT_REFUSED);
      assert.ok(result.err.join('\n').includes('jsonb'));
    }
  });

  await t.test('a lost commit reply is reported as an unknown outcome, not as "nothing was changed"', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    const lostReply: DataScriptIO['connect'] = async () => {
      const client = postgres(LOCAL_URL, { max: 1, prepare: false });
      const real = drizzle(client, { schema });
      const wrapped = {
        transaction: async (work: Parameters<typeof real.transaction>[0], config?: Parameters<typeof real.transaction>[1]) => {
          const value = await real.transaction(work, config);
          if (config) throw new Error('connection reset'); // only the write transaction passes a config
          return value;
        },
      };
      return { db: wrapped as unknown as typeof real, close: () => client.end() };
    };
    const result = await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly(), io: { connect: lostReply } });
    assert.strictEqual(result.code, EXIT_FAILURE);
    assert.ok(result.err.join('\n').includes('OUTCOME IS UNKNOWN'));
    assert.ok(!result.err.join('\n').includes('nothing was changed'));
    await resetFixtures();
  });

  await t.test('restore replays the changes last first, so a value that moved between rows can come back', async () => {
    await db.update(schedules).set({ isMainSchedule: false }).where(eq(schedules.eventId, eventId));
    await db.update(schedules).set({ isMainSchedule: true }).where(eq(schedules.id, ids[0]));
    const move: DataScriptDefinition = {
      name: 'test-move-main',
      tables: { schedules },
      plan: async () => [
        { table: 'schedules', id: ids[0], before: { isMainSchedule: true }, after: { isMainSchedule: false } },
        { table: 'schedules', id: ids[1], before: { isMainSchedule: false }, after: { isMainSchedule: true } },
      ],
    };
    // The review runs before the apply, on the same rows.
    const dir = path.join(tempDir(), 'rollback');
    assert.ok((await run(['--apply', '--rollback-dir', dir], { definition: move })).out.includes('applied: 2'));
    const restored = await run(['--apply', '--restore', path.join(dir, filesIn(dir)[0]), '--rollback-dir', dir], { definition: move });
    assert.strictEqual(restored.code, EXIT_OK);
    assert.ok(restored.out.includes('applied: 2'));
    const [main] = await db.select({ id: schedules.id }).from(schedules).where(sql`${schedules.eventId} = ${eventId} and ${schedules.isMainSchedule}`);
    assert.strictEqual(main.id, ids[0]);
  });

  await t.test('integer, uuid and varchar work; plain timestamp is refused; at most 50 ids are printed', async () => {
    await db.execute(sql`drop table if exists harness_type_probe`);
    await db.execute(sql`create table harness_type_probe (id uuid primary key, amount integer, ref uuid, label varchar(20), seen_at timestamp)`);
    try {
      const probe = pgTable('harness_type_probe', { id: uuid('id').primaryKey(), amount: integer('amount'), ref: uuid('ref'), label: varchar('label', { length: 20 }), seenAt: timestamp('seen_at') });
      await db.execute(sql`insert into harness_type_probe (id, amount, ref, label) select gen_random_uuid(), 1, '00000000-0000-0000-0000-000000000001', 'old' from generate_series(1, 51)`);
      const all: DataScriptDefinition = {
        name: 'test-probe-types',
        tables: { probe },
        async plan(executor) {
          const rows = await executor.select().from(probe).orderBy(probe.id);
          return rows.map((row) => ({
            table: 'probe', id: row.id,
            before: { amount: row.amount, ref: row.ref, label: row.label },
            after: { amount: 2, ref: '00000000-0000-0000-0000-000000000002', label: 'new' },
          }));
        },
      };
      const dir = path.join(tempDir(), 'rollback');
      const applied = await run(['--apply', '--rollback-dir', dir], { definition: all });
      assert.ok(applied.out.includes('applied: 51'));
      const idLine = applied.out.find((line) => line.startsWith('applied probe ids'))!;
      assert.ok(idLine.includes('first 50 of 51'));
      assert.strictEqual(idLine.split(': ')[1].split(', ').length, 50);
      const restored = await run(['--apply', '--restore', path.join(dir, filesIn(dir)[0]), '--rollback-dir', dir], { definition: all });
      assert.ok(restored.out.includes('applied: 51'));
      const plain = await run([], { definition: { name: 'x', tables: { probe }, plan: async () => [{ table: 'probe', id: ids[0], before: { seenAt: null }, after: { seenAt: new Date(BASE_TIME) } }] } });
      assert.strictEqual(plain.code, EXIT_REFUSED);
      assert.ok(plain.err.join('\n').includes('timestamp'));
    } finally {
      await db.execute(sql`drop table if exists harness_type_probe`);
    }
  });

  await t.test('an update that matches more than one row (a duplicate that appeared after the review) aborts the whole run', async () => {
    await db.execute(sql`drop table if exists harness_dupe_probe`);
    await db.execute(sql`create table harness_dupe_probe (id uuid, label text)`);
    try {
      const dupe = pgTable('harness_dupe_probe', { id: uuid('id'), label: text('label') });
      const rowId = '00000000-0000-0000-0000-00000000000a';
      await db.execute(sql`insert into harness_dupe_probe values (${rowId}, 'old')`);
      const definition = (addDuplicate: boolean): DataScriptDefinition => ({
        name: 'test-dupe',
        tables: { dupe },
        plan: async () => {
          if (addDuplicate) await db.execute(sql`insert into harness_dupe_probe values (${rowId}, 'old')`);
          return [{ table: 'dupe', id: rowId, before: { label: 'old' }, after: { label: 'new' } }];
        },
      });
      const dir = path.join(tempDir(), 'rollback');
      const result = await run(['--apply', '--rollback-dir', dir], { definition: definition(true), reviewDefinition: definition(false) });
      assert.strictEqual(result.code, EXIT_FAILURE);
      assert.ok(result.err.join('\n').includes('more than one row'));
      const left = await db.execute(sql`select count(*)::int as n from harness_dupe_probe where label = 'old'`);
      assert.strictEqual((left[0] as { n: number }).n, 2, 'nothing was committed');
    } finally {
      await db.execute(sql`drop table if exists harness_dupe_probe`);
    }
  });

  await t.test('a role that row level security would filter gets an error, not an empty plan', async () => {
    const role = `harness_rls_probe_${process.pid}`;
    await db.execute(sql.raw(`create role ${role}`));
    try {
      await db.execute(sql.raw(`grant usage on schema public to ${role}`));
      await db.execute(sql.raw(`grant select, update on all tables in schema public to ${role}`));
      const asRole: DataScriptIO['connect'] = async () => {
        const client = postgres(LOCAL_URL, { max: 1, prepare: false });
        await client.unsafe(`set role ${role}`);
        return { db: drizzle(client, { schema }), close: () => client.end() };
      };
      const result = await run([], { definition: endDateOnly(), io: { connect: asRole } });
      assert.strictEqual(result.code, EXIT_FAILURE);
      assert.ok(result.err.join('\n').includes('BYPASSRLS'));
      assert.ok(!result.out.some((line) => line.startsWith('planned')));
    } finally {
      await db.execute(sql.raw(`drop owned by ${role}`));
      await db.execute(sql.raw(`drop role ${role}`));
    }
  });

  await t.test('the runner loads a definition module by path (also on Windows) and says why one cannot load', async () => {
    const dir = tempDir();
    const module = path.join(dir, 'definition.mjs');
    fs.writeFileSync(module, "export const definition = { name: 'runner-smoke', tables: {}, plan: async () => [] };\n");
    const runner = path.resolve(process.cwd(), 'scripts', 'run-data-script.ts');
    const spawn = (target: string) =>
      spawnSync(process.execPath, [require.resolve('tsx/cli'), runner, target], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: LOCAL_URL }, timeout: 120_000 });
    const ok = spawn(module);
    assert.strictEqual(ok.status, 0, ok.stderr);
    assert.ok(ok.stdout.includes('DRY RUN: nothing was written (runner-smoke)'));
    const missing = spawn(path.join(dir, 'nope.mjs'));
    assert.strictEqual(missing.status, EXIT_REFUSED);
    assert.ok(missing.stderr.includes('Could not load the definition module'));
    await resetFixtures();
  });

  // Re-review of PR #277 (claude/0-55-rereview)
  await t.test('the target hash names the database, not the network path to it (socket, TCP and a replica reach one database by different addresses)', async () => {
    const [row] = (await db.execute(sql`select current_database() as name, (select oid::text from pg_database where datname = current_database()) as oid`)) as unknown as { name: string; oid: string }[];
    const expected = createHash('sha256').update(`${row.name}|${row.oid}`).digest('hex').slice(0, 8);
    const result = await run([], { definition: endDateOnly() });
    assert.ok(result.out.includes(`Target: ${expected} (database ${row.name})`), 'the target hash is derived from the database name and oid only');
  });

  await t.test('the fingerprint covers the order of the changes, because the apply and the restore run in that order', async () => {
    const reversed = (): DataScriptDefinition => {
      const base = endDateOnly();
      return { ...base, plan: async (executor, context) => (await base.plan(executor, context)).reverse() };
    };
    const forward = fingerprintOf(await run([], { definition: endDateOnly() }));
    assert.strictEqual(fingerprintOf(await run([], { definition: endDateOnly() })), forward);
    assert.notStrictEqual(fingerprintOf(await run([], { definition: reversed() })), forward, 'same rows in another order is another plan');
  });

  await t.test('the dry run counts come from the snapshot of the plan, and a duplicate id fails the dry run like the apply', async () => {
    await resetFixtures();
    const editAfterRead = () => db.update(schedules).set({ eventEndDate: '2033-04-30' }).where(eq(schedules.id, ids[0])).then(() => undefined);
    const dry = await run([], { definition: endDateOnly({ afterRead: editAfterRead }) });
    assert.ok(dry.out.includes('planned: 3') && dry.out.includes('would-skip: 0'), 'plan and counts describe one moment');
    await resetFixtures();

    await db.execute(sql`drop table if exists harness_dupe_probe`);
    await db.execute(sql`create table harness_dupe_probe (id uuid, label text)`);
    try {
      const dupe = pgTable('harness_dupe_probe', { id: uuid('id'), label: text('label') });
      const rowId = '00000000-0000-0000-0000-00000000000b';
      await db.execute(sql`insert into harness_dupe_probe values (${rowId}, 'old'), (${rowId}, 'old')`);
      const definition: DataScriptDefinition = { name: 'test-dupe-dry', tables: { dupe }, plan: async () => [{ table: 'dupe', id: rowId, before: { label: 'old' }, after: { label: 'new' } }] };
      const result = await run([], { definition });
      assert.strictEqual(result.code, EXIT_FAILURE);
      assert.ok(result.err.join('\n').includes('more than one row'));
      assert.ok(!result.out.some((line) => line.startsWith('Plan fingerprint')));
    } finally {
      await db.execute(sql`drop table if exists harness_dupe_probe`);
    }
  });

  await t.test('the applied-rows file is tied to its rollback file, and an unreadable one is not reported as missing', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly() })).code, EXIT_OK);
    const file = path.join(dir, filesIn(dir)[0]);
    const appliedPath = appliedFilePath(file);
    const original = fs.readFileSync(appliedPath, 'utf8');

    for (const field of ['createdAt', 'target', 'script']) {
      fs.writeFileSync(appliedPath, JSON.stringify({ ...JSON.parse(original), [field]: 'other' }));
      const refused = await run(['--restore', file], { definition: endDateOnly() });
      assert.strictEqual(refused.code, EXIT_REFUSED, field);
      assert.ok(refused.err.join('\n').includes('another run'), field);
    }

    fs.rmSync(appliedPath);
    fs.mkdirSync(appliedPath);
    const unreadable = await run(['--restore', file], { definition: endDateOnly() });
    assert.strictEqual(unreadable.code, EXIT_REFUSED);
    assert.ok(unreadable.err.join('\n').includes('could not be read'));
    assert.ok(!unreadable.err.join('\n').includes('--all-planned'), 'no nudge towards the dangerous flag');
    fs.rmSync(appliedPath, { recursive: true });
    fs.writeFileSync(appliedPath, original);
    assert.strictEqual((await run(['--restore', file], { definition: endDateOnly() })).code, EXIT_OK);
    await resetFixtures();
  });

  await t.test('a restore dry run reports would-skip for a row its guard cannot match', async () => {
    await resetFixtures();
    const dir = path.join(tempDir(), 'rollback');
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir], { definition: endDateOnly() })).code, EXIT_OK);
    await db.update(schedules).set({ eventEndDate: '2033-04-30' }).where(eq(schedules.id, ids[0]));
    const dry = await run(['--restore', path.join(dir, filesIn(dir)[0])], { definition: endDateOnly() });
    assert.ok(dry.out.includes('planned: 2') && dry.out.includes('would-skip: 1'));
    await resetFixtures();
  });

  await t.test('a varchar array column is refused at plan time (only text arrays are verified)', async () => {
    const probe = pgTable('harness_varchar_array_probe', { id: uuid('id').primaryKey(), tags: varchar('tags', { length: 10 }).array() });
    const result = await run([], { definition: { name: 'x', tables: { probe }, plan: async () => [{ table: 'probe', id: ids[0], before: { tags: ['a'] }, after: { tags: ['b'] } }] } });
    assert.strictEqual(result.code, EXIT_REFUSED);
    assert.ok(result.err.join('\n').includes('probe.tags'));
  });

  await t.test('the runner refuses a definition of the wrong shape, and never echoes the text of an import error', async () => {
    const dir = tempDir();
    const runner = path.resolve(process.cwd(), 'scripts', 'run-data-script.ts');
    const spawn = (target: string) =>
      spawnSync(process.execPath, [require.resolve('tsx/cli'), runner, target], { encoding: 'utf8', env: { ...process.env, DATABASE_URL: LOCAL_URL }, timeout: 120_000 });
    const noPlan = path.join(dir, 'no-plan.mjs');
    fs.writeFileSync(noPlan, "export const definition = { name: 'no-plan', tables: {} };\n");
    const shape = spawn(noPlan);
    assert.strictEqual(shape.status, EXIT_REFUSED, shape.stderr);
    assert.ok(shape.stderr.includes('name, tables and a plan function'));
    const throwing = path.join(dir, 'throws.mjs');
    fs.writeFileSync(throwing, "throw new Error('IMPORT-ERROR-TEXT-MARKER');\n");
    const failed = spawn(throwing);
    assert.strictEqual(failed.status, EXIT_REFUSED);
    assert.ok(failed.stderr.includes('Could not load the definition module'));
    assert.ok(!failed.stderr.includes('IMPORT-ERROR-TEXT-MARKER'));
  });

  // (h)
  await t.test('output holds counts and ids, never a column value, a marker or a connection string', async () => {
    const dir = path.join(tempDir(), 'rollback');
    await run([], { rollbackDir: dir });
    await run(['--apply', '--rollback-dir', dir]);
    const all = output.join('\n');
    assert.ok(all.includes('planned:'));
    assert.ok(all.includes(ids[0]), 'ids are printed');
    // The slug values are in the list because test (g) provokes a unique violation whose raw database message quotes them.
    const slugs = (await snapshot()).map((row) => row.slug);
    assert.ok(slugs.length === 3 && slugs.every((slug) => slug.length > 0));
    for (const secret of [BEFORE_CAPTION, AFTER_CAPTION, 'EDITED-SINCE-PLAN', 'EDITED-AFTER-APPLY', NEW_END_DATE, '2033-04-01', '2033-04-02', DETAILS_MARKER, READ_MARKER, WRITER_MARKER, LOCAL_URL, ...slugs]) {
      assert.ok(!all.includes(secret), 'a value or connection string leaked into the output');
    }
    // put the fixture back
    await db.update(schedules).set({ title: `${BEFORE_CAPTION}-x`, eventEndDate: '2033-04-02' }).where(inArray(schedules.id, ids));
  });
});
