import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { scraperActorRuns, socialMediaAccountProfiles, unprocessedScraperPayloads } from '@festgrid/database';
import { db } from '../../db/client.js';
import { deleteExpiredCollectionCopies } from './delete-expired-collection-copies.js';

// FIND-261227-emq, BUG-261220-zhp: the 30-day clearing, on the real test database with a pinned `now` far in the past (testing.md "Time in
// Tests"), so only the rows made here are old enough to be touched.

const NOW = new Date('2001-03-10T05:00:00Z');
const DAY = 24 * 3600 * 1000;
const ago = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * DAY - extraMs);

test('deleteExpiredCollectionCopies', async (t) => {
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: `collection-copies-${Date.now()}`, platform: 'instagram', username: 'collection_copies_test', displayName: 'Collection Copies Test' })
    .returning();
  const runIds: string[] = [];
  const payloadIds: string[] = [];

  t.after(async () => {
    if (payloadIds.length) await db.delete(unprocessedScraperPayloads).where(inArray(unprocessedScraperPayloads.id, payloadIds));
    await db.delete(scraperActorRuns).where(eq(scraperActorRuns.profileId, profile.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const addRun = async (createdAt: Date) => {
    const [run] = await db
      .insert(scraperActorRuns)
      .values({ vendor: 'APIFY', triggerMode: 'SYNC', profileId: profile.id, runId: `copies-${runIds.length}-${Date.now()}`, status: 'SUCCEEDED', rawInput: { a: 1 }, rawOutput: [{ caption: 'x' }], itemCount: 1, createdAt })
      .returning();
    runIds.push(run.id);
    return run.id;
  };
  const addPayload = async (createdAt: Date, deletedAt?: Date) => {
    const [row] = await db
      .insert(unprocessedScraperPayloads)
      .values({ rawPayload: { caption: 'x' }, validationError: { message: 'x' }, context: { test: 'collection-copies' }, createdAt, deletedAt })
      .returning();
    payloadIds.push(row.id);
    return row.id;
  };

  await t.test('clears old run output and deletes old payloads across batches, keeping young ones', async () => {
    const oldRuns = [await addRun(ago(30, 3600 * 1000)), await addRun(ago(60)), await addRun(ago(90))];
    const youngRun = await addRun(ago(29, 23 * 3600 * 1000));
    await addPayload(ago(30, 3600 * 1000));
    await addPayload(ago(60), ago(40));
    await addPayload(ago(90));
    const youngPayload = await addPayload(ago(29, 23 * 3600 * 1000));

    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => { lines.push(args.map(String).join(' ')); };
    let result;
    try {
      // A batch of 2 forces two statements for 3 expired rows.
      result = await deleteExpiredCollectionCopies({ now: NOW, batchSize: 2, payloadRetentionDays: 30 });
    } finally {
      console.log = original;
    }

    assert.deepStrictEqual(result, { clearedRunOutputs: 3, deletedPayloads: 3 });
    const runs = await db.select().from(scraperActorRuns).where(eq(scraperActorRuns.profileId, profile.id));
    for (const run of runs) {
      if (oldRuns.includes(run.id)) {
        assert.strictEqual(run.rawOutput, null);
        assert.strictEqual(run.itemCount, 1, 'the rest of the run row stays');
        assert.deepStrictEqual(run.rawInput, { a: 1 });
      } else {
        assert.strictEqual(run.id, youngRun);
        assert.notStrictEqual(run.rawOutput, null);
      }
    }
    assert.strictEqual(runs.length, 4);
    const kept = await db.select().from(unprocessedScraperPayloads).where(inArray(unprocessedScraperPayloads.id, payloadIds));
    assert.deepStrictEqual(kept.map((row) => row.id), [youngPayload]);
    const logged = lines.join('\n');
    assert.match(logged, /"clearedRunOutputs":3,"deletedPayloads":3/);
    for (const id of [profile.id, ...runIds, ...payloadIds]) assert.ok(!logged.includes(id), 'the log line holds counts only');
  });

  await t.test('a second run does nothing', async () => {
    assert.deepStrictEqual(await deleteExpiredCollectionCopies({ now: NOW, payloadRetentionDays: 30 }), { clearedRunOutputs: 0, deletedPayloads: 0 });
  });
});
