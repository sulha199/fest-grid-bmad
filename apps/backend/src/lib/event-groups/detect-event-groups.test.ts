import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { eventGroups, events } from '@festgrid/database';
import { createGroupFixtures } from '../test-support/event-group-fixtures.js';
import { detectGroupsAfterIngestion, detectGroupsForEvent } from './detect-event-groups.js';
import { createGroupWithMembers, dissolveGroup, detachMember, takeEventGroupWriteLock } from './event-group-writer.js';
import { withHeldTransaction } from '../test-support/held-transaction.js';
import { sql } from 'drizzle-orm';

const SWITCHES = [
  'EVENT_GROUP_DETECTOR_ACTIVITY',
  'EVENT_GROUP_DETECTOR_PROGRAMME_TITLE',
  'EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT',
  'EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT',
] as const;
const ON = '2026-01-01T00:00:00Z';

function setSwitches(values: Partial<Record<(typeof SWITCHES)[number], string>>): void {
  for (const name of SWITCHES) delete process.env[name];
  for (const [name, value] of Object.entries(values)) process.env[name] = value;
}
async function row(id: string) {
  const [r] = await db.select().from(events).where(eq(events.id, id));
  return r;
}
async function group(id: string) {
  const [r] = await db.select().from(eventGroups).where(eq(eventGroups.id, id));
  return r;
}

