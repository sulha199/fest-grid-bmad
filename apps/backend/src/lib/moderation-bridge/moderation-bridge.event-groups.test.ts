import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { eventGroups, events, users } from '@festgrid/database';
import { db } from '../../db/client.js';
import { createGroupFixtures } from '../test-support/event-group-fixtures.js';
import { createGroupWithMembers } from '../event-groups/event-group-writer.js';
import { ModerationBridgeInputError, parseDecisions, parseQueue } from './contract.js';
import { listModerationItems } from './queues.js';
import { runModerationDecisions } from './apply.js';

// Story 13.1 (AC 12): the `event-groups` queue of the moderation bridge. Fictional rows only.
const id = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const evidenceHash = 'a'.repeat(64);
const one = (entry: Record<string, unknown>) => JSON.stringify({ decisions: [{ id, evidenceHash, ...entry }] });

test('event-groups queue contract', async (t) => {
  await t.test('the queue is named and takes its two id keys only with their actions', () => {
    assert.strictEqual(parseQueue('event-groups'), 'event-groups');
    assert.deepStrictEqual(parseDecisions('event-groups', one({ action: 'keep' })), [{ id, evidenceHash, action: 'keep' }]);
    assert.deepStrictEqual(parseDecisions('event-groups', one({ action: 'detach', memberEventId: other })), [{ id, evidenceHash, action: 'detach', memberEventId: other }]);
    assert.deepStrictEqual(parseDecisions('event-groups', one({ action: 'rename', nameFromEventId: other })), [{ id, evidenceHash, action: 'rename', nameFromEventId: other }]);
    for (const action of ['dissolve', 'to-series', 'to-programme']) assert.strictEqual(parseDecisions('event-groups', one({ action })).length, 1, action);
  });

  await t.test('refuses a missing or foreign key, free text and an unknown action', () => {
    const bad: string[] = [
      one({ action: 'detach' }),
      one({ action: 'rename' }),
      one({ action: 'detach', memberEventId: 'not-a-uuid' }),
      one({ action: 'rename', nameFromEventId: 'x' }),
      one({ action: 'keep', memberEventId: other }),
      one({ action: 'detach', nameFromEventId: other, memberEventId: other }),
      one({ action: 'rename', name: 'Free text' }),
      one({ action: 'delete' }),
    ];
    for (const json of bad) assert.throws(() => parseDecisions('event-groups', json), ModerationBridgeInputError, json);
  });
});

