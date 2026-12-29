import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { apiKeys, postAccountAssociations, posts, socialMediaAccountProfiles, subscriptions, users } from '@festgrid/database';
import { db } from '../../db/client.js';
import { setSendSqsMessage, sendSqsMessage } from '../aws/send-sqs-message.js';
import { hasAvailableApiKeyForPost } from './has-available-api-key-for-account.js';
import { postHasUsableKey } from './post-has-usable-key.js';
import { isRequeuePaused, requeueStrandedExtractions } from './requeue-stranded-extractions.js';

const suffix = Date.now().toString();

// The pass looks at a 14 day window behind `now`, so a `now` far in the future keeps every other row of the shared database out of it.
const NOW = new Date('2090-03-15T12:00:00.000Z');
const HOUR = 3600_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

test('requeue of stranded extractions', async (t) => {
  const originalSend = sendSqsMessage;
  const originalQueue = process.env.AI_PROCESSING_QUEUE_URL;
  const originalLimit = process.env.EXTRACTION_REQUEUE_BATCH_LIMIT;
  const originalWindow = process.env.EXTRACTION_REQUEUE_WINDOW_DAYS;
  process.env.AI_PROCESSING_QUEUE_URL = 'https://sqs.us-east-1.amazonaws.com/12345/AIProcessingQueue';

  const postIds: string[] = [];
  const profileIds: string[] = [];
  const userIds: string[] = [];
  const sent: string[] = [];

  const makeProfile = async (tag: string) => {
    const [p] = await db
      .insert(socialMediaAccountProfiles)
      .values({ accountId: `requeue-${tag}-${suffix}`, platform: 'instagram', username: `requeue_${tag}_${suffix}`, displayName: tag })
      .returning();
    profileIds.push(p.id);
    return p;
  };
  const makeSubscriber = async (
    tag: string,
    accountId: string,
    key: Partial<typeof apiKeys.$inferInsert> | null = {},
    subscription: Partial<typeof subscriptions.$inferInsert> = {}
  ) => {
    const [user] = await db.insert(users).values({ email: `requeue-${tag}-${suffix}@example.com` }).returning();
    userIds.push(user.id);
    await db.insert(subscriptions).values({ userId: user.id, accountId, ...subscription });
    if (key) {
      await db.insert(apiKeys).values({ userId: user.id, provider: 'gemini', keyEncrypted: 'made-up', keyLast4: '0000', ...key });
    }
    return user;
  };
  const keyed = await makeProfile('keyed');
  const keyless = await makeProfile('keyless');
  await makeSubscriber('with-key', keyed.id);
  await makeSubscriber('no-key', keyless.id, null);

  let n = 0;
  const makePost = async (tag: string, createdAt: Date, values: Partial<typeof posts.$inferInsert> = {}) => {
    n++;
    const [post] = await db
      .insert(posts)
      .values({
        accountId: keyed.id,
        platform: 'instagram',
        content: tag,
        postUrl: `https://instagram.com/p/requeue_${n}_${suffix}`,
        publishedAt: createdAt,
        createdAt,
        ...values,
      })
      .returning();
    postIds.push(post.id);
    return post;
  };
  const read = async (id: string) => (await db.select().from(posts).where(eq(posts.id, id)))[0];
  const clearPosts = async () => {
    if (postIds.length) await db.delete(posts).where(inArray(posts.id, postIds));
    postIds.length = 0;
  };

  t.beforeEach(async () => {
    await clearPosts();
    sent.length = 0;
    delete process.env.EXTRACTION_REQUEUE_BATCH_LIMIT;
    delete process.env.EXTRACTION_REQUEUE_WINDOW_DAYS;
    setSendSqsMessage(async (_url, body) => {
      sent.push(JSON.parse(body).postId);
    });
  });

  t.after(async () => {
    setSendSqsMessage(originalSend);
    for (const [name, value] of [
      ['AI_PROCESSING_QUEUE_URL', originalQueue],
      ['EXTRACTION_REQUEUE_BATCH_LIMIT', originalLimit],
      ['EXTRACTION_REQUEUE_WINDOW_DAYS', originalWindow],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await clearPosts();
    await db.delete(apiKeys).where(inArray(apiKeys.userId, userIds));
    await db.delete(subscriptions).where(inArray(subscriptions.userId, userIds));
    await db.delete(users).where(inArray(users.id, userIds));
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, profileIds));
  });

  await t.test('a never enqueued post is enqueued once; a second tick does nothing', async (st) => {
    st.mock.method(console, 'info', () => {});
    const post = await makePost('never', ago(24 * HOUR));

    const first = await requeueStrandedExtractions(NOW);
    const second = await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual(sent, [post.id]);
    assert.strictEqual(first.enqueued, 1);
    assert.strictEqual(second.enqueued, 0);
    assert.ok((await read(post.id)).queuedForExtractionAt, 'claimed');
  });

  await t.test('a claim that expired without any recorded failure is taken again; a live claim is left alone', async (st) => {
    st.mock.method(console, 'info', () => {});
    const lost = await makePost('lost', ago(48 * HOUR), { queuedForExtractionAt: new Date('2026-01-01T00:00:00Z') });
    await makePost('in-flight', ago(47 * HOUR), { queuedForExtractionAt: ago(60_000) });

    await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual(sent, [lost.id]);
  });

  await t.test('only posts inside the window: just inside is taken, just outside is never touched', async (st) => {
    st.mock.method(console, 'info', () => {});
    const inside = await makePost('inside', ago(14 * 24 * HOUR - HOUR));
    const outside = await makePost('outside', ago(14 * 24 * HOUR + HOUR));

    await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual(sent, [inside.id]);
    assert.strictEqual((await read(outside.id)).queuedForExtractionAt, null);

    process.env.EXTRACTION_REQUEUE_WINDOW_DAYS = '20';
    sent.length = 0;
    await requeueStrandedExtractions(NOW);
    assert.deepStrictEqual(sent, [outside.id], 'the window is an environment value');
  });

  await t.test('a post younger than a few minutes is left to its own auto-enqueue', async (st) => {
    st.mock.method(console, 'info', () => {});
    await makePost('brand-new', ago(60_000));
    await requeueStrandedExtractions(NOW);
    assert.deepStrictEqual(sent, []);
  });

  await t.test('a post whose image links are dead is set aside for the Claude re-read, not enqueued and not using up the batch', async (st) => {
    st.mock.method(console, 'info', () => {});
    const link = (expires: Date) => `https://cdn.example.com/made-up.jpg?oe=${Math.floor(expires.getTime() / 1000).toString(16)}`;
    const dead = [];
    for (let i = 1; i <= 6; i++) dead.push(await makePost(`dead-${i}`, ago(i * HOUR), { imageUrl: link(ago(HOUR)), imageUrlExpiresAt: ago(HOUR) }));
    const deadSlide = await makePost('dead-slide', ago(7 * HOUR), {
      imageUrl: link(new Date(NOW.getTime() + 24 * HOUR)),
      additionalImageUrls: [link(ago(HOUR))],
    });
    const alive = await makePost('alive', ago(100 * HOUR), { imageUrl: link(new Date(NOW.getTime() + 24 * HOUR)) });

    const first = await requeueStrandedExtractions(NOW);
    const second = await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual(sent, [alive.id]);
    assert.strictEqual(first.deadImages, 7);
    assert.strictEqual(second.deadImages, 0, 'set aside once');
    for (const post of [dead[0], deadSlide]) {
      const row = await read(post.id);
      assert.deepStrictEqual(
        [row.isExtracted, row.extractionFailureReason, row.extractionNextAttemptAt, row.queuedForExtractionAt],
        [false, 'image_expired', null, null]
      );
    }
  });

  await t.test('newest first, at most the batch limit per tick, and 0 switches it off', async (st) => {
    st.mock.method(console, 'info', () => {});
    const made = [];
    for (let i = 1; i <= 8; i++) made.push(await makePost(`batch-${i}`, ago(i * HOUR)));

    process.env.EXTRACTION_REQUEUE_BATCH_LIMIT = '0';
    await requeueStrandedExtractions(NOW);
    assert.deepStrictEqual(sent, []);

    delete process.env.EXTRACTION_REQUEUE_BATCH_LIMIT;
    await requeueStrandedExtractions(NOW);
    assert.deepStrictEqual(sent, made.slice(0, 5).map((p) => p.id));
  });

  await t.test('posts without a usable key never use up the batch', async (st) => {
    st.mock.method(console, 'info', () => {});
    for (let i = 1; i <= 6; i++) await makePost(`keyless-${i}`, ago(i * HOUR), { accountId: keyless.id });
    const older = await makePost('keyed-older', ago(100 * HOUR));

    await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual(sent, [older.id]);
  });

  await t.test('a transient give-up is taken again after 24 h, with a clean record; before that it is not', async (st) => {
    st.mock.method(console, 'info', () => {});
    const gaveUp = (hours: number, reason: string) => ({
      extractionAttempts: 5,
      extractionFailureReason: reason,
      extractionFirstFailureAt: ago(hours * HOUR),
    });
    const due = [];
    for (const [i, reason] of ['rate_limited', 'quota_exhausted_daily', 'unavailable', 'timeout'].entries()) {
      due.push(await makePost(reason, ago((30 + i) * HOUR), gaveUp(25, reason)));
    }
    await makePost('too-soon', ago(30 * HOUR), gaveUp(23, 'rate_limited'));

    const result = await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual([...sent].sort(), due.map((p) => p.id).sort());
    assert.strictEqual(result.gaveUp, 4);
    const row = await read(due[0].id);
    assert.strictEqual(row.extractionAttempts, 0);
    assert.strictEqual(row.extractionFailureReason, null);
  });

  await t.test('terminal give-ups, a scheduled retry, a chain in flight and an extracted post are left alone', async (st) => {
    st.mock.method(console, 'info', () => {});
    for (const reason of ['truncated', 'blocked', 'bad_request', 'invalid_credential', 'unparseable', 'unknown']) {
      await makePost(reason, ago(30 * HOUR), {
        extractionAttempts: 2,
        extractionFailureReason: reason,
        extractionFirstFailureAt: ago(29 * HOUR),
      });
    }
    await makePost('retry-scheduled', ago(30 * HOUR), {
      extractionAttempts: 1,
      extractionFailureReason: 'unavailable',
      extractionFirstFailureAt: ago(29 * HOUR),
      extractionNextAttemptAt: ago(HOUR),
    });
    await makePost('chain', ago(30 * HOUR), { extractionCursor: { any: 'cursor' } });
    await makePost('done', ago(30 * HOUR), { isExtracted: true });

    const result = await requeueStrandedExtractions(NOW);

    assert.deepStrictEqual(sent, []);
    assert.strictEqual(result.enqueued + result.skipped, 0);
  });

  await t.test('a failing send releases the claim and records a failure the resume pass retries', async (st) => {
    st.mock.method(console, 'info', () => {});
    st.mock.method(console, 'warn', () => {});
    const post = await makePost('send-fails', ago(24 * HOUR));
    setSendSqsMessage(async () => {
      throw new Error('queue unreachable');
    });

    const result = await requeueStrandedExtractions(NOW);

    assert.strictEqual(result.skipped, 1);
    const row = await read(post.id);
    assert.strictEqual(row.queuedForExtractionAt, null);
    assert.strictEqual(row.extractionFailureReason, 'unavailable');
    assert.ok(row.extractionNextAttemptAt);
  });

  await t.test('one summary line per tick, with counts only', async (st) => {
    const info = st.mock.method(console, 'info', () => {});
    await makePost('logged', ago(24 * HOUR));
    await requeueStrandedExtractions(NOW);
    const lines = info.mock.calls.map((c) => String(c.arguments[0])).filter((l) => l.startsWith('[requeue-stranded]'));
    assert.deepStrictEqual(lines, ['[requeue-stranded] neverEnqueued=1 gaveUp=0 enqueued=1 skipped=0 deadImages=0']);
  });

  await t.test('pauses from 04:00 to 05:30 UTC, while the daily rebuild may wait on claimed posts', async (st) => {
    st.mock.method(console, 'info', () => {});
    const at = (time: string) => new Date(`2090-03-15T${time}:00.000Z`);
    assert.deepStrictEqual(
      ['03:59', '04:00', '05:29', '05:30'].map((time) => isRequeuePaused(at(time))),
      [false, true, true, false]
    );
    await makePost('paused', ago(24 * HOUR));
    await requeueStrandedExtractions(at('04:30'));
    assert.deepStrictEqual(sent, []);
  });

  await t.test('the SQL key rule agrees with hasAvailableApiKeyForPost', async () => {
    const account = async (tag: string, key: Partial<typeof apiKeys.$inferInsert> | null, sub: Partial<typeof subscriptions.$inferInsert> = {}) => {
      const profile = await makeProfile(tag);
      await makeSubscriber(tag, profile.id, key, sub);
      return profile;
    };
    const cases = {
      usable: await account('usable', {}),
      invalid: await account('invalid', { isValid: false }),
      deletedKey: await account('deleted-key', { deletedAt: new Date() }),
      otherProvider: await account('other-provider', { provider: 'other' }),
      leftSubscription: await account('left', {}, { deletedAt: new Date() }),
      noSubscriber: await makeProfile('nobody'),
    };
    const expected: Record<string, boolean> = { viaAssociation: true, usable: true };
    const made = new Map<string, string>();
    for (const [name, profile] of Object.entries(cases)) {
      made.set(name, (await makePost(name, ago(HOUR), { accountId: profile.id })).id);
    }
    const associated = await makePost('via-association', ago(HOUR), { accountId: cases.noSubscriber.id });
    await db.insert(postAccountAssociations).values({ postId: associated.id, accountId: keyed.id, role: 'SCRAPING_SOURCE' });
    made.set('viaAssociation', associated.id);

    const bySql = new Set(
      (await db.select({ id: posts.id }).from(posts).where(postHasUsableKey())).map((row) => row.id)
    );
    for (const [name, id] of made) {
      assert.strictEqual(await hasAvailableApiKeyForPost(id), expected[name] ?? false, `lookup: ${name}`);
      assert.strictEqual(bySql.has(id), expected[name] ?? false, `SQL: ${name}`);
    }
  });
});
