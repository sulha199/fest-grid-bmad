import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';
import { eventGroups, events } from '@festgrid/database';
import { createGroupFixtures } from '../test-support/event-group-fixtures.js';
import {
  EventGroupInvalidInputError,
  EventGroupInvalidStateError,
  EventGroupNotFoundError,
  attachMember,
  changeGroupKind,
  createGroupWithMembers,
  detachMember,
  dissolveGroup,
  markGroupReviewed,
  releaseMembershipForMerge,
  renameGroup,
  restoreMembershipAfterUndo,
} from './event-group-writer.js';

async function eventRow(id: string) {
  const [row] = await db.select().from(events).where(eq(events.id, id));
  return row;
}
async function groupRow(id: string) {
  const [row] = await db.select().from(eventGroups).where(eq(eventGroups.id, id));
  return row;
}

/**
 * The app's `db` is one connection (`max: 1`), so two of its transactions never interleave. A second client lets a test hold a writer's
 * transaction open (and its advisory lock) while the app's own transaction runs, the shape of two concurrent requests.
 */
async function withHeldTransaction<T>(hold: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<unknown>, during: () => Promise<T>): Promise<PromiseSettledResult<T>> {
  const client = postgres(loadBackendEnv().databaseUrl!, { max: 1, prepare: false });
  const other = drizzle(client);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held!: () => void;
  const holding = new Promise<void>((resolve) => (held = resolve));
  const holder = other.transaction(async (tx) => {
    await hold(tx as never);
    held();
    await gate;
  });
  try {
    await holding;
    const racing = during();
    // Give the racing transaction time to reach the lock (it waits there) before the holder commits.
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await holder;
    return (await Promise.allSettled([racing]))[0];
  } finally {
    release();
    await client.end({ timeout: 5 });
  }
}

