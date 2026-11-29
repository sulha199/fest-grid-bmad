import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray, like } from 'drizzle-orm';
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
} from './data-script-harness.js';
import { parseRollbackFile } from './rollback-file.js';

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
const BASE_TIME = Date.parse('2033-03-10T17:30:00.000Z');

type Snapshot = { id: string; title: string | null; eventEndDate: string | null; slug: string }[];

test('parseDataScriptArgs and readWriterCredential', async (t) => {
  await t.test('no flag is a dry run; --apply is apply; --restore and --rollback-dir take a value', () => {
    assert.deepStrictEqual(parseDataScriptArgs([]), { ok: true, mode: 'dry-run', restoreFile: undefined, rollbackDir: undefined });
    assert.deepStrictEqual(parseDataScriptArgs(['--dry-run']), { ok: true, mode: 'dry-run', restoreFile: undefined, rollbackDir: undefined });
    assert.deepStrictEqual(parseDataScriptArgs(['--apply', '--restore', 'a.json', '--rollback-dir=out']), { ok: true, mode: 'apply', restoreFile: 'a.json', rollbackDir: 'out' });
  });

  await t.test('--apply with --dry-run, an unknown flag, a stray argument and a missing value are usage errors', () => {
    for (const argv of [['--apply', '--dry-run'], ['--force'], ['stray'], ['--restore'], ['--rollback-dir', '--apply'], ['--apply=yes']]) {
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

  async function run(argv: string[], opts: { env?: Record<string, string | undefined>; definition?: DataScriptDefinition; rollbackDir?: string; io?: Partial<DataScriptIO>; neverConnect?: boolean } = {}): Promise<RunResult> {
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

  function filesIn(dir: string): string[] {
    return fs.existsSync(dir) ? fs.readdirSync(dir).sort() : [];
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
    assert.strictEqual(fs.statSync(applyFilePath).mode & 0o777, 0o600);
    const applyFileText = fs.readFileSync(applyFilePath, 'utf8');
    const file = parseRollbackFile(applyFileText);
    assert.strictEqual(file.script, 'test-shift-end-date');
    assert.strictEqual(file.kind, 'apply');
    assert.deepStrictEqual(file.changes.map((change) => change.id).sort(), ids);
    for (const change of file.changes) {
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
    const result = await run(['--apply', '--rollback-dir', dir], { definition });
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
    const definition = makeDefinition({ transform: (changes) => changes.map((change) => ({ ...change, after: { ...change.before } })) });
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
    fs.writeFileSync(other, JSON.stringify({ version: 1, script: 'another-script', kind: 'apply', createdAt: new Date(BASE_TIME).toISOString(), changes: [] }));
    assert.strictEqual((await run(['--restore', other])).code, EXIT_REFUSED);
  });

  // (h)
  await t.test('output holds counts and ids, never a column value, a marker or a connection string', async () => {
    const dir = path.join(tempDir(), 'rollback');
    await run([], { rollbackDir: dir });
    await run(['--apply', '--rollback-dir', dir]);
    const all = output.join('\n');
    assert.ok(all.includes('planned:'));
    assert.ok(all.includes(ids[0]), 'ids are printed');
    for (const secret of [BEFORE_CAPTION, AFTER_CAPTION, 'EDITED-SINCE-PLAN', 'EDITED-AFTER-APPLY', NEW_END_DATE, READ_MARKER, WRITER_MARKER, LOCAL_URL]) {
      assert.ok(!all.includes(secret), 'a value or connection string leaked into the output');
    }
    // put the fixture back
    await db.update(schedules).set({ title: `${BEFORE_CAPTION}-x`, eventEndDate: '2033-04-02' }).where(inArray(schedules.id, ids));
  });
});
