import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { createPinFixtures, failingAccountReads, place } from '../test-support/pin-repair-fixtures.test.js';
import { db } from '../../db/client.js';
import { selectPinRows, storedCoordinatesOf } from './select-pin-rows.js';

/** Story 11.16, Task 3.4 -- the shared row selection, on the LOCAL database with made-up fixtures (name prefix, year 2033). */
assertLocalDatabase();

const PREFIX = 'pin-select ';
const NOW = new Date('2033-03-10T17:30:00.000Z');
const PIN = place(-7, 110, { city: 'Kota Contohan' });

test('selectPinRows (local database)', async (t) => {
  const fx = await createPinFixtures(PREFIX);
  t.after(() => fx.cleanup());
  const org = await fx.account('organizer', place(-6, 109));
  const post = await fx.post(org);

  await fx.event({ key: 'own', name: 'own', location: 'Event text', postId: post, schedules: [{ key: 'own', start: '2033-04-20', location: 'Own text', keywords: ['Own Venue', 'Own City'], details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'ev', name: 'ev', location: 'Event text', keywords: ['Event Venue', 'Event City'], schedules: [{ key: 'ev', start: '2033-04-20', details: { value: PIN, form: 'object' } }] });
  await fx.event({ key: 'ph', name: 'ph', location: 'Location not specified', schedules: [{ key: 'ph', start: '2033-04-20', location: '  ', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'past', name: 'past', location: 'Past text', schedules: [{ key: 'past', start: '2033-01-05', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'gone', name: 'gone', location: 'Gone text', deleted: true, schedules: [{ key: 'gone', start: '2033-04-20', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'nopin', name: 'nopin', location: 'No pin text', schedules: [{ key: 'nopin', start: '2033-04-20' }, { key: 'nopin-done', start: '2033-04-21', resolution: 'none' }] });
  await fx.event({ key: 'prot-own', name: 'prot-own', location: 'Event text', schedules: [{ key: 'prot-own', start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'prot-ev', name: 'prot-ev', location: 'Event text', schedules: [{ key: 'prot-ev', start: '2033-04-20', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'prot-ev-own', name: 'prot-ev-own', location: 'Event text', schedules: [{ key: 'prot-ev-own', start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'other-field', name: 'other-field', location: 'Event text', schedules: [{ key: 'other-field', start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'prot-noid', name: 'prot-noid', location: 'Event text', schedules: [{ key: 'prot-noid', start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }, { key: 'prot-noid-2', start: '2033-04-21', location: 'Own text', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'prot-kw', name: 'prot-kw', location: 'Event text', schedules: [{ key: 'prot-kw', start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'prot-sibling', name: 'prot-sibling', location: 'Event text', schedules: [{ key: 'prot-sibling-a', start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }, { key: 'prot-sibling-b', start: '2033-04-21', location: 'Own text', details: { value: PIN, form: 'string' } }] });
  await fx.event({ key: 'coords', name: 'coords', location: 'Coords text', schedules: [{ key: 'coords', start: '2033-04-20', coordinatesOnly: { latitude: -7.5, longitude: 110.5 } }] });
  const curator = await fx.account('curator', place(-4, 100));
  const curatorPost = await fx.post(curator);
  await fx.publisher(curatorPost, org);
  await fx.event({ key: 'curated', name: 'curated', location: 'Curated text', postId: curatorPost, schedules: [{ key: 'curated', start: '2033-04-20', location: 'Curated text', details: { value: PIN, form: 'string' } }] });
  // Owner decision 2026-12-23: a deciding account that is not a confirmed organizer gives no bias, whatever default it stores.
  const curatorOnlyPost = await fx.post(curator);
  await fx.event({ key: 'curator-only', name: 'curator-only', location: 'Curator only text', postId: curatorOnlyPost, schedules: [{ key: 'curator-only', start: '2033-04-20', location: 'Curator only text', details: { value: PIN, form: 'string' } }] });
  await fx.correction('prot-own', { schedules: [{ id: fx.idOf('prot-own'), location: 'Moderator text' }] });
  // Whole-event protection (owner 2026-12-23): a schedule entry WITHOUT an id, and a correction naming only the keywords, protect every schedule of the event.
  await fx.correction('prot-noid', { schedules: [{ location: 'Moderator text without an id' }] });
  await fx.correction('prot-kw', { locationKeywords: ['Moderator Venue', 'Moderator City'] });
  await fx.correction('prot-sibling', { schedules: [{ id: fx.idOf('prot-sibling-a'), latitude: 1 }] });
  await fx.correction('prot-ev', { location: 'Moderator event text' });
  await fx.correction('prot-ev-own', { location: 'Moderator event text' });
  await fx.correction('other-field', { schedules: [{ id: fx.idOf('other-field'), title: 'Another title' }] });

  // Review round 2: how `corrections.proposed_data` is stored. The application's drizzle path writes a jsonb STRING holding the JSON text; a value
  // nobody can parse, and a schedule list with a null entry, must protect (or at least not stop the read), never silently protect nothing.
  for (const key of ['prot-string', 'prot-garbled', 'prot-nullentry']) {
    await fx.event({ key, name: key, location: 'Event text', schedules: [{ key, start: '2033-04-20', location: 'Own text', details: { value: PIN, form: 'string' } }] });
    await fx.correction(key, { location: 'Moderator text' });
  }
  const setProposed = async (key: string, value: string) =>
    db.execute(sql`update corrections set proposed_data = ${value}::jsonb where event_id = (select event_id from schedules where id = ${fx.idOf(key)})`);
  await setProposed('prot-string', JSON.stringify(JSON.stringify({ location: 'Moderator text', schedules: [] })));
  await setProposed('prot-garbled', JSON.stringify('this is not json'));
  await setProposed('prot-nullentry', JSON.stringify({ schedules: [null, 5, { id: fx.idOf('prot-nullentry'), location: 'Moderator text' }] }));

  // Review round 3: the account default is normalized once, whatever form it is stored in; a default that is out of range is no default.
  const accountStr = await fx.account('organizer');
  const accountBad = await fx.account('organizer');
  await db.execute(sql`update social_media_account_profiles set default_location = ${JSON.stringify(JSON.stringify(place(-5, 108, { city: 'Kota Rekaan' })))}::jsonb where id = ${accountStr}`);
  await db.execute(sql`update social_media_account_profiles set default_location = ${JSON.stringify({ coordinates: { latitude: 999, longitude: 108 } })}::jsonb where id = ${accountBad}`);
  for (const [key, account] of [['acct-string', accountStr], ['acct-bad', accountBad]] as const) {
    await fx.event({ key, name: key, postId: await fx.post(account), schedules: [{ key, start: '2033-04-20', details: { value: PIN, form: 'string' } }] });
  }

  const selection = await db.transaction(async (tx) => selectPinRows(tx as never, { now: NOW, withDecidingAccount: true }));
  const mine = new Map(selection.rows.filter((row) => fx.isFixtureId(row.scheduleId)).map((row) => [row.scheduleId, row]));
  const row = (key: string) => mine.get(fx.idOf(key));

  await t.test('a past schedule, a soft-deleted event and a schedule without a pin are never returned', () => {
    assert.equal(row('past'), undefined);
    assert.equal(row('gone'), undefined);
    assert.equal(row('nopin'), undefined);
    assert.equal(row('nopin-done'), undefined);
  });

  await t.test('schedules without a pin and without a resolution are counted, nothing else', () => {
    assert.ok(selection.nullResolutionWithoutPin >= 1);
    assert.ok(selection.activeSchedules >= mine.size);
  });

  await t.test('the schedule\'s own text beats the event text, with its own keywords', () => {
    assert.deepEqual(row('own')?.source, { text: 'Own text', keywords: ['Own Venue', 'Own City'], from: 'schedule' });
  });

  await t.test('without its own text the event text and the event keywords are used, never the other way round', () => {
    assert.deepEqual(row('ev')?.source, { text: 'Event text', keywords: ['Event Venue', 'Event City'], from: 'event' });
    assert.deepEqual(row('prot-ev')?.source, { text: 'Event text', keywords: null, from: 'event' });
  });

  await t.test('the placeholder and a blank text count as no text', () => {
    assert.equal(row('ph')?.source, null);
  });

  await t.test('both stored jsonb forms are read; the pin and the account default come through', () => {
    assert.deepEqual(row('own')?.storedDetails?.coordinates, PIN.coordinates);
    assert.deepEqual(row('ev')?.storedDetails?.coordinates, PIN.coordinates);
    assert.deepEqual(storedCoordinatesOf(row('ev')!), PIN.coordinates);
    assert.deepEqual(row('own')?.accountDefaultLocation?.coordinates, { latitude: -6, longitude: 109 });
    assert.equal(row('own')?.decidingAccount?.id, org);
    assert.equal(row('own')?.postId, post);
    assert.equal(row('own')?.postAccountId, org);
    assert.equal(row('ev')?.postId, null);
    assert.equal(row('ev')?.accountDefaultLocation, null);
    assert.equal(row('own')?.unguardable, false);
  });

  await t.test('protection covers the whole event: any applied correction naming a place field, with or without a schedule id (review patch)', () => {
    assert.equal(row('prot-own')?.protectedByCorrection, true);
    assert.equal(row('prot-ev')?.protectedByCorrection, true);
    // An event-level `location` correction now protects an own-text schedule too.
    assert.equal(row('prot-ev-own')?.protectedByCorrection, true);
    assert.equal(row('prot-noid')?.protectedByCorrection, true, 'a schedule entry without an id');
    assert.equal(row('prot-noid-2')?.protectedByCorrection, true, 'the sibling schedule of the same event');
    assert.equal(row('prot-kw')?.protectedByCorrection, true, 'keywords only');
    assert.equal(row('prot-sibling-a')?.protectedByCorrection, true);
    assert.equal(row('prot-sibling-b')?.protectedByCorrection, true, 'a correction of one schedule protects its siblings');
    assert.equal(row('other-field')?.protectedByCorrection, false, 'another field protects nothing');
    assert.equal(row('own')?.protectedByCorrection, false);
  });

  await t.test('corrections stored as a jsonb string, unreadable, or with a null schedule entry still protect, and never stop the read (review round 2)', () => {
    assert.equal(row('prot-string')?.protectedByCorrection, true, 'the double-encoded string form is read');
    assert.equal(row('prot-garbled')?.protectedByCorrection, true, 'a value nobody can read protects the whole event');
    assert.equal(row('prot-nullentry')?.protectedByCorrection, true, 'a null or non-object entry is skipped, the real one counts');
  });

  await t.test('a pin held only in the coordinate columns is a pin (review patch)', () => {
    const coords = row('coords');
    assert.ok(coords, 'returned');
    assert.equal(coords.storedDetails, null);
    assert.deepEqual(storedCoordinatesOf(coords), { latitude: -7.5, longitude: 110.5 });
  });

  await t.test('the deciding account biases the lookup, as in production: the publisher of a curator post, not the posting curator (review patch)', () => {
    const curated = row('curated');
    assert.equal(curated?.decidingAccount?.id, org);
    assert.deepEqual(curated?.accountDefaultLocation?.coordinates, { latitude: -6, longitude: 109 });
  });

  await t.test('a curator deciding account gives no bias, although it stores a default (owner decision 2026-12-23)', () => {
    const only = row('curator-only');
    assert.equal(only?.decidingAccount?.id, curator);
    assert.equal(only?.accountDefaultLocation, null);
  });

  await t.test('an account default stored as a jsonb string is read as an object for the bias AND the decision; an out-of-range default is none (review round 3)', () => {
    const str = row('acct-string');
    assert.equal(typeof str?.decidingAccount?.defaultLocation, 'object');
    assert.deepEqual(str?.decidingAccount?.defaultLocation?.coordinates, { latitude: -5, longitude: 108 });
    assert.deepEqual(str?.accountDefaultLocation, str?.decidingAccount?.defaultLocation);
    const bad = row('acct-bad');
    assert.equal(bad?.decidingAccount?.defaultLocation, null);
    assert.equal(bad?.accountDefaultLocation, null);
  });

  await t.test('the deciding account is read only when asked, and a read error marks the row instead of reading as "no account" (review patch)', async () => {
    const plain = await db.transaction(async (tx) => selectPinRows(tx as never, { now: NOW }));
    const plainRow = plain.rows.find((r) => r.scheduleId === fx.idOf('own'));
    assert.equal(plainRow?.decidingAccount, null);
    assert.equal(plainRow?.accountDefaultLocation, null);

    const failing = await db.transaction(async (tx) => {
      return selectPinRows(failingAccountReads(tx) as never, { now: NOW, withDecidingAccount: true });
    });
    const failed = failing.rows.find((r) => r.scheduleId === fx.idOf('own'));
    assert.equal(failed?.decidingAccountUnreadable, true);
    assert.equal(failed?.decidingAccount, null);
    // A row without a post has nothing to read.
    assert.equal(failing.rows.find((r) => r.scheduleId === fx.idOf('ev'))?.decidingAccountUnreadable, false);
  });

  await t.test('an unreadable stored pin is returned as unguardable, never as a pin', async () => {
    await fx.event({ key: 'bad', name: 'bad', location: 'Bad text', schedules: [{ key: 'bad', start: '2033-04-20' }] });
    await db.execute(sql`update schedules set location_details = to_jsonb('not json'::text) where id = ${fx.idOf('bad')}`);
    const again = await db.transaction(async (tx) => selectPinRows(tx as never, { now: NOW }));
    const bad = again.rows.find((r) => r.scheduleId === fx.idOf('bad'));
    assert.equal(bad?.unguardable, true);
    assert.equal(bad?.storedDetails, null);
  });
});