test('event group detection (local Postgres)', async (t) => {
  const saved = SWITCHES.map((name) => [name, process.env[name]] as const);
  const fx = await createGroupFixtures('detect');
  t.after(async () => {
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await fx.cleanup();
  });
  const mod = fx.moderator.id;

  await t.test('all four switches off writes nothing and does not even mark the event', async () => {
    setSwitches({});
    const a = await fx.createEvent({ name: 'Off Run', date: '2026-06-10' });
    await fx.createEvent({ name: 'Off Run', date: '2026-07-10' });
    assert.deepStrictEqual(await detectGroupsForEvent(a.id), { outcome: 'off' });
    const after = await row(a.id);
    assert.strictEqual(after.groupId, null);
    assert.strictEqual(after.groupDetectionState, null);
    assert.strictEqual(after.seriesKey, null);
  });

  await t.test('SERIES same account: the second event of a series creates a group and stores the series key', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const first = await fx.createEvent({ name: 'Rama Series Run 2026', coreName: 'Rama Series Run', date: '2026-06-10' });
    assert.deepStrictEqual(await detectGroupsForEvent(first.id), { outcome: 'none', reason: 'no-link' }, 'the first has no sibling yet');
    assert.strictEqual((await row(first.id)).groupDetectionState, 'EVALUATED');
    const second = await fx.createEvent({ name: 'Rama Series Run 2027', coreName: 'Rama Series Run', date: '2026-09-10', place: 'Gedung Sinta' });
    const result = await detectGroupsForEvent(second.id);
    assert.strictEqual(result.outcome, 'created');
    if (result.outcome !== 'created') return;
    const g = await group(result.groupId);
    assert.strictEqual(g.source, 'SERIES_EXACT');
    assert.strictEqual(g.name, 'Rama Series Run');
    assert.strictEqual((await row(first.id)).groupId, result.groupId);
    assert.strictEqual((await row(second.id)).seriesKey, 'rama series run');
    // a third one joins the open series
    const third = await fx.createEvent({ name: 'Rama Series Run 2028', coreName: 'Rama Series Run', date: '2026-11-10', place: 'Lapangan Dewi' });
    assert.deepStrictEqual(await detectGroupsForEvent(third.id), { outcome: 'attached', groupId: result.groupId });
    // an evaluated event is not evaluated twice
    assert.deepStrictEqual(await detectGroupsForEvent(third.id), { outcome: 'skipped', reason: 'already-evaluated' });
  });

  await t.test('only events created at or after the switch instant become members', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: '2099-01-01T00:00:00Z' });
    const a = await fx.createEvent({ name: 'Future Switch Run', date: '2026-06-10' });
    const b = await fx.createEvent({ name: 'Future Switch Run', date: '2026-07-10', place: 'Gedung Sinta' });
    assert.deepStrictEqual(await detectGroupsForEvent(b.id), { outcome: 'skipped', reason: 'before-switch' });
    assert.strictEqual((await row(b.id)).groupId, null);
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const old = await fx.createEvent({ name: 'Old Member Run', date: '2026-06-10', createdAt: new Date('2025-06-01T00:00:00Z') });
    const fresh = await fx.createEvent({ name: 'Old Member Run', date: '2026-07-10', place: 'Gedung Sinta' });
    const result = await detectGroupsForEvent(fresh.id);
    assert.deepStrictEqual(result, { outcome: 'none', reason: 'older-events-wait-for-backfill' });
    assert.strictEqual((await row(old.id)).groupId, null);
    assert.strictEqual((await row(fresh.id)).groupDetectionState, 'EVALUATED');
    void a;
  });

  await t.test('ACTIVITY: an older anchor still works; the activity event joins, a stub is skipped and grouped after promotion', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_ACTIVITY: ON });
    const main = await fx.createEvent({ name: 'Anchor Cup Marathon', date: '2026-06-14', createdAt: new Date('2025-06-01T00:00:00Z') });
    const stub = await fx.createEvent({ name: 'Anchor Cup Marathon Pickup', activityType: 'RACE_PACK_COLLECTION', date: '2026-06-12', detailLevel: 'stub' });
    assert.deepStrictEqual(await detectGroupsForEvent(stub.id), { outcome: 'skipped', reason: 'stub' });
    assert.strictEqual((await row(stub.id)).groupDetectionState, null);
    await db.update(events).set({ detailLevel: 'full' }).where(eq(events.id, stub.id));
    const result = await detectGroupsForEvent(stub.id);
    assert.strictEqual(result.outcome, 'created');
    if (result.outcome !== 'created') return;
    const g = await group(result.groupId);
    assert.strictEqual(g.kind, 'ACTIVITY');
    assert.strictEqual(g.anchorEventId, main.id);
    assert.strictEqual((await row(main.id)).groupId, null);
    const second = await fx.createEvent({ name: 'Anchor Cup Marathon Awarding', activityType: 'AWARDING', date: '2026-06-14' });
    assert.deepStrictEqual(await detectGroupsForEvent(second.id), { outcome: 'attached', groupId: result.groupId });
  });

  await t.test('PROGRAMME by title pattern; places and country gates', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_PROGRAMME_TITLE: ON });
    const a = await fx.createEvent({ name: 'Dewi Mall Fest – Kids Run', date: '2026-08-01' });
    await fx.createEvent({ name: 'Dewi Mall Fest – Food Bazaar', date: '2026-08-01' });
    const c = await fx.createEvent({ name: 'Dewi Mall Fest – Band Night', date: '2026-08-01' });
    const result = await detectGroupsForEvent(c.id);
    assert.strictEqual(result.outcome, 'created');
    if (result.outcome === 'created') {
      assert.strictEqual((await group(result.groupId)).name, 'Dewi Mall Fest');
      assert.strictEqual(result.members, 3);
    }
    const online = await fx.createEvent({ name: 'Online Fest Day – Talk', date: '2026-08-01', resolution: 'online' });
    assert.deepStrictEqual(await detectGroupsForEvent(online.id), { outcome: 'none', reason: 'unsettled-country' });
    void a;
  });

  await t.test('SERIES across accounts uses pg_trgm similarity and creates a review-queue group', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_CROSS_ACCOUNT: ON });
    const a = await fx.createEvent({ name: 'Cross Account Jazz Night', accountIndex: 0, date: '2026-09-01' });
    const b = await fx.createEvent({ name: 'Cross Account Jazz Night', accountIndex: 1, date: '2026-09-05', place: 'Gedung Sinta' });
    await detectGroupsForEvent(a.id); // stores its series key, as ingestion does
    const result = await detectGroupsForEvent(b.id);
    assert.strictEqual(result.outcome, 'created');
    if (result.outcome === 'created') assert.strictEqual((await group(result.groupId)).source, 'SERIES_CROSS_ACCOUNT');
    assert.ok((await row(a.id)).groupId);
  });

  await t.test('a detached event is never recruited again; a later new event may open a fresh group', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const a = await fx.createEvent({ name: 'Detach Again Run', date: '2026-06-10' });
    const b = await fx.createEvent({ name: 'Detach Again Run', date: '2026-07-10', place: 'Gedung Sinta' });
    const r = await detectGroupsForEvent(b.id);
    if (r.outcome !== 'created') throw new Error('setup');
    await db.transaction((tx) => detachMember(tx, a.id, mod));
    assert.strictEqual((await group(r.groupId)).status, 'DISSOLVED');
    const c = await fx.createEvent({ name: 'Detach Again Run', date: '2026-08-10', place: 'Lapangan Dewi' });
    // Only `a` (the detached event) is locked out; `b` was released by the automatic dissolve and stays EVALUATED, so a later sibling
    // regroups it (owner 2026-12-29).
    assert.strictEqual((await row(a.id)).groupDetectionState, 'DETACHED');
    assert.strictEqual((await row(b.id)).groupDetectionState, 'EVALUATED');
    const regroup = await detectGroupsForEvent(c.id);
    assert.strictEqual(regroup.outcome, 'created', 'c and the released b form a fresh group');
    if (regroup.outcome === 'created') {
      assert.notStrictEqual(regroup.groupId, r.groupId);
      assert.strictEqual((await row(b.id)).groupId, regroup.groupId);
      assert.strictEqual((await row(a.id)).groupId, null, 'the detached event is never put back');
    }
    const d = await fx.createEvent({ name: 'Detach Again Run', date: '2026-08-20', place: 'Pasar Rama' });
    assert.strictEqual((await detectGroupsForEvent(d.id)).outcome, 'attached');
    void dissolveGroup;
  });

  await t.test('a blank core name does not stop detection: the group takes the event name (same fallback as the series key)', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const a = await fx.createEvent({ name: 'Blank Core Run', coreName: '   ', date: '2026-06-10' });
    await detectGroupsForEvent(a.id);
    const b = await fx.createEvent({ name: 'Blank Core Run', coreName: '', date: '2026-07-10', place: 'Gedung Sinta' });
    const result = await detectGroupsForEvent(b.id);
    assert.strictEqual(result.outcome, 'created');
    if (result.outcome === 'created') assert.strictEqual((await group(result.groupId)).name, 'Blank Core Run');
    assert.strictEqual((await row(b.id)).groupDetectionState, 'EVALUATED');
  });

  await t.test('detection takes the group lock before it reads or writes: a sibling grouped meanwhile is joined, not planned over', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const a = await fx.createEvent({ name: 'Race Sibling Run', date: '2026-06-10' });
    const c = await fx.createEvent({ name: 'Race Sibling Run', date: '2026-07-10', place: 'Gedung Sinta' });
    const b = await fx.createEvent({ name: 'Race Sibling Run', date: '2026-08-10', place: 'Lapangan Dewi' });
    let groupId = '';
    // A concurrent detection of `c` holds the lock and groups a and c while detection of `b` waits.
    const settled = await withHeldTransaction(
      async (tx) => {
        const created = await createGroupWithMembers(tx, {
          name: 'Race Sibling Run',
          kind: 'SERIES',
          source: 'SERIES_EXACT',
          confidence: 1,
          anchorEventId: null,
          memberEventIds: [a.id, c.id],
          enforceDailyCap: false,
        });
        if (created.status !== 'created') throw new Error('setup');
        groupId = created.groupId;
      },
      () => detectGroupsForEvent(b.id),
    );
    assert.strictEqual(settled.status, 'fulfilled');
    assert.deepStrictEqual((settled as PromiseFulfilledResult<unknown>).value, { outcome: 'attached', groupId });
    assert.strictEqual((await row(b.id)).groupId, groupId);
  });

  await t.test('lock order: a transaction that holds the group lock may update the event row that detection is waiting on, with no deadlock', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const y = await fx.createEvent({ name: 'Deadlock Probe Run', date: '2026-06-10' });
    await detectGroupsForEvent(y.id);
    // `x` has a sibling, so its detection reaches the writer (and its lock) after it has written its own row.
    const x = await fx.createEvent({ name: 'Deadlock Probe Run', date: '2026-07-10', place: 'Gedung Sinta' });
    const settled = await withHeldTransaction(
      (tx) => takeEventGroupWriteLock(tx),
      () => detectGroupsForEvent(x.id),
      // The holder (an attach in real life) now writes the event row. Row-lock-then-advisory-lock in detection would deadlock here.
      (tx) => tx.execute(sql`UPDATE events SET notified_at = notified_at WHERE id = ${x.id}`),
    );
    assert.strictEqual(settled.status, 'fulfilled', settled.status === 'rejected' ? String((settled.reason as Error).message) : '');
  });

  await t.test('the daily cap leaves the event unevaluated and logs event_group_cap_reached', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const a = await fx.createEvent({ name: 'Cap Series Run', date: '2026-06-10' });
    await detectGroupsForEvent(a.id);
    const b = await fx.createEvent({ name: 'Cap Series Run', date: '2026-07-10', place: 'Gedung Sinta' });
    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => void lines.push(args.join(' '));
    try {
      // A day so far ahead that the cap counts 20 groups on it: the fixtures' own groups sit on today, so simulate by passing `now` with 20 rows.
      const farDay = new Date('2032-05-05T10:00:00Z');
      const filler = [];
      for (let i = 0; i < 20; i++) {
        const [g] = await db.insert(eventGroups).values({ name: `Cap filler ${i}`, kind: 'SERIES', source: 'SERIES_EXACT', confidence: 1, createdAt: farDay, reviewedByUserId: mod }).returning();
        filler.push(g.id);
      }
      const result = await detectGroupsForEvent(b.id, { now: farDay });
      assert.deepStrictEqual(result, { outcome: 'cap-reached' });
    } finally {
      console.log = original;
    }
    assert.ok(lines.some((line) => line.includes('event_group_cap_reached')));
    assert.strictEqual((await row(b.id)).groupDetectionState, null);
    void a;
  });

  await t.test("a caller's executor keeps its own lock_timeout: detection sets its 10 s bound only in a transaction it opens itself", async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const e = await fx.createEvent({ name: 'Timeout Run', date: '2026-06-10' });
    const readTimeout = async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
      const rows = (await tx.execute(sql`SHOW lock_timeout`)) as unknown as Array<{ lock_timeout: string }>;
      return rows[0].lock_timeout;
    };
    await db.transaction(async (tx) => {
      const before = await readTimeout(tx);
      const result = await detectGroupsForEvent(e.id, { executor: tx });
      assert.strictEqual(result.outcome, 'none');
      assert.strictEqual(await readTimeout(tx), before, 'the caller transaction keeps its own lock_timeout');
      assert.notStrictEqual(before, '10s');
    });
  });

  await t.test('a failure in detection never reaches the caller', async () => {
    setSwitches({ EVENT_GROUP_DETECTOR_SERIES_SAME_ACCOUNT: ON });
    const errors: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void errors.push(args.join(' '));
    try {
      await detectGroupsAfterIngestion('not-a-uuid');
    } finally {
      console.error = original;
    }
    assert.ok(errors.some((line) => line.includes('event_group_detection_failed')));
  });
});
