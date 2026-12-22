import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import type { LocationDetails } from '@festgrid/shared-types';
import { schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { makeDataScriptRunner, textOf } from '../test-support/data-script-runner.js';
import { createPinFixtures, place } from '../test-support/pin-repair-fixtures.test.js';
import { buildPinQueryTuple, pinQueryKey, writePinAnswer, PIN_ANSWER_FORMAT, type PinAnswerResolution } from '../pin-repair/pin-answer.js';
import { selectPinRows } from '../pin-repair/select-pin-rows.js';
import { EXIT_OK, type DataScriptDefinition, type PlannedUpdate } from './data-script-harness.js';
import { definition, isOutsideIndonesiaBox } from './regeocode-never-attempted-pins.js';

/** Story 11.16 (part 3) -- the re-geocode definition and its whole flow, on the LOCAL database with made-up fixtures and made-up answers (name prefix, year 2033). */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const PREFIX = 'pin-regeo ';
const NOW = new Date('2033-03-10T17:30:00.000Z');
const OLD = place(-7, 110, { city: 'Kota Lama' });
const NEW_POINT = place(-6.2, 106.8, { city: 'Kota Contohan', confidence: 1, matchType: 'full_match', countryCode: 'id' });
const ORGANIZER_DEFAULT = place(-5, 108, { city: 'Kota Standar', countryCode: 'id' });
const START = '2033-04-20';

test('regeocode-never-attempted-pins (local database)', async (t) => {
  const fx = await createPinFixtures(PREFIX);
  const runner = makeDataScriptRunner(LOCAL_URL, NOW);
  const answers = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-regeo-answers-'));
  const savedDir = process.env.PIN_REPAIR_ANSWERS_DIR;
  const savedCountry = process.env.DEFAULT_COUNTRY_CODE;
  process.env.PIN_REPAIR_ANSWERS_DIR = answers;
  process.env.DEFAULT_COUNTRY_CODE = 'ID';
  t.after(async () => {
    if (savedDir === undefined) delete process.env.PIN_REPAIR_ANSWERS_DIR;
    else process.env.PIN_REPAIR_ANSWERS_DIR = savedDir;
    if (savedCountry === undefined) delete process.env.DEFAULT_COUNTRY_CODE;
    else process.env.DEFAULT_COUNTRY_CODE = savedCountry;
    await fx.cleanup();
    runner.cleanup();
    fs.rmSync(answers, { recursive: true, force: true });
  });

  const organizer = await fx.account('organizer', ORGANIZER_DEFAULT);
  const curator = await fx.account('curator', ORGANIZER_DEFAULT);
  const personal = await fx.account('personal', ORGANIZER_DEFAULT);
  const untyped = await fx.account('none', ORGANIZER_DEFAULT);
  const awaiting = await fx.account('awaiting', ORGANIZER_DEFAULT);
  const orgNoDefault = await fx.account('organizer');
  type StoredPin = { value: LocationDetails; form: 'string' | 'object' };
  const stored: StoredPin = { value: OLD, form: 'string' };
  const storedObject: StoredPin = { value: OLD, form: 'object' };
  const samePoint: StoredPin = { value: place(-6.2000004, 106.8000004, { city: 'Kota Lama' }), form: 'string' };

  let n = 0;
  const textEvent = async (key: string, text: string, opts: { keywords?: string[]; details?: StoredPin; account?: string; start?: string; resolution?: 'kw1' | null } = {}) => {
    n += 1;
    const post = await fx.post(opts.account ?? organizer);
    await fx.event({
      key,
      name: key,
      location: text,
      postId: post,
      schedules: [{ key, start: opts.start ?? START, location: text, keywords: opts.keywords ?? null, details: opts.details ?? stored, resolution: opts.resolution ?? null }],
    });
  };
  const noTextEvent = async (key: string, account: string | null) => {
    const post = account ? await fx.post(account) : null;
    await fx.event({ key, name: key, location: 'Location not specified', postId: post, schedules: [{ key, start: START, details: stored }] });
  };

  await textEvent('found', 'Gedung Satu', { keywords: ['Gedung Satu', 'Kota Contohan'] });
  await textEvent('found-object', 'Gedung Satu Objek', { details: storedObject });
  await textEvent('shared-a', 'Gedung Bersama');
  await textEvent('shared-b', 'gedung  bersama');
  await textEvent('same', 'Gedung Dua', { details: samePoint });
  await textEvent('nothing', 'Gedung Tiga');
  await textEvent('skipped', 'Gedung Empat');
  await textEvent('missing', 'Gedung Lima');
  await textEvent('online', 'Zoom Meeting');
  await textEvent('protected', 'Gedung Enam');
  await fx.correction('protected', { schedules: [{ id: fx.idOf('protected'), location: 'Moderator text' }] });
  await textEvent('attempted', 'Gedung Tujuh', { resolution: 'kw1' });
  await textEvent('past', 'Gedung Delapan', { start: '2033-01-05' });
  await noTextEvent('inherit-organizer', organizer);
  await noTextEvent('curator', curator);
  await noTextEvent('personal', personal);
  await noTextEvent('untyped', untyped);
  await noTextEvent('awaiting', awaiting);
  await noTextEvent('org-no-default', orgNoDefault);
  await noTextEvent('no-post', null);
  const publishedPost = await fx.post(curator);
  await fx.publisher(publishedPost, organizer);
  await fx.event({ key: 'publisher', name: 'publisher', location: 'Location not specified', postId: publishedPost, schedules: [{ key: 'publisher', start: START, details: stored }] });
  await fx.event({ key: 'nopin', name: 'nopin', location: 'Gedung Sembilan', schedules: [{ key: 'nopin', start: START, location: 'Gedung Sembilan' }] });
  assert.ok(n > 0);

  /** Writes the answer of one fixture schedule's tuple, as the operator script would. */
  const answer = async (key: string, resolution: PinAnswerResolution, details?: LocationDetails) => {
    const selection = await db.transaction(async (tx) => selectPinRows(tx as never, { now: NOW }));
    const row = selection.rows.find((r) => r.scheduleId === fx.idOf(key));
    assert.ok(row, `row ${key}`);
    const tuple = buildPinQueryTuple(row, 'ID')!;
    writePinAnswer(answers, { format: PIN_ANSWER_FORMAT, key: pinQueryKey(tuple), resolution, ...(details ? { details } : {}) });
  };
  await answer('found', 'kw1', NEW_POINT);
  await answer('found-object', 'fb1', NEW_POINT);
  await answer('shared-a', 'fb2', NEW_POINT);
  await answer('same', 'fb1', place(-6.2, 106.8, { city: 'Kota Contohan', confidence: 1, matchType: 'full_match' }));
  await answer('nothing', 'none');
  await answer('skipped', 'skipped');
  await answer('online', 'kw1', NEW_POINT); // never read: part 2 owns it
  await answer('protected', 'kw1', NEW_POINT);
  await answer('attempted', 'kw1', NEW_POINT);

  const fixtureOnly: DataScriptDefinition = {
    ...definition,
    async plan(executor, context) {
      return (await definition.plan(executor, context)).filter((change) => fx.isFixtureId(change.id));
    },
  };
  const planOf = async (): Promise<PlannedUpdate[]> => (await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }))).filter((c) => fx.isFixtureId(c.id)) as PlannedUpdate[];
  const planById = async () => new Map((await planOf()).map((c) => [c.id, c]));
  const snapshot = async () => db.select().from(schedules).where(inArray(schedules.id, fx.allScheduleIds())).orderBy(schedules.id);

  await t.test('every outcome has a fixture, and each writes all four columns', async () => {
    const plan = await planById();
    const after = (key: string) => plan.get(fx.idOf(key))?.after;
    const outcome = (key: string) => plan.get(fx.idOf(key))?.outcome;

    assert.equal(outcome('found'), 'replaced');
    assert.deepEqual(after('found'), { locationDetails: NEW_POINT, latitude: -6.2, longitude: 106.8, locationResolution: 'kw1' });
    assert.equal(outcome('found-object'), 'replaced');
    assert.equal(after('found-object')?.locationResolution, 'fb1');
    assert.equal(outcome('same'), 'unchanged');
    assert.equal(after('same')?.locationResolution, 'fb1');
    assert.equal(outcome('nothing'), 'cleared');
    assert.deepEqual(after('nothing'), { locationDetails: null, latitude: null, longitude: null, locationResolution: 'none' });
    assert.equal(outcome('inherit-organizer'), 'inherited');
    assert.deepEqual(after('inherit-organizer'), { locationDetails: ORGANIZER_DEFAULT, latitude: -5, longitude: 108, locationResolution: 'account_default' });
    assert.equal(outcome('publisher'), 'inherited', 'a publisher account for another account decides');
    for (const key of ['curator', 'personal', 'untyped', 'awaiting', 'org-no-default', 'no-post']) {
      assert.equal(outcome(key), 'cleared', key);
      assert.deepEqual(after(key), { locationDetails: null, latitude: null, longitude: null, locationResolution: null }, `${key}: the resolution stays null`);
    }
  });

  await t.test('two rows with the same text and the same proximity share one answer', async () => {
    const plan = await planById();
    assert.equal(plan.get(fx.idOf('shared-a'))?.outcome, 'replaced');
    assert.equal(plan.get(fx.idOf('shared-b'))?.outcome, 'replaced');
  });

  await t.test('a skipped answer, a missing answer, an online place, a protected row, an attempted row, a past row and a row without a pin write nothing', async () => {
    const plan = await planById();
    for (const key of ['skipped', 'missing', 'online', 'protected', 'attempted', 'past', 'nopin']) assert.ok(!plan.has(fx.idOf(key)), `${key} not planned`);
  });

  await t.test('before-values are the stored ones and the guard is the schedule\'s own text columns', async () => {
    const change = (await planById()).get(fx.idOf('found'))!;
    assert.deepEqual(change.before, { locationDetails: OLD, latitude: -7, longitude: 110, locationResolution: null });
    assert.deepEqual(change.guard, { location: 'Gedung Satu', locationKeywords: ['Gedung Satu', 'Kota Contohan'] });
  });

  await t.test('two plans over the same answers and `now` are identical', async () => {
    assert.deepEqual(await planOf(), await planOf());
  });

  await t.test('the dry run prints the counts by outcome and no fixture text, and writes nothing', async () => {
    const before = await snapshot();
    const dry = await runner.run(fixtureOnly, []);
    assert.equal(dry.code, EXIT_OK, textOf(dry));
    const printed = textOf(dry);
    assert.match(printed, /outcomes: replaced=\d+ cleared=\d+ unchanged=\d+ inherited=\d+ unresolved=\d+ protected=\d+ online-left-to-part-2=\d+/);
    assert.match(printed, /never-attempted pins selected: \d+ .*outside an Indonesia box \(approximate\): \d+/);
    assert.match(printed, /rows with text: \d+, distinct texts: \d+, distinct query tuples: \d+, rows without text: \d+/);
    assert.match(printed, /null-resolution rows without a pin: \d+ \(nothing to do\)/);
    assert.ok(!printed.includes(PREFIX) && !printed.includes('Gedung') && !printed.includes('Zoom') && !printed.includes('example.invalid'));
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('apply writes exactly the planned columns, a second plan is empty, restore returns every row to its start (both jsonb forms)', async () => {
    const before = await snapshot();
    const plannedIds = new Set((await planOf()).map((c) => c.id));
    const dir = path.join(runner.tempDir(), 'rollback');
    const applied = await runner.run(fixtureOnly, ['--apply', '--rollback-dir', dir]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    assert.ok(applied.out.includes(`applied: ${plannedIds.size}`), textOf(applied));

    const after = await snapshot();
    const pinColumns = ['updatedAt', 'locationDetails', 'latitude', 'longitude', 'locationResolution'];
    for (const [index, row] of after.entries()) {
      const was = before[index];
      const changedElsewhere = Object.keys(row).filter((k) => !pinColumns.includes(k) && !k.startsWith('display') && JSON.stringify(row[k as keyof typeof row]) !== JSON.stringify(was[k as keyof typeof was]));
      assert.deepEqual(changedElsewhere, [], 'only the four pin columns are written');
      if (!plannedIds.has(row.id)) assert.deepEqual(JSON.stringify({ ...row, updatedAt: 0 }), JSON.stringify({ ...was, updatedAt: 0 }), 'an unplanned row is untouched');
    }
    const found = after.find((r) => r.id === fx.idOf('found'))!;
    assert.deepEqual([found.latitude, found.longitude, found.locationResolution], [-6.2, 106.8, 'kw1']);
    assert.equal((await planOf()).length, 0, 'a second plan is empty');

    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await runner.run(fixtureOnly, ['--restore', rollback, '--apply', '--rollback-dir', path.join(runner.tempDir(), 'restore')]);
    assert.equal(restore.code, EXIT_OK, textOf(restore));
    assert.deepEqual((await snapshot()).map(({ updatedAt, ...r }) => r), before.map(({ updatedAt, ...r }) => r));
  });

  await t.test('a row edited between plan and apply is skipped and counted', async () => {
    const frozen = await planOf();
    const stale: DataScriptDefinition = { ...definition, plan: async () => frozen };
    await db.update(schedules).set({ location: 'Gedung Satu Diubah' }).where(inArray(schedules.id, [fx.idOf('found')]));
    const applied = await runner.run(stale, ['--apply', '--rollback-dir', path.join(runner.tempDir(), 'rollback-stale')]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    assert.ok(applied.out.includes('skipped-changed-since-plan: 1'), textOf(applied));
    const [row] = await db.select().from(schedules).where(inArray(schedules.id, [fx.idOf('found')]));
    assert.equal(row.locationResolution, null);
  });

  await t.test('the Indonesia box is approximate and by coordinates', () => {
    assert.equal(isOutsideIndonesiaBox(-7, 110), false);
    assert.equal(isOutsideIndonesiaBox(40, -70), true);
    assert.equal(isOutsideIndonesiaBox(-7, 10), true);
    assert.equal(isOutsideIndonesiaBox(20, 110), true);
    assert.equal(isOutsideIndonesiaBox(-20, 110), true);
    assert.equal(isOutsideIndonesiaBox(0, 150), true);
  });

  await t.test('an unset answers folder inside the repository is refused; the definition declares schedules only and imports no connection module', async () => {
    assert.deepEqual(Object.keys(definition.tables), ['schedules']);
    assert.equal(definition.name, 'regeocode-never-attempted-pins');
    const source = fs.readFileSync(path.join(__dirname, 'regeocode-never-attempted-pins.ts'), 'utf8');
    assert.ok(!/^import .*db\/client/m.test(source));
    process.env.PIN_REPAIR_ANSWERS_DIR = path.join(__dirname, 'inside-repository');
    await assert.rejects(() => db.transaction(async (tx) => definition.plan(tx as never, { now: NOW })), /Refused/);
    process.env.PIN_REPAIR_ANSWERS_DIR = answers;
  });

  await t.test('a row whose stored pin cannot be read is counted and never planned', async () => {
    await fx.event({ key: 'bad', name: 'bad', location: 'Gedung Sepuluh', schedules: [{ key: 'bad', start: START, location: 'Gedung Sepuluh' }] });
    await db.execute(sql`update schedules set location_details = to_jsonb('not json'::text) where id = ${fx.idOf('bad')}`);
    assert.ok(!(await planById()).has(fx.idOf('bad')));
  });
});
