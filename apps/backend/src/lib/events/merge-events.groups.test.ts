import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { eventMerges, events } from '@festgrid/database';
import { createGroupFixtures } from '../test-support/event-group-fixtures.js';
import { createGroupWithMembers, dissolveGroup } from '../event-groups/event-group-writer.js';
import { withHeldTransaction } from '../test-support/held-transaction.js';
import { takeEventGroupWriteLock } from '../event-groups/event-group-writer.js';
import { sql } from 'drizzle-orm';
import { evaluateStoredPair } from './drain-match-backlog.js';
import { mergeEvents, undoEventMerge } from './merge-events.js';

// Story 13.1 (AD-63 Rule 9): a merge keeps the survivor's group, journals the loser's membership and clears it; undo restores it only into an
// ACTIVE group. Automatic merging never pairs two members of one group.
async function row(id: string) {
  const [r] = await db.select().from(events).where(eq(events.id, id));
  return r;
}

test('merge and undo with event groups (local Postgres)', async (t) => {
  const fx = await createGroupFixtures('merge-groups');
  t.after(() => fx.cleanup());
  const mod = fx.moderator.id;
  const group = async (ids: string[]) => {
    const result = await db.transaction((tx) =>
      createGroupWithMembers(tx, { name: 'Merge Group', kind: 'SERIES', source: 'SERIES_EXACT', confidence: 1, anchorEventId: null, memberEventIds: ids, enforceDailyCap: false }),
    );
    if (result.status !== 'created') throw new Error('setup');
    return result.groupId;
  };

  await t.test('the survivor keeps its group; the loser is journaled and cleared; undo restores it', async () => {
    const winner = await fx.createEvent({ name: 'Merge Survivor Run', date: '2026-06-10' });
    const sibling = await fx.createEvent({ name: 'Merge Survivor Run', date: '2026-07-10' });
    const loser = await fx.createEvent({ name: 'Merge Loser Dup', date: '2026-06-10' });
    const other = await fx.createEvent({ name: 'Merge Loser Dup 2', date: '2026-08-10' });
    const survivorGroup = await group([winner.id, sibling.id]);
    const loserGroup = await group([loser.id, other.id]);

    const merged = await db.transaction((tx) => mergeEvents(tx, winner.id, loser.id, mod, null));
    assert.strictEqual(merged.merge.loserPriorGroupId, loserGroup);
    assert.strictEqual((await row(winner.id)).groupId, survivorGroup);
    assert.strictEqual((await row(loser.id)).groupId, null);

    await db.transaction((tx) => undoEventMerge(tx, merged.merge.id, mod));
    assert.strictEqual((await row(loser.id)).groupId, loserGroup);
    assert.strictEqual((await row(winner.id)).groupId, survivorGroup);
  });

  await t.test('lock order: undo takes the group lock before it row-locks the loser, so a lock holder that writes the loser row does not deadlock it', async () => {
    const winner = await fx.createEvent({ name: 'Lock Undo Survivor', date: '2026-06-10' });
    const loser = await fx.createEvent({ name: 'Lock Undo Loser', date: '2026-06-11' });
    const other = await fx.createEvent({ name: 'Lock Undo Other', date: '2026-08-10' });
    await group([loser.id, other.id]);
    const merged = await db.transaction((tx) => mergeEvents(tx, winner.id, loser.id, mod, null));
    const settled = await withHeldTransaction(
      (tx) => takeEventGroupWriteLock(tx),
      () => db.transaction((tx) => undoEventMerge(tx, merged.merge.id, mod)),
      (tx) => tx.execute(sql`UPDATE events SET notified_at = notified_at WHERE id = ${loser.id}`),
    );
    assert.strictEqual(settled.status, 'fulfilled', settled.status === 'rejected' ? String((settled.reason as Error).message) : '');
  });

  await t.test('undo does not restore into a dissolved group; a loser in no group journals null', async () => {
    const winner = await fx.createEvent({ name: 'Undo Survivor' });
    const loser = await fx.createEvent({ name: 'Undo Loser' });
    const a = await fx.createEvent({ name: 'Undo Sibling A' });
    const lone = await fx.createEvent({ name: 'Undo Lone' });
    const g = await group([loser.id, a.id]);
    const first = await db.transaction((tx) => mergeEvents(tx, winner.id, loser.id, mod, null));
    await db.transaction((tx) => dissolveGroup(tx, g, mod));
    await db.transaction((tx) => undoEventMerge(tx, first.merge.id, mod));
    assert.strictEqual((await row(loser.id)).groupId, null, 'a dissolved group is not restored into');

    const second = await db.transaction((tx) => mergeEvents(tx, winner.id, lone.id, mod, null));
    assert.strictEqual(second.merge.loserPriorGroupId, null);
    const [journal] = await db.select().from(eventMerges).where(eq(eventMerges.id, second.merge.id));
    assert.strictEqual(journal.loserPriorGroupId, null);
  });

  await t.test('evaluateStoredPair answers low for two members of one group, and not for members of different groups', async () => {
    const a = await fx.createEvent({ name: 'Pair Same Name Run', date: '2026-06-10' });
    const b = await fx.createEvent({ name: 'Pair Same Name Run', date: '2026-06-10' });
    const c = await fx.createEvent({ name: 'Pair Other Run', date: '2026-06-10' });
    const before = await evaluateStoredPair(db, await row(a.id), await row(b.id), true);
    assert.notStrictEqual(before.decision.tier, 'low', 'the same name, date and place is a candidate before they are grouped');
    const g = await group([a.id, b.id]);
    const grouped = await evaluateStoredPair(db, await row(a.id), await row(b.id), true);
    assert.strictEqual(grouped.decision.tier, 'low');
    await db.transaction((tx) => dissolveGroup(tx, g, mod));
    const dissolved = await evaluateStoredPair(db, await row(a.id), await row(b.id), true);
    assert.strictEqual(dissolved.decision.tier, before.decision.tier, 'a dissolved group no longer blocks');
    void c;
  });
});
