import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, like, sql } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { corrections, events, schedules, users } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { EXIT_OK, WRITER_ENV_VAR, runDataScript, type DataScriptConnection, type DataScriptIO, type PlannedUpdate } from './data-script-harness.js';
import { LABELS_ENV_VAR, applyValueChange, definition, labelsFileAllowed, parseTaxonomyLabels } from './backfill-taxonomy-labels.js';

/** Story 11.29 -- the definition and its whole flow, on the LOCAL database only, with made-up fixtures (name prefix, year 2034). */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const PREFIX = 'tx-label ';
const NOW = new Date('2034-03-10T00:00:00.000Z');
const ID = '11111111-1111-4111-8111-111111111111';
const EMPTY = { add: [], replace: {} };

const entry = (over: Record<string, unknown> = {}) => ({ id: ID, group: 'G1', typesNow: ['COMPETITION'], types: ['ACTIVITY'], categoriesNow: [], categories: [], ...over });
const parse = (...entries: unknown[]) => parseTaxonomyLabels(JSON.stringify(entries));

test('parseTaxonomyLabels turns the two lists into additions and allowed replacements', () => {
  assert.deepStrictEqual(parse(entry())[0].types, { add: [], replace: { COMPETITION: 'ACTIVITY' } });
  assert.deepStrictEqual(parse(entry({ group: 'G4', typesNow: ['PROMOTION'], types: ['PROMOTION', 'PUBLIC_SERVICE'] }))[0].types, { add: ['PUBLIC_SERVICE'], replace: {} });
  assert.deepStrictEqual(parse(entry({ group: 'G2', types: ['COMPETITION'], categoriesNow: ['FAMILY_AND_KIDS'], categories: ['PARENTING'] }))[0].categories, {
    add: [],
    replace: { FAMILY_AND_KIDS: 'PARENTING' },
  });
});

test('parseTaxonomyLabels refuses the whole file for anything the write rule does not allow', () => {
  const refused = (over: Record<string, unknown>) => assert.throws(() => parse(entry(over)), /Refused: labels entry 1/);
  refused({ types: ['COMPETITION', 'FESTIVAL'] }); // a value that may not be added
  refused({ types: [] }); // a removal without its replacement
  refused({ group: 'G4' }); // a replacement outside its group
  refused({ typesNow: ['PROMOTION'], types: ['PUBLIC_SERVICE'] }); // PROMOTION is never removed
  refused({ typesNow: ['COMPETITION', 'NOPE'], types: ['ACTIVITY', 'NOPE'] }); // an unknown value in both lists
  assert.deepStrictEqual(parse(entry({ typesNow: ['COMPETITION', 'ACTIVITY'], types: ['ACTIVITY'] }))[0].types, { add: [], replace: { COMPETITION: 'ACTIVITY' } });
  refused({ id: 'x' });
  refused({ group: 'G9' });
  refused({ typesNow: undefined });
  assert.throws(() => parse(entry(), entry()), /entry 2 repeats/);
  assert.throws(() => parseTaxonomyLabels('[]'), /non-empty/);
  assert.throws(() => parseTaxonomyLabels('{'), /not JSON/);
});

test('applyValueChange keeps order, puts additions before OTHER, stops at six and is idempotent', () => {
  const swap = { add: [], replace: { COMPETITION: 'ACTIVITY' } };
  assert.deepStrictEqual(applyValueChange(['COMPETITION', 'FESTIVAL'], swap, null).values, ['ACTIVITY', 'FESTIVAL']);
  assert.deepStrictEqual(applyValueChange(['ACTIVITY', 'FESTIVAL'], swap, null).values, ['ACTIVITY', 'FESTIVAL']);
  assert.deepStrictEqual(applyValueChange(['COMPETITION', 'ACTIVITY'], swap, null).values, ['ACTIVITY']);
  assert.deepStrictEqual(applyValueChange(['FESTIVAL', 'OTHER'], { add: ['PUBLIC_SERVICE'], replace: {} }, null).values, ['FESTIVAL', 'PUBLIC_SERVICE', 'OTHER']);
  const full = ['A', 'B', 'C', 'D', 'E', 'F', 'OTHER'];
  assert.deepStrictEqual(applyValueChange(full, { add: ['PARENTING'], replace: {} }, 6), { values: full, skippedAtCap: 1 });
  assert.deepStrictEqual(applyValueChange(['X'], EMPTY, 6).values, ['X']);
});

test('labelsFileAllowed refuses a file inside the repository unless it is under a private folder', () => {
  const root = path.resolve(os.tmpdir(), 'repo');
  assert.ok(labelsFileAllowed(path.join(os.tmpdir(), 'labels.json'), root));
  assert.ok(labelsFileAllowed(path.join(root, 'private', '11-29', 'labels.json'), root));
  assert.ok(!labelsFileAllowed(path.join(root, 'labels.json'), root));
  assert.ok(!labelsFileAllowed(path.join(root, '..labels', 'labels.json'), root));
});

