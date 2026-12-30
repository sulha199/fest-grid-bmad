import test from 'node:test';
import * as assert from 'node:assert';
import * as crypto from 'node:crypto';
import { inArray } from 'drizzle-orm';
import { events, schedules } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { openReadOnly } from './event-groups-poc-db.js';
import { classifyPairs, formatDuplicatePairs, oldName, readDuplicatePairs, type PairEvent, type Suggestion } from './measure-event-group-duplicate-pairs.js';

// Epic 13 local POC, step 8: fictional events dated 2090.
assertLocalDatabase();
const NOW = new Date('2090-06-05T00:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

let next = 0;
const event = (extra: Partial<PairEvent> = {}): PairEvent => ({
  id: `e${String(++next).padStart(3, '0')}`,
  account: 'acct',
  name: 'Lantern Market',
  createdAt: ago(3),
  mergedInto: null,
  postId: `post${next}`,
  posts: [],
  dates: [{ start: '2090-07-01', precision: 'day' }],
  places: [],
  ...extra,
});
/** An older suggestion between two other events: the matcher was already running. */
const started: Suggestion = { a: 'x', b: 'y', status: 'expired', createdAt: ago(100) };
const only = (a: PairEvent, b: PairEvent, suggestions: Suggestion[] = []) => {
  const [pair] = classifyPairs([a, b], [started, ...suggestions], NOW);
  return pair ? [pair.kind, pair.state] : [];
};

test('the classes of the old query, with the excluded venue pairs', () => {
  assert.deepStrictEqual(only(event({ postId: 'one' }), event({ postId: 'one' })), ['1 same post', 'no suggestion']);
  assert.deepStrictEqual(only(event({ createdAt: ago(200) }), event({ createdAt: ago(150) })), ['2 legacy', 'no suggestion']);
  assert.deepStrictEqual(only(event(), event({ dates: [{ start: '2090-07-04', precision: 'day' }] })), ['3 dates apart', 'no suggestion']);
  assert.deepStrictEqual(only(event(), event({ dates: [{ start: '2090-07-01', precision: 'month' }] })), ['3 dates apart', 'no suggestion']);
  const hall = (text: string, country: string | null = null) => event({ places: [{ text, country }] });
  assert.deepStrictEqual(only(hall('Sentosa Mall'), hall('Meridian Park')), ['3b different places', 'no suggestion']);
  assert.deepStrictEqual(only(hall('Sentosa Mall', 'id'), hall('Sentosa Mall', 'sg')), ['3b different places', 'no suggestion']);
  assert.deepStrictEqual(only(hall('Sentosa Mall'), event()), ['4 reachable', 'no suggestion']);
  assert.strictEqual(oldName('Lantern  Market!'), 'lantern market');
  assert.deepStrictEqual(only(event(), event({ name: 'Other Fair' })), []);
});

test('the state of a pair: merged, dismissed, fresh, old or expired', () => {
  const a = event();
  const b = event();
  const s = (status: string, days: number): Suggestion => ({ a: b.id, b: a.id, status, createdAt: ago(days) });
  assert.strictEqual(only(a, b, [s('rejected', 30)])[1], 'dismissed');
  assert.strictEqual(only(a, b, [s('pending', 7)])[1], 'fresh suggestion');
  assert.strictEqual(only(a, b, [s('pending', 8)])[1], 'old suggestion');
  assert.strictEqual(only(a, b, [s('expired', 2)])[1], 'expired suggestion');
  const winner = event({ posts: ['shared'] });
  const loser = event({ mergedInto: winner.id, posts: ['shared'] });
  assert.deepStrictEqual(only(winner, loser), ['4 reachable', 'merged']);
  assert.deepStrictEqual(only(winner, event({ mergedInto: 'someone else' })), []);
});

test('a merged cluster also counts once per merged event', () => {
  const winner = event();
  const list = [winner, event({ mergedInto: winner.id }), event({ mergedInto: winner.id })];
  const pairs = classifyPairs(list, [started], NOW);
  assert.strictEqual(pairs.length, 3);
  assert.ok(formatDuplicatePairs({ pairs, suggestions: [started], active: new Set() }, NOW).includes('reachable, a merged cluster counted once per merged event: handled 2 of 2 (100.0%)'));
});

test('reads live and merged events and leaves deleted ones out', async () => {
  const marker = `e13-pairs-${crypto.randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  async function store(extra: { mergedIntoEventId?: string; deletedAt?: Date } = {}) {
    const [row] = await db.insert(events).values({ eventName: marker, location: 'Fixture place', sourceSocialMediaAccountId: marker, ...extra }).returning({ id: events.id });
    ids.push(row.id);
    await db.insert(schedules).values({ eventId: row.id, eventStartDate: '2090-07-01', location: 'Fixture hall', isMainSchedule: true });
    return row.id;
  }
  try {
    const winner = await store();
    await store({ mergedIntoEventId: winner, deletedAt: new Date() });
    await store({ deletedAt: new Date() });
    const measured = await openReadOnly(process.env.DATABASE_URL!, (executor) => readDuplicatePairs(executor, NOW));
    const mine = measured.pairs.filter((p) => ids.includes(p.a));
    assert.strictEqual(mine.length, 1);
    assert.strictEqual(mine[0].state, 'merged');
    assert.match(formatDuplicatePairs(measured, NOW)[0], /^same-account, same-name pairs: \d+$/);
  } finally {
    await db.delete(schedules).where(inArray(schedules.eventId, ids));
    await db.delete(events).where(inArray(events.id, [...ids].reverse()));
  }
});
