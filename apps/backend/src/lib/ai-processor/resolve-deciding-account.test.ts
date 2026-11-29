import test, { mock } from 'node:test';
import * as assert from 'node:assert';
import { inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, posts, postAccountAssociations } from '@festgrid/database';
import { resolveDecidingAccount } from './resolve-deciding-account.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';

// Story 11.19 (AC 2) -- the deciding account: the PUBLISHER profile, else the posts.account_id profile.
test('resolveDecidingAccount integration tests', async (t) => {
  const suffix = Date.now();
  const profileIds: string[] = [];
  const postIds: string[] = [];

  async function makeProfile(accountType: 'ORGANIZER_VENUE_EVENT' | 'PERSONAL' | 'CURATOR_GUIDE' | null) {
    const [profile] = await db
      .insert(socialMediaAccountProfiles)
      .values({
        accountId: 'acc-rda-' + Math.random().toString(36).slice(2) + '-' + suffix,
        platform: 'instagram',
        displayName: 'RDA Test Account',
        username: 'rda_' + Math.random().toString(36).slice(2) + '_' + suffix,
        accountType,
        accountTypeStatus: accountType ? 'CONFIRMED' : null,
        defaultLocation: { coordinates: { latitude: -7.7, longitude: 110.4 }, formattedAddress: 'Test place' },
      })
      .returning();
    profileIds.push(profile.id);
    return profile;
  }

  async function makePost(accountId: string) {
    const [post] = await db
      .insert(posts)
      .values({
        accountId,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/rda-' + Math.random().toString(36).slice(2) + '-' + suffix,
        publishedAt: new Date('2026-01-01T00:00:00Z'),
      })
      .returning();
    postIds.push(post.id);
    return post;
  }

  async function associate(postId: string, accountId: string, role: 'PUBLISHER' | 'COAUTHOR' | 'SCRAPING_SOURCE' | 'PUBLISHER_UNKNOWN') {
    await db.insert(postAccountAssociations).values({ postId, accountId, role });
  }

  t.after(async () => {
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    if (profileIds.length > 0) {
      await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, profileIds));
    }
  });

  await t.test('no association row -> the posts.account_id profile, with the four fields', async () => {
    const own = await makeProfile('CURATOR_GUIDE');
    const post = await makePost(own.id);
    const result = await resolveDecidingAccount(post.id, own.id);
    assert.deepStrictEqual(result, {
      id: own.id,
      accountType: 'CURATOR_GUIDE',
      accountTypeStatus: 'CONFIRMED',
      defaultLocation: own.defaultLocation,
    });
  });

  await t.test('a PUBLISHER row for another account -> that account decides', async () => {
    const scraper = await makeProfile('CURATOR_GUIDE');
    const publisher = await makeProfile('ORGANIZER_VENUE_EVENT');
    const post = await makePost(scraper.id);
    await associate(post.id, publisher.id, 'PUBLISHER');
    const result = await resolveDecidingAccount(post.id, scraper.id);
    assert.strictEqual(result?.id, publisher.id);
    assert.strictEqual(result?.accountType, 'ORGANIZER_VENUE_EVENT');
  });

  await t.test('a PUBLISHER row for the same account -> that account', async () => {
    const own = await makeProfile('ORGANIZER_VENUE_EVENT');
    const post = await makePost(own.id);
    await associate(post.id, own.id, 'PUBLISHER');
    assert.strictEqual((await resolveDecidingAccount(post.id, own.id))?.id, own.id);
  });

  await t.test('only PUBLISHER_UNKNOWN -> falls back', async () => {
    const own = await makeProfile('CURATOR_GUIDE');
    const unknown = await makeProfile('ORGANIZER_VENUE_EVENT');
    const post = await makePost(own.id);
    await associate(post.id, unknown.id, 'PUBLISHER_UNKNOWN');
    assert.strictEqual((await resolveDecidingAccount(post.id, own.id))?.id, own.id);
  });

  await t.test('only COAUTHOR -> falls back', async () => {
    const own = await makeProfile('CURATOR_GUIDE');
    const coauthor = await makeProfile('ORGANIZER_VENUE_EVENT');
    const post = await makePost(own.id);
    await associate(post.id, coauthor.id, 'COAUTHOR');
    assert.strictEqual((await resolveDecidingAccount(post.id, own.id))?.id, own.id);
  });

  await t.test('two SCRAPING_SOURCE rows -> falls back', async () => {
    const own = await makeProfile('CURATOR_GUIDE');
    const s1 = await makeProfile('ORGANIZER_VENUE_EVENT');
    const s2 = await makeProfile('ORGANIZER_VENUE_EVENT');
    const post = await makePost(own.id);
    await associate(post.id, s1.id, 'SCRAPING_SOURCE');
    await associate(post.id, s2.id, 'SCRAPING_SOURCE');
    assert.strictEqual((await resolveDecidingAccount(post.id, own.id))?.id, own.id);
  });

  await t.test('a thrown publisher query -> logs once and falls back to the posts.account_id profile', async () => {
    const own = await makeProfile('PERSONAL');
    const post = await makePost(own.id);
    const failing = {
      select: () => {
        throw new Error('boom');
      },
    } as unknown as DbExecutor;
    // The first select (publisher) throws; the fallback read goes to the real database.
    let calls = 0;
    const executor = {
      select: (...args: unknown[]) => {
        calls += 1;
        return calls === 1 ? failing.select() : (db.select as (...a: unknown[]) => unknown)(...args);
      },
    } as unknown as DbExecutor;
    const errorSpy = mock.method(console, 'error', () => {});
    try {
      const result = await resolveDecidingAccount(post.id, own.id, executor);
      assert.strictEqual(result?.id, own.id);
      assert.strictEqual(errorSpy.mock.callCount(), 1);
    } finally {
      errorSpy.mock.restore();
    }
  });

  await t.test('both queries throwing -> null, never throws', async () => {
    const executor = {
      select: () => {
        throw new Error('down');
      },
    } as unknown as DbExecutor;
    const errorSpy = mock.method(console, 'error', () => {});
    try {
      assert.strictEqual(await resolveDecidingAccount('00000000-0000-0000-0000-000000000000', 'x', executor), null);
    } finally {
      errorSpy.mock.restore();
    }
  });

  await t.test('an unknown posts.account_id -> null', async () => {
    assert.strictEqual(
      await resolveDecidingAccount('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000001'),
      null
    );
  });
});
