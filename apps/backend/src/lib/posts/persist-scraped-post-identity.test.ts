import test from 'node:test';
import * as assert from 'node:assert';
import { randomUUID } from 'node:crypto';
import { db } from '../../db/client.js';
import { posts, socialMediaAccountProfiles, postAccountAssociations } from '@festgrid/database';
import { eq, inArray } from 'drizzle-orm';
import { persistScrapedPost } from './persist-scraped-post.js';

/**
 * The platform identity of a post (platform, platformPostType, platformPostId; unique index
 * `posts_platform_post_identity_idx`) can be reached through different URL forms: the host with or
 * without `www.`, a trailing slash, a query string, and the `/<username>/p/<id>/` form all parse to the
 * same identity. persistScrapedPost used to look a post up by URL only, so a post stored under one form
 * passed the lookup under another and then violated the identity index.
 */
async function captureEmittedMetrics<T>(fn: () => Promise<T>): Promise<{ result: T; names: string[] }> {
  const original = console.log;
  const previous = process.env.AWS_LAMBDA_FUNCTION_NAME;
  process.env.AWS_LAMBDA_FUNCTION_NAME = 'identity-test';
  const names: string[] = [];
  console.log = (...args: unknown[]) => {
    for (const arg of args) {
      try {
        const parsed = JSON.parse(String(arg));
        for (const metric of parsed?._aws?.CloudWatchMetrics?.[0]?.Metrics ?? []) names.push(metric.Name);
      } catch {
        // not an EMF line
      }
    }
  };
  try {
    return { result: await fn(), names };
  } finally {
    console.log = original;
    if (previous === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    else process.env.AWS_LAMBDA_FUNCTION_NAME = previous;
  }
}

test('persistScrapedPost: platform identity is part of "already exists"', async (t) => {
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({
      accountId: 'identity_acc_' + randomUUID(),
      platform: 'instagram',
      username: 'identity.test',
      displayName: 'Identity Test',
    })
    .returning();

  const shortcodes: string[] = [];
  t.after(async () => {
    // Rows are found by the account that owns them (every post below is persisted for `profile`).
    const rows = await db.select({ id: posts.id }).from(posts).where(eq(posts.accountId, profile.id));
    const ids = rows.map((r) => r.id);
    if (ids.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, ids));
      await db.delete(posts).where(inArray(posts.id, ids));
    }
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const newShortcode = () => {
    const code = 'Id' + randomUUID().replace(/-/g, '').slice(0, 14);
    shortcodes.push(code);
    return code;
  };

  const base = (postUrl: string, extra: Record<string, unknown> = {}) => ({
    accountId: profile.id,
    platform: 'instagram',
    content: 'identity test',
    postUrl,
    originalPostUrl: postUrl,
    publishedAt: '2026-08-08T12:00:00Z',
    ...extra,
  });

  const rowsFor = async (code: string) => {
    const all = await db.select().from(posts).where(eq(posts.accountId, profile.id));
    return all.filter((p) => p.platformPostId === code);
  };

  await t.test('the same identity under a different URL form is the already-existing post', async () => {
    const code = newShortcode();
    const first = await persistScrapedPost(base(`https://www.instagram.com/p/${code}/`));
    assert.strictEqual(first.alreadyExisted, false);

    const { result: second, names } = await captureEmittedMetrics(() =>
      persistScrapedPost(base(`https://www.instagram.com/fake_account_3/p/${code}/`))
    );

    assert.strictEqual(second.alreadyExisted, true);
    assert.strictEqual(second.post.id, first.post.id);
    assert.deepStrictEqual(names, [], 'an existing post is not a PostsSaved');
    assert.strictEqual((await rowsFor(code)).length, 1);
  });

  await t.test('host, trailing slash and query-string variants of one post resolve to one row', async () => {
    const code = newShortcode();
    const first = await persistScrapedPost(base(`https://www.instagram.com/p/${code}/`));
    for (const variant of [
      `https://instagram.com/p/${code}`,
      `https://www.instagram.com/p/${code}/?img_index=2`,
      `https://www.instagram.com/fake_account_4/p/${code}/`,
    ]) {
      const again = await persistScrapedPost(base(variant));
      assert.strictEqual(again.alreadyExisted, true, variant);
      assert.strictEqual(again.post.id, first.post.id, variant);
    }
    assert.strictEqual((await rowsFor(code)).length, 1);
  });

  await t.test('the already-existed branch backfills media and writes the scraping association', async () => {
    const code = newShortcode();
    const first = await persistScrapedPost(base(`https://www.instagram.com/p/${code}/`));
    assert.strictEqual(first.post.imageUrl, null);

    const second = await persistScrapedPost(
      base(`https://instagram.com/fake_account_5/p/${code}/`, { imageUrl: 'https://cdn.example.com/a.jpg', videoUrl: 'https://cdn.example.com/a.mp4' })
    );
    assert.strictEqual(second.alreadyExisted, true);
    assert.strictEqual(second.post.imageUrl, 'https://cdn.example.com/a.jpg');
    assert.strictEqual(second.post.videoUrl, 'https://cdn.example.com/a.mp4');

    const assoc = await db.select().from(postAccountAssociations).where(eq(postAccountAssociations.postId, first.post.id));
    assert.ok(assoc.length >= 1, 'the scraping account is associated');
  });

  await t.test('Instagram p, reel and reels permalinks of one shortcode are one post, in both directions', async () => {
    const code = newShortcode();
    const asReel = await persistScrapedPost(base(`https://www.instagram.com/reel/${code}/`));
    const asPost = await persistScrapedPost(base(`https://www.instagram.com/p/${code}/`));
    assert.strictEqual(asPost.alreadyExisted, true, 'stored as /reel/, scraped as /p/');
    assert.strictEqual(asPost.post.id, asReel.post.id);

    const code2 = newShortcode();
    const first = await persistScrapedPost(base(`https://www.instagram.com/p/${code2}/`));
    for (const form of [`https://www.instagram.com/reel/${code2}/`, `https://www.instagram.com/reels/${code2}/`]) {
      const again = await persistScrapedPost(base(form));
      assert.strictEqual(again.alreadyExisted, true, form);
      assert.strictEqual(again.post.id, first.post.id, form);
    }
    assert.strictEqual((await rowsFor(code2)).length, 1);
  });

  await t.test('when rows of several types already exist the exact type wins, then a fixed order', async () => {
    const code = newShortcode();
    // Two rows of one shortcode under different types (what the production gap produced), inserted directly.
    const insert = (type: string) =>
      db
        .insert(posts)
        .values({
          accountId: profile.id, platform: 'instagram', content: type, postUrl: `https://www.instagram.com/${type}/${code}/`,
          publishedAt: new Date(), platformPostId: code, platformPostType: type,
        })
        .returning();
    const [reelRow] = await insert('reel');
    const [postRow] = await insert('p');
    const viaReels = await persistScrapedPost(base(`https://other.example.com/reels/${code}/`));
    assert.strictEqual(viaReels.post.id, postRow.id, 'no exact "reels" row: the first equivalent type in the fixed order p, reel, reels');
    const viaReel = await persistScrapedPost(base(`https://other.example.com/reel/${code}/`));
    assert.strictEqual(viaReel.post.id, reelRow.id, 'the exact type wins over an earlier type in the fixed order');
  });

  await t.test('another platform keeps the type in the identity', async () => {
    const code = newShortcode();
    const mk = (type: string) => base(`https://example.test/${type}/${code}/`, { platform: 'other-platform' });
    const a = await persistScrapedPost(mk('p'));
    const b = await persistScrapedPost(mk('reel'));
    assert.notStrictEqual(a.post.id, b.post.id);
  });

  await t.test('a URL match wins over an identity match when they are two different rows', async () => {
    // A legacy row without identity (stored before the columns existed) and a newer row with it.
    const code = newShortcode();
    const legacyUrl = `https://www.instagram.com/legacy-form/${randomUUID()}`;
    const [legacy] = await db
      .insert(posts)
      .values({ accountId: profile.id, platform: 'instagram', content: 'legacy', postUrl: legacyUrl, publishedAt: new Date() })
      .returning();
    const identityRow = await persistScrapedPost(base(`https://www.instagram.com/p/${code}/`));
    assert.notStrictEqual(legacy.id, identityRow.post.id);

    const result = await persistScrapedPost(base(legacyUrl, { originalPostUrl: `https://www.instagram.com/p/${code}/` }));
    assert.strictEqual(result.alreadyExisted, true);
    assert.strictEqual(result.post.id, legacy.id, 'the row found by URL is the deterministic pick');
  });

  await t.test('two concurrent inserts of one identity under different URLs do not throw and resolve to one row', async () => {
    const code = newShortcode();
    const urls = [
      `https://www.instagram.com/p/${code}/`,
      `https://instagram.com/fake_account_6/p/${code}`,
      `https://www.instagram.com/p/${code}/?utm_source=ig_web_copy_link`,
      `https://www.instagram.com/fake_account_7/p/${code}/`,
    ];
    const { result: results, names } = await captureEmittedMetrics(() =>
      Promise.all(urls.map((url) => persistScrapedPost(base(url))))
    );

    assert.strictEqual(new Set(results.map((r) => r.post.id)).size, 1, 'every caller resolves to the winner row');
    assert.strictEqual(results.filter((r) => !r.alreadyExisted).length, 1, 'exactly one caller inserted');
    assert.deepStrictEqual(names, ['PostsSaved'], 'one PostsSaved for the one insert');
    assert.strictEqual((await rowsFor(code)).length, 1);
    for (const r of results) assert.ok(r.post, 'post is never undefined');
  });

  await t.test('two concurrent inserts of the same URL resolve to one row and one insert', async () => {
    const code = newShortcode();
    const url = `https://www.instagram.com/p/${code}/`;
    const results = await Promise.all([persistScrapedPost(base(url)), persistScrapedPost(base(url))]);
    assert.strictEqual(new Set(results.map((r) => r.post.id)).size, 1);
    assert.strictEqual(results.filter((r) => !r.alreadyExisted).length, 1);
  });

  await t.test('the FK fallback insert (unknown run id) also resolves an identity conflict to the winner', async () => {
    const code = newShortcode();
    const first = await persistScrapedPost(base(`https://www.instagram.com/p/${code}/`));
    // A random run id violates the scraper_actor_runs FK on the first insert attempt.
    const second = await persistScrapedPost(base(`https://instagram.com/fake_account_8/p/${code}`, { scraperActorRunId: randomUUID() }));
    assert.strictEqual(second.alreadyExisted, true);
    assert.strictEqual(second.post.id, first.post.id);
  });

  await t.test('a URL without a parseable identity still inserts (null identity never conflicts)', async () => {
    const urlA = `https://fake.example.com/${randomUUID()}/a`;
    const urlB = `https://fake.example.com/${randomUUID()}/b`;
    const a = await persistScrapedPost(base(urlA));
    const b = await persistScrapedPost(base(urlB));
    assert.strictEqual(a.alreadyExisted, false);
    assert.strictEqual(b.alreadyExisted, false);
    assert.notStrictEqual(a.post.id, b.post.id);
  });
});
