import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import type { LocationDetails } from '@festgrid/shared-types';
import { schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { importSpecifiers } from '../test-support/source-scan.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { makeDataScriptRunner, textOf } from '../test-support/data-script-runner.js';
import { createPinFixtures, failingAccountReads, place } from '../test-support/pin-repair-fixtures.test.js';
import { buildPinQueryTuple, pinQueryKey, writePinAnswer, PIN_ANSWER_FORMAT, type PinAnswerResolution } from '../pin-repair/pin-answer.js';
import { needsPinLookup, selectPinRows } from '../pin-repair/select-pin-rows.js';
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
  await textEvent('city-rejected', 'Gedung Kota', { keywords: ['Gedung Kota', 'Kota Contohan', 'Provinsi Rekaan'] });
  await textEvent('low-confidence', 'Gedung Lemah');
  await fx.event({ key: 'coords-only', name: 'coords-only', location: 'Gedung Koordinat', postId: await fx.post(organizer), schedules: [{ key: 'coords-only', start: START, location: 'Gedung Koordinat', coordinatesOnly: { latitude: -7.5, longitude: 110.5 } }] });
  await fx.event({ key: 'prot-noid', name: 'prot-noid', location: 'Gedung Terlindung Dua', postId: await fx.post(organizer), schedules: [{ key: 'prot-noid', start: START, location: 'Gedung Terlindung Dua', details: stored }] });
  await fx.correction('prot-noid', { schedules: [{ location: 'Moderator text without an id' }] });
  // A curator posted it and an organizer is its verified publisher: the organizer's default is the bias, as in live ingestion (review patch).
  const curatedPost = await fx.post(curator);
  await fx.publisher(curatedPost, organizer);
  await fx.event({ key: 'curated', name: 'curated', location: 'Gedung Kurasi', postId: curatedPost, schedules: [{ key: 'curated', start: START, location: 'Gedung Kurasi', details: stored }] });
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
  const answer = async (key: string, resolution: PinAnswerResolution, details?: LocationDetails, extra: { cityRejected?: boolean } = {}) => {
    const selection = await db.transaction(async (tx) => selectPinRows(tx as never, { now: NOW, withDecidingAccount: true }));
    const row = selection.rows.find((r) => r.scheduleId === fx.idOf(key));
    assert.ok(row, `row ${key}`);
    const tuple = buildPinQueryTuple(row, 'ID')!;
    writePinAnswer(answers, { format: PIN_ANSWER_FORMAT, key: pinQueryKey(tuple), resolution, ...(details ? { details } : {}), ...(extra.cityRejected ? { cityRejected: true } : {}) });
  };
  await answer('found', 'kw1', NEW_POINT);
  await answer('found-object', 'fb1', NEW_POINT);
  await answer('shared-a', 'fb2', NEW_POINT);
  await answer('same', 'fb1', place(-6.2, 106.8, { city: 'Kota Contohan', confidence: 1, matchType: 'full_match' }));
  await answer('nothing', 'none');
  await answer('skipped', 'skipped');
  await answer('city-rejected', 'none', undefined, { cityRejected: true });
  await answer('low-confidence', 'fb1', place(-6.3, 106.9, { city: 'Kota Contohan', confidence: 0.2, matchType: 'city_level' }));
  await answer('coords-only', 'kw1', NEW_POINT);
  await answer('prot-noid', 'kw1', NEW_POINT);
  await answer('curated', 'fb1', NEW_POINT);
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
    assert.equal(outcome('coords-only'), 'replaced', 'a pin held only in the coordinate columns is re-geocoded (review patch)');
    assert.equal(outcome('curated'), 'replaced', 'the answer written for the deciding account (the publisher) is found');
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
    for (const key of ['skipped', 'missing', 'online', 'protected', 'prot-noid', 'attempted', 'past', 'nopin']) assert.ok(!plan.has(fx.idOf(key)), `${key} not planned`);
  });

  await t.test('before-values are the stored ones and the guard is the schedule\'s own text columns', async () => {
    const change = (await planById()).get(fx.idOf('found'))!;
    assert.deepEqual(change.before, { locationDetails: OLD, latitude: -7, longitude: 110, locationResolution: null });
    assert.deepEqual(change.guard, { location: 'Gedung Satu', locationKeywords: ['Gedung Satu', 'Kota Contohan'] });
  });

  await t.test('two plans over the same answers and `now` are identical', async () => {
    assert.deepEqual(await planOf(), await planOf());
  });

  await t.test('a REAL database error (a failed query inside the plan transaction) while reading the deciding account leaves the row unresolved, never cleared (review patch)', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line?: unknown) => void lines.push(String(line));
    let plan: PlannedUpdate[];
    try {
      plan = (await db.transaction(async (tx) => {
        return definition.plan(failingAccountReads(tx) as never, { now: NOW });
      })).filter((c) => fx.isFixtureId(c.id)) as PlannedUpdate[];
    } finally {
      console.log = original;
    }
    const planned = new Set(plan.map((c) => c.id));
    // Rows with a post could not read their account: not planned (before the fix `curator` and `no-text` rows were cleared on a read error).
    for (const key of ['inherit-organizer', 'curator', 'personal', 'publisher', 'found', 'nothing']) assert.ok(!planned.has(fx.idOf(key)), `${key} left alone`);
    assert.ok(planned.has(fx.idOf('no-post')), 'a row without a post never needed the account');
    assert.match(lines.join('\n'), /deciding account unreadable \(left unresolved\): [1-9]\d*/);
  });

  await t.test('the lookup counts are those of the operator script: online-only, protected and unreadable rows are not looked up (review patch)', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line?: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
    } finally {
      console.log = original;
    }
    const selection = await db.transaction(async (tx) => selectPinRows(tx as never, { now: NOW, withDecidingAccount: true }));
    const lookups = selection.rows.filter((r) => r.locationResolution === null && needsPinLookup(r));
    const tuples = new Set(lookups.map((r) => pinQueryKey(buildPinQueryTuple(r, 'ID')!)));
    const texts = new Set(lookups.map((r) => buildPinQueryTuple(r, 'ID')!.text));
    assert.match(lines.join('\n'), new RegExp(`distinct texts: ${texts.size}, distinct query tuples: ${tuples.size},`));
    assert.ok(!texts.has('zoom meeting'));
  });

  await t.test('a different DEFAULT_COUNTRY_CODE changes every tuple key: the dry run says how many tuples have no answer and warns (review patch)', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line?: unknown) => void lines.push(String(line));
    const previousCountry = process.env.DEFAULT_COUNTRY_CODE;
    process.env.DEFAULT_COUNTRY_CODE = 'MY';
    try {
      const plan = (await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }))).filter((c) => fx.isFixtureId(c.id));
      // Every text row lost its answer, so none of them is replaced or cleared by an answer.
      assert.ok(!plan.some((c) => c.id === fx.idOf('found')));
    } finally {
      console.log = original;
      // Back to what it was, not to a literal: the suite-level setup owns the value (and removes it afterwards).
      if (previousCountry === undefined) delete process.env.DEFAULT_COUNTRY_CODE;
      else process.env.DEFAULT_COUNTRY_CODE = previousCountry;
    }
    const printed = lines.join('\n');
    assert.match(printed, /query tuples without an answer: [1-9]\d* \(country hint MY\)/);
    assert.match(printed, /WARNING: some tuples have no answer/);
  });

  await t.test('the dry run prints the counts by outcome and no fixture text, and writes nothing', async () => {
    const before = await snapshot();
    const dry = await runner.run(fixtureOnly, []);
    assert.equal(dry.code, EXIT_OK, textOf(dry));
    const printed = textOf(dry);
    assert.match(printed, /outcomes: replaced=\d+ cleared=\d+ unchanged=\d+ inherited=\d+ unresolved=\d+ protected=\d+ online-left-to-part-2=\d+/);
    assert.match(printed, /never-attempted pins selected: \d+ .*outside an Indonesia box \(approximate\): \d+/);
    assert.match(printed, /rows with text: \d+, distinct texts: \d+, distinct query tuples: \d+, rows without text: \d+/);
    assert.match(printed, /rows whose answer records a city rejection \(a keyword step named another city; a later step may still have placed the pin\): 1, of which cleared: 1/);
    assert.match(printed, /answers whose pin visitors would not see \(low confidence, written as production stores them\): 1;/);
    assert.match(printed, /query tuples without an answer: \d+ \(country hint ID\)/);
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
    // `schedules.updated_at` is not written (no trigger, no `$onUpdate`): the four-column `GRANT UPDATE` of docs/infrastructure/3-database.md is enough.
    assert.deepEqual(after.map((r) => r.updatedAt), before.map((r) => r.updatedAt), 'updated_at is untouched');
    // `display*` are the generated columns PostgreSQL recomputes in the same UPDATE; they are not written by the script (as in the clearing test).
    const pinColumns = ['locationDetails', 'latitude', 'longitude', 'locationResolution'];
    for (const [index, row] of after.entries()) {
      const was = before[index];
      const changedElsewhere = Object.keys(row).filter((k) => !pinColumns.includes(k) && !k.startsWith('display') && JSON.stringify(row[k as keyof typeof row]) !== JSON.stringify(was[k as keyof typeof was]));
      assert.deepEqual(changedElsewhere, [], 'only the four pin columns are written');
      if (!plannedIds.has(row.id)) assert.deepEqual(JSON.stringify(row), JSON.stringify(was), 'an unplanned row is untouched');
    }
    const found = after.find((r) => r.id === fx.idOf('found'))!;
    assert.deepEqual([found.latitude, found.longitude, found.locationResolution], [-6.2, 106.8, 'kw1']);
    assert.equal((await planOf()).length, 0, 'a second plan is empty');

    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await runner.run(fixtureOnly, ['--restore', rollback, '--apply', '--rollback-dir', path.join(runner.tempDir(), 'restore')]);
    assert.equal(restore.code, EXIT_OK, textOf(restore));
    assert.deepEqual(await snapshot(), before);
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
    assert.ok(!/db\/client/.test(importSpecifiers(source).join('\n')), 'no static, multi-line or dynamic import of the connection module');
    process.env.PIN_REPAIR_ANSWERS_DIR = path.join(__dirname, 'inside-repository');
    try {
      await assert.rejects(() => db.transaction(async (tx) => definition.plan(tx as never, { now: NOW })), /Refused/);
    } finally {
      process.env.PIN_REPAIR_ANSWERS_DIR = answers;
    }
  });

  await t.test('an EVENT-sourced row (no text of its own): an edit of the event text between plan and apply skips it (review round 2)', async () => {
    await fx.event({ key: 'ev-sourced', name: 'ev-sourced', location: 'Gedung Sumber Acara', postId: await fx.post(organizer), schedules: [{ key: 'ev-sourced', start: START, details: stored }] });
    await answer('ev-sourced', 'kw1', NEW_POINT);
    const frozen = (await planOf()).filter((c) => c.id === fx.idOf('ev-sourced'));
    assert.equal(frozen.length, 1, 'planned from the event text');
    assert.equal(frozen[0].sourceGuard?.table, 'events');
    const stale: DataScriptDefinition = { ...definition, plan: async () => frozen };
    await db.execute(sql`update events set location = 'Gedung Sumber Diubah' where id = (select event_id from schedules where id = ${fx.idOf('ev-sourced')})`);
    const applied = await runner.run(stale, ['--apply', '--rollback-dir', path.join(runner.tempDir(), 'rollback-event-edit')]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    assert.ok(applied.out.includes('skipped-changed-since-plan: 1'), textOf(applied));
    const [row] = await db.select().from(schedules).where(inArray(schedules.id, [fx.idOf('ev-sourced')]));
    assert.equal(row.locationResolution, null, 'the pin computed from the old event text was not written');
  });

  await t.test('a row with NO text (inherit): an event text set between plan and apply skips it (review round 3)', async () => {
    await noTextEvent('inherit-late', organizer); // a fresh row: earlier tests applied the others
    const frozen = (await planOf()).filter((c) => c.id === fx.idOf('inherit-late'));
    assert.equal(frozen.length, 1, 'planned as inherited');
    assert.equal(frozen[0].sourceGuard?.table, 'events', 'the event row it read is guarded');
    const stale: DataScriptDefinition = { ...definition, plan: async () => frozen };
    const eventOf = sql`(select event_id from schedules where id = ${fx.idOf('inherit-late')})`;
    await db.execute(sql`update events set location = 'Gedung Baru Terisi' where id = ${eventOf}`);
    try {
      const applied = await runner.run(stale, ['--apply', '--rollback-dir', path.join(runner.tempDir(), 'rollback-no-text-edit')]);
      assert.equal(applied.code, EXIT_OK, textOf(applied));
      assert.ok(applied.out.includes('skipped-changed-since-plan: 1'), textOf(applied));
      const [row] = await db.select().from(schedules).where(inArray(schedules.id, [fx.idOf('inherit-late')]));
      assert.equal(row.locationResolution, null, 'the inherited default was not written over a schedule whose event now has text');
    } finally {
      await db.execute(sql`update events set location = 'Location not specified' where id = ${eventOf}`);
    }
  });

  await t.test('a row with text whose deciding account is unreadable keeps its own label when protected or online only; a skipped answer is no answer (review round 2)', async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line?: unknown) => void lines.push(String(line));
    try {
      await db.transaction(async (tx) => {
        return definition.plan(failingAccountReads(tx) as never, { now: NOW });
      });
    } finally {
      console.log = original;
    }
    const outcomes = lines.find((line) => line.startsWith('outcomes:')) ?? '';
    // `online` and `protected` are fixtures with a post: their account cannot be read, yet they are not "unresolved".
    assert.match(outcomes, /protected=[1-9]\d*/);
    assert.match(outcomes, /online-left-to-part-2=[1-9]\d*/);
    // A `skipped` answer ("could not look") is no answer: the count of tuples without one drops by exactly one when the skipped tuple gets a real answer.
    const missingCount = async () => {
      const printed: string[] = [];
      console.log = (line?: unknown) => void printed.push(String(line));
      try {
        await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }));
      } finally {
        console.log = original;
      }
      return Number(/query tuples without an answer: (\d+)/.exec(printed.join('\n'))?.[1]);
    };
    const withSkipped = await missingCount();
    await answer('skipped', 'none');
    const withoutSkipped = await missingCount();
    await answer('skipped', 'skipped');
    assert.equal(withSkipped - withoutSkipped, 1, 'the skipped tuple counts as one without an answer');
  });

  await t.test('a row whose stored pin cannot be read is counted and never planned', async () => {
    await fx.event({ key: 'bad', name: 'bad', location: 'Gedung Sepuluh', schedules: [{ key: 'bad', start: START, location: 'Gedung Sepuluh' }] });
    await db.execute(sql`update schedules set location_details = to_jsonb('not json'::text) where id = ${fx.idOf('bad')}`);
    assert.ok(!(await planById()).has(fx.idOf('bad')));
  });
});
