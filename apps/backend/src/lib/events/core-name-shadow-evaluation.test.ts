import test from 'node:test';
import * as assert from 'node:assert';
import { inArray, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, events, eventPosts, schedules, postAccountAssociations } from '@festgrid/database';
import { insertEventWithPrimaryPost } from './set-event-primary-post.js';
import { evaluateCoreNameShadow, formatCoreNameShadowReport } from './core-name-shadow-evaluation.js';

// Story 11.30 (AC 8): the read-only evaluation mode. Fictional names; every row a test creates is deleted in `t.after`.
const TAG = Date.now().toString(36).replace(/\d/g, (digit) => 'qrstuvwxyz'[Number(digit)]!);

test('evaluateCoreNameShadow', async (t) => {
  const suffix = `${Date.now()}-sh`;
  const [account] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-sh-' + suffix, platform: 'instagram', displayName: 'SH Organizer', username: 'sh_organizer_' + suffix, accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' })
    .returning();
  const postIds: string[] = [];
  const eventIds: string[] = [];
  t.after(async () => {
    if (eventIds.length > 0) {
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
  });

  async function store(tag: string, eventName: string, coreEventName: string, date: string) {
    const [post] = await db
      .insert(posts)
      .values({ accountId: account.id, platform: 'instagram', postUrl: `https://instagram.example/p/sh-${tag}-${suffix}`, publishedAt: new Date('2032-01-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
    const inserted = await insertEventWithPrimaryPost(db, { eventName, location: 'Stored Location', hasPrivateContact: false, postId: post.id, sourceSocialMediaAccountId: account.id, coreEventName } as never);
    if (!inserted) throw new Error('expected insert to succeed');
    eventIds.push(inserted.id);
    await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: date, isMainSchedule: true, location: 'Harbor Hall' });
    return inserted;
  }

  const older = await store('a', `Closing Gala Dinner Showcase Evening ${TAG}`, `Harbor Lights ${TAG}`, '2034-03-10');
  const newer = await store('b', `Opening Speeches Welcome ${TAG}`, `Harbor Lights ${TAG}`, '2034-03-10');
  const daily1 = await store('c', `Moonlit Market ${TAG} Day 1`, `Moonlit Market ${TAG}`, '2034-04-10');
  const daily2 = await store('d', `Moonlit Market ${TAG} Day 2`, `Moonlit Market ${TAG}`, '2034-04-10');

  await t.test('lists the pair the clue lifts by ids only, counts the gates, and prints no name', async () => {
    const report = await evaluateCoreNameShadow(db);
    const lifted = report.lifted.find((pair) => pair.newEventId === newer.id && pair.candidateEventId === older.id);
    assert.ok(lifted, 'programme siblings are lifted');
    assert.deepStrictEqual([lifted.todayTier, lifted.withClueTier, lifted.coreGate], ['none', 'mid', null]);
    assert.ok((report.byCoreGate.none ?? 0) >= 1);
    assert.ok((report.byTierChange['none->mid'] ?? 0) >= 1);
    assert.ok((report.byCoreGate.contradiction ?? 0) >= 1, 'the daily series is counted under contradiction');
    assert.ok(!report.lifted.some((pair) => pair.newEventId === daily2.id && pair.candidateEventId === daily1.id), 'a daily series is not lifted');

    const text = formatCoreNameShadowReport(report).join('\n');
    assert.ok(text.includes(newer.id) && text.includes(older.id));
    for (const forbidden of [TAG, 'Harbor', 'Moonlit', 'Closing Gala', 'sh_organizer_']) assert.ok(!text.includes(forbidden), forbidden);
  });

  await t.test('the pair cap is applied and printed', async () => {
    const report = await evaluateCoreNameShadow(db, { cap: 1 });
    assert.strictEqual(report.pairs, 1);
    assert.strictEqual(report.capped, true);
    assert.match(formatCoreNameShadowReport(report).join('\n'), /capped at 1:/);
  });
});
