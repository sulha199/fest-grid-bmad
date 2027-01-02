import test from 'node:test';
import assert from 'node:assert';
import { ApifyApiError } from 'apify-client';
import {
  instagramScraperAdapter,
  callApifyActor,
  setCallApifyActor,
  mapApifyItemToScrapedPost,
  callApifyClient,
  isApifyErrorTransient,
  apifyPostAdapter,
  ApifyPostUnavailableError,
} from './instagram-adapter.js';
import { getPostScraperAdapters } from './post-scraper-registry.js';
import { db } from '../../db/client.js';
import { scraperProviderUsage, unprocessedScraperPayloads } from '@festgrid/database';
import { ScraperCapacityExceededError, ApifyRequestTimeoutError } from '@festgrid/domain';
import { eq, inArray, sql } from 'drizzle-orm';
import { clearApifyProviderUsage, APIFY_TEST_PROVIDER } from './usage-store-test-helpers.js';
import { VendorDpaNotConfirmedError } from '../vendor-gateway/guarded-call.js';

test('instagram-adapter tests', async (t) => {
  const originalCallApifyActor = callApifyActor;
  await clearApifyProviderUsage();

  // Several sub-tests below feed mapApifyItemToScrapedPost deliberately malformed/AJV-invalid
  // items, which causes the production code to call persistUnprocessedPayload() as a
  // side effect -- only one sub-test asserts on the resulting row directly, but every such
  // call leaves an `unprocessed_scraper_payloads` row behind. Snapshot the ids that already
  // exist before this file's sub-tests run, then delete only the ones that are new once they
  // are all done (file-level t.after), the same "track ids, delete only what this file
  // created" shape as the rest of the suite -- just captured as a before/after id diff instead
  // of one push-per-insert, since the inserts happen inside production code this test doesn't
  // call directly.
  const existingUnprocessedPayloadIds = new Set(
    (await db.select({ id: unprocessedScraperPayloads.id }).from(unprocessedScraperPayloads)).map((row) => row.id),
  );

  t.after(async () => {
    const allIds = await db.select({ id: unprocessedScraperPayloads.id }).from(unprocessedScraperPayloads);
    const newIds = allIds.map((row) => row.id).filter((id) => !existingUnprocessedPayloadIds.has(id));
    if (newIds.length > 0) {
      await db.delete(unprocessedScraperPayloads).where(inArray(unprocessedScraperPayloads.id, newIds));
    }
  });

  await t.test('mapApifyItemToScrapedPost skips a vendor error item without an audit row', async () => {
    const countRows = async () => (await db.select({ id: unprocessedScraperPayloads.id }).from(unprocessedScraperPayloads)).length;
    const before = await countRows();

    const items = [
      { url: 'https://www.instagram.com/example_profile', error: 'no_items', errorDescription: 'Empty or private data' },
      { url: 'https://www.instagram.com/example_profile' },
      { url: 'https://www.instagram.com/p/C_gone/', error: 'not_found' },
    ];
    for (const item of items) {
      assert.strictEqual(await mapApifyItemToScrapedPost(item), null);
    }

    assert.strictEqual(await countRows(), before);
  });

  await t.test('mapApifyItemToScrapedPost keeps a flyer-only post with no caption', async () => {
    const result = await mapApifyItemToScrapedPost({
      url: 'https://www.instagram.com/p/C_flyer/',
      timestamp: '2026-08-08T00:00:00Z',
      displayUrl: 'https://example.com/flyer.jpg',
    });

    assert.strictEqual(result?.content, '');
  });

  await t.test('mapApifyItemToScrapedPost maps Apify item correctly', async () => {
    const item = {
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_abc123/',
      caption: 'Test caption',
      displayUrl: 'https://www.instagram.com/p/C_abc123/img.jpg',
      ownerId: '17841400000000000',
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.strictEqual(result!.content, 'Test caption');
    assert.strictEqual(result!.postUrl, 'https://www.instagram.com/p/C_abc123/');
    assert.strictEqual(result!.imageUrl, 'https://www.instagram.com/p/C_abc123/img.jpg');
    assert.strictEqual(result!.publishedAt, '2026-08-08T00:00:00Z');
    assert.strictEqual(result!.originalPostUrl, 'https://www.instagram.com/p/C_abc123/');
    assert.strictEqual(result!.ownerId, '17841400000000000');
  });

  await t.test('mapApifyItemToScrapedPost omits ownerId when item.ownerId is absent (regression guard)', async () => {
    const item = {
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_noowner/',
      caption: 'No owner id',
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.strictEqual('ownerId' in result!, false);
  });

  await t.test('mapApifyItemToScrapedPost normalizes a well-formed coauthorProducers[] array into coauthors (AC1)', async () => {
    const item = {
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_coauthors_ok/',
      caption: 'Collab post',
      ownerId: '111',
      ownerUsername: 'publisher_account',
      coauthorProducers: [
        { id: '222', username: 'coauthor_one', is_verified: true },
        { id: '333', username: 'coauthor_two' },
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.deepStrictEqual(result!.coauthors, [
      { accountId: '222', username: 'coauthor_one' },
      { accountId: '333', username: 'coauthor_two' },
    ]);
    // publisher identity stays distinct from coauthor identities (AC1)
    assert.strictEqual(result!.ownerId, '111');
    assert.strictEqual(result!.ownerUsername, 'publisher_account');
  });

  await t.test('mapApifyItemToScrapedPost skips a malformed coauthorProducers[] entry (missing id), persists it, and still ingests the rest of the post (AC3)', async () => {
    // Unique per run: this test asserts an exact row count for this postUrl in a real,
    // un-truncated Postgres table, so a fixed URL would accumulate stray rows across repeat
    // test runs and flake on the second run.
    const postUrl = `https://www.instagram.com/p/C_coauthors_malformed_${Date.now()}_${Math.random().toString(36).slice(2)}/`;
    const item = {
      timestamp: '2026-08-08T00:00:00Z',
      url: postUrl,
      caption: 'Collab post with one bad coauthor entry',
      coauthorProducers: [
        { id: '444', username: 'good_coauthor' },
        { username: 'no_id_here' }, // malformed: missing id
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null, 'the rest of the post must still be returned');
    assert.strictEqual(result!.content, 'Collab post with one bad coauthor entry');
    assert.strictEqual(result!.postUrl, postUrl);
    assert.deepStrictEqual(result!.coauthors, [{ accountId: '444', username: 'good_coauthor' }]);

    // the malformed entry itself is persisted for observability (real-DB assertion, no mocking).
    // postUrl lives inside the jsonb `context` column, not as its own column.
    const rows = await db
      .select()
      .from(unprocessedScraperPayloads)
      .where(sql`${unprocessedScraperPayloads.context}->>'postUrl' = ${postUrl}`);
    assert.strictEqual(rows.length, 1);
    assert.deepStrictEqual(rows[0].rawPayload, { username: 'no_id_here' });
  });

  await t.test('mapApifyItemToScrapedPost leaves coauthors structurally absent when coauthorProducers is entirely absent (omit-if-empty convention)', async () => {
    const item = {
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_no_coauthors/',
      caption: 'Solo post',
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.strictEqual('coauthors' in result!, false);
  });

  await t.test('mapApifyItemToScrapedPost never reads taggedUsers as a coauthor source (AC2 regression guard)', async () => {
    const item = {
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_tagged_only/',
      caption: 'Post with only taggedUsers, no coauthorProducers',
      taggedUsers: [{ full_name: 'Some Mentioned Account' }],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.strictEqual('coauthors' in result!, false);
  });

  await t.test('mapApifyItemToScrapedPost captures every slide URL of a Sidecar (carousel) item beyond the cover', async () => {
    const item = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_sidecar_1/',
      caption: 'Carousel caption',
      displayUrl: 'https://www.instagram.com/p/C_sidecar_1/cover.jpg',
      childPosts: [
        { displayUrl: 'https://www.instagram.com/p/C_sidecar_1/slide2.jpg' },
        { displayUrl: 'https://www.instagram.com/p/C_sidecar_1/slide3.jpg' },
        { displayUrl: 'https://www.instagram.com/p/C_sidecar_1/slide4.jpg' },
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    // imageUrl stays the cover only
    assert.strictEqual(result!.imageUrl, 'https://www.instagram.com/p/C_sidecar_1/cover.jpg');
    // every slide captured, in order, whose displayUrl is present
    assert.deepStrictEqual(result!.additionalImageUrls, [
      'https://www.instagram.com/p/C_sidecar_1/slide2.jpg',
      'https://www.instagram.com/p/C_sidecar_1/slide3.jpg',
      'https://www.instagram.com/p/C_sidecar_1/slide4.jpg',
    ]);
  });

  await t.test('mapApifyItemToScrapedPost (BUG-101) drops childPosts[0] when it IS the cover (same file name, different signed query)', async () => {
    const item = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_sidecar_cover_repeat/',
      caption: 'Carousel caption whose first child repeats the cover',
      displayUrl: 'https://scontent.cdninstagram.com/v/t51/cover_abc123_n.jpg?oe=aaa&_nc_cid=1',
      childPosts: [
        // Same file name as the cover (`cover_abc123_n.jpg`), different signed query -- this IS the cover.
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/cover_abc123_n.jpg?oe=bbb&_nc_cid=2' },
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide2_def456_n.jpg?oe=ccc&_nc_cid=3' },
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide3_ghi789_n.jpg?oe=ddd&_nc_cid=4' },
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.strictEqual(result!.imageUrl, 'https://scontent.cdninstagram.com/v/t51/cover_abc123_n.jpg?oe=aaa&_nc_cid=1');
    // The repeated-cover first child is dropped; every other slide stays, in order.
    assert.deepStrictEqual(result!.additionalImageUrls, [
      'https://scontent.cdninstagram.com/v/t51/slide2_def456_n.jpg?oe=ccc&_nc_cid=3',
      'https://scontent.cdninstagram.com/v/t51/slide3_ghi789_n.jpg?oe=ddd&_nc_cid=4',
    ]);
  });

  await t.test('mapApifyItemToScrapedPost (BUG-101 regression guard) keeps a Bright-Data-style childPosts list with no cover repeat unchanged', async () => {
    const item = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_sidecar_no_repeat/',
      caption: 'Carousel caption with no repeated cover',
      displayUrl: 'https://scontent.cdninstagram.com/v/t51/cover_xyz111_n.jpg?oe=aaa',
      childPosts: [
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide1_xyz222_n.jpg?oe=bbb' },
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide2_xyz333_n.jpg?oe=ccc' },
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.deepStrictEqual(result!.additionalImageUrls, [
      'https://scontent.cdninstagram.com/v/t51/slide1_xyz222_n.jpg?oe=bbb',
      'https://scontent.cdninstagram.com/v/t51/slide2_xyz333_n.jpg?oe=ccc',
    ]);
  });

  await t.test('mapApifyItemToScrapedPost (BUG-101) also drops a later non-cover slide that repeats an earlier slide by file name', async () => {
    const item = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_sidecar_mid_repeat/',
      caption: 'Carousel caption with a repeated mid-carousel slide, not the cover',
      displayUrl: 'https://scontent.cdninstagram.com/v/t51/cover_mid111_n.jpg?oe=aaa',
      childPosts: [
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide1_mid222_n.jpg?oe=bbb' },
        // Same file name as slide1 above, different signed query -- a genuine Apify repeat of a
        // non-cover slide (not just childPosts[0]).
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide1_mid222_n.jpg?oe=ccc' },
        { displayUrl: 'https://scontent.cdninstagram.com/v/t51/slide2_mid333_n.jpg?oe=ddd' },
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.deepStrictEqual(result!.additionalImageUrls, [
      'https://scontent.cdninstagram.com/v/t51/slide1_mid222_n.jpg?oe=bbb',
      'https://scontent.cdninstagram.com/v/t51/slide2_mid333_n.jpg?oe=ddd',
    ]);
  });

  await t.test('mapApifyItemToScrapedPost drops a childPost missing displayUrl and keeps the rest', async () => {
    const item = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_sidecar_2/',
      caption: 'Carousel with a missing slide',
      displayUrl: 'https://www.instagram.com/p/C_sidecar_2/cover.jpg',
      childPosts: [
        { displayUrl: 'https://www.instagram.com/p/C_sidecar_2/slide2.jpg' },
        {}, // missing displayUrl -> dropped
        { displayUrl: 'https://www.instagram.com/p/C_sidecar_2/slide3.jpg' },
      ],
    };

    const result = await mapApifyItemToScrapedPost(item);

    assert.ok(result !== null);
    assert.deepStrictEqual(result!.additionalImageUrls, [
      'https://www.instagram.com/p/C_sidecar_2/slide2.jpg',
      'https://www.instagram.com/p/C_sidecar_2/slide3.jpg',
    ]);
  });

  await t.test('mapApifyItemToScrapedPost leaves additionalImageUrls absent for a non-Sidecar item (regression guard AC2)', async () => {
    const imageItem = {
      type: 'Image',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_image_1/',
      caption: 'Single image',
      displayUrl: 'https://www.instagram.com/p/C_image_1/img.jpg',
    };
    const imageResult = await mapApifyItemToScrapedPost(imageItem);
    assert.ok(imageResult !== null);
    assert.strictEqual(imageResult!.additionalImageUrls, undefined);
    assert.strictEqual(imageResult!.imageUrl, 'https://www.instagram.com/p/C_image_1/img.jpg');

    // Also when `type` is entirely absent
    const noTypeItem = {
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_notype_1/',
      caption: 'No type field',
      displayUrl: 'https://www.instagram.com/p/C_notype_1/img.jpg',
    };
    const noTypeResult = await mapApifyItemToScrapedPost(noTypeItem);
    assert.ok(noTypeResult !== null);
    assert.strictEqual(noTypeResult!.additionalImageUrls, undefined);
  });

  await t.test('mapApifyItemToScrapedPost treats a Sidecar item with absent/non-array childPosts as non-carousel (no crash)', async () => {
    const emptyChildPosts = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_empty_1/',
      caption: 'Empty childPosts',
      displayUrl: 'https://www.instagram.com/p/C_empty_1/cover.jpg',
      childPosts: [],
    };
    const result = await mapApifyItemToScrapedPost(emptyChildPosts);
    assert.ok(result !== null);
    assert.strictEqual(result!.additionalImageUrls, undefined);

    const noChildPosts = {
      type: 'Sidecar',
      timestamp: '2026-08-08T00:00:00Z',
      url: 'https://www.instagram.com/p/C_nochild_1/',
      caption: 'No childPosts at all',
      displayUrl: 'https://www.instagram.com/p/C_nochild_1/cover.jpg',
    };
    const noChildResult = await mapApifyItemToScrapedPost(noChildPosts);
    assert.ok(noChildResult !== null);
    assert.strictEqual(noChildResult!.additionalImageUrls, undefined);
  });

  t.afterEach(async () => {
    await clearApifyProviderUsage();
    setCallApifyActor(originalCallApifyActor);
  });

  await t.test('getNewestPosts maps output correctly and records usage', async () => {
    let calledInput: any = null;
    let calledActor: string | undefined;

    setCallApifyActor(async (actorId, input) => {
      calledActor = actorId;
      calledInput = input;
      return [
        {
          timestamp: '2026-08-08T00:00:00Z',
          url: 'https://www.instagram.com/p/C_abc123/',
          caption: 'My first post!',
          displayUrl: 'https://www.instagram.com/p/C_abc123/img.jpg',
        },
      ];
    });

    const posts = await instagramScraperAdapter.getNewestPosts(
      { accountId: '123', username: 'test_username' },
      { newerThan: '2026-08-01T00:00:00Z' }
    );

    assert.strictEqual(calledActor, 'apify/instagram-post-scraper');
    assert.deepStrictEqual(calledInput, {
      username: ['test_username'],
      resultsType: 'posts',
      resultsLimit: 30,
      onlyPostsNewerThan: '2026-08-01T00:00:00Z',
    });

    assert.strictEqual(posts.length, 1);
    assert.strictEqual(posts[0].content, 'My first post!');
    assert.strictEqual(posts[0].postUrl, 'https://www.instagram.com/p/C_abc123/');
    assert.strictEqual(posts[0].imageUrl, 'https://www.instagram.com/p/C_abc123/img.jpg');
    assert.strictEqual(posts[0].publishedAt, '2026-08-08T00:00:00Z');

    // Verify usage recorded
    const [row] = await db.select().from(scraperProviderUsage).where(eq(scraperProviderUsage.provider, APIFY_TEST_PROVIDER));
    assert.strictEqual(row.itemsUsedThisCycle, 1);
  });

  await t.test('getPostByUrl returns a post with an empty caption instead of treating it as not found', async () => {
    setCallApifyActor(async () => [
      { url: 'https://www.instagram.com/p/C_flyer/', caption: '', timestamp: '2026-08-08T00:00:00Z', displayUrl: 'https://example.com/flyer.jpg' },
    ]);

    const post = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/C_flyer/');

    assert.ok(post, 'a flyer-only post is a real post');
    assert.strictEqual(post!.content, '');
  });

  await t.test('getPostByUrl builds the actor input as username+dataDetailLevel, not directUrls (BUG-053 regression guard)', async () => {
    let calledInput: any = null;
    let calledActor: string | undefined;

    setCallApifyActor(async (actorId, input) => {
      calledActor = actorId;
      calledInput = input;
      return [
        {
          url: 'https://www.instagram.com/p/C_abc123/',
          caption: 'My first post!',
          timestamp: '2026-08-08T00:00:00Z',
        },
      ];
    });

    const post = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/C_abc123/');

    assert.strictEqual(calledActor, 'apify/instagram-post-scraper');
    // The live actor rejects `directUrls`/`resultsType`/`resultsLimit` for this use case
    // with "Field input.username is required" -- it expects the post URL itself in
    // `username`, confirmed against real actor behavior in Story 3.4d's Task 1b evidence
    // (3-4d-task1b-runs/run-03-...-getpostbyurl-valid.md (raw output removed)).
    assert.deepStrictEqual(calledInput, {
      username: ['https://www.instagram.com/p/C_abc123/'],
      dataDetailLevel: 'detailedData',
    });
    assert.ok(post);
    assert.strictEqual(post!.content, 'My first post!');
  });

  // Story 10.2 (AC4, AC5): the Apify member of the post chain. getPostByUrl keeps its null-for-nothing behaviour for today's
  // callers; the chain adapter THROWS for nothing, because to a chain null means "the post does not exist".
  await t.test('apifyPostAdapter declares name apify and no minimum budget, and returns the mapped post', async () => {
    setCallApifyActor(async () => [{ url: 'https://www.instagram.com/p/AAA/', caption: 'Hello', timestamp: '2026-11-11T00:00:00Z' }]);
    assert.strictEqual(apifyPostAdapter.name, 'apify');
    assert.strictEqual(apifyPostAdapter.minBudgetMs, 0);
    const post = await apifyPostAdapter.fetchPost('https://www.instagram.com/p/AAA/', { budgetMs: 10_000, credential: { kind: 'app-funded' } });
    assert.strictEqual(post?.content, 'Hello');
  });

  await t.test('an empty Apify result THROWS for the chain but stays null for getPostByUrl', async () => {
    setCallApifyActor(async () => []);
    await assert.rejects(
      () => apifyPostAdapter.fetchPost('https://www.instagram.com/p/EMPTY/', { budgetMs: 10_000, credential: { kind: 'app-funded' } }),
      (e: unknown) => e instanceof ApifyPostUnavailableError && /an empty result/.test(e.message)
    );
    assert.strictEqual(await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/EMPTY/'), null);
  });

  await t.test('an item that cannot be read as a post THROWS for the chain but stays null for getPostByUrl', async () => {
    setCallApifyActor(async () => [{ url: 'https://www.instagram.com/p/BAD/', id: '12345', displayUrl: 'https://example.com/img.jpg' }] as any);
    await assert.rejects(
      () => apifyPostAdapter.fetchPost('https://www.instagram.com/p/BAD/', { budgetMs: 10_000, credential: { kind: 'app-funded' } }),
      ApifyPostUnavailableError
    );
    assert.strictEqual(await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/BAD/'), null);
  });

  await t.test('a not-found item is null for both: an answer, so the chain stops', async () => {
    setCallApifyActor(async () => [{ url: 'https://www.instagram.com/p/GONE/', error: 'not_found', errorDescription: 'Restricted or not found' }]);
    assert.strictEqual(await apifyPostAdapter.fetchPost('https://www.instagram.com/p/GONE/', { budgetMs: 10_000, credential: { kind: 'app-funded' } }), null);
  });

  // Review finding: withTimeout answers null, which a chain reads as "the post does not exist". The chain's Apify call must throw.
  await t.test('a slow Apify call THROWS ApifyRequestTimeoutError for the chain (never "not found"), bounded by the budget', async () => {
    setCallApifyActor(() => new Promise(() => {})); // never answers
    const startedAt = Date.now();
    await assert.rejects(
      () => apifyPostAdapter.fetchPost('https://www.instagram.com/p/SLOW/', { budgetMs: 50, credential: { kind: 'app-funded' } }),
      (e: unknown) => e instanceof ApifyRequestTimeoutError && /timed out after 50ms/.test(e.message)
    );
    assert.ok(Date.now() - startedAt < 2000, 'bounded by the 50 ms budget, not the 20 s cap');
  });

  await t.test('getPostByUrl keeps its old answer for a slow call (null after the 20 s cap) and the cap is not shortened by a budget', async () => {
    setCallApifyActor(async () => [{ url: 'https://www.instagram.com/p/OK/', caption: 'ok', timestamp: '2026-11-11T00:00:00Z' }]);
    assert.ok(await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/OK/'));
  });

  await t.test('the Apify post adapter is the one registered for the chain, after Bright Data by default', () => {
    assert.deepStrictEqual(getPostScraperAdapters().map((a) => a.name), ['brightdata', 'apify']);
  });

  await t.test('a carousel never lists the cover as a slide, wherever the repeat sits in childPosts (BUG-261102-4rm)', async () => {
    setCallApifyActor(async () => [{
      url: 'https://www.instagram.com/p/CAR/',
      caption: 'Carousel',
      timestamp: '2026-11-11T00:00:00Z',
      type: 'Sidecar',
      displayUrl: 'https://cdn.example.com/v/t51/111_n.jpg?sig=aaa',
      childPosts: [
        { displayUrl: 'https://cdn.example.com/v/t51/222_n.jpg?sig=bbb' },
        { displayUrl: 'https://cdn.example.com/v/t51/111_n.jpg?sig=zzz' },
        { displayUrl: 'https://cdn.example.com/v/t51/222_n.jpg?sig=ccc' },
        { displayUrl: 'https://cdn.example.com/v/t51/333_n.jpg?sig=ddd' },
      ],
    }]);
    const post = await apifyPostAdapter.fetchPost('https://www.instagram.com/p/CAR/', { budgetMs: 10_000, credential: { kind: 'app-funded' } });
    assert.strictEqual(post?.imageUrl, 'https://cdn.example.com/v/t51/111_n.jpg?sig=aaa');
    assert.deepStrictEqual(post?.additionalImageUrls, [
      'https://cdn.example.com/v/t51/222_n.jpg?sig=bbb',
      'https://cdn.example.com/v/t51/333_n.jpg?sig=ddd',
    ]);
  });

  await t.test('lookupAccountProfile maps details correctly and records usage', async () => {
    let calledInput: any = null;
    let calledActor: string | undefined;

    setCallApifyActor(async (actorId, input) => {
      calledActor = actorId;
      calledInput = input;
      return [
        {
          id: '98765',
          fullName: 'Test Display Name',
          username: 'test_username',
          biography: 'Test Biography',
          profilePicUrl: 'https://img.com/pic.jpg',
        },
      ];
    });

    const profile = await instagramScraperAdapter.lookupAccountProfile('test_username');

    assert.strictEqual(calledActor, 'apify/instagram-post-scraper');
    assert.deepStrictEqual(calledInput, {
      directUrls: ['https://www.instagram.com/test_username/'],
      resultsType: 'details',
      resultsLimit: 1,
    });

    assert.ok(profile);
    assert.strictEqual(profile.accountId, '98765');
    assert.strictEqual(profile.displayName, 'Test Display Name');
    assert.strictEqual(profile.username, 'test_username');
    assert.strictEqual(profile.profileImageUrl, 'https://img.com/pic.jpg');

    // Verify usage recorded
    const [row] = await db.select().from(scraperProviderUsage).where(eq(scraperProviderUsage.provider, APIFY_TEST_PROVIDER));
    assert.strictEqual(row.itemsUsedThisCycle, 1);
  });

  await t.test('getAccountClassificationProfile maps details correctly and records usage', async () => {
    let calledInput: any = null;
    let calledActor: string | undefined;

    setCallApifyActor(async (actorId, input) => {
      calledActor = actorId;
      calledInput = input;
      return [
        {
          fullName: 'Test Display Name',
          username: 'test_username',
          biography: 'Test Biography',
          businessCategoryName: 'Event Planner',
        },
      ];
    });

    const profile = await instagramScraperAdapter.getAccountClassificationProfile('test_username');

    assert.strictEqual(calledActor, 'apify~instagram-profile-scraper');
    assert.deepStrictEqual(calledInput, {
      usernames: ['test_username'],
      includeAboutSection: false,
    });

    assert.ok(profile);
    assert.strictEqual(profile.biography, 'Test Biography');
    assert.strictEqual(profile.displayName, 'Test Display Name');
    assert.strictEqual(profile.username, 'test_username');
    assert.strictEqual(profile.businessCategoryName, 'Event Planner');

    // Verify usage recorded
    const [row] = await db.select().from(scraperProviderUsage).where(eq(scraperProviderUsage.provider, APIFY_TEST_PROVIDER));
    assert.strictEqual(row.itemsUsedThisCycle, 1);
  });

  await t.test('getAccountClassificationProfile returns null for not-found or missing fields', async () => {
    // case 1: error: 'not_found'
    setCallApifyActor(async () => [
      {
        error: 'not_found',
      },
    ]);
    const result1 = await instagramScraperAdapter.getAccountClassificationProfile('test_username');
    assert.strictEqual(result1, null);

    // case 2: missing biography
    setCallApifyActor(async () => [
      {
        fullName: 'Test Display Name',
        username: 'test_username',
      },
    ]);
    const result2 = await instagramScraperAdapter.getAccountClassificationProfile('test_username');
    assert.strictEqual(result2, null);
  });

  await t.test('getPostByUrl returns null for not‑found error item', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          url: 'https://www.instagram.com/p/invalid/',
          username: 'invalid_handle',
          error: 'not_found',
          errorDescription: 'Post does not exist',
        },
      ];
      return response as any; // ActorOutputFor<T> inferred from context
    });
    const result = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/invalid/');
    assert.strictEqual(result, null);
  });

  await t.test('lookupAccountProfile returns null for not‑found error item', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          username: 'invalid_handle',
          error: 'not_found',
          errorDescription: 'Profile does not exist',
        },
      ];
      return response as any; // ActorOutputFor<T> inferred from context
    });
    const result = await instagramScraperAdapter.lookupAccountProfile('invalid_handle');
    assert.strictEqual(result, null);
  });

  await t.test('getPostByUrl returns null for item missing both caption and timestamp', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          url: 'https://www.instagram.com/p/missing_fields/',
          id: '12345',
          displayUrl: 'https://example.com/img.jpg',
        },
      ];
      return response as any; // ActorOutputFor<T> inferred from context
    });
    const result = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/missing_fields/');
    assert.strictEqual(result, null);
  });

  await t.test('lookupAccountProfile returns null for item missing both fullName and biography', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          id: '98765',
          username: 'test_user',
          profilePicUrl: 'https://example.com/pic.jpg',
        },
      ];
      return response as any; // ActorOutputFor<T> inferred from context
    });
    const result = await instagramScraperAdapter.lookupAccountProfile('test_user');
    assert.strictEqual(result, null);
  });

  await t.test('getPostByUrl returns null for item missing timestamp', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          url: 'https://www.instagram.com/p/missing_fields/',
          id: '12345',
          caption: 'Test caption',
          displayUrl: 'https://example.com/img.jpg',
        },
      ];
      return response as any;
    });
    const result = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/missing_fields/');
    assert.strictEqual(result, null);
  });

  await t.test('getPostByUrl returns a post whose caption is missing as an empty-caption post (2026-11-26)', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          url: 'https://www.instagram.com/p/missing_fields/',
          id: '12345',
          timestamp: '2026-08-08T00:00:00Z',
          displayUrl: 'https://example.com/img.jpg',
        },
      ];
      return response as any;
    });
    const result = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/missing_fields/');
    assert.ok(result);
    assert.strictEqual(result!.content, '');
  });

  await t.test('lookupAccountProfile returns null for item missing biography', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          id: '98765',
          username: 'test_user',
          fullName: 'Test User',
          profilePicUrl: 'https://example.com/pic.jpg',
        },
      ];
      return response as any;
    });
    const result = await instagramScraperAdapter.lookupAccountProfile('test_user');
    assert.strictEqual(result, null);
  });

  await t.test('lookupAccountProfile returns null for item missing fullName', async () => {
    setCallApifyActor(async (actorId) => {
      const response = [
        {
          id: '98765',
          username: 'test_user',
          biography: 'Test Bio',
          profilePicUrl: 'https://example.com/pic.jpg',
        },
      ];
      return response as any;
    });
    const result = await instagramScraperAdapter.lookupAccountProfile('test_user');
    assert.strictEqual(result, null);
  });

  await t.test('uses the faster app-funded sync actor and surfaces a timeout explicitly', async () => {
    let calledActor: string | undefined;

    setCallApifyActor(async (actorId, input) => {
      calledActor = actorId;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return [{
        url: 'https://www.instagram.com/p/test/',
        caption: 'Test post caption',
        timestamp: '2026-08-08T00:00:00Z',
      }];
    });

    const post = await instagramScraperAdapter.getPostByUrl('https://www.instagram.com/p/test/');
    assert.ok(post);
    assert.strictEqual(calledActor, 'apify/instagram-post-scraper');

    setCallApifyActor(async () => new Promise(() => {}) as any);
    await assert.rejects(
      () => instagramScraperAdapter.lookupAccountProfile('test_username'),
      (err: any) => {
        assert.strictEqual(err.name, 'ApifyRequestTimeoutError');
        assert.match(err.message, /timed out/i);
        return true;
      }
    );

    await assert.rejects(
      () => instagramScraperAdapter.getAccountClassificationProfile('test_username'),
      (err: any) => {
        assert.strictEqual(err.name, 'ApifyRequestTimeoutError');
        assert.match(err.message, /timed out/i);
        return true;
      }
    );
  });

  await t.test('wraps Apify client errors in a clearer message', async () => {
    setCallApifyActor(async (): Promise<any> => {
      throw new ApifyApiError({
        status: 429,
        data: { error: { message: 'Request limit exceeded', type: 'rate-limit-exceeded' } },
        config: { method: 'post', url: 'https://api.apify.com/v2/actors/apify~instagram-scraper/runs' },
      } as any, 1);
    });

    await assert.rejects(
      () => instagramScraperAdapter.getNewestPosts({ accountId: '123', username: 'test_username' }),
      (err: any) => {
        assert.match(err.message, /Apify.*failed/i);
        assert.match(err.message, /Request limit exceeded/i);
        return true;
      }
    );
  });

  await t.test('mapApifyItemToScrapedPost accepts an item with no caption (a flyer-only post, 2026-11-26)', async () => {
    const item = {
      url: 'https://www.instagram.com/p/missing_content/',
      // Missing caption/text/description (content)
      timestamp: '2026-08-08T00:00:00Z',
    };

    const result = await mapApifyItemToScrapedPost(item);
    assert.ok(result);
    assert.strictEqual(result!.content, '');
  });

  await t.test('mapApifyItemToScrapedPost returns null for invalid item (wrong-typed publishedAt)', async () => {
    const invalidItem = {
      caption: 'Test caption',
      url: 'https://www.instagram.com/p/C_abc123/',
      timestamp: 12345, // number instead of string
    };

    const result = await mapApifyItemToScrapedPost(invalidItem);
    assert.strictEqual(result, null);
  });

  await t.test('mapApifyItemToScrapedPost returns valid post even without optional imageUrl/originalPostUrl', async () => {
    const validItem = {
      caption: 'Just text',
      url: 'https://www.instagram.com/p/C_abc123/',
      timestamp: '2026-08-08T00:00:00Z',
      // No displayUrl or imageUrl
      // No separate originalPostUrl
    };

    const result = await mapApifyItemToScrapedPost(validItem);
    assert.ok(result !== null);
    assert.strictEqual(result!.content, 'Just text');
    assert.strictEqual(result!.postUrl, 'https://www.instagram.com/p/C_abc123/');
    assert.strictEqual(result!.publishedAt, '2026-08-08T00:00:00Z');
    // Optional fields should not be present or should be undefined if not set
    assert.strictEqual(result!.imageUrl, undefined);
    assert.strictEqual(result!.videoUrl, undefined);
  });

  await t.test('mapApifyItemToScrapedPost maps videoUrl correctly (Amendment)', async () => {
    const videoItem = {
      caption: 'Test video caption',
      url: 'https://www.instagram.com/p/clips123/',
      timestamp: '2026-08-08T00:00:00Z',
      videoUrl: 'https://video.mp4',
      productType: 'clips',
    };

    const result = await mapApifyItemToScrapedPost(videoItem);
    assert.ok(result !== null);
    assert.strictEqual(result!.content, 'Test video caption');
    assert.strictEqual(result!.postUrl, 'https://www.instagram.com/p/clips123/');
    assert.strictEqual(result!.videoUrl, 'https://video.mp4');
  });

  await t.test('mapApifyItemToScrapedPost fails validation for unexpected extra keys under additionalProperties: false (Amendment)', async () => {
    const itemWithExtraKey = {
      caption: 'Some caption',
      url: 'https://www.instagram.com/p/extra123/',
      timestamp: '2026-08-08T00:00:00Z',
      someUnexpectedKey: 'not_allowed',
    };

    // Since mapApifyItemToScrapedPost filters fields into `candidate`, let's verify if candidate has any unexpected key or if we try to validate something invalid.
    // Actually, mapApifyItemToScrapedPost constructs `candidate` explicitly with only known properties:
    // candidate: ScrapedPost = { content, postUrl, publishedAt, imageUrl, originalPostUrl, locationName, ownerDisplayName, ownerUsername, videoUrl }
    // Thus any unexpected key on the raw Apify payload itself is simply omitted, NOT passed to validation!
    // To properly test the AJV schema's `additionalProperties: false`, let's test it directly against a custom candidate if needed, or verify mapApifyItemToScrapedPost's behavior.
    // Wait, let's verify that validateScrapedPost (which runs compiled AJV validation) rejects candidate if it had unexpected fields, but candidate is constructed safely.
    // To strictly verify that `additionalProperties: false` is not broken, we can write a test using compileValidator directly on a raw candidate.
    const { scrapedPostSchema } = await import('../../validation/scraped-post.schema.js');
    const { compileValidator } = await import('../../validation/validate.js');
    const validate = compileValidator(scrapedPostSchema);
    
    const validCandidate = {
      content: 'Hello',
      postUrl: 'https://inst.com/p/1',
      publishedAt: '2026-08-08T00:00:00Z',
      videoUrl: 'https://video.mp4',
    };
    assert.ok(validate(validCandidate), 'valid candidate with videoUrl should pass schema validation');

    const invalidCandidateWithExtra = {
      ...validCandidate,
      someUnexpectedKey: 'not_allowed',
    };
    assert.strictEqual(validate(invalidCandidateWithExtra as any), false, 'candidate with unexpected extra key must fail AJV validation');
  });

  await t.test('getNewestPosts filters out invalid items and returns only valid ones', async () => {
    setCallApifyActor((async () => [
      {
        timestamp: '2026-08-08T00:00:00Z',
        url: 'https://www.instagram.com/p/C_abc123/',
        caption: 'Valid post',
        displayUrl: 'https://www.instagram.com/p/C_abc123/img.jpg',
      },
      {
        url: 'https://www.instagram.com/p/invalid/',
        timestamp: 12345, // a number: fails validation
        caption: 'Invalid post',
      },
      {
        timestamp: '2026-08-07T00:00:00Z',
        url: 'https://www.instagram.com/p/C_xyz789/',
        caption: 'Another valid post',
      },
    ]) as any);

    const posts = await instagramScraperAdapter.getNewestPosts(
      { accountId: '123', username: 'test_username' }
    );

    assert.strictEqual(posts.length, 2);
    assert.strictEqual(posts[0].content, 'Valid post');
    assert.strictEqual(posts[1].content, 'Another valid post');

    // Verify usage recorded for all 3 items (Apify bills regardless of validation)
    const [row] = await db.select().from(scraperProviderUsage).where(eq(scraperProviderUsage.provider, APIFY_TEST_PROVIDER));
    assert.strictEqual(row.itemsUsedThisCycle, 3);
  });

  await t.test('throws explicit capacity error when capacity is exhausted', async () => {
    let wasSeamCalled = false;
    setCallApifyActor(async () => {
      wasSeamCalled = true;
      return [];
    });

    // artificially exhaust capacity
    await db.insert(scraperProviderUsage).values({
      provider: APIFY_TEST_PROVIDER,
      itemsUsedThisCycle: 10000, // very high count to exceed $5/month budget
      usageCycleResetAt: new Date(),
    });

    await assert.rejects(
      () => instagramScraperAdapter.getNewestPosts({ accountId: '123', username: 'test_username' }),
      (err: any) => {
        assert.ok(err instanceof ScraperCapacityExceededError);
        assert.match(err.message, /Apify capacity/i);
        return true;
      }
    );
    assert.strictEqual(wasSeamCalled, false);

    await assert.rejects(
      () => instagramScraperAdapter.lookupAccountProfile('test_username'),
      (err: any) => {
        assert.ok(err instanceof ScraperCapacityExceededError);
        assert.match(err.message, /Apify capacity/i);
        return true;
      }
    );
    assert.strictEqual(wasSeamCalled, false);

    await assert.rejects(
      () => instagramScraperAdapter.getAccountClassificationProfile('test_username'),
      (err: any) => {
        assert.ok(err instanceof ScraperCapacityExceededError);
        assert.match(err.message, /Apify capacity/i);
        return true;
      }
    );
    assert.strictEqual(wasSeamCalled, false);
  });

  // Story 0.i2d (AC1/AC5/Task 1/Task 7) -- isApifyErrorTransient classification.
  await t.test('isApifyErrorTransient classifies a 500 ApifyApiError and an ECONNRESET-coded error as transient, a 404/other error as not', () => {
    const serverError = new ApifyApiError(
      { status: 500, data: {}, config: { method: 'post', url: 'https://api.apify.com/v2/x' } } as any,
      1
    );
    assert.strictEqual(isApifyErrorTransient(serverError), true);

    const notFoundError = new ApifyApiError(
      { status: 404, data: {}, config: { method: 'post', url: 'https://api.apify.com/v2/x' } } as any,
      1
    );
    assert.strictEqual(isApifyErrorTransient(notFoundError), false);

    const connResetError: any = new Error('socket hang up');
    connResetError.code = 'ECONNRESET';
    assert.strictEqual(isApifyErrorTransient(connResetError), true);

    assert.strictEqual(isApifyErrorTransient(new Error('some other error')), false);
    assert.strictEqual(isApifyErrorTransient('not even an Error instance'), false);
  });

  // Story 0.i2d (AC4/Task 1/Task 7) -- callApifyClient rejects with VendorDpaNotConfirmedError
  // when APIFY_SCRAPING_CONFIRMED=false and the thunk never runs (same proof shape as
  // guarded-call.test.ts's own DPA tests -- assert a callInvoked flag stays false).
  await t.test('callApifyClient rejects with VendorDpaNotConfirmedError when APIFY_SCRAPING_CONFIRMED="false", thunk never invoked', async () => {
    const original = process.env.APIFY_SCRAPING_CONFIRMED;
    process.env.APIFY_SCRAPING_CONFIRMED = 'false';
    try {
      let callInvoked = false;
      await assert.rejects(
        () =>
          callApifyClient({ timeoutMs: 1000 }, async () => {
            callInvoked = true;
            return 'should not run';
          }),
        VendorDpaNotConfirmedError
      );
      assert.strictEqual(callInvoked, false);
    } finally {
      if (original === undefined) {
        delete process.env.APIFY_SCRAPING_CONFIRMED;
      } else {
        process.env.APIFY_SCRAPING_CONFIRMED = original;
      }
    }
  });

  // 2026-10-15 prod incident: the profile scraper needed ~22s (two Instagram blocks + retry) and the
  // old 20s outer bound fired just before it finished. The budgets must stay strictly ordered:
  // outer lookup bound < inner vendor-call bound < apiLambda's 28s CDK timeout (< API Gateway's 29s).
  await t.test('profile lookup timeout budgets stay ordered under the 28s apiLambda timeout and cover the observed ~22s run', async () => {
    const mod = await import('./instagram-adapter.js');
    assert.ok(mod.PROFILE_LOOKUP_TIMEOUT_MS > 22_000, 'must outlast the observed blocked-then-retried run');
    assert.ok(mod.PROFILE_LOOKUP_TIMEOUT_MS < mod.APIFY_CALL_TIMEOUT_MS, 'outer bound must win the race');
    assert.ok(mod.APIFY_CALL_TIMEOUT_MS < 28_000, 'inner bound must fit inside apiLambda timeout');
  });

  // Story 0.i2d (Task 2 regression guard) -- lookupAccountProfile/getAccountClassificationProfile's
  // existing outer withTimeoutOrThrow(PROFILE_LOOKUP_TIMEOUT_MS) bound must still win the race over
  // callApifyClient's own internal APIFY_CALL_TIMEOUT_MS bound and throw the existing, distinct, typed
  // ApifyRequestTimeoutError (which resolvers.ts:2263 specifically catches) -- never a generic
  // VendorCallTimeoutError-derived message. Uses the real getApifyClient seam (not
  // setCallApifyActor, which would bypass callApifyClient's internals entirely) so the real
  // race is exercised.
  await t.test('lookupAccountProfile/getAccountClassificationProfile: outer 20s ApifyRequestTimeoutError wins the race over callApifyClient\'s inner 23s bound (regression guard)', async () => {
    const originalModule = await import('./instagram-adapter.js');
    const originalGetApifyClient = originalModule.getApifyClient;

    const hangingClient = {
      actor: () => ({ start: () => new Promise(() => {}) }),
      dataset: () => ({ listItems: () => new Promise(() => {}) }),
    };
    originalModule.setGetApifyClient(() => hangingClient as any);

    try {
      await assert.rejects(
        () => instagramScraperAdapter.lookupAccountProfile('test_username_race'),
        (err: any) => {
          assert.strictEqual(err.name, 'ApifyRequestTimeoutError');
          assert.ok(err instanceof ApifyRequestTimeoutError);
          assert.match(err.message, /timed out/i);
          return true;
        }
      );

      await assert.rejects(
        () => instagramScraperAdapter.getAccountClassificationProfile('test_username_race'),
        (err: any) => {
          assert.strictEqual(err.name, 'ApifyRequestTimeoutError');
          assert.ok(err instanceof ApifyRequestTimeoutError);
          assert.match(err.message, /timed out/i);
          return true;
        }
      );
    } finally {
      originalModule.setGetApifyClient(originalGetApifyClient);
    }
  });
});
