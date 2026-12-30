import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { openReadOnly } from './event-groups-poc-db.js';
import { countryCodeOf, countryReason, formatCountryCoverage, measureCountryCoverage, measureStubCoverage } from './measure-event-group-country.js';

// Epic 13 local POC, step 2: fictional events dated 2090 and a fixed `now`, so no real row can enter an exact count.
assertLocalDatabase();
const NOW = new Date('2090-06-05T00:00:00Z');

test('the country code is read from an object and from the double-encoded string', () => {
  assert.strictEqual(countryCodeOf({ countryCode: 'ID' }), 'id');
  assert.strictEqual(countryCodeOf(JSON.stringify({ countryCode: 'id' })), 'id');
  assert.strictEqual(countryCodeOf({ countryCode: ' ' }), null);
  assert.strictEqual(countryCodeOf('not json'), null);
  assert.strictEqual(countryCodeOf(null), null);
});

test('online and account_default are unsettled even with a country code', () => {
  const details = { countryCode: 'id' };
  assert.strictEqual(countryReason({ location: 'x', locationDetails: details, locationResolution: 'kw1' }), 'settled');
  assert.strictEqual(countryReason({ location: 'x', locationDetails: details, locationResolution: null }), 'settled');
  assert.strictEqual(countryReason({ location: 'x', locationDetails: details, locationResolution: 'online' }), 'resolution online');
  assert.strictEqual(countryReason({ location: 'x', locationDetails: details, locationResolution: 'account_default' }), 'resolution account_default');
  assert.strictEqual(countryReason(undefined), 'no main schedule');
});

test('counts active events by their main schedule only', async () => {
  const marker = `e13-country-${crypto.randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  async function event(main: { details?: unknown; resolution?: string | null; location?: string | null; start?: string } | null, extraSettled = false) {
    const [row] = await db.insert(events).values({ eventName: `${marker} ${ids.length}`, location: 'Fixture place' }).returning({ id: events.id });
    ids.push(row.id);
    if (main) {
      await db.insert(schedules).values({
        eventId: row.id,
        eventStartDate: main.start ?? '2090-07-01',
        location: main.location === undefined ? 'Fixture hall' : main.location,
        locationDetails: (main.details ?? null) as never,
        locationResolution: (main.resolution ?? null) as never,
        isMainSchedule: true,
      });
    }
    if (extraSettled) {
      await db.insert(schedules).values({ eventId: row.id, eventStartDate: '2090-07-02', locationDetails: { countryCode: 'id' } as never, isMainSchedule: false });
    }
  }
  const before = await measureCountryCoverage(db, NOW);
  const stubsBefore = await measureStubCoverage(db, NOW);
  try {
    await event({ details: { countryCode: 'id' }, resolution: 'kw1' });
    await event({ details: JSON.stringify({ countryCode: 'sg' }), resolution: 'fb1' });
    await event({ details: null, resolution: 'none' }, true);
    await event({ details: null, resolution: null, location: null });
    await event({ details: { countryCode: 'id' }, resolution: 'online' });
    await event({ details: { countryCode: 'id' }, resolution: 'kw1', start: '2020-01-01' }); // over: not active
    const after = await openReadOnly(process.env.DATABASE_URL!, (executor) => measureCountryCoverage(executor, NOW));
    const added = Object.fromEntries([...after].map(([reason, n]) => [reason, n - before.get(reason)!]).filter(([, n]) => n !== 0));
    assert.deepStrictEqual(added, { settled: 2, 'resolution online': 1, 'no location text': 1, 'geocoding found nothing (none)': 1 });
    await db.update(events).set({ detailLevel: 'stub' }).where(inArray(events.id, [ids[3]]));
    const stubs = await openReadOnly(process.env.DATABASE_URL!, (executor) => measureStubCoverage(executor, NOW));
    assert.strictEqual(stubs.get('no location text')! - stubsBefore.get('no location text')!, 1);
    assert.strictEqual(stubs.get('settled')! - stubsBefore.get('settled')!, 0);
    assert.strictEqual(formatCountryCoverage(after)[0], `active events: ${[...after.values()].reduce((a, b) => a + b, 0)}`);
  } finally {
    await db.delete(schedules).where(inArray(schedules.eventId, ids));
    await db.delete(events).where(inArray(events.id, ids));
  }
});
