import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { events, registrationOptions, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import {
  EXIT_FAILURE,
  EXIT_OK,
  EXIT_REFUSED,
  WRITER_ENV_VAR,
  planFingerprint,
  prepareChanges,
  runDataScript,
  type DataScriptConnection,
  type DataScriptDefinition,
  type DataScriptIO,
  type PlannedChange,
  type PlannedInsert,
} from './data-script-harness.js';
import { nameBasedUuid } from './name-based-uuid.js';
import { appliedFilePath, parseAppliedFile, parseRollbackFile } from './rollback-file.js';

/**
 * Story 12.1b -- the insert mode of the data-script harness, on the LOCAL database only, with made-up fixtures
 * (name prefix, `.example.test` hosts, year 2033). Connection strings are synthetic markers mapped to the local
 * database by the injected factory. Every row, file and directory the tests create is removed afterwards.
 */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const READ_MARKER = 'synthetic-read-connection-marker';
const WRITER_MARKER = 'synthetic-writer-connection-marker';
const PREFIX = 'data-script-insert ';
const URL_MARKER = 'url-marker';
const LABEL_MARKER = 'LABEL-MARKER';
const NAMESPACE = '5e7c7a5e-0000-4000-8000-0000000012b1';
const BASE_TIME = Date.parse('2033-03-10T17:30:00.000Z');

function linksOf(n: number): { url: string; label: string }[] {
  return [{ url: `https://forms.example.test/${URL_MARKER}-${n}`, label: `${LABEL_MARKER}-${n}` }];
}

test('the data-script harness, insert mode (local database)', async (t) => {
  const tempDirs: string[] = [];
  let clock = 0;
  const eventIds: string[] = [];

  function tempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'data-script-insert-'));
    tempDirs.push(dir);
    return dir;
  }

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  // Event 0 stores `links` double encoded (what the application's write path produces), event 1 as a real jsonb array (raw SQL).
  const [e0] = await db.insert(events).values({ eventName: `${PREFIX}0`, location: 'Test City' }).returning({ id: events.id });
  await db.execute(sql`update events set links = to_jsonb(${JSON.stringify(linksOf(0))}::text) where id = ${e0.id}`);
  const [e1] = await db.insert(events).values({ eventName: `${PREFIX}1`, location: 'Test City' }).returning({ id: events.id });
  await db.execute(sql`update events set links = ${JSON.stringify(linksOf(1))}::text::jsonb where id = ${e1.id}`);
  const [e2] = await db.insert(events).values({ eventName: `${PREFIX}2`, location: 'Test City' }).returning({ id: events.id });
  await db.execute(sql`update events set links = ${JSON.stringify(linksOf(2))}::text::jsonb where id = ${e2.id}`);
  eventIds.push(e0.id, e1.id, e2.id);

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, eventIds));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
    const left = await db.select({ id: registrationOptions.id }).from(registrationOptions).where(inArray(registrationOptions.eventId, eventIds));
    assert.strictEqual(left.length, 0, 'fixture options are removed with their events');
  });

  /** Puts the three fixture events back (links in their stored forms, not deleted) before each case, so a failed case cannot cascade. */
  async function resetEvents(): Promise<void> {
    await db.update(events).set({ deletedAt: null }).where(inArray(events.id, eventIds));
    await db.execute(sql`update events set links = to_jsonb(${JSON.stringify(linksOf(0))}::text) where id = ${eventIds[0]}`);
    await db.execute(sql`update events set links = ${JSON.stringify(linksOf(1))}::text::jsonb where id = ${eventIds[1]}`);
    await db.execute(sql`update events set links = ${JSON.stringify(linksOf(2))}::text::jsonb where id = ${eventIds[2]}`);
    await db.delete(registrationOptions).where(inArray(registrationOptions.eventId, eventIds));
  }
  const sub = (name: string, body: () => Promise<void>) =>
    t.test(name, async () => {
      await resetEvents();
      await body();
    });

  const insertIdFor = (eventId: string, n: number) => nameBasedUuid(NAMESPACE, `${eventId}|LINK|${n}`);

  async function readLinks(eventId: string): Promise<unknown> {
    const [row] = await db.select({ links: events.links }).from(events).where(eq(events.id, eventId));
    return row.links;
  }

  /** One insert per event, the values and the parent guard the way the backfill builds them. */
  async function plannedInserts(executor: Parameters<DataScriptDefinition['plan']>[0], which = [0, 1, 2]): Promise<PlannedInsert[]> {
    const out: PlannedInsert[] = [];
    for (const n of which) {
      const [row] = await executor.select({ links: events.links }).from(events).where(eq(events.id, eventIds[n]));
      out.push({
        kind: 'insert',
        table: 'registrationOptions',
        id: insertIdFor(eventIds[n], n),
        values: { eventId: eventIds[n], type: 'LINK', label: `${LABEL_MARKER}-${n}`, url: `https://forms.example.test/${URL_MARKER}-${n}`, source: 'IMAGE', lowConfidence: true },
        parent: { table: 'events', id: eventIds[n], guard: { links: row.links, deletedAt: null } },
        outcome: n === 2 ? 'topped-up' : 'new-event',
      });
    }
    return out;
  }

  interface DefinitionOptions {
    afterRead?: () => Promise<void>;
    transform?: (changes: PlannedChange[]) => PlannedChange[];
    name?: string;
    which?: number[];
    extraTables?: boolean;
  }

  function makeDefinition(options: DefinitionOptions = {}): DataScriptDefinition {
    return {
      name: options.name ?? 'test-insert-options',
      tables: options.extraTables ? { registrationOptions, events } : { registrationOptions },
      readTables: { events },
      async plan(executor) {
        const planned: PlannedChange[] = await plannedInserts(executor, options.which);
        await options.afterRead?.();
        return options.transform ? options.transform(planned) : planned;
      },
    };
  }

  interface RunResult {
    code: number;
    out: string[];
    err: string[];
  }

  interface RunOptions {
    definition?: DataScriptDefinition;
    reviewDefinition?: DataScriptDefinition;
    rollbackDir?: string;
    io?: Partial<DataScriptIO>;
    env?: Record<string, string | undefined>;
  }

  async function runOnce(argv: string[], opts: RunOptions): Promise<RunResult> {
    const out: string[] = [];
    const err: string[] = [];
    const io: DataScriptIO = {
      argv,
      env: opts.env ?? { DATABASE_URL: READ_MARKER, [WRITER_ENV_VAR]: WRITER_MARKER },
      async connect(): Promise<DataScriptConnection> {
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
    return { code, out, err };
  }

  /** Like an operator: an `--apply` is preceded by the dry run whose fingerprint it passes on. */
  async function run(argv: string[], opts: RunOptions = {}): Promise<RunResult> {
    if (!argv.includes('--apply') || argv.includes('--expect-plan')) return runOnce(argv, opts);
    const review = await runOnce(argv.filter((arg) => arg !== '--apply'), {
      ...opts,
      definition: opts.reviewDefinition ?? opts.definition,
    });
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) ?? '000000000000';
    return runOnce([...argv, '--expect-plan', fingerprint], opts);
  }

  const optionRows = (): Promise<(typeof registrationOptions.$inferSelect)[]> =>
    db.select().from(registrationOptions).where(inArray(registrationOptions.eventId, eventIds)).orderBy(registrationOptions.id);
  const clear = async (): Promise<void> => {
    await db.delete(registrationOptions).where(inArray(registrationOptions.eventId, eventIds));
  };
  const everything = (r: RunResult): string => [...r.out, ...r.err].join('\n');
  const applyDir = (): string => path.join(tempDir(), 'rollback');
  const restoreArgs = (dir: string): string[] => {
    const file = fs.readdirSync(dir).filter((name) => !name.endsWith('.applied.json') && name.includes('-apply-'));
    assert.strictEqual(file.length, 1);
    return ['--restore', path.join(dir, file[0])];
  };

  await sub('both stored forms of links read as the same array through the typed read (the guard matches either stored form)', async () => {
    const kinds = (await db.execute(sql`select id::text as id, jsonb_typeof(links) as kind from events where id in (${sql.join(eventIds.map((id) => sql`${id}::uuid`), sql`, `)})`)) as unknown as { id: string; kind: string }[];
    const kindOf = (n: number) => kinds.find((row) => row.id === eventIds[n])?.kind;
    assert.strictEqual(kindOf(0), 'string', 'event 0 is stored double encoded');
    assert.strictEqual(kindOf(1), 'array', 'event 1 is stored as a real array');
    assert.deepStrictEqual(await readLinks(eventIds[0]), linksOf(0));
    assert.deepStrictEqual(await readLinks(eventIds[1]), linksOf(1));
  });

  await sub('a plan an insert may not contain is refused naming the column or table, never a value', async () => {
    const good = (await plannedInserts(db as never))[0];
    const withValues = (values: Record<string, unknown>): PlannedInsert => ({ ...good, values: { ...good.values, ...values } });
    const noType = { ...good, values: Object.fromEntries(Object.entries(good.values).filter(([key]) => key !== 'type')) };
    const bad: [string, PlannedChange[]][] = [
      ['undeclared table', [{ ...good, table: 'events' }]],
      ['non-UUID id', [{ ...good, id: `not-a-uuid-${URL_MARKER}` }]],
      ['unknown column', [withValues({ notAColumn: URL_MARKER })]],
      ['id in values', [withValues({ id: insertIdFor(eventIds[0], 9) })]],
      ['unsupported type', [withValues({ createdAt: new Date() })]],
      ['missing required column', [noType]],
      ['null in NOT NULL', [withValues({ type: null })]],
      ['same table:id twice', [good, good]],
      ['undeclared parent table', [{ ...good, parent: { table: 'schedules', id: eventIds[0], guard: {} } }]],
      ['unknown parent column', [{ ...good, parent: { table: 'events', id: eventIds[0], guard: { nope: URL_MARKER } } }]],
      ['bad outcome', [{ ...good, outcome: `Bad Label ${URL_MARKER}` }]],
    ];
    for (const [name, plan] of bad) {
      const result = await run([], { definition: makeDefinition({ transform: () => plan }) });
      assert.strictEqual(result.code, EXIT_REFUSED, name);
      assert.ok(!everything(result).includes(URL_MARKER.concat('-0')) && !everything(result).includes(LABEL_MARKER), `${name}: no value in the message`);
    }
    // A script's plan cannot delete.
    assert.throws(() => prepareChanges(makeDefinition(), [{ kind: 'delete', table: 'registrationOptions', id: good.id, values: {} } as never]), /may not delete/);
    assert.deepStrictEqual(await optionRows(), []);
  });

  await sub('the fingerprint of an update-only plan is pinned; an insert plan changes it with value, order, parent and target', async () => {
    const updateDefinition: DataScriptDefinition = { name: 's', tables: { schedules }, plan: async () => [] };
    const { changes } = prepareChanges(updateDefinition, [
      { table: 'schedules', id: '00000000-0000-4000-8000-000000000001', before: { title: 'a', eventEndDate: '2033-01-01' }, after: { title: 'b', eventEndDate: '2033-02-02' }, guard: { slug: 'x' }, outcome: 'replaced' },
      { table: 'schedules', id: '00000000-0000-4000-8000-000000000002', before: { title: null }, after: { title: 'c' } },
    ]);
    // Literals made by the code as it was before Story 12.1b: existing runs and rollback files stay comparable.
    assert.strictEqual(planFingerprint('s', 'apply', 'abcd1234', changes), 'ef65614eae5b');
    assert.strictEqual(planFingerprint('s', 'restore', 'abcd1234', changes), '456f08b4c404');

    const make = (inserts: PlannedInsert[]) => prepareChanges(makeDefinition(), inserts).changes;
    const [a, b] = (await plannedInserts(db as never)) as PlannedInsert[];
    const base = planFingerprint('s', 'apply', 't', make([a, b]));
    assert.strictEqual(base, planFingerprint('s', 'apply', 't', make([a, b])));
    assert.notStrictEqual(base, planFingerprint('s', 'apply', 't', make([b, a])), 'order');
    assert.notStrictEqual(base, planFingerprint('s', 'apply', 't', make([a])), 'fewer rows');
    assert.notStrictEqual(base, planFingerprint('s', 'apply', 'u', make([a, b])), 'target');
    assert.notStrictEqual(base, planFingerprint('s', 'apply', 't', make([{ ...a, values: { ...a.values, label: 'other' } }, b])), 'value');
    assert.notStrictEqual(base, planFingerprint('s', 'apply', 't', make([{ ...a, parent: { ...a.parent!, guard: { links: [] } } }, b])), 'parent guard');
    assert.notStrictEqual(base, planFingerprint('s', 'apply', 't', make([{ ...a, id: nameBasedUuid(NAMESPACE, 'other') }, b])), 'id');
  });

  await sub('a dry run writes nothing and prints counts and ids only', async () => {
    await clear();
    const result = await run([]);
    assert.strictEqual(result.code, EXIT_OK);
    const text = everything(result);
    assert.ok(text.includes('planned: 3'), text);
    assert.ok(text.includes('would-skip: 0'), text);
    assert.ok(text.includes('planned new-event: 2') && text.includes('planned topped-up: 1'), text);
    assert.ok(text.includes('distinct parent rows of planned inserts: 3'), text);
    assert.ok(text.includes(insertIdFor(eventIds[0], 0)), text);
    assert.ok(/Plan fingerprint: [0-9a-f]{12}/.test(text), text);
    assert.ok(!text.includes(URL_MARKER) && !text.includes(LABEL_MARKER) && !text.includes('forms.example'));
    assert.deepStrictEqual(await optionRows(), []);
  });

  await sub('a dry run separates its skip reasons', async () => {
    await db.insert(registrationOptions).values({ id: insertIdFor(eventIds[0], 0), eventId: eventIds[0], type: 'LINK', url: 'https://forms.example.test/x', source: 'CAPTION' });
    // Event 1's parent guard no longer matches what the plan read (the dry run sees one snapshot, so the mismatch is planted in the plan).
    const stale = makeDefinition({
      transform: (changes) => changes.map((change) => (change.kind === 'insert' && change.id === insertIdFor(eventIds[1], 1) ? { ...change, parent: { ...change.parent!, guard: { links: [], deletedAt: null } } } : change)),
    });
    const text = everything(await run([], { definition: stale }));
    assert.ok(text.includes('planned: 1'), text);
    assert.ok(text.includes('would-skip already-exists: 1'), text);
    assert.ok(text.includes('would-skip parent-changed: 1'), text);
  });

  await sub('--apply inserts exactly the planned rows and ids, with the defaults for the rest, and writes both files first', async () => {
    await clear();
    const dir = applyDir();
    const result = await run(['--apply', '--rollback-dir', dir]);
    assert.strictEqual(result.code, EXIT_OK, everything(result));
    assert.ok(result.out.includes('planned: 3') && result.out.includes('applied: 3') && result.out.includes('skipped-changed-since-plan: 0'), everything(result));
    const rows = await optionRows();
    assert.deepStrictEqual(rows.map((row) => row.id).sort(), [0, 1, 2].map((n) => insertIdFor(eventIds[n], n)).sort());
    for (const row of rows) {
      const n = eventIds.indexOf(row.eventId);
      assert.strictEqual(row.type, 'LINK');
      assert.strictEqual(row.source, 'IMAGE');
      assert.strictEqual(row.lowConfidence, true);
      assert.strictEqual(row.phoneE164, null);
      assert.strictEqual(row.label, `${LABEL_MARKER}-${n}`);
      assert.strictEqual(row.url, `https://forms.example.test/${URL_MARKER}-${n}`);
      assert.ok(row.createdAt instanceof Date);
    }
    assert.ok(!everything(result).includes(URL_MARKER) && !everything(result).includes(LABEL_MARKER));
    const files = fs.readdirSync(dir);
    const rollback = parseRollbackFile(fs.readFileSync(path.join(dir, files.find((name) => !name.endsWith('.applied.json'))!), 'utf8'));
    assert.strictEqual(rollback.version, 2);
    assert.strictEqual(rollback.changes.length, 3);
    assert.ok(rollback.changes.every((change) => change.kind === 'insert'));
    const applied = parseAppliedFile(fs.readFileSync(path.join(dir, files.find((name) => name.endsWith('.applied.json'))!), 'utf8'));
    assert.strictEqual(applied.applied.length, 3);
    assert.strictEqual(applied.skipped.length, 0);
    // The event rows themselves are untouched.
    assert.deepStrictEqual(await readLinks(eventIds[1]), linksOf(1));
    const [stored] = (await db.execute(sql`select jsonb_typeof(links) as kind from events where id = ${eventIds[0]}`)) as unknown as { kind: string }[];
    assert.strictEqual(stored.kind, 'string', 'the stored form is untouched');
  });

  await sub('a second apply of the same plan inserts nothing, counts the skips and exits 0', async () => {
    assert.strictEqual((await run(['--apply', '--rollback-dir', applyDir()])).code, EXIT_OK);
    const result = await run(['--apply', '--rollback-dir', applyDir()]);
    assert.strictEqual(result.code, EXIT_OK, everything(result));
    assert.ok(result.out.includes('applied: 0') && result.out.includes('skipped-changed-since-plan: 3'), everything(result));
    assert.strictEqual((await optionRows()).length, 3);
  });

  await sub('restore: the dry run writes nothing, the restore deletes exactly the applied rows, a second restore deletes nothing', async () => {
    // State: the three rows of the previous test; its rollback directory is the last temp directory with an apply file.
    await clear();
    const dir = applyDir();
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir])).code, EXIT_OK);
    const restore = restoreArgs(dir);
    const dry = await run(restore);
    assert.strictEqual(dry.code, EXIT_OK, everything(dry));
    assert.ok(dry.out.includes('planned: 3'));
    assert.ok(!everything(dry).includes(URL_MARKER));
    assert.strictEqual((await optionRows()).length, 3);
    const restoreDir = applyDir();
    const done = await run([...restore, '--apply', '--rollback-dir', restoreDir]);
    assert.strictEqual(done.code, EXIT_OK, everything(done));
    assert.ok(done.out.includes('applied: 3'));
    assert.deepStrictEqual(await optionRows(), []);
    const again = await run([...restore, '--apply', '--rollback-dir', applyDir()]);
    assert.strictEqual(again.code, EXIT_OK, everything(again));
    assert.ok(again.out.includes('applied: 0'));
  });

  await sub('restore keeps a row a later write promoted or relabelled, and one already gone', async () => {
    await clear();
    const dir = applyDir();
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir])).code, EXIT_OK);
    await db.update(registrationOptions).set({ source: 'CAPTION', lowConfidence: false }).where(eq(registrationOptions.id, insertIdFor(eventIds[0], 0)));
    await db.update(registrationOptions).set({ label: 'edited' }).where(eq(registrationOptions.id, insertIdFor(eventIds[1], 1)));
    await db.delete(registrationOptions).where(eq(registrationOptions.id, insertIdFor(eventIds[2], 2)));
    const result = await run([...restoreArgs(dir), '--apply', '--rollback-dir', applyDir()]);
    assert.strictEqual(result.code, EXIT_OK, everything(result));
    assert.ok(result.out.includes('applied: 0') && result.out.includes('skipped-changed-since-plan: 3'));
    assert.strictEqual((await optionRows()).length, 2);
    await clear();
  });

  await sub('restore never deletes a row the apply skipped, and refuses without the applied-rows file unless --all-planned', async () => {
    await clear();
    // The row for event 0 exists before the apply (same id): the apply skips it, the other two are inserted.
    await db.insert(registrationOptions).values({ id: insertIdFor(eventIds[0], 0), eventId: eventIds[0], type: 'LINK', url: 'https://forms.example.test/pre', source: 'CAPTION' });
    const dir = applyDir();
    const applyResult = await run(['--apply', '--rollback-dir', dir]);
    assert.ok(applyResult.out.includes('applied: 2') && applyResult.out.includes('skipped-changed-since-plan: 1'), everything(applyResult));
    assert.ok(applyResult.out.some((line) => line.startsWith('skipped inserts:')));
    const restore = restoreArgs(dir);
    const done = await run([...restore, '--apply', '--rollback-dir', applyDir()]);
    assert.strictEqual(done.code, EXIT_OK, everything(done));
    const left = await optionRows();
    assert.deepStrictEqual(left.map((row) => row.id), [insertIdFor(eventIds[0], 0)]);
    assert.strictEqual(left[0].source, 'CAPTION');

    const applied = path.join(dir, fs.readdirSync(dir).find((name) => name.endsWith('.applied.json'))!);
    const hidden = `${applied}.hidden`;
    fs.renameSync(applied, hidden);
    const refused = await run([...restore, '--apply', '--rollback-dir', applyDir()]);
    assert.strictEqual(refused.code, EXIT_REFUSED);
    assert.ok(refused.err.join('\n').includes('--all-planned'));
    fs.renameSync(hidden, applied);
    assert.ok(appliedFilePath(restore[1]) === applied);
    await clear();
  });

  await sub('a restore file made by another script is refused', async () => {
    await clear();
    const dir = applyDir();
    assert.strictEqual((await run(['--apply', '--rollback-dir', dir])).code, EXIT_OK);
    const result = await run([...restoreArgs(dir), '--apply', '--rollback-dir', applyDir()], { definition: makeDefinition({ name: 'another-script' }) });
    assert.strictEqual(result.code, EXIT_REFUSED);
    assert.strictEqual((await optionRows()).length, 3);
    await clear();
  });

  await sub('a parent edited, soft-deleted or deleted after the plan is skipped and counted; the others still insert', async () => {
    const [temp] = await db.insert(events).values({ eventName: `${PREFIX}temp`, location: 'Test City' }).returning({ id: events.id });
    await db.execute(sql`update events set links = ${JSON.stringify(linksOf(3))}::text::jsonb where id = ${temp.id}`);
    eventIds.push(temp.id);
    try {
      const interfering = makeDefinition({
        which: [0, 1, 2, 3],
        afterRead: async () => {
          await db.update(events).set({ links: [{ url: 'https://forms.example.test/edited' }] as never }).where(eq(events.id, eventIds[0]));
          await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, eventIds[1]));
          await db.delete(events).where(eq(events.id, temp.id));
        },
      });
      const result = await run(['--apply', '--rollback-dir', applyDir()], { definition: interfering, reviewDefinition: makeDefinition({ which: [0, 1, 2, 3] }) });
      assert.strictEqual(result.code, EXIT_OK, everything(result));
      assert.ok(result.out.includes('planned: 4') && result.out.includes('applied: 1') && result.out.includes('skipped-changed-since-plan: 3'), everything(result));
      assert.deepStrictEqual((await optionRows()).map((row) => row.eventId), [eventIds[2]]);
    } finally {
      eventIds.pop();
      await db.delete(events).where(eq(events.id, temp.id));
    }
  });

  await sub('a parent that changes between the plan and the statement of the apply is a counted skip', async () => {
    await clear();
    // The apply computes its plan in a read-only snapshot, then writes in a new transaction: edit in between via the connection factory.
    let edited = false;
    const editBetween: DataScriptIO['connect'] = async () => {
      const client = postgres(LOCAL_URL, { max: 1, prepare: false });
      const real = drizzle(client, { schema });
      const wrapped = {
        transaction: async (work: Parameters<typeof real.transaction>[0], config?: Parameters<typeof real.transaction>[1]) => {
          if (config && !edited) {
            edited = true;
            await db.execute(sql`update events set links = '[]'::jsonb where id = ${eventIds[1]}`);
          }
          return real.transaction(work, config);
        },
      };
      return { db: wrapped as unknown as typeof real, close: () => client.end() };
    };
    const result = await run(['--apply', '--rollback-dir', applyDir()], { io: { connect: editBetween } });
    assert.strictEqual(result.code, EXIT_OK, everything(result));
    assert.ok(result.out.includes('planned: 3') && result.out.includes('applied: 2') && result.out.includes('skipped-changed-since-plan: 1'), everything(result));
    assert.ok(!(await optionRows()).some((row) => row.eventId === eventIds[1]));
  });

  await sub('a row with the same (event, type, url) and another id is a counted skip, not an error', async () => {
    await clear();
    await db.insert(registrationOptions).values({ eventId: eventIds[1], type: 'LINK', url: `https://forms.example.test/${URL_MARKER}-1`, source: 'CAPTION' });
    const result = await run(['--apply', '--rollback-dir', applyDir()]);
    assert.strictEqual(result.code, EXIT_OK, everything(result));
    assert.ok(result.out.includes('applied: 2') && result.out.includes('skipped-changed-since-plan: 1'), everything(result));
    const rows = await db.select().from(registrationOptions).where(and(eq(registrationOptions.eventId, eventIds[1])));
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0].source, 'CAPTION');
    await clear();
  });

  await sub('a failing rollback sink stops the run before the first insert', async () => {
    await clear();
    const result = await run(['--apply', '--rollback-dir', applyDir()], {
      io: {
        writeRollbackFile: async () => {
          throw new Error(`disk full ${URL_MARKER}`);
        },
      },
    });
    assert.strictEqual(result.code, EXIT_FAILURE);
    assert.deepStrictEqual(await optionRows(), []);
    assert.ok(!everything(result).includes(URL_MARKER));
  });

  await sub('a database error on a later insert rolls everything back and prints only the class and code', async () => {
    await clear();
    const bad = makeDefinition({
      transform: (changes) => changes.map((change, i) => (i === 2 && change.kind === 'insert' ? { ...change, values: { ...change.values, type: `NOT-AN-ENUM-${URL_MARKER}` } } : change)),
    });
    const result = await run(['--apply', '--rollback-dir', applyDir()], { definition: bad, reviewDefinition: bad });
    assert.strictEqual(result.code, EXIT_FAILURE, everything(result));
    assert.ok(/code 22P02/.test(result.err.join('\n')), everything(result));
    assert.ok(!everything(result).includes(URL_MARKER));
    assert.deepStrictEqual(await optionRows(), []);
  });

  await sub('a lost commit reply is an unknown outcome for an insert plan too', async () => {
    await clear();
    const lostReply: DataScriptIO['connect'] = async () => {
      const client = postgres(LOCAL_URL, { max: 1, prepare: false });
      const real = drizzle(client, { schema });
      const wrapped = {
        transaction: async (work: Parameters<typeof real.transaction>[0], config?: Parameters<typeof real.transaction>[1]) => {
          const value = await real.transaction(work, config);
          if (config) throw new Error('connection reset');
          return value;
        },
      };
      return { db: wrapped as unknown as typeof real, close: () => client.end() };
    };
    const result = await run(['--apply', '--rollback-dir', applyDir()], { io: { connect: lostReply } });
    assert.strictEqual(result.code, EXIT_FAILURE);
    assert.ok(result.err.join('\n').includes('OUTCOME IS UNKNOWN'));
    await clear();
  });

  await sub('a plan with updates and inserts together applies and restores both', async () => {
    await clear();
    const mixed = makeDefinition({
      extraTables: true,
      which: [0],
      transform: (changes) => [
        ...changes,
        { table: 'events', id: eventIds[2], before: { location: 'Test City' }, after: { location: 'Moved City' }, outcome: 'moved' },
      ],
    });
    const dir = applyDir();
    const result = await run(['--apply', '--rollback-dir', dir], { definition: mixed });
    assert.strictEqual(result.code, EXIT_OK, everything(result));
    assert.ok(result.out.includes('applied: 2'));
    assert.strictEqual((await optionRows()).length, 1);
    const [moved] = await db.select({ location: events.location }).from(events).where(eq(events.id, eventIds[2]));
    assert.strictEqual(moved.location, 'Moved City');
    const restored = await run([...restoreArgs(dir), '--apply', '--rollback-dir', applyDir()], { definition: mixed });
    assert.strictEqual(restored.code, EXIT_OK, everything(restored));
    const [back] = await db.select({ location: events.location }).from(events).where(eq(events.id, eventIds[2]));
    assert.strictEqual(back.location, 'Test City');
    assert.deepStrictEqual(await optionRows(), []);
  });

  await sub('the refusals before any connection still hold for an insert plan', async () => {
    const result = await runOnce(['--apply'], { env: { DATABASE_URL: READ_MARKER }, io: { connect: async () => assert.fail('connected') } });
    assert.strictEqual(result.code, EXIT_REFUSED);
    const noPlan = await runOnce(['--apply'], { io: { connect: async () => assert.fail('connected') } });
    assert.strictEqual(noPlan.code, EXIT_REFUSED);
    const wrongPlan = await run(['--apply', '--expect-plan', 'ffffffffffff', '--rollback-dir', applyDir()]);
    assert.strictEqual(wrongPlan.code, EXIT_REFUSED);
    assert.deepStrictEqual(await optionRows(), []);
  });
});
