import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray, like, sql } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { events, registrationOptions, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { EXIT_OK, WRITER_ENV_VAR, runDataScript, type DataScriptConnection, type DataScriptDefinition, type DataScriptIO, type PlannedInsert } from './data-script-harness.js';
import { NAMESPACE, backfillOptionId, definition } from './backfill-registration-options.js';
import { nameBasedUuid } from './name-based-uuid.js';

/**
 * Story 12.1b -- the backfill definition and its full flow, on the LOCAL database only, with made-up fixtures (name
 * prefix, `.example.test` hosts, the real form hosts only as members of the picker's host list, year 2033). The local
 * database may hold other active events, so every check looks at the fixtures' rows only and the end-to-end run uses
 * a definition filtered to them.
 */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const READ_MARKER = 'synthetic-read-connection-marker';
const WRITER_MARKER = 'synthetic-writer-connection-marker';
const PREFIX = 'backfill-options ';
const NOW = new Date('2033-03-10T17:30:00.000Z');
const MARKER = 'bf-marker';

type Link = { url: string; label?: string };
const form = (n: string, label = 'Daftar'): Link => ({ url: `https://tally.so/r/${MARKER}-${n}`, label });

test('backfill-registration-options (local database)', async (t) => {
  const tempDirs: string[] = [];
  const fixtureIds = new Map<string, string>();

  const tempDir = (): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backfill-options-'));
    tempDirs.push(dir);
    return dir;
  };

  async function makeEvent(name: string, links: unknown, opts: { doubleEncoded?: boolean; ended?: boolean; deleted?: boolean } = {}): Promise<string> {
    const [row] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', ...(opts.deleted ? { deletedAt: new Date('2033-01-01T00:00:00Z') } : {}) }).returning({ id: events.id });
    if (links !== undefined) {
      const text = JSON.stringify(links);
      if (opts.doubleEncoded) await db.execute(sql`update events set links = to_jsonb(${text}::text) where id = ${row.id}`);
      else await db.execute(sql`update events set links = ${text}::text::jsonb where id = ${row.id}`);
    }
    await db.insert(schedules).values({
      eventId: row.id,
      isMainSchedule: true,
      eventStartDate: opts.ended ? '2033-01-01' : '2033-04-01',
      eventEndDate: opts.ended ? '2033-01-02' : '2033-04-02',
      title: `${PREFIX}${name}`,
    });
    fixtureIds.set(name, row.id);
    return row.id;
  }

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  const longUrl = `https://tally.so/r/${'x'.repeat(2100)}`;
  await makeEvent('a-double-encoded', [form('a'), { url: 'https://example.test/bf-site', label: 'Website' }, { url: 'https://wa.me/6200000000', label: 'Daftar via WA' }], { doubleEncoded: true });
  await makeEvent('b-real-array', [{ url: 'https://example.test/bf-b-form', label: 'Registrasi' }]);
  const c = await makeEvent('c-caption-option', [{ url: `https://tally.so/r/${MARKER}-c/?utm_source=x`, label: 'Daftar' }, form('c2')]);
  const d = await makeEvent('d-image-option', [form('d')]);
  // A merged event is a soft-deleted one (`mergeEvents` sets `events.deleted_at`, see `merge-events.ts`), so this fixture is both.
  await makeEvent('e-deleted-or-merged', [form('e')], { deleted: true });
  await makeEvent('f-ended', [form('f')], { ended: true });
  await makeEvent('g-null-links', undefined);
  await makeEvent('h-garbage-string', 'not json at all', { doubleEncoded: true });
  await makeEvent('i-object-links', { not: 'an array' });
  await makeEvent('j-long-url', [{ url: longUrl, label: 'Daftar' }]);
  await makeEvent('k-no-registration-link', [{ url: 'https://example.test/bf-plain', label: 'Website' }]);
  const l = await makeEvent('l-phone-option', [form('l')]);
  await db.insert(registrationOptions).values([
    { eventId: c, type: 'LINK', url: `https://tally.so/r/${MARKER}-c`, label: 'Daftar', source: 'CAPTION' },
    { eventId: d, type: 'LINK', url: form('d').url, label: 'Daftar', source: 'IMAGE', lowConfidence: true },
    { eventId: l, type: 'PHONE', phoneE164: '+62000000000', source: 'IMAGE', lowConfidence: true },
  ]);
  const idOf = (name: string): string => fixtureIds.get(name) as string;
  const allIds = [...fixtureIds.values()];
  const isFixture = (id: string): boolean => [...fixtureIds.values()].includes(id);

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, allIds));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
    const left = await db.select({ id: registrationOptions.id }).from(registrationOptions).where(inArray(registrationOptions.eventId, allIds));
    assert.strictEqual(left.length, 0, 'fixture options are removed with their events');
  });

  async function fixturePlan(): Promise<PlannedInsert[]> {
    return (await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }))).filter((change): change is PlannedInsert => change.kind === 'insert' && isFixture(change.values.eventId as string));
  }
  const planKeys = (plan: PlannedInsert[]): string[] => plan.map((change) => `${[...fixtureIds].find(([, id]) => id === change.values.eventId)?.[0]} ${change.outcome}`).sort();

  await t.test('plans only the options an active event is missing: top up, option by option, never a caption', async () => {
    const plan = await fixturePlan();
    assert.deepStrictEqual(planKeys(plan), [
      'a-double-encoded new-event',
      'b-real-array new-event',
      'c-caption-option topped-up',
      'l-phone-option topped-up',
    ]);
    for (const change of plan) {
      assert.strictEqual(change.table, 'registrationOptions');
      assert.strictEqual(change.values.type, 'LINK');
      assert.strictEqual(change.values.source, 'IMAGE');
      assert.strictEqual(change.values.lowConfidence, true);
      // No phone is written, and it is named as NULL so the restore guard checks it (AC 7).
      assert.strictEqual(change.values.phoneE164, null);
      assert.strictEqual(change.id, backfillOptionId(change.values.eventId as string, change.values.url as string));
      assert.deepStrictEqual(Object.keys(change.parent!.guard).sort(), ['deletedAt', 'links']);
      assert.strictEqual(change.parent!.guard.deletedAt, null);
    }
    // The event with a CAPTION option on the same link (query-string variant) plans only its second link.
    const forC = plan.filter((change) => change.values.eventId === c);
    assert.strictEqual(forC.length, 1);
    assert.strictEqual(forC[0].values.url, form('c2').url);
    // A link dropped by the rule (wa.me with a registration label, a plain site) plans nothing.
    const forA = plan.filter((change) => change.values.eventId === idOf('a-double-encoded'));
    assert.deepStrictEqual(forA.map((change) => change.values.url), [form('a').url]);
  });

  await t.test('the option id is pinned: a changed NAMESPACE or normalizer would change every id', () => {
    assert.strictEqual(NAMESPACE, '36b1f0cf-7778-4cce-9725-76ebcdd6e17f');
    assert.strictEqual(backfillOptionId('00000000-0000-4000-8000-000000000001', 'https://Example.test/Reg/?utm=1'), '49034023-0bac-513a-9de1-f22156ca4b6d');
    assert.strictEqual(backfillOptionId('00000000-0000-4000-8000-000000000001', 'https://example.test/reg'), '49034023-0bac-513a-9de1-f22156ca4b6d');
    assert.strictEqual(nameBasedUuid(NAMESPACE, '00000000-0000-4000-8000-000000000001|LINK|https://example.test/reg'), '49034023-0bac-513a-9de1-f22156ca4b6d');
  });

  await t.test('both stored forms of links give the same plan', async () => {
    const a = await db.select({ links: events.links }).from(events).where(eq(events.id, idOf('a-double-encoded')));
    const [kind] = (await db.execute(sql`select jsonb_typeof(links) as kind from events where id = ${idOf('a-double-encoded')}`)) as unknown as { kind: string }[];
    assert.strictEqual(kind.kind, 'string');
    assert.ok(Array.isArray(a[0].links));
    // Same links, stored as a real array on a fresh event: the same insert values.
    const twin = await makeEvent('z-twin', [form('a'), { url: 'https://example.test/bf-site', label: 'Website' }], { doubleEncoded: false });
    try {
      const plan = await fixturePlan();
      const values = (eventId: string) => plan.filter((change) => change.values.eventId === eventId).map((change) => [change.values.url, change.values.label]);
      assert.deepStrictEqual(values(twin), values(idOf('a-double-encoded')));
    } finally {
      // Also when an assertion fails: a leaked active event would fail the row-count ratchet and skew later plans.
      await db.delete(events).where(eq(events.id, twin));
      fixtureIds.delete('z-twin');
    }
  });

  await t.test('the plan is identical on a second run with the same now', async () => {
    assert.deepStrictEqual(await fixturePlan(), await fixturePlan());
  });

  await t.test('the definition declares only registration_options, reads events, and imports no connection module', () => {
    assert.deepStrictEqual(Object.keys(definition.tables), ['registrationOptions']);
    assert.strictEqual(definition.tables.registrationOptions, registrationOptions);
    assert.deepStrictEqual(Object.keys(definition.readTables ?? {}), ['events']);
    assert.strictEqual(definition.name, 'backfill-registration-options');
    const source = fs.readFileSync(path.join(__dirname, 'backfill-registration-options.ts'), 'utf8');
    assert.ok(!/^import .*db\/client/m.test(source), 'the definition must not import db/client');
    assert.ok(!/\.(update|delete)\(/.test(source), 'insert only');
  });

  // ---- the whole flow, with the real harness and a synthetic writer variable ----
  const fixtureOnly: DataScriptDefinition = {
    ...definition,
    async plan(executor, context) {
      return (await definition.plan(executor, context)).filter((change) => change.kind === 'insert' && isFixture(change.values.eventId as string));
    },
  };

  async function run(argv: string[], def: DataScriptDefinition = fixtureOnly): Promise<{ code: number; out: string[]; err: string[] }> {
    const go = async (args: string[]) => {
      const out: string[] = [];
      const err: string[] = [];
      const io: DataScriptIO = {
        argv: args,
        env: { DATABASE_URL: READ_MARKER, [WRITER_ENV_VAR]: WRITER_MARKER },
        async connect(): Promise<DataScriptConnection> {
          const client = postgres(LOCAL_URL, { max: 1, prepare: false });
          return { db: drizzle(client, { schema }), close: () => client.end() };
        },
        now: () => NOW,
        log: (line) => out.push(line),
        error: (line) => err.push(line),
        defaultRollbackDir: path.join(tempDir(), 'default'),
      };
      return { code: await runDataScript(def, io), out, err };
    };
    if (!argv.includes('--apply') || argv.includes('--expect-plan')) return go(argv);
    const review = await go(argv.filter((arg) => arg !== '--apply'));
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) ?? '000000000000';
    return go([...argv, '--expect-plan', fingerprint]);
  }

  const snapshot = async () => ({
    events: await db.select().from(events).where(inArray(events.id, allIds)).orderBy(events.id),
    linksKinds: await db.execute(sql`select id::text, jsonb_typeof(links) as kind from events where id in (${sql.join(allIds.map((id) => sql`${id}::uuid`), sql`, `)}) order by id`),
    schedules: await db.select().from(schedules).where(inArray(schedules.eventId, allIds)).orderBy(schedules.id),
    options: await db.select().from(registrationOptions).where(inArray(registrationOptions.eventId, allIds)).orderBy(registrationOptions.id),
  });
  const text = (r: { out: string[]; err: string[] }): string => [...r.out, ...r.err].join('\n');

  await t.test('dry run, apply, second apply, second dry run and restore: only the planned rows change, and restore puts it all back', async () => {
    const before = await snapshot();
    const dry = await run([]);
    assert.strictEqual(dry.code, EXIT_OK, text(dry));
    assert.ok(dry.out.includes('planned: 4') && dry.out.includes('planned new-event: 2') && dry.out.includes('planned topped-up: 2'), text(dry));
    assert.ok(!text(dry).includes(MARKER) && !text(dry).includes('tally.so') && !text(dry).includes('Daftar'));
    assert.deepStrictEqual(await snapshot(), before, 'a dry run writes nothing');

    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--rollback-dir', dir]);
    assert.strictEqual(applied.code, EXIT_OK, text(applied));
    assert.ok(applied.out.includes('applied: 4'), text(applied));
    assert.ok(!text(applied).includes(MARKER) && !text(applied).includes('tally.so'));
    const after = await snapshot();
    assert.deepStrictEqual(after.events, before.events, 'events (including links) are untouched');
    assert.deepStrictEqual(after.linksKinds, before.linksKinds, 'the stored form of links is untouched');
    assert.deepStrictEqual(after.schedules, before.schedules);
    const created = after.options.filter((row) => !before.options.some((old) => old.id === row.id));
    assert.strictEqual(created.length, 4);
    assert.ok(created.every((row) => row.type === 'LINK' && row.source === 'IMAGE' && row.lowConfidence && row.phoneE164 === null));
    assert.deepStrictEqual(after.options.filter((row) => before.options.some((old) => old.id === row.id)), before.options, 'existing options are never changed');
    assert.strictEqual(after.options.find((row) => row.eventId === c && row.source === 'CAPTION')?.lowConfidence, false);

    const again = await run(['--apply', '--rollback-dir', path.join(tempDir(), 'rollback')]);
    assert.strictEqual(again.code, EXIT_OK, text(again));
    assert.ok(again.out.includes('planned: 0') && again.out.includes('applied: 0'), text(again));
    const secondDry = await run([]);
    assert.ok(secondDry.out.includes('planned: 0'), text(secondDry));
    assert.deepStrictEqual((await snapshot()).options, after.options);

    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await run(['--restore', rollback, '--apply', '--rollback-dir', path.join(tempDir(), 'restore')]);
    assert.strictEqual(restore.code, EXIT_OK, text(restore));
    assert.ok(restore.out.includes('applied: 4'), text(restore));
    assert.deepStrictEqual(await snapshot(), before, 'apply then restore leaves the database as before');

    // Re-running after a restore inserts the same rows (same ids), not new ones.
    const rerun = await run(['--apply', '--rollback-dir', path.join(tempDir(), 'rollback')]);
    assert.ok(rerun.out.includes('applied: 4'), text(rerun));
    assert.deepStrictEqual((await snapshot()).options.map((row) => row.id), after.options.map((row) => row.id));
    await db.delete(registrationOptions).where(inArray(registrationOptions.id, created.map((row) => row.id)));
  });

  await t.test('restore keeps a row that got a phone after the run (AC 7)', async () => {
    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--rollback-dir', dir]);
    assert.ok(applied.out.includes('applied: 4'), text(applied));
    const withPhone = backfillOptionId(idOf('b-real-array'), 'https://example.test/bf-b-form');
    try {
      await db.update(registrationOptions).set({ phoneE164: '+62000000001' }).where(eq(registrationOptions.id, withPhone));
      const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
      const restore = await run(['--restore', rollback, '--apply', '--rollback-dir', path.join(tempDir(), 'restore')]);
      assert.strictEqual(restore.code, EXIT_OK, text(restore));
      assert.ok(restore.out.includes('applied: 3'), text(restore));
      const kept = await db.select({ id: registrationOptions.id }).from(registrationOptions).where(eq(registrationOptions.id, withPhone));
      assert.strictEqual(kept.length, 1, 'the row with a phone is not deleted');
    } finally {
      await db.delete(registrationOptions).where(inArray(registrationOptions.id, [withPhone, backfillOptionId(idOf('a-double-encoded'), form('a').url), backfillOptionId(c, form('c2').url), backfillOptionId(l, form('l').url)]));
    }
  });

  await t.test('an ingestion that inserted the same link first, and a correction of the links, are counted skips', async () => {
    const reviewed = await fixturePlan();
    const racing: DataScriptDefinition = {
      ...fixtureOnly,
      async plan() {
        // The apply run plans from the reviewed state, then a concurrent ingestion inserts B's link and a user corrects A's links.
        await db.insert(registrationOptions).values({ eventId: idOf('b-real-array'), type: 'LINK', url: 'https://example.test/bf-b-form', source: 'CAPTION' }).onConflictDoNothing();
        await db.execute(sql`update events set links = '[]'::jsonb where id = ${idOf('a-double-encoded')}`);
        return reviewed;
      },
    };
    const result = await run(['--apply', '--rollback-dir', path.join(tempDir(), 'rollback')], racing);
    assert.strictEqual(result.code, EXIT_OK, text(result));
    assert.ok(result.out.includes('planned: 4') && result.out.includes('applied: 2') && result.out.includes('skipped-changed-since-plan: 2'), text(result));
    const rows = await db.select().from(registrationOptions).where(inArray(registrationOptions.eventId, [idOf('a-double-encoded'), idOf('b-real-array')]));
    assert.deepStrictEqual(rows.map((row) => row.source), ['CAPTION'], 'B keeps the ingestion row; A got nothing');
    await db.execute(sql`update events set links = to_jsonb(${JSON.stringify([form('a'), { url: 'https://example.test/bf-site', label: 'Website' }, { url: 'https://wa.me/6200000000', label: 'Daftar via WA' }])}::text) where id = ${idOf('a-double-encoded')}`);
    await db.delete(registrationOptions).where(inArray(registrationOptions.eventId, allIds.filter((id) => ![c, d, l].includes(id))));
    await db.delete(registrationOptions).where(inArray(registrationOptions.id, [backfillOptionId(c, form('c2').url), backfillOptionId(l, form('l').url)]));
  });
});
