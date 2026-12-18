import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray, like, sql } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { events, schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { refreshEventDerivedFields } from '../events/refresh-event-derived-fields.js';
import { EXIT_OK, WRITER_ENV_VAR, runDataScript, type DataScriptConnection, type DataScriptDefinition, type DataScriptIO, type PlannedUpdate } from './data-script-harness.js';
import { definition } from './backfill-active-events.js';

/**
 * Story 11.11 -- the backfill definition and its whole flow, on the LOCAL database only, with made-up fixtures (name prefix, year 2033).
 * The local database may hold other active events, so every check looks at the fixtures' rows only.
 */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const PREFIX = 'bf-active ';
const NOW = new Date('2033-03-10T17:30:00.000Z');
const D = (n: number) => `2033-04-${String(n).padStart(2, '0')}`;

test('backfill-active-events (local database)', async (t) => {
  const tempDirs: string[] = [];
  const ids = new Map<string, string>();
  const tempDir = (): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backfill-active-'));
    tempDirs.push(dir);
    return dir;
  };

  type Row = { title: string; start: string; end?: string | null; main?: boolean; stage?: 'event' | 'registration' | 'other'; source?: 'default' | 'model' | 'moderator' | 'rule_v2'; price?: string };
  async function makeEvent(key: string, name: string, rows: Row[], extra: Record<string, unknown> = {}): Promise<string> {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', ...extra }).returning({ id: events.id });
    ids.set(key, event.id);
    for (const [i, row] of rows.entries()) {
      await db.insert(schedules).values({
        eventId: event.id,
        isMainSchedule: row.main ?? i === 0,
        eventStartDate: row.start,
        eventEndDate: row.end ?? null,
        title: row.title,
        stage: row.stage ?? 'event',
        stageSource: row.source ?? 'default',
        ...(row.price ? { ticketPrice: row.price } : {}),
      });
    }
    return event.id;
  }

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  // a: a registration row first (main today), the event day second: stages, flags and a main-row move.
  await makeEvent('a', 'Zeta Fest Registration', [
    { title: 'Pendaftaran Peserta', start: D(1), end: D(5) },
    { title: 'Festival Hari Utama', start: D(20), main: false },
  ]);
  // b: a model row keeps its stage and source; the default ticket-sale row is promoted (the model row is not `event`).
  await makeEvent('b', 'Beta Expo', [
    { title: 'Webinar Pembuka', start: D(10), stage: 'registration', source: 'model' },
    { title: 'Presale 2', start: D(12), main: false, stage: 'registration' },
  ]);
  // c: a moderator `event` row blocks the promotion of the default ticket-sale row.
  await makeEvent('c', 'Gamma Expo', [
    { title: 'Konser Utama', start: D(10), stage: 'event', source: 'moderator' },
    { title: 'Presale 2', start: D(12), main: false, stage: 'registration' },
  ]);
  // d: a past event.
  await makeEvent('d', 'Delta Past', [{ title: 'Pendaftaran Lama', start: '2033-01-01', end: '2033-01-02' }]);
  // e: tiers from a price string; the price stays as it is.
  await makeEvent('e', 'Epsilon Tiers', [{ title: 'Konser Epsilon', start: D(15), price: 'Regular Rp 50.000; VIP Rp 100.000' }]);
  // f: stored tiers, core name and a stored NONE stay.
  await makeEvent('f', 'Phi Stored Race Pack', [{ title: 'Konser Phi', start: D(15), price: 'Reguler Rp 10.000; VIP Rp 20.000' }], {
    coreEventName: 'Stored Core',
    activityType: 'NONE',
    eventTiers: [{ label: 'Only', kind: 'VARIANT', audience: 'PUBLIC', price: 5000, lowConfidence: false }],
  });
  // g and h: the same content, prizes stored double encoded (g) and as a real array (h).
  await makeEvent('g', 'Gamma Twin Awarding', [{ title: 'Konser Twin', start: D(16) }]);
  await makeEvent('h', 'Gamma Twin Awarding', [{ title: 'Konser Twin', start: D(16) }]);
  const prizes = JSON.stringify([{ kind: 'CASH', value: '1 juta', isTotal: true }]);
  await db.execute(sql`update events set prizes = to_jsonb(${prizes}::text) where id = ${ids.get('g')!}`);
  await db.execute(sql`update events set prizes = ${prizes}::text::jsonb where id = ${ids.get('h')!}`);

  // u: `prizes` holds a string that is not JSON, a form the harness cannot guard: no event-level update, and its schedule flags are planned from stored facts.
  await makeEvent('u', 'Upsilon Registration', [{ title: 'Konser Upsilon', start: D(17) }]);
  await db.execute(sql`update events set prizes = to_jsonb('not json'::text) where id = ${ids.get('u')!}`);

  const allIds = [...ids.values()];
  const idOf = (key: string): string => ids.get(key) as string;
  const keyOf = (id: string): string => [...ids].find(([, v]) => v === id)?.[0] ?? '?';
  let scheduleIds: string[] = [];
  const refreshScheduleIds = async () => {
    scheduleIds = (await db.select({ id: schedules.id }).from(schedules).where(inArray(schedules.eventId, allIds))).map((r) => r.id);
  };
  await refreshScheduleIds();

  t.after(async () => {
    await db.delete(events).where(inArray(events.id, allIds));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  const isFixture = (change: { table: string; id: string }) => (change.table === 'events' ? allIds.includes(change.id) : scheduleIds.includes(change.id));
  async function fixturePlan(): Promise<PlannedUpdate[]> {
    const plan = await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    return plan.filter((c): c is PlannedUpdate => c.kind !== 'insert' && isFixture(c));
  }
  const scheduleOf = async (key: string) => db.select().from(schedules).where(eq(schedules.eventId, idOf(key))).orderBy(schedules.eventStartDate);
  const eventOf = async (key: string) => (await db.select().from(events).where(eq(events.id, idOf(key))))[0];

  await t.test('plans active events only; a past event is neither read nor written', async () => {
    const plan = await fixturePlan();
    const rowsOfPast = (await scheduleOf('d')).map((r) => r.id);
    assert.ok(!plan.some((c) => c.id === idOf('d') || rowsOfPast.includes(c.id)), 'nothing is planned for the past event');
    assert.ok(plan.some((c) => c.table === 'events' && c.id === idOf('a')));
  });

  await t.test('rows of an event are staged together; model, moderator and other sources are kept; a default row gets rule_v2', async () => {
    const plan = await fixturePlan();
    const byRow = new Map(plan.filter((c) => c.table === 'schedules').map((c) => [c.id, c]));
    const [a1, a2] = await scheduleOf('a');
    assert.strictEqual(byRow.get(a1.id)?.after.stage, 'registration');
    assert.strictEqual(byRow.get(a1.id)?.after.stageSource, 'rule_v2');
    assert.strictEqual(byRow.get(a2.id)?.after.stageSource, 'rule_v2'); // result is `event`: the source still changes
    assert.strictEqual(byRow.get(a2.id)?.after.stage, undefined);
    const [b1, b2] = await scheduleOf('b');
    assert.strictEqual(byRow.get(b1.id)?.after.stageSource, undefined, 'a model row keeps its source');
    assert.strictEqual(byRow.get(b1.id)?.after.stage, undefined);
    assert.strictEqual(byRow.get(b2.id)?.after.stage, 'event', 'no event row among the others: the ticket-sale row is the event day');
    const [c1, c2] = await scheduleOf('c');
    assert.strictEqual(byRow.get(c1.id)?.after.stage, undefined, 'a moderator row keeps its stage');
    assert.strictEqual(byRow.get(c2.id)?.after.stage, undefined, 'an event row from another source blocks the promotion');
    assert.strictEqual(byRow.get(c2.id)?.after.stageSource, 'rule_v2');
    assert.ok([...byRow.values()].every((c) => c.outcome === 'staged' || c.outcome === 'flags-only'));
  });

  await t.test('the main row move is ordered: rows that stop being main come before the row that becomes it', async () => {
    const plan = (await fixturePlan()).filter((c) => c.table === 'schedules');
    const [a1, a2] = await scheduleOf('a');
    const order = plan.map((c) => c.id);
    const first = plan.find((c) => c.id === a1.id);
    const second = plan.find((c) => c.id === a2.id);
    if (first?.after.isMainSchedule === false && second?.after.isMainSchedule === true) {
      assert.ok(order.indexOf(a1.id) < order.indexOf(a2.id));
    } else {
      assert.ok(first || second, 'the event a has changes');
    }
  });

  await t.test('facts: filled only where empty; stored tiers, a stored core name and a stored NONE stay; tiers split from the price string', async () => {
    const plan = (await fixturePlan()).filter((c) => c.table === 'events');
    const of = (key: string) => plan.find((c) => c.id === idOf(key));
    assert.strictEqual(of('a')?.after.coreEventName, `${PREFIX}Zeta Fest`);
    assert.strictEqual(of('a')?.after.activityType, 'REGISTRATION');
    assert.strictEqual(of('b')?.after.coreEventName, `${PREFIX}Beta Expo`);
    assert.strictEqual(of('b')?.after.activityType, undefined, 'no cue word: no type, never NONE');
    const tiers = of('e')?.after.eventTiers as Array<{ label: string; kind: string; price: number }>;
    assert.deepStrictEqual(tiers.map((x) => [x.label, x.kind, x.price]), [['Regular', 'VARIANT', 50000], ['VIP', 'VARIANT', 100000]]);
    assert.strictEqual(of('f')?.after.coreEventName, undefined);
    assert.strictEqual(of('f')?.after.activityType, undefined);
    assert.strictEqual(of('f')?.after.eventTiers, undefined);
    for (const change of plan) {
      for (const key of Object.keys(change.after)) {
        assert.ok(['coreEventName', 'activityType', 'eventTiers', 'highlight', 'highlightRulesVersion'].includes(key), key);
      }
      assert.ok(change.outcome === 'facts-filled' || change.outcome === 'highlight-only');
    }
  });

  await t.test('an event whose jsonb value cannot be guarded gets no event-level update', async () => {
    const plan = await fixturePlan();
    assert.ok(!plan.some((c) => c.table === 'events' && c.id === idOf('u')));
  });

  await t.test('both stored forms of a jsonb column give the same plan', async () => {
    const plan = (await fixturePlan()).filter((c) => c.table === 'events');
    const g = plan.find((c) => c.id === idOf('g'));
    const h = plan.find((c) => c.id === idOf('h'));
    assert.deepStrictEqual(g?.after, h?.after);
    assert.deepStrictEqual(g?.outcome, h?.outcome);
  });

  await t.test('the plan is identical on a second run with the same now', async () => {
    assert.deepStrictEqual(await fixturePlan(), await fixturePlan());
  });

  await t.test('the coverage report prints counts only', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    } finally {
      console.log = original;
    }
    const text = lines.join('\n');
    assert.match(text, /active events scanned: \d+/);
    assert.match(text, /core_event_name filled: before \d+, after \d+, left empty \d+/);
    assert.ok(!text.includes(PREFIX) && !text.includes('Zeta') && !text.includes('Rp'), 'no fixture name or price in the report');
  });

  await t.test('the definition declares schedules and events, and imports no connection module', () => {
    assert.deepStrictEqual(Object.keys(definition.tables).sort(), ['events', 'schedules']);
    assert.strictEqual(definition.name, 'backfill-active-events');
    const source = fs.readFileSync(path.join(__dirname, 'backfill-active-events.ts'), 'utf8');
    assert.ok(!/^import .*db\/client/m.test(source), 'the definition must not import db/client');
    assert.ok(!/STAGE_WRITES_ENABLED|TIER_MERGE_ENABLED/.test(source.replace(/^\s*\*.*$/gm, '')), 'no switch is read');
  });

  // ---- the whole flow, with the real harness and a synthetic writer variable ----
  const fixtureOnly: DataScriptDefinition = {
    ...definition,
    async plan(executor, context) {
      await refreshScheduleIds();
      return (await definition.plan(executor, context)).filter((c) => c.kind !== 'insert' && isFixture(c));
    },
  };
  async function run(argv: string[], def: DataScriptDefinition = fixtureOnly): Promise<{ code: number; out: string[]; err: string[] }> {
    const go = async (args: string[]) => {
      const out: string[] = [];
      const err: string[] = [];
      const io: DataScriptIO = {
        argv: args,
        env: { DATABASE_URL: 'synthetic-read-marker', [WRITER_ENV_VAR]: 'synthetic-writer-marker' },
        async connect(): Promise<DataScriptConnection> {
          const client = postgres(LOCAL_URL, { max: 1, prepare: false });
          return { db: drizzle(client, { schema }), close: () => client.end() };
        },
        now: () => NOW,
        log: (line) => out.push(line),
        error: (line) => err.push(line),
        defaultRollbackDir: path.join(tempDir(), 'default'),
      };
      const original = console.log;
      console.log = () => undefined; // the coverage report is tested above
      try {
        return { code: await runDataScript(def, io), out, err };
      } finally {
        console.log = original;
      }
    };
    if (!argv.includes('--apply') || argv.includes('--expect-plan')) return go(argv);
    const review = await go(argv.filter((arg) => arg !== '--apply'));
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) ?? '000000000000';
    return go([...argv, '--expect-plan', fingerprint]);
  }
  const snapshot = async () => ({
    events: await db.select().from(events).where(inArray(events.id, allIds)).orderBy(events.id),
    schedules: await db.select().from(schedules).where(inArray(schedules.eventId, allIds)).orderBy(schedules.id),
  });
  // Postgres recomputes these in the same UPDATE as the stage; they are never written by the script.
  const GENERATED = ['displayStartDate', 'displayEndDate', 'displayIsDummy'];
  const text = (r: { out: string[]; err: string[] }): string => [...r.out, ...r.err].join('\n');

  await t.test('dry run, apply, parity, second plan, restore', async () => {
    const before = await snapshot();
    const dry = await run([]);
    assert.strictEqual(dry.code, EXIT_OK, text(dry));
    assert.ok(!text(dry).includes(PREFIX) && !text(dry).includes('Zeta'));
    assert.deepStrictEqual(await snapshot(), before, 'a dry run writes nothing');

    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--rollback-dir', dir]);
    assert.strictEqual(applied.code, EXIT_OK, text(applied));
    assert.ok(!applied.out.some((line) => /^skipped/.test(line) && !/: 0$/.test(line)), text(applied));
    const after = await snapshot();

    // Only the planned columns changed; every fact and price stays.
    const strip = (rows: Record<string, unknown>[], keep: string[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !keep.includes(k))));
    assert.deepStrictEqual(
      strip(after.schedules, ['stage', 'stageSource', 'isDisplay', 'isMainSchedule', 'updatedAt', ...GENERATED]),
      strip(before.schedules, ['stage', 'stageSource', 'isDisplay', 'isMainSchedule', 'updatedAt', ...GENERATED]),
    );
    assert.deepStrictEqual(
      strip(after.events, ['coreEventName', 'activityType', 'eventTiers', 'highlight', 'highlightRulesVersion', 'updatedAt']),
      strip(before.events, ['coreEventName', 'activityType', 'eventTiers', 'highlight', 'highlightRulesVersion', 'updatedAt']),
    );
    const [e] = await db.select({ tiers: events.eventTiers, core: events.coreEventName }).from(events).where(eq(events.id, idOf('e')));
    assert.ok(e.tiers !== null && e.core !== null);
    assert.strictEqual((await eventOf('f')).activityType, 'NONE');
    assert.strictEqual((await eventOf('a')).highlightRulesVersion !== null, true);

    // Parity (V7): the one writer finds nothing left to change on any changed event, and a second plan is empty.
    for (const key of ['a', 'b', 'c', 'e', 'f', 'g', 'h']) {
      const result = await db.transaction(async (tx) => refreshEventDerivedFields(tx, idOf(key)));
      assert.deepStrictEqual({ s: result.schedulesChanged, h: result.highlightChanged }, { s: 0, h: false }, `parity ${keyOf(idOf(key))}`);
    }
    const second = await run([]);
    assert.ok(second.out.includes('planned: 0'), text(second));

    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await run(['--restore', rollback, '--apply', '--rollback-dir', path.join(tempDir(), 'restore')]);
    assert.strictEqual(restore.code, EXIT_OK, text(restore));
    const restored = await snapshot();
    assert.deepStrictEqual(strip(restored.schedules, ['updatedAt', ...GENERATED]), strip(before.schedules, ['updatedAt', ...GENERATED]));
    assert.deepStrictEqual(strip(restored.events, ['updatedAt']), strip(before.events, ['updatedAt']));
  });

  async function editedMeanwhile(key: string, index: number) {
    await refreshScheduleIds();
    const reviewed = await fixturePlan();
    const row = (await scheduleOf(key))[index];
    const racing: DataScriptDefinition = {
      ...fixtureOnly,
      async plan() {
        await db.update(schedules).set({ title: 'Edited meanwhile' }).where(eq(schedules.id, row.id));
        return reviewed;
      },
    };
    const before = await snapshot();
    try {
      const result = await run(['--apply', '--rollback-dir', path.join(tempDir(), 'rollback')], racing);
      return { result, row, before, after: await snapshot() };
    } finally {
      await db.update(schedules).set({ title: row.title }).where(eq(schedules.id, row.id));
    }
  }

  await t.test('a skipped row that held the main flag makes the unique index refuse the swap: all or nothing, nothing changed', async () => {
    const { result, before, after } = await editedMeanwhile('a', 0);
    assert.strictEqual(result.code, 1, text(result));
    assert.ok(text(result).includes('nothing was changed'), text(result));
    assert.deepStrictEqual(
      after.schedules.map((r) => [r.id, r.stage, r.stageSource, r.isMainSchedule]),
      before.schedules.map((r) => [r.id, r.stage, r.stageSource, r.isMainSchedule]),
    );
  });
  await t.test('a row edited after the plan is skipped, not overwritten', async () => {
    const { result, row } = await editedMeanwhile('c', 1);
    assert.strictEqual(result.code, EXIT_OK, text(result));
    assert.ok(result.out.some((line) => /^skipped-changed-since-plan: [1-9]/.test(line)), text(result));
    const [now] = await db.select().from(schedules).where(eq(schedules.id, row.id));
    assert.strictEqual(now.stageSource, 'default', 'the edited row keeps its source');
  });

});