test('backfill-taxonomy-labels (local database)', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tx-label-'));
  const labelsFile = path.join(dir, 'labels.json');
  const savedEnv = process.env[LABELS_ENV_VAR];
  process.env[LABELS_ENV_VAR] = labelsFile;
  const USER_EMAIL = 'tx-label@example.invalid';
  const clean = async () => {
    await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
    await db.delete(users).where(eq(users.email, USER_EMAIL));
  };
  await clean();

  async function makeEvent(name: string, start: string, types: string[], categories: string[]): Promise<string> {
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}${name}`, location: 'Test City', types, categories }).returning({ id: events.id });
    await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: start, title: name, stage: 'event', stageSource: 'rule_v2' });
    return event.id;
  }
  const run = await makeEvent('Run', '2034-04-01', ['COMPETITION', 'FESTIVAL'], ['SPORTS_AND_FITNESS', 'OTHER']);
  const past = await makeEvent('Past Run', '2034-01-01', ['COMPETITION'], []);
  const fixed = await makeEvent('Corrected Run', '2034-04-02', ['COMPETITION'], []);
  const held = await makeEvent('Held Run', '2034-04-02', ['COMPETITION'], []);
  const notice = await makeEvent('Notice', '2034-04-03', ['PROMOTION'], ['AUTOMOTIVE']);
  const [user] = await db.insert(users).values({ email: USER_EMAIL }).returning({ id: users.id });
  for (const [eventId, status] of [[fixed, 'applied'], [held, 'awaiting_verification']] as const) {
    await db.insert(corrections).values({ eventId, submittedByUserId: user.id, proposedData: {} as never, source: 'manual', status });
  }

  const swap = (id: string) => ({ id, group: 'G1', typesNow: ['COMPETITION'], types: ['ACTIVITY'], categoriesNow: [], categories: [] });
  fs.writeFileSync(
    labelsFile,
    JSON.stringify([
      { ...swap(run), categoriesNow: ['SPORTS_AND_FITNESS'], categories: ['SPORTS_AND_FITNESS', 'NATURE_AND_ADVENTURE'] },
      swap(past),
      swap(fixed),
      swap(held),
      { id: notice, group: 'G4', typesNow: ['PROMOTION'], types: ['PROMOTION', 'PUBLIC_SERVICE'], categoriesNow: [], categories: [] },
    ]),
  );

  const rollbackDir = path.join(dir, 'rollback');
  const connections: string[] = [];
  const lines: string[] = [];
  const io = (argv: string[]): DataScriptIO => ({
    argv,
    env: { DATABASE_URL: LOCAL_URL, [WRITER_ENV_VAR]: LOCAL_URL },
    async connect(connectionString: string): Promise<DataScriptConnection> {
      connections.push(connectionString);
      const client = postgres(connectionString, { max: 1, prepare: false, onnotice: () => {} });
      return { db: drizzle(client, { schema }), close: () => client.end() };
    },
    now: () => NOW,
    log: (line) => lines.push(line),
    error: (line) => lines.push(line),
    defaultRollbackDir: rollbackDir,
  });
  const planned = async (): Promise<PlannedUpdate[]> => (await definition.plan(db, { now: NOW })) as PlannedUpdate[];
  const stored = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];

  try {
    await t.test('plans the two active events and skips the past and the corrected one', async () => {
      const changes = await planned();
      assert.deepStrictEqual(changes.map((change) => change.id).sort(), [run, notice].sort());
      const runChange = changes.find((change) => change.id === run)!;
      assert.deepStrictEqual(runChange.after.types, ['ACTIVITY', 'FESTIVAL']);
      assert.deepStrictEqual(runChange.after.categories, ['SPORTS_AND_FITNESS', 'NATURE_AND_ADVENTURE', 'OTHER']);
      for (const change of changes) {
        for (const key of Object.keys(change.after)) assert.ok(['types', 'categories', 'highlight', 'highlightRulesVersion'].includes(key), key);
      }
    });

    await t.test('dry run writes nothing; apply writes exactly the plan; a second plan is empty', async () => {
      lines.length = 0;
      assert.strictEqual(await runDataScript(definition, io([])), EXIT_OK);
      assert.deepStrictEqual((await stored(notice)).types, ['PROMOTION']);
      const fingerprint = lines.join('\n').match(/--expect-plan\s+([0-9a-f]+)/)?.[1] ?? lines.join('\n').match(/fingerprint:?\s+([0-9a-f]{8,})/i)?.[1];
      assert.ok(fingerprint, `no fingerprint in the dry run output:\n${lines.join('\n')}`);
      assert.strictEqual(await runDataScript(definition, io(['--apply', '--expect-plan', fingerprint, '--rollback-dir', rollbackDir])), EXIT_OK, lines.join('\n'));
      assert.deepStrictEqual((await stored(run)).types, ['ACTIVITY', 'FESTIVAL']);
      assert.deepStrictEqual((await stored(notice)).types, ['PROMOTION', 'PUBLIC_SERVICE']);
      assert.deepStrictEqual((await stored(past)).types, ['COMPETITION']);
      assert.deepStrictEqual((await stored(fixed)).types, ['COMPETITION']);
      assert.deepStrictEqual((await stored(held)).types, ['COMPETITION']);
      assert.deepStrictEqual(await planned(), []);
    });
  } finally {
    await db.execute(sql`delete from corrections where event_id in (${fixed}, ${held})`);
    await clean();
    if (savedEnv === undefined) delete process.env[LABELS_ENV_VAR];
    else process.env[LABELS_ENV_VAR] = savedEnv;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