test('event-groups queue export, validate and apply (local Postgres)', async (t) => {
  const fx = await createGroupFixtures('bridge-groups');
  const [plain] = await db.insert(users).values({ email: `bridge-grp-${Date.now()}@example.com`, name: 'P', role: 'user' }).returning();
  t.after(async () => {
    await fx.cleanup();
    await db.delete(users).where(eq(users.id, plain.id));
  });
  const mod = fx.moderator.id;

  async function makeGroup(names: string[], source: 'SERIES_CROSS_ACCOUNT' | 'SERIES_CONTAINMENT' | 'SERIES_EXACT' = 'SERIES_CROSS_ACCOUNT') {
    const rows: Awaited<ReturnType<typeof fx.createEvent>>[] = [];
    for (const [i, name] of names.entries()) rows.push(await fx.createEvent({ name, coreName: `Core ${name}`, accountIndex: i % 2, date: `2026-06-${String(1 + i).padStart(2, "0")}` }));
    const result = await db.transaction((tx) =>
      createGroupWithMembers(tx, { name: 'Bridge Group', kind: 'SERIES', source, confidence: 0.8, anchorEventId: null, memberEventIds: rows.map((r) => r.id), enforceDailyCap: false }),
    );
    if (result.status !== 'created') throw new Error('setup');
    return { groupId: result.groupId, rows };
  }
  const list = (ids: string[]) => listModerationItems(db, 'event-groups', { ids, limit: 50 });
  const run = (decisions: Array<Record<string, unknown>>, mode: 'validate' | 'apply' = 'apply') =>
    runModerationDecisions({ queue: 'event-groups', decisions: decisions as never, moderatorId: mod, mode, perRunCap: 25 });

  await t.test('the export lists only unreviewed cross-account and containment groups, with ids, names and dates but no account identity', async () => {
    const cross = await makeGroup(['Br Exp A', 'Br Exp B']);
    const exact = await makeGroup(['Br Exact A', 'Br Exact B'], 'SERIES_EXACT');
    assert.strictEqual((await list([exact.groupId])).length, 0, 'an exact group is not in the queue');
    const [item] = await list([cross.groupId]);
    assert.ok(item.allowedActions.includes('keep') && item.allowedActions.includes('detach') && item.allowedActions.includes('to-programme') && item.allowedActions.includes('rename'));
    assert.ok(!item.allowedActions.includes('to-series'));
    const members = item.evidence.members as Array<Record<string, unknown>>;
    assert.strictEqual(members.length, 2);
    assert.deepStrictEqual(Object.keys(members[0]).sort(), ['eventName', 'firstDate', 'id', 'lastDate', 'organizerName', 'placeText', 'sameAccount', 'storedCoreName']);
    assert.strictEqual(members[0].sameAccount, true);
    assert.strictEqual(members[1].sameAccount, false);
    const text = JSON.stringify(item.evidence);
    for (const profile of fx.profiles) assert.ok(!text.includes(profile.username ?? 'x') && !text.includes(profile.accountId));
    const again = await list([cross.groupId]);
    assert.strictEqual(again[0].evidenceHash, item.evidenceHash, 'the evidence is deterministic');
  });

  await t.test('keep reviews the group and it leaves the queue; validate writes nothing', async () => {
    const { groupId } = await makeGroup(['Br Keep A', 'Br Keep B']);
    const [item] = await list([groupId]);
    const decision = { id: groupId, evidenceHash: item.evidenceHash, action: 'keep' };
    assert.deepStrictEqual((await run([decision], 'validate')).map((r) => r.outcome), ['eligible']);
    assert.strictEqual((await list([groupId])).length, 1);
    assert.deepStrictEqual((await run([decision])).map((r) => r.outcome), ['applied']);
    assert.strictEqual((await list([groupId])).length, 0);
    assert.strictEqual((await run([decision]))[0].reason, 'not-pending');
  });

  await t.test('dissolve, detach, to-programme and rename act through the mutations', async () => {
    const dis = await makeGroup(['Br Dis A', 'Br Dis B']);
    const [disItem] = await list([dis.groupId]);
    assert.strictEqual((await run([{ id: dis.groupId, evidenceHash: disItem.evidenceHash, action: 'dissolve' }]))[0].outcome, 'applied');
    assert.strictEqual((await db.select().from(eventGroups).where(eq(eventGroups.id, dis.groupId)))[0].status, 'DISSOLVED');

    const det = await makeGroup(['Br Det A', 'Br Det B', 'Br Det C']);
    const [detItem] = await list([det.groupId]);
    const result = await run([{ id: det.groupId, evidenceHash: detItem.evidenceHash, action: 'detach', memberEventId: det.rows[0].id }]);
    assert.strictEqual(result[0].outcome, 'applied');
    assert.strictEqual((await db.select().from(events).where(eq(events.id, det.rows[0].id)))[0].groupId, null);

    const kind = await makeGroup(['Br Kind A', 'Br Kind B']);
    const [kindItem] = await list([kind.groupId]);
    assert.strictEqual((await run([{ id: kind.groupId, evidenceHash: kindItem.evidenceHash, action: 'to-programme' }]))[0].outcome, 'applied');
    assert.strictEqual((await db.select().from(eventGroups).where(eq(eventGroups.id, kind.groupId)))[0].kind, 'PROGRAMME');

    const ren = await makeGroup(['Br Ren A', 'Br Ren B']);
    const [renItem] = await list([ren.groupId]);
    assert.strictEqual((await run([{ id: ren.groupId, evidenceHash: renItem.evidenceHash, action: 'rename', nameFromEventId: ren.rows[1].id }]))[0].outcome, 'applied');
    assert.strictEqual((await db.select().from(eventGroups).where(eq(eventGroups.id, ren.groupId)))[0].name, 'Core Br Ren B');
  });

  await t.test('a group of more than 20 members says so: the evidence lists 20 and flags the truncation', async () => {
    const big = await makeGroup(Array.from({ length: 22 }, (_, i) => `Br Big ${String(i).padStart(2, '0')}`));
    const small = await makeGroup(['Br Small A', 'Br Small B']);
    const [bigItem] = await list([big.groupId]);
    assert.strictEqual((bigItem.evidence.members as unknown[]).length, 20);
    assert.strictEqual(bigItem.evidence.memberCount, 22);
    assert.strictEqual(bigItem.evidence.membersTruncated, true);
    const [smallItem] = await list([small.groupId]);
    assert.strictEqual(smallItem.evidence.membersTruncated, false);
    // The server, not the skill text, withholds what would mark a group with unseen members as reviewed or relabelled.
    for (const withheld of ['keep', 'to-programme', 'to-series', 'rename'] as const) {
      assert.ok(!bigItem.allowedActions.includes(withheld), `${withheld} is withheld for a truncated group`);
    }
    assert.deepStrictEqual([...bigItem.allowedActions].sort(), ['detach', 'dissolve']);
    assert.ok(smallItem.allowedActions.includes('keep'));
    const refused = await run([{ id: big.groupId, evidenceHash: bigItem.evidenceHash, action: 'keep' }], 'validate');
    assert.strictEqual(refused[0].reason, 'action-not-allowed');
    assert.strictEqual((await db.select().from(eventGroups).where(eq(eventGroups.id, big.groupId)))[0].reviewedAt, null);
  });

  await t.test('rename is offered only for a stored core name the mutation accepts (not blank, not over 120 characters)', async () => {
    const make = async (core: string | null) => {
      const a = await fx.createEvent({ name: `Br Nm ${core?.length ?? 'null'} A`, coreName: core, accountIndex: 0 });
      const b = await fx.createEvent({ name: `Br Nm ${core?.length ?? 'null'} B`, coreName: core, accountIndex: 1 });
      const result = await db.transaction((tx) =>
        createGroupWithMembers(tx, { name: 'Bridge Name', kind: 'SERIES', source: 'SERIES_CROSS_ACCOUNT', confidence: 0.8, anchorEventId: null, memberEventIds: [a.id, b.id], enforceDailyCap: false }),
      );
      if (result.status !== 'created') throw new Error('setup');
      return { groupId: result.groupId, rows: [a, b] };
    };
    for (const bad of ['   ', 'x'.repeat(121), null]) {
      const group = await make(bad);
      const [item] = await list([group.groupId]);
      assert.ok(!item.allowedActions.includes('rename'), `no rename for ${bad === null ? 'null' : bad.length}`);
      const refused = await run([{ id: group.groupId, evidenceHash: item.evidenceHash, action: 'rename', nameFromEventId: group.rows[0].id }], 'validate');
      assert.strictEqual(refused[0].reason, 'action-not-allowed');
    }
    const good = await make('x'.repeat(120));
    const [goodItem] = await list([good.groupId]);
    assert.ok(goodItem.allowedActions.includes('rename'));
  });

  await t.test('an empty id list returns an empty page without a query error', async () => {
    assert.deepStrictEqual(await list([]), []);
  });

  await t.test('refusals: stale evidence, an action the item does not offer, an id the item does not list', async () => {
    const { groupId, rows } = await makeGroup(['Br Ref A', 'Br Ref B']);
    const [item] = await list([groupId]);
    assert.strictEqual((await run([{ id: groupId, evidenceHash: 'b'.repeat(64), action: 'keep' }]))[0].reason, 'stale-evidence');
    assert.strictEqual((await run([{ id: groupId, evidenceHash: item.evidenceHash, action: 'to-series' }]))[0].reason, 'action-not-allowed');
    const outsider = await fx.createEvent({ name: 'Br Outsider' });
    assert.strictEqual((await run([{ id: groupId, evidenceHash: item.evidenceHash, action: 'detach', memberEventId: outsider.id }]))[0].reason, 'member-not-found');
    assert.strictEqual((await run([{ id: groupId, evidenceHash: item.evidenceHash, action: 'rename', nameFromEventId: outsider.id }]))[0].reason, 'member-not-found');
    await db.update(events).set({ coreEventName: null }).where(eq(events.id, rows[0].id));
    const [changed] = await list([groupId]);
    assert.notStrictEqual(changed.evidenceHash, item.evidenceHash, 'a change in the group makes the old hash stale');
    assert.strictEqual((await run([{ id: groupId, evidenceHash: changed.evidenceHash, action: 'rename', nameFromEventId: rows[0].id }]))[0].reason, 'member-not-found', 'a member with no stored core name cannot name the group');
  });
});
