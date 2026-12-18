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
import { EXIT_OK, WRITER_ENV_VAR, runDataScript, type DataScriptConnection, type DataScriptDefinition, type DataScriptIO, type PlannedUpdate } from './data-script-harness.js';
import { definition } from './backfill-active-events-reread.js';
import { LAYER2_ANSWER_FORMAT, writeAnswer, type Layer2Answer, type Layer2AnswerEvent } from '../layer2/layer2-answer.js';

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
      .values({ accountId: profile.id, platform: 'instagram', postUrl: `https://rr-layer2.example.invalid/${n}`, publishedAt: new Date(`2033-03-0${n}T00:00:00.000Z`) })
      .returning({ id: posts.id });
    postIds.push(post.id);
    return post.id;
  };
  const [p1, p2, p3, p4, p5, p6] = [await makePost(1), await makePost(2), await makePost(3), await makePost(4), await makePost(5), await makePost(6)];

  const ids = new Map<string, string>();
  async function makeEvent(key: string, name: string, postId: string, rows: Array<{ title: string; start: string; performers?: string[] }>, extra: Record<string, unknown> = {}): Promise<void> {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', postId, extractionOrdinal: 0, ...extra }).returning({ id: events.id });
    ids.set(key, event.id);
    await db.insert(eventPosts).values({ eventId: event.id, postId, extractionOrdinal: 0 });
    for (const [i, row] of rows.entries()) {
      await db.insert(schedules).values({ eventId: event.id, isMainSchedule: i === 0, eventStartDate: row.start, title: row.title, stage: 'event', stageSource: 'rule_v2', ...(row.performers ? { performers: row.performers } : {}) });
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
    assert.strictEqual(a?.after.isFree, true);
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
    assert.strictEqual(a.isFree, true);
    assert.deepStrictEqual((await rowOf('a')).performers, ['Alpha Band']);
    const b = await eventOf('b');
    assert.deepStrictEqual([b.coreEventName, b.activityType, b.inclusions, b.isFree], ['Stored Core', 'NONE', ['Bag'], false]);
    assert.deepStrictEqual((await rowOf('b')).performers, ['Stored Band']);

    // Parity (V7): the one writer finds nothing left to change, and a second plan is empty.
    for (const key of ['a', 'd']) {
      const result = await db.transaction(async (tx) => refreshEventDerivedFields(tx, idOf(key)));
      assert.deepStrictEqual({ s: result.schedulesChanged, h: result.highlightChanged }, { s: 0, h: false }, `parity ${key}`);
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

  await t.test('an answer made earlier never overwrites a value written since', async () => {
    await db.update(events).set({ coreEventName: 'Written Since' }).where(eq(events.id, idOf('a')));
    const a = (await fixturePlan()).find((c) => c.table === 'events' && c.id === idOf('a'));
    assert.strictEqual(a?.after.coreEventName, undefined);
  });
});
