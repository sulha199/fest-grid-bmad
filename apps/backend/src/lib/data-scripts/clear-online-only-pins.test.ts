import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import { schedules } from '@festgrid/database';
import { db } from '../../db/client.js';
import { importSpecifiers } from '../test-support/source-scan.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { makeDataScriptRunner, textOf } from '../test-support/data-script-runner.js';
import { createPinFixtures, place } from '../test-support/pin-repair-fixtures.test.js';
import { EXIT_OK, type DataScriptDefinition, type PlannedUpdate } from './data-script-harness.js';
import { ONLINE_PIN_REFERENCE_COUNT, definition } from './clear-online-only-pins.js';

/** Story 11.16 (part 2) -- the clearing definition and its whole flow, on the LOCAL database with made-up fixtures (name prefix, year 2033). */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const PREFIX = 'pin-clear ';
const NOW = new Date('2033-03-10T17:30:00.000Z');
const PIN = place(-7, 110, { city: 'Kota Contohan' });

test('clear-online-only-pins (local database)', async (t) => {
  const fx = await createPinFixtures(PREFIX);
  const runner = makeDataScriptRunner(LOCAL_URL, NOW);
  t.after(async () => {
    await fx.cleanup();
    runner.cleanup();
  });
  const stored = { value: PIN, form: 'string' as const };
  const storedObject = { value: PIN, form: 'object' as const };

  await fx.event({ key: 'zoom', name: 'zoom', location: 'Zoom Meeting', schedules: [{ key: 'zoom', start: '2033-04-20', location: 'Zoom Meeting', details: storedObject }] });
  await fx.event({ key: 'channel', name: 'channel', location: 'Channel Fiktif', schedules: [{ key: 'channel', start: '2033-04-20', location: 'Channel Fiktif', keywords: ['YouTube'], details: stored }] });
  await fx.event({ key: 'online-event-text', name: 'online-event-text', location: 'Online', schedules: [{ key: 'online-event-text', start: '2033-04-20', details: stored }] });
  await fx.event({ key: 'hybrid', name: 'hybrid', location: 'Online dan Gedung Fiktif', schedules: [{ key: 'hybrid', start: '2033-04-20', location: 'Online dan Gedung Fiktif', details: stored }] });
  await fx.event({ key: 'venue-keywords', name: 'venue-keywords', location: 'Gedung Fiktif', schedules: [{ key: 'venue-keywords', start: '2033-04-20', location: 'Gedung Fiktif', keywords: ['Gedung Fiktif', 'YouTube'], details: stored }] });
  await fx.event({ key: 'past', name: 'past', location: 'Zoom Meeting', schedules: [{ key: 'past', start: '2033-01-05', location: 'Zoom Meeting', details: stored }] });
  await fx.event({ key: 'nopin', name: 'nopin', location: 'Zoom Meeting', schedules: [{ key: 'nopin', start: '2033-04-20', location: 'Zoom Meeting' }] });
  await fx.event({ key: 'gone', name: 'gone', location: 'Zoom Meeting', deleted: true, schedules: [{ key: 'gone', start: '2033-04-20', location: 'Zoom Meeting', details: stored }] });
  await fx.event({ key: 'protected', name: 'protected', location: 'Zoom Meeting', schedules: [{ key: 'protected', start: '2033-04-20', location: 'Zoom Meeting', details: stored }] });
  await fx.correction('protected', { schedules: [{ id: fx.idOf('protected'), locationDetails: { moderator: true } }] });
  await fx.event({ key: 'coords-only', name: 'coords-only', location: 'Zoom Meeting', schedules: [{ key: 'coords-only', start: '2033-04-20', location: 'Zoom Meeting', coordinatesOnly: { latitude: -7.5, longitude: 110.5 } }] });
  // Whole-event protection (owner 2026-12-23): a correction that names a place field but no schedule id protects every schedule of its event.
  await fx.event({ key: 'protected-noid', name: 'protected-noid', location: 'Zoom Meeting', schedules: [{ key: 'protected-noid', start: '2033-04-20', location: 'Zoom Meeting', details: stored }] });
  await fx.correction('protected-noid', { schedules: [{ location: 'Moderator text' }] });
  await fx.event({ key: 'bad', name: 'bad', location: 'Zoom Meeting', schedules: [{ key: 'bad', start: '2033-04-20', location: 'Zoom Meeting' }] });
  await db.execute(sql`update schedules set location_details = to_jsonb('not json'::text) where id = ${fx.idOf('bad')}`);

  const fixtureOnly: DataScriptDefinition = {
    ...definition,
    async plan(executor, context) {
      return (await definition.plan(executor, context)).filter((change) => fx.isFixtureId(change.id));
    },
  };
  const planOf = async (): Promise<PlannedUpdate[]> => (await db.transaction(async (tx) => definition.plan(tx as never, { now: NOW }))).filter((c) => fx.isFixtureId(c.id)) as PlannedUpdate[];
  const snapshot = async () => db.select().from(schedules).where(inArray(schedules.id, fx.allScheduleIds())).orderBy(schedules.id);

  await t.test('only online-only places with a pin of an active schedule are planned, and the four columns move together', async () => {
    const plan = await planOf();
    const planned = new Set(plan.map((c) => c.id));
    for (const key of ['zoom', 'channel', 'online-event-text', 'coords-only']) assert.ok(planned.has(fx.idOf(key)), `${key} planned`);
    for (const key of ['hybrid', 'venue-keywords', 'past', 'nopin', 'gone', 'protected', 'protected-noid', 'bad']) assert.ok(!planned.has(fx.idOf(key)), `${key} not planned`);
    assert.equal(plan.length, 4);
    for (const change of plan) {
      assert.deepEqual(change.after, { locationDetails: null, latitude: null, longitude: null, locationResolution: 'online' });
      assert.deepEqual(Object.keys(change.before).sort(), ['latitude', 'locationDetails', 'locationResolution', 'longitude']);
      assert.equal(change.outcome, 'cleared');
    }
  });

  await t.test('the plan is deterministic: sorted ids, the same twice', async () => {
    const first = await planOf();
    assert.deepEqual(first, await planOf());
    assert.deepEqual(first.map((c) => c.id), [...first.map((c) => c.id)].sort());
  });

  await t.test('the dry run prints the count line against the 72 of 2026-11-24 and no fixture text; it writes nothing', async () => {
    const before = await snapshot();
    const dry = await runner.run(fixtureOnly, []);
    assert.equal(dry.code, EXIT_OK, textOf(dry));
    const printed = textOf(dry);
    assert.match(printed, new RegExp(`active online-only pins: \\d+ \\(2026-11-24 reference: ${ONLINE_PIN_REFERENCE_COUNT}\\)`));
    assert.match(printed, /online-only pins left alone as protected by a correction: \d+, unreadable \(unguardable\): \d+/);
    assert.ok(!printed.includes(PREFIX) && !printed.includes('Zoom') && !printed.includes('Fiktif') && !printed.includes('example.invalid'));
    assert.deepEqual(await snapshot(), before);
  });

  await t.test('apply writes exactly the planned columns of the planned rows; a second plan is empty; restore returns the start state (both jsonb forms)', async () => {
    const before = await snapshot();
    const dir = path.join(runner.tempDir(), 'rollback');
    const applied = await runner.run(fixtureOnly, ['--apply', '--rollback-dir', dir]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    assert.ok(applied.out.includes('applied: 4'), textOf(applied));

    const after = await snapshot();
    // `schedules.updated_at` is not written (no trigger, no `$onUpdate`): the four-column `GRANT UPDATE` of docs/infrastructure/3-database.md is enough for the apply role.
    assert.deepEqual(after.map((r) => r.updatedAt), before.map((r) => r.updatedAt), 'updated_at is untouched');
    const byId = new Map(after.map((r) => [r.id, r]));
    for (const key of ['zoom', 'channel', 'online-event-text', 'coords-only']) {
      const r = byId.get(fx.idOf(key))!;
      assert.deepEqual([r.locationDetails, r.latitude, r.longitude, r.locationResolution], [null, null, null, 'online'], key);
    }
    const strip = (rows: typeof before, ids: string[]) => rows.filter((r) => ids.includes(r.id));
    const untouched = ['hybrid', 'venue-keywords', 'past', 'nopin', 'protected', 'protected-noid', 'bad'].map((k) => fx.idOf(k));
    assert.deepEqual(strip(after, untouched), strip(before, untouched), 'past, protected and the others keep their pin');
    const columnsChanged = (a: (typeof before)[number], b: (typeof before)[number]) =>
      Object.keys(a).filter((k) => !['locationDetails', 'latitude', 'longitude', 'locationResolution'].includes(k) && !k.startsWith('display') && // `display*` are the generated columns PostgreSQL recomputes in the same UPDATE (as in the re-geocode test)
         JSON.stringify(a[k as keyof typeof a]) !== JSON.stringify(b[k as keyof typeof b]));
    for (const key of ['zoom', 'channel', 'online-event-text']) {
      assert.deepEqual(columnsChanged(byId.get(fx.idOf(key))!, before.find((r) => r.id === fx.idOf(key))!), [], `${key}: nothing else is written`);
    }
    assert.equal((await planOf()).length, 0, 'a second plan is empty');

    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await runner.run(fixtureOnly, ['--restore', rollback, '--apply', '--rollback-dir', path.join(runner.tempDir(), 'restore')]);
    assert.equal(restore.code, EXIT_OK, textOf(restore));
    const restored = await snapshot();
    assert.deepEqual(restored, before);
  });

  await t.test('a row edited between plan and apply is skipped and counted, never overwritten', async () => {
    const frozen = await planOf();
    const stale: DataScriptDefinition = { ...definition, plan: async () => frozen };
    await db.update(schedules).set({ location: 'Gedung Fiktif Baru' }).where(inArray(schedules.id, [fx.idOf('zoom')]));
    const dir = path.join(runner.tempDir(), 'rollback-stale');
    const applied = await runner.run(stale, ['--apply', '--rollback-dir', dir]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    assert.ok(applied.out.includes('skipped-changed-since-plan: 1'), textOf(applied));
    const [zoom] = await db.select().from(schedules).where(inArray(schedules.id, [fx.idOf('zoom')]));
    assert.equal(zoom.locationResolution, null, 'the edited row kept its pin');
    assert.notEqual(zoom.latitude, null);
    // Put the fixtures back for the checks below.
    const rollback = path.join(dir, fs.readdirSync(dir).find((name) => !name.endsWith('.applied.json')) as string);
    const restore = await runner.run(fixtureOnly, ['--restore', rollback, '--apply', '--rollback-dir', path.join(runner.tempDir(), 'restore-stale')]);
    assert.equal(restore.code, EXIT_OK, textOf(restore));
  });

  await t.test('an EVENT-sourced row (no text of its own): an edit of the event text between plan and apply skips it (review round 2)', async () => {
    const frozen = (await planOf()).filter((c) => c.id === fx.idOf('online-event-text'));
    assert.equal(frozen.length, 1, 'planned from the event text');
    assert.equal(frozen[0].sourceGuard?.table, 'events');
    const stale: DataScriptDefinition = { ...definition, plan: async () => frozen };
    await db.execute(sql`update events set location = 'Gedung Fiktif Baru' where id = (select event_id from schedules where id = ${fx.idOf('online-event-text')})`);
    const dir = path.join(runner.tempDir(), 'rollback-event-edit');
    const applied = await runner.run(stale, ['--apply', '--rollback-dir', dir]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    assert.ok(applied.out.includes('skipped-changed-since-plan: 1'), textOf(applied));
    const [row] = await db.select().from(schedules).where(inArray(schedules.id, [fx.idOf('online-event-text')]));
    assert.equal(row.locationResolution, null, 'the pin computed from the old event text was not written');
    assert.notEqual(row.latitude, null);
    // The same row with the event text unchanged is applied (the guard does not block a good row).
    await db.execute(sql`update events set location = 'Online' where id = (select event_id from schedules where id = ${fx.idOf('online-event-text')})`);
    const again = await runner.run(stale, ['--apply', '--rollback-dir', path.join(runner.tempDir(), 'rollback-event-same')]);
    assert.equal(again.code, EXIT_OK, textOf(again));
    assert.ok(!again.out.includes('skipped-changed-since-plan: 1'), textOf(again));
    const [done] = await db.select().from(schedules).where(inArray(schedules.id, [fx.idOf('online-event-text')]));
    assert.equal(done.locationResolution, 'online');
  });

  await t.test('the nearby filter no longer matches a cleared row (the same coordinate columns the list query reads)', async () => {
    await db.update(schedules).set({ location: 'Zoom Meeting' }).where(inArray(schedules.id, [fx.idOf('zoom')]));
    const applied = await runner.run(fixtureOnly, ['--apply', '--rollback-dir', path.join(runner.tempDir(), 'rollback-near')]);
    assert.equal(applied.code, EXIT_OK, textOf(applied));
    const rows = await db.select({ id: schedules.id, latitude: schedules.latitude, longitude: schedules.longitude }).from(schedules).where(inArray(schedules.id, [fx.idOf('zoom'), fx.idOf('hybrid')]));
    const near = (r: { latitude: number | null; longitude: number | null }) => r.latitude !== null && r.longitude !== null;
    assert.equal(near(rows.find((r) => r.id === fx.idOf('zoom'))!), false);
    assert.equal(near(rows.find((r) => r.id === fx.idOf('hybrid'))!), true);
  });

  await t.test('the definition declares schedules only and imports no connection module', () => {
    assert.deepEqual(Object.keys(definition.tables), ['schedules']);
    assert.equal(definition.name, 'clear-online-only-pins');
    const source = fs.readFileSync(path.join(__dirname, 'clear-online-only-pins.ts'), 'utf8');
    assert.ok(!/db\/client/.test(importSpecifiers(source).join('\n')), 'no static, multi-line or dynamic import of the connection module');
  });
});
