import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { events, posts, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { openReadOnly } from './event-groups-poc-db.js';
import { detect, extraGroups, groupName, linkOf, perDay, readDetectorEvents, sameOrganizer, sampleGroups, scoreId, umbrellaOf, type DetectorEvent } from './measure-event-group-detectors.js';

// Epic 13 local POC, step 6: fictional names; only the fixture rows are asserted.
assertLocalDatabase();

let order = 0;
function fake(id: string, over: Partial<DetectorEvent> = {}): DetectorEvent {
  const key = over.key ?? 'zorbel night market';
  return { id, name: id, core: key, key, stub: false, postId: `post-${id}`, accountId: 'a', url: null, createdAt: new Date(Date.UTC(2090, 0, 1, 0, order++)), start: '2090-03-10', end: '2090-03-10', place: 'Aula Satu', activity: null, organizer: null, country: 'id', active: true, ...over };
}
const none = new Map<string, number>();
const kind = (a: DetectorEvent, b: DetectorEvent, scores = none) => linkOf(a, b, scores)?.detector ?? null;

test('organizers are the same only when one name holds every word of the other', () => {
  assert.strictEqual(sameOrganizer('Zor-Bel', 'Zorbel'), true);
  assert.strictEqual(sameOrganizer('Zorbel', 'Zorbel / Aula Satu'), true);
  assert.strictEqual(sameOrganizer('Zorbel Kota', 'Quillon Kota'), false);
  assert.strictEqual(sameOrganizer(null, 'Zorbel'), false);
});

test('an umbrella needs a dash and two words', () => {
  assert.strictEqual(umbrellaOf('Zorbel Fest 2090 - Kids Race'), 'zorbel fest');
  assert.strictEqual(umbrellaOf('Zorbel - Kids Race'), null);
  assert.strictEqual(umbrellaOf('Zorbel Fest'), null);
});

test('one account: series on another date or place, programme on the same, duplicate on the same title', () => {
  const a = fake('a', { name: 'Zorbel Night Market' });
  assert.strictEqual(kind(a, fake('b', { start: '2090-07-08', end: '2090-07-08' })), 'series-account');
  assert.strictEqual(kind(a, fake('c', { start: '2090-07-09', end: '2090-07-09' })), null);
  assert.strictEqual(kind(a, fake('d', { place: 'Gedung Dua' })), 'series-account');
  assert.strictEqual(kind(a, fake('e', { name: 'Zorbel Night Market' })), 'duplicate');
  assert.strictEqual(kind(a, fake('f', { name: 'Zorbel Night Market Kids' })), 'programme-place');
  assert.strictEqual(kind(a, fake('g', { country: 'sg' })), null);
  assert.strictEqual(
    kind(fake('h', { name: 'Quillon Fest - Kids Race', key: 'kids race' }), fake('i', { name: 'Quillon Fest - Choir', key: 'choir' })),
    'programme-title',
  );
});

test('across accounts: different places within 30 days, by score 0.80, or 0.75 with the same organizer', () => {
  const other = { accountId: 'b', place: 'Gedung Dua', key: 'zorbel night markets' };
  const scored = (score: number) => new Map([[scoreId('zorbel night market', 'zorbel night markets'), score]]);
  assert.strictEqual(kind(fake('a'), fake('b', other), scored(0.8)), 'series-cross');
  assert.strictEqual(kind(fake('a'), fake('b', other), scored(0.79)), null);
  assert.strictEqual(kind(fake('a', { organizer: 'Zorbel' }), fake('b', { ...other, organizer: 'Zorbel' }), scored(0.75)), 'series-cross');
  assert.strictEqual(kind(fake('a'), fake('b', { ...other, place: 'Aula Satu' }), scored(0.9)), null);
  assert.strictEqual(kind(fake('a'), fake('b', { ...other, start: '2090-04-10', end: '2090-04-10' }), scored(0.9)), null);
});

test('a logistics event joins its main event from 28 days before to its last day, whichever arrives first', () => {
  const pack = fake('pack', { activity: 'RACE_PACK_COLLECTION', key: 'zorbel night market pack', start: '2090-02-10', end: '2090-02-10' });
  const main = fake('main', { end: '2090-03-12' });
  assert.strictEqual(linkOf(pack, main, none)?.anchor, 'main');
  assert.strictEqual(kind(fake('early', { ...pack, id: 'early', start: '2090-02-09' }), main), null);
  assert.strictEqual(kind(fake('late', { ...pack, id: 'late', start: '2090-03-13' }), main), null);
  const found = detect([pack, main], none);
  assert.deepStrictEqual(found.groups.map((g) => [g.detector, g.anchor?.id, g.members.map((m) => m.id)]), [['activity', 'main', ['pack']]]);
});

test('the writer keeps one group per event, extends a series and leaves stubs and unsettled events out', () => {
  const list = [
    fake('one', { start: '2090-01-01', end: '2090-01-01' }),
    fake('two', { start: '2090-04-01', end: '2090-04-01' }),
    fake('three', { start: '2090-07-01', end: '2090-07-01' }),
    fake('stub', { stub: true }),
    fake('nowhere', { country: null }),
    fake('copy', { start: '2090-07-01', end: '2090-07-01', name: 'three' }),
  ];
  const found = detect(list, none);
  assert.strictEqual(found.eligible, 4);
  assert.deepStrictEqual(found.groups.map((g) => g.members.map((m) => m.id)), [['one', 'two', 'three', 'copy']]);
  assert.strictEqual(found.duplicates, 1);
  assert.strictEqual(groupName(found.groups[0]), 'zorbel night market');
  assert.strictEqual(sampleGroups(found.groups).length, 1);
  assert.deepStrictEqual(extraGroups(found.groups, [], 3).map((e) => [e.from, e.group.members.length]), [['largest', 4]]);
  assert.deepStrictEqual(extraGroups(found.groups, sampleGroups(found.groups), 3), []);
  assert.deepStrictEqual(perDay(found.groups, '2090-01-02', 2), { mean: 0.5, median: 0, p95: 1, max: 1 });
});

test('reads the organizer, the settled country and the active flag', async () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: `acc-e13d-${suffix}`, platform: 'instagram', username: `e13d_${suffix}`, displayName: 'Fixture' })
    .returning({ id: socialMediaAccountProfiles.id });
  const [post] = await db.insert(posts).values({ accountId: account.id, platform: 'instagram', postUrl: `https://example.test/p/e13d-${suffix}`, publishedAt: new Date('2090-01-01') }).returning({ id: posts.id });
  const ids: string[] = [];
  try {
    for (const [i, organizer] of ['Zorbel', null].entries()) {
      const [row] = await db.insert(events).values({ eventName: 'Quillon Talk', organizerName: organizer, location: 'Fixture place', postId: post.id, extractionOrdinal: i }).returning({ id: events.id });
      ids.push(row.id);
    }
    await db.insert(schedules).values([
      { eventId: ids[0], eventStartDate: '2090-03-05', location: 'Fixture hall', isMainSchedule: true, locationDetails: { coordinates: { latitude: -7.8, longitude: 110.4 }, countryCode: 'ID' }, locationResolution: 'kw1' },
      { eventId: ids[1], eventStartDate: '2000-01-05', location: 'Fixture hall', isMainSchedule: true, locationDetails: { coordinates: { latitude: -7.8, longitude: 110.4 }, countryCode: 'ID' }, locationResolution: 'online' },
    ]);
    const all = await openReadOnly(process.env.DATABASE_URL!, (executor) => readDetectorEvents(executor, new Date()));
    const mine = new Map(all.filter((e) => ids.includes(e.id)).map((e) => [e.id, e]));
    assert.deepStrictEqual(ids.map((id) => [mine.get(id)!.organizer, mine.get(id)!.country, mine.get(id)!.active]), [['Zorbel', 'id', true], [null, null, false]]);
  } finally {
    await db.delete(schedules).where(inArray(schedules.eventId, ids));
    await db.delete(events).where(inArray(events.id, ids));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
  }
});
