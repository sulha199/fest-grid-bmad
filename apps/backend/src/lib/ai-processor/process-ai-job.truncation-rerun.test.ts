import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { posts, socialMediaAccountProfiles } from '@festgrid/database';
import type { ProcessingJobMessage } from '@festgrid/domain/posts';
import { db } from '../../db/client.js';
import { callGeminiSeam, processAiJob, setCallGeminiSeam } from './process-ai-job.js';

process.env.BLUR_FACES_BEFORE_AI = 'false';

// A first answer cut off at the token limit: rerun as it was, then with a larger output cap, then give up. No model is called.
test('a cut-off first answer is rerun, then rerun with the large cap', async (t) => {
  const originalSeam = callGeminiSeam;
  const suffix = Date.now().toString();
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: `trunc-${suffix}`, platform: 'instagram', username: `trunc_${suffix}`, displayName: 'Trunc' })
    .returning();
  const postIds: string[] = [];
  t.after(async () => {
    setCallGeminiSeam(originalSeam);
    if (postIds.length) await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const makeJob = async (tag: string): Promise<ProcessingJobMessage> => {
    const [post] = await db
      .insert(posts)
      .values({ accountId: profile.id, platform: 'instagram', content: tag, postUrl: `https://instagram.com/p/trunc_${tag}_${suffix}`, publishedAt: new Date() })
      .returning();
    postIds.push(post.id);
    return { postId: post.id, accountId: profile.id, content: tag, postUrl: post.postUrl, publishedAt: post.publishedAt.toISOString() };
  };
  const read = async (id: string) => (await db.select().from(posts).where(eq(posts.id, id)))[0];
  const cutOff = { text: '{"isEvent": true, "events": [{"eventName": "other","other","other', finishReason: 'MAX_TOKENS' };
  const minutesUntil = (date: Date | null) => Math.round((date!.getTime() - Date.now()) / 60_000);
  const caps: Array<number | undefined> = [];
  const answer = (value: { text: string; finishReason: string }) =>
    setCallGeminiSeam(async (request) => {
      caps.push(request.maxOutputTokens);
      return value;
    });

  await t.test('two reruns (8192, then 32768), then given up', async (st) => {
    st.mock.method(console, 'info', () => {});
    st.mock.method(console, 'warn', () => {});
    caps.length = 0;
    const job = await makeJob('loops');
    answer(cutOff);

    await processAiJob(job);
    let row = await read(job.postId);
    assert.deepStrictEqual([row.extractionFailureReason, row.extractionAttempts, minutesUntil(row.extractionNextAttemptAt)], ['truncated', 1, 5]);

    await processAiJob(job);
    row = await read(job.postId);
    assert.deepStrictEqual([row.extractionAttempts, minutesUntil(row.extractionNextAttemptAt)], [2, 15]);

    await processAiJob(job);
    row = await read(job.postId);
    assert.deepStrictEqual([row.extractionAttempts, row.extractionNextAttemptAt, row.isExtracted], [3, null, false]);

    assert.deepStrictEqual(caps, [8192, 8192, 32768]);
  });

  await t.test('the large-cap request can finish the post', async (st) => {
    st.mock.method(console, 'info', () => {});
    st.mock.method(console, 'warn', () => {});
    caps.length = 0;
    const job = await makeJob('long-list');
    answer(cutOff);
    await processAiJob(job);
    await processAiJob(job);
    answer({ text: '{"isEvent": false, "events": [], "groupingReason": "single-event"}', finishReason: 'STOP' });
    await processAiJob(job);

    const row = await read(job.postId);
    assert.deepStrictEqual([row.isExtracted, row.extractionFailureReason, row.extractionAttempts], [true, null, 0]);
    assert.deepStrictEqual(caps, [8192, 8192, 32768]);
  });

  await t.test('a rerun that answers in full finishes the post and clears the record', async (st) => {
    st.mock.method(console, 'info', () => {});
    st.mock.method(console, 'warn', () => {});
    caps.length = 0;
    const job = await makeJob('recovers');
    answer(cutOff);
    await processAiJob(job);
    answer({ text: '{"isEvent": false, "events": [], "groupingReason": "single-event"}', finishReason: 'STOP' });
    await processAiJob(job);

    const row = await read(job.postId);
    assert.deepStrictEqual([row.isExtracted, row.extractionFailureReason, row.extractionAttempts], [true, null, 0]);
    assert.deepStrictEqual(caps, [8192, 8192]);
  });
});
