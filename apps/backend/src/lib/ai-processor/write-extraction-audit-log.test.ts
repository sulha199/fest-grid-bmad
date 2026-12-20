import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { extractionAuditLogs, posts, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../../db/client.js';
import { writeExtractionAuditLog } from './write-extraction-audit-log.js';

// Story 12.8 (AC 11, AD-29) -- the audit row of a post that had a registration phone holds no number. Fictional number.
test('writeExtractionAuditLog stores no phone number in eventsCompleteness', async (t) => {
  const suffix = `${Date.now()}-audit-ph`;
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: `acc-${suffix}`, platform: 'instagram', displayName: 'Audit Phone', username: `audit_${suffix}` })
    .returning();
  const [post] = await db
    .insert(posts)
    .values({ accountId: profile.id, platform: 'instagram', postUrl: `https://instagram.com/p/${suffix}`, publishedAt: new Date('2026-08-29T10:24:17Z') })
    .returning();
  t.after(async () => {
    await db.delete(extractionAuditLogs).where(eq(extractionAuditLogs.postId, post.id));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  await writeExtractionAuditLog({
    postId: post.id,
    geminiModel: 'test-model',
    isEvent: true,
    hasFaceImage: null,
    faceImageCount: null,
    minEventCount: null,
    actualEventCount: 1,
    groupingReason: null,
    aiImageInput: 'blurred',
    eventsCompleteness: [
      { eventIndex: 0, minScheduleCount: 2, expectedScheduleNames: ['Day 1 (daftar 0812-0000-0001)', 'Day 2'], confidenceScore: 0.9, actualScheduleCount: 1 },
      { eventIndex: 1, minScheduleCount: null, expectedScheduleNames: null, confidenceScore: 0.8, actualScheduleCount: 1 },
    ],
  });

  const [row] = await db.select().from(extractionAuditLogs).where(eq(extractionAuditLogs.postId, post.id));
  const text = JSON.stringify(row);
  assert.ok(!/0812|81200000|\+62/.test(text), 'no number in the audit row');
  assert.deepStrictEqual(row.eventsCompleteness[0].expectedScheduleNames, ['Day 1 (daftar [removed])', 'Day 2']);
  assert.strictEqual(row.eventsCompleteness[1].expectedScheduleNames, null);
});