test('event group writer (local Postgres)', async (t) => {
  const fx = await createGroupFixtures('writer');
  t.after(() => fx.cleanup());
  const mod = fx.moderator.id;
  const input = (members: string[], extra: Partial<Parameters<typeof createGroupWithMembers>[1]> = {}) => ({
    name: 'Rama Run',
    kind: 'SERIES' as const,
    source: 'SERIES_EXACT' as const,
    confidence: 1,
    anchorEventId: null,
    memberEventIds: members,
    enforceDailyCap: false,
    ...extra,
  });

  await t.test('create attaches members, sets EVALUATED and computes the window from day rows', async () => {
    const a = await fx.createEvent({ name: 'Rama Run 2026', date: '2026-06-10' });
    const b = await fx.createEvent({ name: 'Rama Run 2027', date: '2026-09-12', endDate: '2026-09-13' });
    const result = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
    assert.strictEqual(result.status, 'created');
    if (result.status !== 'created') return;
    const group = await groupRow(result.groupId);
    assert.strictEqual(group.status, 'ACTIVE');
    assert.strictEqual(group.windowStartDate, '2026-06-10');
    assert.strictEqual(group.windowEndDate, '2026-09-13');
    for (const id of [a.id, b.id]) {
      const row = await eventRow(id);
      assert.strictEqual(row.groupId, result.groupId);
      assert.strictEqual(row.groupDetectionState, 'EVALUATED');
    }
  });

  await t.test('members already in a group, deleted or detached are not recruited; too few members creates nothing', async () => {
    const a = await fx.createEvent({ name: 'Sinta Fest' });
    const b = await fx.createEvent({ name: 'Sinta Fest 2' });
    const first = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
    assert.strictEqual(first.status, 'created');
    const c = await fx.createEvent({ name: 'Sinta Fest 3' });
    const second = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, c.id])));
    assert.deepStrictEqual(second, { status: 'members-unavailable' });
    assert.strictEqual((await eventRow(c.id)).groupId, null);
  });

  await t.test('an ACTIVITY group needs an anchor and takes one member; the anchor is not a member', async () => {
    const main = await fx.createEvent({ name: 'Anchor Marathon' });
    const pickup = await fx.createEvent({ name: 'Anchor Marathon Pickup', activityType: 'RACE_PACK_COLLECTION' });
    await assert.rejects(db.transaction((tx) => createGroupWithMembers(tx, input([pickup.id], { kind: 'ACTIVITY' }))), EventGroupInvalidInputError);
    const result = await db.transaction((tx) => createGroupWithMembers(tx, input([pickup.id], { kind: 'ACTIVITY', source: 'ACTIVITY_TYPE', anchorEventId: main.id })));
    assert.strictEqual(result.status, 'created');
    assert.strictEqual((await eventRow(main.id)).groupId, null, 'the anchor keeps its own group_id');
    assert.ok((await eventRow(pickup.id)).groupId);
  });

  await t.test('names are validated', async () => {
    const a = await fx.createEvent({ name: 'Name Check' });
    const b = await fx.createEvent({ name: 'Name Check 2' });
    await assert.rejects(db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id], { name: '   ' }))), EventGroupInvalidInputError);
    await assert.rejects(db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id], { name: 'x'.repeat(121) }))), EventGroupInvalidInputError);
  });

  await t.test('attach joins an ACTIVE group once; a grouped event, a missing group and a dissolved group are refused', async () => {
    const a = await fx.createEvent({ name: 'Attach One' });
    const b = await fx.createEvent({ name: 'Attach Two' });
    const c = await fx.createEvent({ name: 'Attach Three', date: '2026-12-01' });
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
    if (created.status !== 'created') throw new Error('setup');
    assert.deepStrictEqual(await db.transaction((tx) => attachMember(tx, created.groupId, c.id)), { status: 'attached' });
    assert.strictEqual((await groupRow(created.groupId)).windowEndDate, '2026-12-01');
    assert.deepStrictEqual(await db.transaction((tx) => attachMember(tx, created.groupId, c.id)), { status: 'event-unavailable' });
    assert.deepStrictEqual(await db.transaction((tx) => attachMember(tx, '00000000-0000-4000-8000-000000000000', c.id)), { status: 'group-unavailable' });
    await db.transaction((tx) => dissolveGroup(tx, created.groupId, mod));
    const d = await fx.createEvent({ name: 'Attach Four' });
    assert.deepStrictEqual(await db.transaction((tx) => attachMember(tx, created.groupId, d.id)), { status: 'group-unavailable' });
  });

  await t.test('dissolve restores EVERY member, marks the group DISSOLVED and deletes nothing', async () => {
    const members = [await fx.createEvent({ name: 'Dis One' }), await fx.createEvent({ name: 'Dis Two' }), await fx.createEvent({ name: 'Dis Three' })];
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input(members.map((m) => m.id))));
    if (created.status !== 'created') throw new Error('setup');
    const group = await db.transaction((tx) => dissolveGroup(tx, created.groupId, mod));
    assert.strictEqual(group.status, 'DISSOLVED');
    assert.ok(group.reviewedAt);
    for (const m of members) {
      const row = await eventRow(m.id);
      assert.strictEqual(row.groupId, null);
      assert.strictEqual(row.groupDetectionState, 'DETACHED');
      assert.strictEqual(row.deletedAt, null);
    }
    await assert.rejects(db.transaction((tx) => dissolveGroup(tx, created.groupId, mod)), EventGroupInvalidStateError);
    await assert.rejects(db.transaction((tx) => dissolveGroup(tx, '00000000-0000-4000-8000-000000000000', mod)), EventGroupNotFoundError);
  });

  await t.test('detach removes one member; a SERIES left with one member dissolves in the same transaction', async () => {
    const members = [await fx.createEvent({ name: 'Det One' }), await fx.createEvent({ name: 'Det Two' }), await fx.createEvent({ name: 'Det Three' })];
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input(members.map((m) => m.id))));
    if (created.status !== 'created') throw new Error('setup');
    const first = await db.transaction((tx) => detachMember(tx, members[0].id, mod));
    assert.strictEqual(first.dissolved, false);
    assert.strictEqual((await eventRow(members[0].id)).groupDetectionState, 'DETACHED');
    assert.strictEqual((await eventRow(members[0].id)).groupId, null);
    const second = await db.transaction((tx) => detachMember(tx, members[1].id, mod));
    assert.strictEqual(second.dissolved, true);
    assert.strictEqual((await groupRow(created.groupId)).status, 'DISSOLVED');
    assert.strictEqual((await eventRow(members[2].id)).groupId, null, 'the last member is restored');
    // Owner 2026-12-29: the automatic dissolve judged no one but the detached event; the member left stays EVALUATED, not DETACHED.
    assert.strictEqual((await eventRow(members[1].id)).groupDetectionState, 'DETACHED');
    assert.strictEqual((await eventRow(members[2].id)).groupDetectionState, 'EVALUATED');
    const sibling = await fx.createEvent({ name: 'Det Four' });
    const regroup = await db.transaction((tx) => createGroupWithMembers(tx, input([members[2].id, sibling.id])));
    assert.strictEqual(regroup.status, 'created', 'the innocent remaining member can join a later group');
    await assert.rejects(db.transaction((tx) => detachMember(tx, members[0].id, mod)), EventGroupNotFoundError, 'an event in no group');
  });

  await t.test('detaching the last member of an ACTIVITY group dissolves it', async () => {
    const main = await fx.createEvent({ name: 'Act Main' });
    const side = await fx.createEvent({ name: 'Act Side', activityType: 'AWARDING' });
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input([side.id], { kind: 'ACTIVITY', source: 'ACTIVITY_TYPE', anchorEventId: main.id })));
    if (created.status !== 'created') throw new Error('setup');
    const result = await db.transaction((tx) => detachMember(tx, side.id, mod));
    assert.strictEqual(result.dissolved, true);
  });

  await t.test('rename trims and refuses empty, long and dissolved; kind change refuses ACTIVITY both ways', async () => {
    const a = await fx.createEvent({ name: 'Ren One' });
    const b = await fx.createEvent({ name: 'Ren Two' });
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
    if (created.status !== 'created') throw new Error('setup');
    const renamed = await db.transaction((tx) => renameGroup(tx, created.groupId, '  New Name  ', mod));
    assert.strictEqual(renamed.name, 'New Name');
    await assert.rejects(db.transaction((tx) => renameGroup(tx, created.groupId, '', mod)), EventGroupInvalidInputError);
    assert.strictEqual((await db.transaction((tx) => changeGroupKind(tx, created.groupId, 'PROGRAMME', mod))).kind, 'PROGRAMME');
    await assert.rejects(db.transaction((tx) => changeGroupKind(tx, created.groupId, 'ACTIVITY', mod)), EventGroupInvalidInputError);
    const main = await fx.createEvent({ name: 'Ren Main' });
    const side = await fx.createEvent({ name: 'Ren Side', activityType: 'AWARDING' });
    const act = await db.transaction((tx) => createGroupWithMembers(tx, input([side.id], { kind: 'ACTIVITY', source: 'ACTIVITY_TYPE', anchorEventId: main.id })));
    if (act.status !== 'created') throw new Error('setup');
    await assert.rejects(db.transaction((tx) => changeGroupKind(tx, act.groupId, 'SERIES', mod)), EventGroupInvalidInputError);
    await db.transaction((tx) => dissolveGroup(tx, created.groupId, mod));
    await assert.rejects(db.transaction((tx) => renameGroup(tx, created.groupId, 'Late', mod)), EventGroupInvalidStateError);
    await assert.rejects(db.transaction((tx) => markGroupReviewed(tx, created.groupId, mod)), EventGroupInvalidStateError);
  });

  await t.test('rename, kind change and review wait for a concurrent dissolve and then refuse the DISSOLVED group', async () => {
    const actions: Array<[string, (tx: never, groupId: string) => Promise<unknown>]> = [
      ['rename', (tx, groupId) => renameGroup(tx, groupId, 'Late Name', mod)],
      ['kind', (tx, groupId) => changeGroupKind(tx, groupId, 'PROGRAMME', mod)],
      ['review', (tx, groupId) => markGroupReviewed(tx, groupId, mod)],
    ];
    for (const [label, action] of actions) {
      const a = await fx.createEvent({ name: `Race ${label} One` });
      const b = await fx.createEvent({ name: `Race ${label} Two` });
      const created = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
      if (created.status !== 'created') throw new Error('setup');
      const settled = await withHeldTransaction(
        (tx) => dissolveGroup(tx, created.groupId, mod),
        () => db.transaction((tx) => action(tx as never, created.groupId)),
      );
      assert.strictEqual(settled.status, 'rejected', label);
      assert.ok((settled as PromiseRejectedResult).reason instanceof EventGroupInvalidStateError, label);
      const group = await groupRow(created.groupId);
      assert.strictEqual(group.status, 'DISSOLVED');
      assert.notStrictEqual(group.name, 'Late Name', label);
      assert.strictEqual(group.kind, 'SERIES', label);
    }
  });

  await t.test('a creation is refused when the triggering event is no longer free, and a second ACTIVITY group for one anchor is not made', async () => {
    const taken = await fx.createEvent({ name: 'Req Taken' });
    const free1 = await fx.createEvent({ name: 'Req Free One' });
    const free2 = await fx.createEvent({ name: 'Req Free Two' });
    const first = await db.transaction((tx) => createGroupWithMembers(tx, input([taken.id, free1.id])));
    assert.strictEqual(first.status, 'created');
    // `taken` is already grouped: two other members are free, yet the group must not form without the event that triggered it.
    const free3 = await fx.createEvent({ name: 'Req Free Three' });
    const without = await db.transaction((tx) => createGroupWithMembers(tx, input([taken.id, free2.id, free3.id], { requiredMemberId: taken.id })));
    assert.deepStrictEqual(without, { status: 'members-unavailable' });
    assert.strictEqual((await eventRow(free2.id)).groupId, null);
    assert.deepStrictEqual(await db.transaction((tx) => createGroupWithMembers(tx, input([], { requiredMemberId: taken.id }))), { status: 'members-unavailable' }, 'no members at all');

    const main = await fx.createEvent({ name: 'Anchor Once' });
    const pickup = await fx.createEvent({ name: 'Anchor Once Pickup', activityType: 'RACE_PACK_COLLECTION' });
    const award = await fx.createEvent({ name: 'Anchor Once Award', activityType: 'AWARDING' });
    const activity = (member: string) => input([member], { kind: 'ACTIVITY', source: 'ACTIVITY_TYPE', anchorEventId: main.id, requiredMemberId: member });
    const settled = await withHeldTransaction(
      async (tx) => {
        assert.strictEqual((await createGroupWithMembers(tx, activity(pickup.id))).status, 'created');
      },
      () => db.transaction((tx) => createGroupWithMembers(tx, activity(award.id))),
    );
    assert.strictEqual(settled.status, 'fulfilled');
    const result = (settled as PromiseFulfilledResult<Awaited<ReturnType<typeof createGroupWithMembers>>>).value;
    assert.strictEqual(result.status, 'activity-group-exists');
    assert.strictEqual((await eventRow(award.id)).groupId, null, 'the loser is not grouped by the refused creation (the detector attaches it)');
    const groups = await db.select().from(eventGroups).where(eq(eventGroups.anchorEventId, main.id));
    assert.strictEqual(groups.filter((g) => g.status === 'ACTIVE').length, 1);
  });

  await t.test('mark reviewed stamps the moderator', async () => {
    const a = await fx.createEvent({ name: 'Rev One' });
    const b = await fx.createEvent({ name: 'Rev Two' });
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
    if (created.status !== 'created') throw new Error('setup');
    assert.strictEqual((await groupRow(created.groupId)).reviewedAt, null);
    const group = await db.transaction((tx) => markGroupReviewed(tx, created.groupId, mod));
    assert.ok(group.reviewedAt);
    assert.strictEqual(group.reviewedByUserId, mod);
  });

  await t.test('two concurrent creations of the same members give one group (the advisory lock)', async () => {
    const a = await fx.createEvent({ name: 'Lock One' });
    const b = await fx.createEvent({ name: 'Lock Two' });
    const results = await Promise.all([
      db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id]))),
      db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id]))),
    ]);
    assert.deepStrictEqual(results.map((r) => r.status).sort(), ['created', 'members-unavailable']);
  });

  await t.test('the daily cap refuses the 21st creation of a day but attach still works', async () => {
    const day = new Date('2031-03-03T10:00:00Z');
    const baseline = new Date('2031-03-03T00:00:00Z');
    // Count today's groups as the cap does, using a day no other test touches.
    const created: string[] = [];
    for (let i = 0; i < 20; i++) {
      const a = await fx.createEvent({ name: `Cap A ${i}` });
      const b = await fx.createEvent({ name: `Cap B ${i}` });
      const result = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id], { enforceDailyCap: true, now: day })));
      assert.strictEqual(result.status, 'created', `group ${i}`);
      if (result.status === 'created') {
        created.push(result.groupId);
        await db.update(eventGroups).set({ createdAt: new Date(baseline.getTime() + i * 1000) }).where(eq(eventGroups.id, result.groupId));
      }
    }
    const x = await fx.createEvent({ name: 'Cap X' });
    const y = await fx.createEvent({ name: 'Cap Y' });
    const refused = await db.transaction((tx) => createGroupWithMembers(tx, input([x.id, y.id], { enforceDailyCap: true, now: day })));
    assert.deepStrictEqual(refused, { status: 'cap-reached' });
    assert.deepStrictEqual(await db.transaction((tx) => attachMember(tx, created[0], x.id)), { status: 'attached' });
    await db.update(eventGroups).set({ createdAt: new Date('2031-03-02T10:00:00Z') }).where(inArray(eventGroups.id, created));
    const z = await fx.createEvent({ name: 'Cap Z' });
    const afterMidnight = await db.transaction((tx) => createGroupWithMembers(tx, input([y.id, z.id], { enforceDailyCap: true, now: day })));
    assert.strictEqual(afterMidnight.status, 'created', 'a new UTC day starts a new count');
  });

  await t.test('merge helpers: release journals the group and clears it; restore only into an ACTIVE group', async () => {
    const a = await fx.createEvent({ name: 'Mrg One' });
    const b = await fx.createEvent({ name: 'Mrg Two' });
    const lone = await fx.createEvent({ name: 'Mrg Lone' });
    const created = await db.transaction((tx) => createGroupWithMembers(tx, input([a.id, b.id])));
    if (created.status !== 'created') throw new Error('setup');
    assert.strictEqual(await db.transaction((tx) => releaseMembershipForMerge(tx, lone.id)), null);
    assert.strictEqual(await db.transaction((tx) => releaseMembershipForMerge(tx, '00000000-0000-4000-8000-000000000000')), null);
    const prior = await db.transaction((tx) => releaseMembershipForMerge(tx, b.id));
    assert.strictEqual(prior, created.groupId);
    assert.strictEqual((await eventRow(b.id)).groupId, null);
    assert.strictEqual(await db.transaction((tx) => restoreMembershipAfterUndo(tx, b.id, null)), false);
    assert.strictEqual(await db.transaction((tx) => restoreMembershipAfterUndo(tx, b.id, created.groupId)), true);
    assert.strictEqual((await eventRow(b.id)).groupId, created.groupId);
    assert.strictEqual(await db.transaction((tx) => restoreMembershipAfterUndo(tx, b.id, created.groupId)), false, 'already in a group');
    await db.transaction((tx) => releaseMembershipForMerge(tx, b.id));
    await db.transaction((tx) => dissolveGroup(tx, created.groupId, mod));
    assert.strictEqual(await db.transaction((tx) => restoreMembershipAfterUndo(tx, b.id, created.groupId)), false, 'a dissolved group is not restored into');
    assert.strictEqual(await db.transaction((tx) => restoreMembershipAfterUndo(tx, b.id, '00000000-0000-4000-8000-000000000000')), false);
  });
});
