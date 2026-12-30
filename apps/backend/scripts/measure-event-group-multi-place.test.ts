import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { openReadOnly } from './event-groups-poc-db.js';
import { formatMultiPlace, placesOf, readMultiPlace, sampleEvents, type PlaceRow } from './measure-event-group-multi-place.js';

// Epic 13 local POC, step 7: fictional events dated 2090 and a fixed `now`, so no real row can be mistaken for a fixture.
assertLocalDatabase();
const NOW = new Date('2090-06-05T00:00:00Z');

const row = (location: string | null, extra: Partial<PlaceRow> = {}): PlaceRow => ({
  location,
  locationDetails: null,
  locationResolution: null,
  stage: 'event',
  start: '2090-07-01',
  end: null,
  ...extra,
});

test('one venue written two ways is one place; another venue or another country is a second place', () => {
  assert.strictEqual(placesOf([row('Grand Hall Sentosa Mall'), row('grand hall sentosa mall', { start: '2090-07-02' })]).length, 1);
  assert.strictEqual(placesOf([row('Sentosa Mall'), row('Meridian Park')]).length, 2);
  assert.strictEqual(
    placesOf([row('Sentosa Mall', { locationDetails: { countryCode: 'ID' } }), row('Sentosa Mall', { locationDetails: { countryCode: 'SG' } })]).length,
    2
  );
});

test('a row without a venue text and an online row are no place', () => {
  assert.deepStrictEqual(placesOf([row(null), row(' '), row('Zoom', { locationResolution: 'online' })]), []);
});

test('counts upcoming events by their active event-stage rows', async () => {
  const marker = `e13-places-${crypto.randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  async function event(rows: Array<{ location: string; stage?: string; start?: string }>) {
    const [created] = await db.insert(events).values({ eventName: `${marker} ${ids.length}`, location: 'Fixture place' }).returning({ id: events.id });
    ids.push(created.id);
    for (const [i, s] of rows.entries()) {
      await db.insert(schedules).values({
        eventId: created.id,
        eventStartDate: s.start ?? '2090-07-01',
        location: s.location,
        stage: (s.stage ?? 'event') as never,
        isMainSchedule: i === 0,
      });
    }
  }
  const before = await readMultiPlace(db, NOW);
  try {
    await event([{ location: 'Sentosa Mall' }, { location: 'Meridian Park' }]);
    await event([{ location: 'Sentosa Mall' }, { location: 'Meridian Park', stage: 'registration' }]);
    await event([{ location: 'Sentosa Mall' }, { location: 'Meridian Park', start: '2020-01-01' }]); // the second row is over
    const after = await openReadOnly(process.env.DATABASE_URL!, (executor) => readMultiPlace(executor, NOW));
    assert.strictEqual(after.active - before.active, 3);
    assert.strictEqual(after.anyStage - before.anyStage, 2);
    const mine = after.events.filter((e) => ids.includes(e.id));
    assert.deepStrictEqual(mine.map((e) => e.id), [ids[0]]);
    assert.deepStrictEqual(mine[0].places.map((p) => p.text).sort(), ['Meridian Park', 'Sentosa Mall']);
    assert.strictEqual(sampleEvents(after.events, 1).length, 1);
    assert.strictEqual(formatMultiPlace(after)[1], `several places, every stage: ${after.anyStage}`);
  } finally {
    await db.delete(schedules).where(inArray(schedules.eventId, ids));
    await db.delete(events).where(inArray(events.id, ids));
  }
});
