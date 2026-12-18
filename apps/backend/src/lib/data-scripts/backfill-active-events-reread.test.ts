import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray, like, sql } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { eventPosts, events, posts, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import type { EventTier } from '@festgrid/domain';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { refreshEventDerivedFields } from '../events/refresh-event-derived-fields.js';
import { EXIT_OK, EXIT_REFUSED, WRITER_ENV_VAR, runDataScript, type DataScriptConnection, type DataScriptDefinition, type DataScriptIO, type PlannedUpdate } from './data-script-harness.js';
import { answersDir, definition, jsonbOf } from './backfill-active-events-reread.js';
import { LAYER2_ANSWER_FORMAT, defaultAnswersDir, writeAnswer, type Layer2Answer, type Layer2AnswerEvent } from '../layer2/layer2-answer.js';

/**
 * Story 11.15 -- the layer 2 definition and its whole flow, on the LOCAL database only, with made-up fixtures (name prefix, year 2033).
 * The local database may hold other active events, so every check looks at the fixtures' rows only.
 */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const PREFIX = 'rr-layer2 ';
const NOW = new Date('2033-03-10T17:30:00.000Z');
const D = (n: number) => `2033-04-${String(n).padStart(2, '0')}`;
const USERNAME = 'rr-layer2-account';

const answerEvent = (name: string, date: string, over: Partial<Layer2AnswerEvent> = {}): Layer2AnswerEvent => ({
  eventName: `${PREFIX}${name}`,
  startDates: [date],
  coreEventName: null,
  activityType: null,
  prizes: [],
  promos: [],
  inclusions: [],
  isFree: null,
  eventTiers: [],
  schedules: [{ eventStartDate: date, title: null, performers: [] }],
  ...over,
});
const tier = (label: string, price: number): EventTier => ({ label, kind: 'VARIANT', audience: 'PUBLIC', price, lowConfidence: false });

test('backfill-active-events-reread (local database)', async (t) => {
  const tempDirs: string[] = [];
  const tempDir = (): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-layer2-'));
    tempDirs.push(dir);
    return dir;
  };
  const answers = tempDir();
  const savedDir = process.env.LAYER2_ANSWERS_DIR;
  process.env.LAYER2_ANSWERS_DIR = answers;

  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await db.delete(posts).where(like(posts.postUrl, 'https://rr-layer2.example.invalid/%'));
  await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.username, USERNAME));
  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'rr-layer2-1', platform: 'instagram', username: USERNAME, displayName: 'RR Layer2' }).returning({ id: socialMediaAccountProfiles.id });
  const postIds: string[] = [];
  const makePost = async (n: number): Promise<string> => {
    const [post] = await db
      .insert(posts)
      .values({ accountId: profile.id, platform: 'instagram', postUrl: `https://rr-layer2.example.invalid/${n}`, publishedAt: new Date(`2033-03-${String(n).padStart(2, '0')}T00:00:00.000Z`) })
      .returning({ id: posts.id });
    postIds.push(post.id);
    return post.id;
  };
  const [p1, p2, p3, p4, p5, p6, p7, p8, p9, p10, p11] = [await makePost(1), await makePost(2), await makePost(3), await makePost(4), await makePost(5), await makePost(6), await makePost(7), await makePost(8), await makePost(9), await makePost(10), await makePost(11)];

  const ids = new Map<string, string>();
  async function makeEvent(key: string, name: string, postId: string, rows: Array<{ title: string; start: string; performers?: string[]; ticketPrice?: string; stage?: typeof schedules.$inferInsert.stage }>, extra: Record<string, unknown> = {}): Promise<void> {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', postId, extractionOrdinal: 0, ...extra }).returning({ id: events.id });
    ids.set(key, event.id);
    await db.insert(eventPosts).values({ eventId: event.id, postId, extractionOrdinal: 0 });
    for (const [i, row] of rows.entries()) {
      await db.insert(schedules).values({ eventId: event.id, isMainSchedule: i === 0, eventStartDate: row.start, title: row.title, stage: row.stage ?? 'event', stageSource: 'rule_v2', ...(row.performers ? { performers: row.performers } : {}), ...(row.ticketPrice ? { ticketPrice: row.ticketPrice } : {}) });
    }
  }
  await makeEvent('a', 'Alpha Run', p1, [{ title: 'Lomba Alpha', start: D(20) }]);
  await makeEvent('b', 'Beta Run', p2, [{ title: 'Lomba Beta', start: D(21), performers: ['Stored Band'] }], {
    coreEventName: 'Stored Core',
    activityType: 'NONE',
    inclusions: ['Bag'],
    isFree: false,
    eventTiers: [tier('Stored', 5000)],
  });
  await makeEvent('c', 'Gamma Past', p3, [{ title: 'Lomba Lama', start: '2033-01-05' }]);
  await makeEvent('d', 'Delta Run', p4, [{ title: 'Lomba Delta', start: D(22) }]);
  await db.insert(eventPosts).values({ eventId: ids.get('d')!, postId: p5, extractionOrdinal: 0 });
  await makeEvent('u', 'Upsilon Run', p6, [{ title: 'Lomba Upsilon', start: D(23) }]);
  await db.execute(sql`update events set prizes = to_jsonb('not json'::text) where id = ${ids.get('u')!}`);
  // m: the main row moves when the filled activity type is a race pack (preparation row first and main today, registration row second).
  await makeEvent('m', 'Mu Run', p7, [{ title: 'Ambil Paket', start: D(24), stage: 'preparation' }, { title: 'Daftar Paket', start: D(25), stage: 'registration' }]);
  // g: two rows on one date, the answer's schedule has no title: the pair is ambiguous and no performer is written.
  await makeEvent('g', 'Gimel Run', p8, [{ title: 'Sesi Pagi', start: D(26) }, { title: 'Sesi Siang', start: D(26) }]);
  // h: the answer's event pairs to no stored event: stale.
  await makeEvent('h', 'Eta Run', p9, [{ title: 'Lomba Eta', start: D(27) }]);
  // j1 / j2: the same empty prizes in both stored jsonb forms (a real array, and the double-encoded text of one).
  await makeEvent('j1', 'Jay One', p10, [{ title: 'Lomba Jay One', start: D(28) }]);
  await makeEvent('j2', 'Jay Two', p11, [{ title: 'Lomba Jay Two', start: D(28) }]);
  await db.execute(sql`update events set prizes = '[]'::jsonb where id = ${ids.get('j1')!}`);
  await db.execute(sql`update events set prizes = to_jsonb('[]'::text) where id = ${ids.get('j2')!}`);
  // k1: a stored `{}` means "no value" (the schema reads NULL and {} alike): filled.
  const p12 = await makePost(12);
  await makeEvent('k1', 'Kappa One', p12, [{ title: 'Lomba Kappa One', start: D(18) }]);
  await db.execute(sql`update events set prizes = '{}'::jsonb where id = ${ids.get('k1')!}`);
  // n: a race-pack activity type is stored but the flags are stale (preparation row main, registration row second): a flags-only move.
  const p13 = await makePost(13);
  await makeEvent('n', 'Nu Run', p13, [{ title: 'Ambil Paket', start: D(14), stage: 'preparation' }, { title: 'Daftar Paket', start: D(15), stage: 'registration' }], { activityType: 'RACE_PACK_COLLECTION' });
  // f1: a stored ticket price; f2: two paid tiers in the answer. Both answers say "free": is_free stays empty.
  const p14 = await makePost(14);
  await makeEvent('f1', 'Phi One', p14, [{ title: 'Lomba Phi One', start: D(16), ticketPrice: 'Rp 50.000' }]);
  const p15 = await makePost(15);
  await makeEvent('f2', 'Phi Two', p15, [{ title: 'Lomba Phi Two', start: D(17) }]);
  const allIds = [...ids.values()];
  const idOf = (key: string): string => ids.get(key) as string;

  const answer = (postId: string, events_: Layer2AnswerEvent[]): Layer2Answer => ({
    format: LAYER2_ANSWER_FORMAT,
    postId,
    readAt: NOW.toISOString(),
    read: { caption: true, imagesRead: 0, imagesAvailable: 0, childrensData: false, curator: false, partial: false },
    events: events_,
  });
  writeAnswer(answers, answer(p1, [answerEvent('Alpha Run', D(20), {
    coreEventName: 'Alpha',
    activityType: 'NONE',
    prizes: [{ kind: 'MONEY', value: '1 juta' }],
    inclusions: ['Medal'],
    isFree: true,
    eventTiers: [tier('Early', 10000), tier('Late', 20000)],
    schedules: [{ eventStartDate: D(20), title: 'Lomba Alpha', performers: ['Alpha Band'] }],
  })]));
  writeAnswer(answers, answer(p2, [answerEvent('Beta Run', D(21), {
    coreEventName: 'Other Core',
    activityType: 'AWARDING',
    inclusions: ['Shirt'],
    isFree: true,
    eventTiers: [tier('X', 1), tier('Y', 2)],
    schedules: [{ eventStartDate: D(21), title: null, performers: ['Other Band'] }],
  })]));
  writeAnswer(answers, answer(p3, [answerEvent('Gamma Past', '2033-01-05', { coreEventName: 'Past Core' })]));
  writeAnswer(answers, answer(p4, [answerEvent('Delta Run', D(22), { coreEventName: 'Primary Name' })]));
  writeAnswer(answers, answer(p5, [answerEvent('Delta Run', D(22), { coreEventName: 'Secondary Name', inclusions: ['Towel'] })]));
  writeAnswer(answers, answer(p6, [answerEvent('Upsilon Run', D(23), { coreEventName: 'Upsilon' })]));
  writeAnswer(answers, answer(p7, [answerEvent('Mu Run', D(24), { coreEventName: 'Pack', activityType: 'RACE_PACK_COLLECTION', schedules: [{ eventStartDate: D(24), title: null, performers: [] }] })]));
  writeAnswer(answers, answer(p8, [answerEvent('Gimel Run', D(26), { coreEventName: 'Gimel Core', schedules: [{ eventStartDate: D(26), title: null, performers: ['Ghost Band'] }] })]));
  writeAnswer(answers, answer(p9, [answerEvent('Unrelated Zzz Qqq', D(29), { coreEventName: 'Never Written' })]));
  writeAnswer(answers, answer(p10, [answerEvent('Jay One', D(28), { coreEventName: 'Jay', prizes: [{ kind: 'MONEY', value: '1 juta' }] })]));
  writeAnswer(answers, answer(p11, [answerEvent('Jay Two', D(28), { coreEventName: 'Jay', prizes: [{ kind: 'MONEY', value: '1 juta' }] })]));
  writeAnswer(answers, answer(p12, [answerEvent('Kappa One', D(18), { coreEventName: 'Kappa', isFree: true, prizes: [{ kind: 'MONEY', value: '1 juta' }] })]));
  writeAnswer(answers, answer(p13, [answerEvent('Nu Run', D(14), { coreEventName: 'Nu', schedules: [{ eventStartDate: D(14), title: null, performers: [] }] })]));
  writeAnswer(answers, answer(p14, [answerEvent('Phi One', D(16), { coreEventName: 'Phi', isFree: true })]));
  writeAnswer(answers, answer(p15, [answerEvent('Phi Two', D(17), { coreEventName: 'Phi', isFree: true, eventTiers: [tier('Early', 10000), tier('Late', 20000)] })]));
  fs.writeFileSync(path.join(answers, '00000000-0000-4000-8000-0000000000ff.json'), '{"format":');

  let scheduleIds: string[] = [];
  const refreshScheduleIds = async () => {
    scheduleIds = (await db.select({ id: schedules.id }).from(schedules).where(inArray(schedules.eventId, allIds))).map((r) => r.id);
  };
  await refreshScheduleIds();

  t.after(async () => {
    if (savedDir === undefined) delete process.env.LAYER2_ANSWERS_DIR;
    else process.env.LAYER2_ANSWERS_DIR = savedDir;
    await db.delete(events).where(inArray(events.id, allIds));
    await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  const isFixture = (change: { table: string; id: string }) => (change.table === 'events' ? allIds.includes(change.id) : scheduleIds.includes(change.id));
  async function fixturePlan(): Promise<PlannedUpdate[]> {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => void lines.push(String(line));
    try {
      const plan = await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
      return plan.filter((c): c is PlannedUpdate => c.kind !== 'insert' && isFixture(c));
    } finally {
      console.log = original;
    }
  }
  const eventOf = async (key: string) => (await db.select().from(events).where(eq(events.id, idOf(key))))[0];
  const rowOf = async (key: string) => (await db.select().from(schedules).where(eq(schedules.eventId, idOf(key))))[0];

  await t.test('only empty facts of active, paired events are filled; stored values and past events stay; an unguardable event is skipped', async () => {
    const plan = await fixturePlan();
    const eventPlan = (key: string) => plan.find((c) => c.table === 'events' && c.id === idOf(key));
    const a = eventPlan('a');
    assert.strictEqual(a?.after.coreEventName, 'Alpha');
    assert.strictEqual(a?.after.activityType, 'NONE', 'the model NONE is written when empty');
    assert.deepStrictEqual(a?.after.inclusions, ['Medal']);
    assert.ok(!('isFree' in (a?.after ?? {})), 'two paid tiers block is_free');
    assert.strictEqual((a?.after.eventTiers as unknown[]).length, 2);
    assert.ok(typeof a?.after.highlight === 'string' || a?.after.highlight === null);
    assert.strictEqual(a?.outcome, 'facts-filled');
    const aRowId = (await rowOf('a')).id;
    const bRowId = (await rowOf('b')).id;
    const aRow = plan.find((c) => c.table === 'schedules' && c.id === aRowId);
    assert.deepStrictEqual(aRow?.after.performers, ['Alpha Band']);
    assert.strictEqual(aRow?.outcome, 'performers-filled');

    assert.strictEqual(eventPlan('b'), undefined, 'every stored value of b stays');
    assert.ok(!plan.some((c) => c.table === 'schedules' && c.id === bRowId), 'a stored performer stays');
    assert.strictEqual(eventPlan('c'), undefined, 'a past event is neither read nor written');
    assert.strictEqual(eventPlan('u'), undefined, 'an unguardable event gets no event-level update');
    for (const change of plan) {
      for (const key of Object.keys(change.after)) {
        assert.ok(
          ['coreEventName', 'activityType', 'prizes', 'promos', 'inclusions', 'isFree', 'eventTiers', 'highlight', 'highlightRulesVersion', 'performers', 'isDisplay', 'isMainSchedule'].includes(key),
          `unexpected column ${key}`,
        );
      }
    }
  });

  await t.test('an event with two source posts is filled in a fixed order, first non-empty value per field', async () => {
    const d = (await fixturePlan()).find((c) => c.table === 'events' && c.id === idOf('d'));
    assert.strictEqual(d?.after.coreEventName, 'Primary Name', 'the primary post first');
    assert.deepStrictEqual(d?.after.inclusions, ['Towel'], 'a field the first answer left empty is filled from the next');
  });

  await t.test('a stored activity type that makes the flags stale moves the main row: the row that stops being main is updated first', async () => {
    const plan = await fixturePlan();
    const rows = await db.select().from(schedules).where(eq(schedules.eventId, idOf('n'))).orderBy(schedules.eventStartDate);
    const [prep, reg] = rows.map((r) => plan.find((c) => c.table === 'schedules' && c.id === r.id));
    assert.strictEqual(prep?.after.isMainSchedule, false);
    assert.strictEqual(reg?.after.isMainSchedule, true);
    assert.ok(plan.indexOf(prep as PlannedUpdate) < plan.indexOf(reg as PlannedUpdate), 'the old main row is updated before the new one');
  });

  await t.test('a schedule flag never rests on an event value this plan writes: a filled activity type plans no flag update', async () => {
    const plan = await fixturePlan();
    const m = plan.find((c) => c.table === 'events' && c.id === idOf('m'));
    assert.strictEqual(m?.after.activityType, 'RACE_PACK_COLLECTION', 'the event update fills the activity type');
    const rows = await db.select({ id: schedules.id }).from(schedules).where(eq(schedules.eventId, idOf('m')));
    assert.ok(!plan.some((c) => c.table === 'schedules' && rows.some((r) => r.id === c.id)), 'no flag update waits on the event update');
  });

  await t.test('is_free is not filled for an event with a stored ticket price or two paid tiers', async () => {
    const plan = await fixturePlan();
    const f1 = plan.find((c) => c.table === 'events' && c.id === idOf('f1'));
    const f2 = plan.find((c) => c.table === 'events' && c.id === idOf('f2'));
    assert.strictEqual(f1?.after.coreEventName, 'Phi');
    assert.ok(!('isFree' in (f1?.after ?? {})), 'a stored ticket price blocks is_free');
    assert.strictEqual((f2?.after.eventTiers as unknown[]).length, 2);
    assert.ok(!('isFree' in (f2?.after ?? {})), 'two paid tiers block is_free');
  });

  await t.test('an ambiguous schedule pair writes no performers and is counted; a stale answer is counted and writes nothing', async () => {
    const plan = await fixturePlan();
    const gRows = await db.select({ id: schedules.id }).from(schedules).where(eq(schedules.eventId, idOf('g')));
    assert.ok(!plan.some((c) => c.table === 'schedules' && gRows.some((r) => r.id === c.id && 'performers' in c.after)), 'no performer on an ambiguous pair');
    assert.strictEqual(plan.find((c) => c.table === 'events' && c.id === idOf('g'))?.after.coreEventName, 'Gimel Core', 'the event facts are still filled');
    assert.strictEqual(plan.find((c) => c.table === 'events' && c.id === idOf('h')), undefined, 'a stale answer writes nothing');
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    } finally {
      console.log = original;
    }
    const report = lines.join('\n');
    assert.match(report, /schedule pairs ambiguous: [1-9]/);
    assert.match(report, /stale \(no event pairs\): [2-9]/, 'the past-event answer and the unrelated answer');
  });

  await t.test('empty prizes in both stored jsonb forms give the same plan', async () => {
    const plan = await fixturePlan();
    const one = plan.find((c) => c.table === 'events' && c.id === idOf('j1'));
    const two = plan.find((c) => c.table === 'events' && c.id === idOf('j2'));
    assert.ok(one && two, 'both forms are planned');
    assert.deepStrictEqual(Object.keys(one.after).sort(), Object.keys(two.after).sort());
    assert.deepStrictEqual([one.after.coreEventName, one.after.prizes], [two.after.coreEventName, two.after.prizes]);
    assert.strictEqual(one.outcome, two.outcome);
  });

  await t.test('a stored empty object is an empty value and is filled; the JSON text "null" reads as an empty value too', async () => {
    const k1 = (await fixturePlan()).find((c) => c.table === 'events' && c.id === idOf('k1'));
    assert.deepStrictEqual([k1?.after.coreEventName, k1?.after.prizes], ['Kappa', [{ kind: 'MONEY', value: '1 juta' }]]);
    assert.deepStrictEqual(jsonbOf('null'), { usable: true, value: null }, 'the text "null" is empty, not unguardable');
    assert.deepStrictEqual(jsonbOf(null), { usable: true, value: null });
    assert.deepStrictEqual(jsonbOf('{}'), { usable: true, value: {} });
    assert.deepStrictEqual(jsonbOf('[1]'), { usable: true, value: [1] });
    assert.deepStrictEqual(jsonbOf('{not json'), { usable: false, value: null });
    assert.deepStrictEqual(jsonbOf('5'), { usable: false, value: null }, 'a scalar is stays');
  });

  await t.test('the answers folder is the one shared default, is printed, and an empty, missing or unprotected folder is refused', async () => {
    assert.strictEqual(answersDir({}), defaultAnswersDir({}));
    assert.ok(answersDir({}).endsWith(path.join('apps', 'backend', '.layer2-answers')), 'not the working directory');
    assert.throws(() => answersDir({ LAYER2_ANSWERS_DIR: path.join(__dirname, 'not-ignored-answers') }), /outside the repository/);
    const saved = process.env.LAYER2_ANSWERS_DIR;
    try {
      for (const dir of [tempDir(), path.join(tempDir(), 'missing')]) {
        process.env.LAYER2_ANSWERS_DIR = dir;
        await assert.rejects(db.transaction(async (tx) => definition.plan(tx as never, { now: NOW })), /holds no answer file/);
      }
    } finally {
      process.env.LAYER2_ANSWERS_DIR = saved;
    }
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    } finally {
      console.log = original;
    }
    assert.ok(lines.includes(`answers folder: ${answers}`), 'the folder that was read is printed');
  });

  await t.test('the core-name coverage tells what layer 1 had stored from what this plan fills (layer 2)', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    } finally {
      console.log = original;
    }
    assert.match(lines.join('\n'), /core_event_name by layer: already stored \(layer 1 and earlier\) [1-9]\d*, filled by this plan \(layer 2\) [1-9]\d*, left empty \d+/);
  });

  await t.test('the plan is identical on a second run, and the report holds counts only', async () => {
    assert.deepStrictEqual(await fixturePlan(), await fixturePlan());
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    } finally {
      console.log = original;
    }
    const text = lines.join('\n');
    assert.match(text, /answers read: \d+, malformed: 1, stale/);
    assert.match(text, /core_event_name coverage: filled before \d+, after \d+, left empty \d+/);
    assert.match(text, /re-scrape shortlist: \d+ posts/);
    assert.ok(!text.includes(PREFIX) && !text.includes('Alpha') && !text.includes('example.invalid'), 'no fixture name or link in the report');
  });

  await t.test('the definition declares schedules and events, imports no connection module, reads no switch', () => {
    assert.deepStrictEqual(Object.keys(definition.tables).sort(), ['events', 'schedules']);
    assert.strictEqual(definition.name, 'backfill-active-events-reread');
    const source = fs.readFileSync(path.join(__dirname, 'backfill-active-events-reread.ts'), 'utf8');
    assert.ok(!/^import .*db\/client/m.test(source));
    assert.ok(!/STAGE_WRITES_ENABLED|TIER_MERGE_ENABLED/.test(source.replace(/^\s*\*.*$/gm, '')));
  });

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
      console.log = () => undefined;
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
  const GENERATED = ['displayStartDate', 'displayEndDate', 'displayIsDummy'];
  const text = (r: { out: string[]; err: string[] }): string => [...r.out, ...r.err].join('\n');

  await t.test('dry run, apply, parity, second plan, restore', async () => {
    const before = await snapshot();
    const plannedEventIds = new Set((await fixturePlan()).filter((c) => c.table === 'events').map((c) => c.id));
    assert.ok(plannedEventIds.size >= 5);
    const dry = await run([]);
    assert.strictEqual(dry.code, EXIT_OK, text(dry));
    assert.ok(!text(dry).includes(PREFIX) && !text(dry).includes('Alpha'));
    assert.deepStrictEqual(await snapshot(), before, 'a dry run writes nothing');

    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--rollback-dir', dir]);
    assert.strictEqual(applied.code, EXIT_OK, text(applied));
    assert.ok(!applied.out.some((line) => /^skipped/.test(line) && !/: 0$/.test(line)), text(applied));
    const after = await snapshot();

    const strip = (rows: Record<string, unknown>[], drop: string[]) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k))));
    assert.deepStrictEqual(
      strip(after.schedules, ['performers', 'isDisplay', 'isMainSchedule', 'updatedAt', ...GENERATED]),
      strip(before.schedules, ['performers', 'isDisplay', 'isMainSchedule', 'updatedAt', ...GENERATED]),
      'ticket_price, dates, titles and stages are untouched',
    );
    const written = ['coreEventName', 'activityType', 'prizes', 'promos', 'inclusions', 'isFree', 'eventTiers', 'highlight', 'highlightRulesVersion', 'updatedAt'];
    assert.deepStrictEqual(strip(after.events, written), strip(before.events, written), 'registration_audience, participation_mode and the rest are untouched');

    const a = await eventOf('a');
    assert.strictEqual(a.coreEventName, 'Alpha');
    assert.strictEqual(a.activityType, 'NONE');
    assert.deepStrictEqual(a.inclusions, ['Medal']);
    assert.strictEqual(a.isFree, null, 'two paid tiers: not free');
    assert.strictEqual((await eventOf('k1')).isFree, true, 'a free cue with no price and no tier fills is_free');
    assert.deepStrictEqual((await rowOf('a')).performers, ['Alpha Band']);
    const b = await eventOf('b');
    assert.deepStrictEqual([b.coreEventName, b.activityType, b.inclusions, b.isFree], ['Stored Core', 'NONE', ['Bag'], false]);
    assert.deepStrictEqual((await rowOf('b')).performers, ['Stored Band']);
    const storedTiers = typeof b.eventTiers === 'string' ? JSON.parse(b.eventTiers) : b.eventTiers;
    assert.deepStrictEqual(storedTiers, [tier('Stored', 5000)], 'stored tiers are never replaced or merged');
    const mRows = await db.select().from(schedules).where(eq(schedules.eventId, idOf('m'))).orderBy(schedules.eventStartDate);
    assert.deepStrictEqual(mRows.map((r) => r.isMainSchedule), [true, false], 'm: the flags wait for the sweep, nothing half-applied');
    const nRows = await db.select().from(schedules).where(eq(schedules.eventId, idOf('n'))).orderBy(schedules.eventStartDate);
    assert.deepStrictEqual(nRows.map((r) => r.isMainSchedule), [false, true], 'n: the main row moved without a unique-index error');

    // Parity (V7): the one writer finds nothing left to change, and a second plan is empty.
    for (const [key, id] of ids) {
      if (!plannedEventIds.has(id)) continue;
      const result = await db.transaction(async (tx) => refreshEventDerivedFields(tx, idOf(key)));
      // The highlight is always at parity. The flags of an event whose activity type was FILLED are the sweep's job (this plan never writes a
      // flag from a value it writes); the one writer brings them in line here, as the sweep would.
      assert.strictEqual(result.highlightChanged, false, `parity ${key} highlight`);
      if (key !== 'm' && key !== 'a') assert.strictEqual(result.schedulesChanged, 0, `parity ${key} flags`);
    }
    const second = await run([]);
    assert.ok(second.out.includes('planned: 0'), text(second));

    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await run(['--restore', rollback, '--apply', '--rollback-dir', path.join(tempDir(), 'restore')]);
    assert.strictEqual(restore.code, EXIT_OK, text(restore));
    // The parity loop above ran the one writer (the sweep's job) on events whose flags this plan leaves alone: put those flags back.
    await db.update(schedules).set({ isMainSchedule: false }).where(inArray(schedules.eventId, allIds));
    for (const row of before.schedules) await db.update(schedules).set({ isDisplay: row.isDisplay, isMainSchedule: row.isMainSchedule }).where(eq(schedules.id, row.id));
    const restored = await snapshot();
    assert.deepStrictEqual(strip(restored.schedules, ['updatedAt', ...GENERATED]), strip(before.schedules, ['updatedAt', ...GENERATED]));
    assert.deepStrictEqual(strip(restored.events, ['updatedAt']), strip(before.events, ['updatedAt']));
  });

  await t.test('refused before any connection without the writer variable or without --expect-plan', async () => {
    for (const [argv, env, expected] of [
      [['--apply', '--expect-plan', 'abc'], { DATABASE_URL: 'x' }, /writer credential/],
      [['--apply'], { DATABASE_URL: 'x', [WRITER_ENV_VAR]: 'x' }, /--expect-plan/],
    ] as const) {
      const err: string[] = [];
      const io: DataScriptIO = {
        argv: [...argv],
        env,
        async connect(): Promise<DataScriptConnection> {
          throw new Error('a connection was opened before the refusal');
        },
        now: () => NOW,
        log: () => undefined,
        error: (line) => err.push(line),
        defaultRollbackDir: path.join(tempDir(), 'default'),
      };
      assert.strictEqual(await runDataScript(fixtureOnly, io), EXIT_REFUSED);
      assert.match(err.join('\n'), expected);
    }
  });

  await t.test('a row edited between the plan and the apply is skipped and counted, never overwritten', async () => {
    const aRow = await rowOf('a');
    const review = await run([]);
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) as string;
    let edited = false;
    const editing: DataScriptDefinition = {
      ...fixtureOnly,
      async plan(executor, context) {
        const plan = await fixtureOnly.plan(executor, context);
        if (!edited) {
          edited = true;
          await db.update(schedules).set({ performers: ['Edited Since'] }).where(eq(schedules.id, aRow.id));
        }
        return plan;
      },
    };
    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--expect-plan', fingerprint, '--rollback-dir', dir], editing);
    assert.strictEqual(applied.code, EXIT_OK, text(applied));
    assert.ok(applied.out.some((line) => /^skipped-changed-since-plan: [1-9]/.test(line)), text(applied));
    assert.deepStrictEqual((await rowOf('a')).performers, ['Edited Since'], 'the edited row was not overwritten');
    // Put the fixtures back to their start state for the next test.
    await db.update(schedules).set({ performers: aRow.performers }).where(eq(schedules.id, aRow.id));
    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await run(['--restore', rollback, '--apply', '--rollback-dir', path.join(tempDir(), 'restore')]);
    assert.strictEqual(restore.code, EXIT_OK, text(restore));
  });

  await t.test('an event edited between the plan and the apply: its update is skipped and no schedule flag of it is applied', async () => {
    const mBefore = await db.select().from(schedules).where(eq(schedules.eventId, idOf('m'))).orderBy(schedules.eventStartDate);
    const review = await run([]);
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) as string;
    let edited = false;
    const editing: DataScriptDefinition = {
      ...fixtureOnly,
      async plan(executor, context) {
        const plan = await fixtureOnly.plan(executor, context);
        if (!edited) {
          edited = true;
          await db.update(events).set({ types: ['Edited Since'] }).where(eq(events.id, idOf('m')));
        }
        return plan;
      },
    };
    const dir = path.join(tempDir(), 'rollback');
    const applied = await run(['--apply', '--expect-plan', fingerprint, '--rollback-dir', dir], editing);
    assert.strictEqual(applied.code, EXIT_OK, text(applied));
    const m = await eventOf('m');
    assert.strictEqual(m.activityType, null, 'the event update was skipped');
    const mAfter = await db.select().from(schedules).where(eq(schedules.eventId, idOf('m'))).orderBy(schedules.eventStartDate);
    assert.deepStrictEqual(mAfter.map((r) => [r.isDisplay, r.isMainSchedule]), mBefore.map((r) => [r.isDisplay, r.isMainSchedule]), 'no flag applied on a value that was never written');
    await db.update(events).set({ types: null }).where(eq(events.id, idOf('m')));
    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    await run(['--restore', rollback, '--apply', '--rollback-dir', path.join(tempDir(), 'restore')]);
  });

  await t.test('an answer made earlier never overwrites a value written since', async () => {
    await db.update(events).set({ coreEventName: 'Written Since' }).where(eq(events.id, idOf('a')));
    const a = (await fixturePlan()).find((c) => c.table === 'events' && c.id === idOf('a'));
    assert.strictEqual(a?.after.coreEventName, undefined);
  });
});
