import test from 'node:test';
import assert from 'node:assert';
import { randomUUID, randomBytes } from 'node:crypto';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, brightdataPendingJobs, posts, scraperActorRuns, unprocessedScraperPayloads } from '@festgrid/database';
import { eq, inArray } from 'drizzle-orm';
import { processBrightDataResult } from './process-brightdata-result.js';
import { createPendingJob } from './brightdata-pending-jobs-store.js';
import type { BrightdataPendingJob } from './brightdata-pending-jobs-store.js';
import { seedSubscriberWithGeminiKey, captureAiQueueSends } from '../posts/auto-enqueue-test-helpers.js';
import { setSendSqsMessage } from '../aws/send-sqs-message.js';
import { recordActorRunStart } from './record-actor-run.js';

test('process-brightdata-result tests', async (t) => {
  let testProfileId: string;

  // A couple of sub-tests below feed processBrightDataResult a deliberately invalid/malformed
  // record; the production code responds by calling persistUnprocessedPayload(), leaving
  // `unprocessed_scraper_payloads` row(s) behind that nothing in this file ever deleted.
  // Snapshot existing ids before this file's sub-tests run, then delete only the ones that are
  // new once they are all done (file-level t.after) -- same "track ids, delete only what this
  // file created" shape as the rest of the suite, just captured as a before/after id diff
  // since the insert happens inside production code this test doesn't call directly.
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

  t.beforeEach(async () => {
    testProfileId = randomUUID();
    // Create a test profile
    await db.insert(socialMediaAccountProfiles).values({
      id: testProfileId,
      accountId: 'acct-' + Date.now(),
      platform: 'instagram',
      username: 'test_user',
      displayName: 'Test User',
    });
  });

  t.afterEach(async () => {
    await db.delete(posts).where(eq(posts.accountId, testProfileId));
    await db.delete(brightdataPendingJobs).where(eq(brightdataPendingJobs.profileId, testProfileId));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfileId));
  });

  await t.test('persists valid Bright Data record and marks job completed', async () => {
    const snapshotId = 'snapshot-123-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/p/abc123/',
        description: 'Test post from Bright Data',
        date_posted: '2026-08-08T00:00:00Z',
        photos: ['https://example.com/img.jpg'],
      },
    ];

    await processBrightDataResult(pendingJob, records);

    // Verify post persisted
    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    assert.strictEqual(persistedPosts.length, 1);
    assert.strictEqual(persistedPosts[0].content, 'Test post from Bright Data');
    assert.strictEqual(persistedPosts[0].postUrl, 'https://www.instagram.com/p/abc123/');
    assert.strictEqual(persistedPosts[0].imageUrl, 'https://example.com/img.jpg');

    // Verify lastScrapedAt stamped
    const [profile] = await db
      .select()
      .from(socialMediaAccountProfiles)
      .where(eq(socialMediaAccountProfiles.id, testProfileId));

    assert.ok(profile.lastScrapedAt);
    const timeDiff = Date.now() - (profile.lastScrapedAt as Date).getTime();
    assert.ok(timeDiff < 5000, 'lastScrapedAt should be recent');

    // Verify job marked completed
    const [job] = await db
      .select()
      .from(brightdataPendingJobs)
      .where(eq(brightdataPendingJobs.id, id));

    assert.strictEqual(job.status, 'COMPLETED');
  });

  await t.test('persists Bright Data record with video and verifies videoUrl and originalPostUrl', async () => {
    const snapshotId = 'snapshot-video-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/p/video123/',
        description: 'Test video post from Bright Data',
        date_posted: '2026-08-08T00:00:00Z',
        photos: ['https://example.com/img.jpg'],
        videos: ['https://example.com/video.mp4'],
      },
    ];

    await processBrightDataResult(pendingJob, records);

    // Verify post persisted with videoUrl and originalPostUrl
    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    const post = persistedPosts.find(p => p.postUrl === 'https://www.instagram.com/p/video123/');
    assert.ok(post);
    assert.strictEqual(post.content, 'Test video post from Bright Data');
    assert.strictEqual(post.imageUrl, 'https://example.com/img.jpg');
    assert.strictEqual(post.videoUrl, 'https://example.com/video.mp4');
    assert.strictEqual(post.originalPostUrl, 'https://www.instagram.com/p/video123/');
  });

  await t.test('skips invalid Bright Data record without throwing', async () => {
    const snapshotId = 'snapshot-456-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/p/valid/',
        description: 'Valid post',
        date_posted: '2026-08-08T00:00:00Z',
        photos: ['https://example.com/valid.jpg'],
      },
      {
        url: 'https://www.instagram.com/p/invalid/',
        description: 'Invalid post',
        date_posted: 12345, // Wrong type: number instead of string
        photos: ['https://example.com/invalid.jpg'],
      },
    ];

    // Should not throw despite invalid record
    await processBrightDataResult(pendingJob, records);

    // Verify only valid post persisted
    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    assert.strictEqual(persistedPosts.length, 1);
    assert.strictEqual(persistedPosts[0].content, 'Valid post');
    assert.strictEqual(persistedPosts[0].postUrl, 'https://www.instagram.com/p/valid/');

    // Verify job still marked completed
    const [job] = await db
      .select()
      .from(brightdataPendingJobs)
      .where(eq(brightdataPendingJobs.id, id));

    assert.strictEqual(job.status, 'COMPLETED');
  });

  await t.test('skips record with missing required URL field', async () => {
    const snapshotId = 'snapshot-789-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        // Missing url
        description: 'Post without URL',
        date_posted: '2026-08-08T00:00:00Z',
        photos: ['https://example.com/img.jpg'],
      },
    ];

    // Should not throw
    await processBrightDataResult(pendingJob, records);

    // Verify no posts persisted
    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    assert.strictEqual(persistedPosts.length, 0);

    // Verify job still marked completed
    const [job] = await db
      .select()
      .from(brightdataPendingJobs)
      .where(eq(brightdataPendingJobs.id, id));

    assert.strictEqual(job.status, 'COMPLETED');
  });

  await t.test('persists hashtags end-to-end, stripping # and lowercasing (BUG-032/FIND-024)', async () => {
    const snapshotId = 'snapshot-hashtags-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/reel/DdS4MJ50EBV/',
        description: 'A big thank you to Santari, our Official Sponsor of FRCC Week 2026!',
        date_posted: '2026-09-15T04:44:18.000Z',
        photos: ['https://example.com/cover.jpg'],
        hashtags: ['#FRCC2026', '#Santari'],
      },
    ];

    await processBrightDataResult(pendingJob, records);

    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    const post = persistedPosts.find(p => p.postUrl === 'https://www.instagram.com/reel/DdS4MJ50EBV/');
    assert.ok(post);
    assert.deepStrictEqual(post.hashtags, ['frcc2026', 'santari']);
  });

  await t.test('malformed video array element still persists the post (with null videoUrl)', async () => {
    const snapshotId = 'snapshot-malformed-video-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/p/malformed-video/',
        description: 'Test post with malformed videos',
        date_posted: '2026-08-08T00:00:00Z',
        photos: ['https://example.com/img.jpg'],
        videos: [12345], // non-string element
      },
    ];

    await processBrightDataResult(pendingJob, records);

    // Verify post IS persisted (not diverted to unprocessed payloads)
    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    assert.strictEqual(persistedPosts.length, 1);
    const post = persistedPosts[0];
    assert.strictEqual(post.content, 'Test post with malformed videos');
    assert.strictEqual(post.postUrl, 'https://www.instagram.com/p/malformed-video/');
    assert.strictEqual(post.imageUrl, 'https://example.com/img.jpg');
    // videoUrl on the persisted post is null (skipped malformed element)
    assert.strictEqual(post.videoUrl, null);
  });

  await t.test('persists locationName and ownerUsername end-to-end using real slemancityhall run data (FIND-024)', async () => {
    const snapshotId = 'snapshot-location-username-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Real Bright Data record from slemancityhall account, 2026-09-17
    const records = [
      {
        url: 'https://www.instagram.com/p/DdV_eGuk6_Z/',
        user_posted: 'slemancityhall',
        description: 'Celebrating 8th Anniversary Sleman City Hall: REBORN ✨\n\nDelapan tahun bukan sekadar perjalanan waktu, tapi tentang tiap tawa, cerita, dan kenangan yang tumbuh di sini. Reborn hadir sebagai simbol untuk Reset, Recharge, dan Reconnect menguatkan fondasi untuk terus melangkah dan memberikan yang terbaik untukmu.\n\n🎤 Special Performance: Pongki Barata (28 Oktober 2026)\n🎪 Circus Entertainment (28 Okt – 1 Nov 2026)\n🎨 Creative Workshop, Market, & Competition\n🎆 Spectacular Fireworks Show (1 Nov 2026)\n\n📍 Atrium & Plaza Rama, Sleman City Hall\n\nCatat Tanggalnya ya Sobat Slecy!\n\n#SlemanCityHall #PavilionOfJogja',
        hashtags: ['#SlemanCityHall', '#PavilionOfJogja'],
        num_comments: 22,
        date_posted: '2026-09-16T09:43:47.000Z',
        likes: 197,
        photos: [
          'https://scontent-mia3-1.cdninstagram.com/v/t51.82787-15/812535413_18368307058244188_2395505933426195636_n.jpg?stp=dst-jpg_e35_s640x640_tt6&_nc_cat=110&ccb=7-5&_nc_sid=18de74&efg=eyJlZmdfdGFnIjoiRkVFRC5iZXN0X2ltYWdlX3VybGdlbi5DMyJ9&_nc_ohc=18z1p8nhkN4Q7kNvwHywRBk&_nc_oc=AdoZ34uo_epnM9aSn5RQHJzauxBa8Wiqh_ujmtOx8T0Chrtx_F7KEX1rH9HKvSKEgsQ&_nc_zt=23&_nc_ht=scontent-mia3-1.cdninstagram.com&_nc_gid=UOC-9JygB-In_J38KYwDBg&_nc_ss=79a8c&oh=00_AQJWdJsvzQ0vk43HPmPp6iZh7AYQF28Z4f_hfp1vKSKJhQ&oe=6AB13C89',
        ],
        location: ['Sleman City Hall'],
        location_details: {
          pk: '133922430614626',
          name: 'Sleman City Hall',
          lat: -7.7210177,
          lng: 110.3613807,
          profile_pic_url: null,
          __typename: 'XDTLocationDict',
        },
      },
    ];

    await processBrightDataResult(pendingJob, records);

    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    assert.strictEqual(persistedPosts.length, 1);
    const post = persistedPosts[0];
    assert.strictEqual(post.postUrl, 'https://www.instagram.com/p/DdV_eGuk6_Z/');
    assert.strictEqual(post.locationName, 'Sleman City Hall');
    assert.strictEqual(post.ownerUsername, 'slemancityhall');
    assert.deepStrictEqual(post.hashtags, ['slemancityhall', 'pavilionofjogja']);
    assert.ok(post.imageUrl);
  });

  await t.test('persists additionalImageUrls end-to-end for a multi-photo carousel record (FIND-024)', async () => {
    const snapshotId = 'snapshot-carousel-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/p/carousel-end-to-end/',
        description: 'A carousel post from Bright Data',
        date_posted: '2026-09-18T00:00:00Z',
        content_type: 'Carousel',
        photos: [
          'https://example.com/cover.jpg',
          'https://example.com/slide2.jpg',
          'https://example.com/slide3.jpg',
        ],
      },
    ];

    await processBrightDataResult(pendingJob, records);

    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    const post = persistedPosts.find((p) => p.postUrl === 'https://www.instagram.com/p/carousel-end-to-end/');
    assert.ok(post);
    assert.strictEqual(post.imageUrl, 'https://example.com/cover.jpg');
    assert.deepStrictEqual(post.additionalImageUrls, [
      'https://example.com/slide2.jpg',
      'https://example.com/slide3.jpg',
    ]);
  });

  await t.test('persists null additionalImageUrls for a single-photo record', async () => {
    const snapshotId = 'snapshot-no-carousel-' + Date.now();
    const { id, webhookToken } = await createPendingJob({
      profileId: testProfileId,
      snapshotId,
      webhookToken: randomBytes(24).toString('hex'),
    });

    const pendingJob: BrightdataPendingJob = {
      id,
      profileId: testProfileId,
      snapshotId,
      webhookToken,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + 3600000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const records = [
      {
        url: 'https://www.instagram.com/p/single-photo-end-to-end/',
        description: 'A single-photo post from Bright Data',
        date_posted: '2026-09-18T00:00:00Z',
        photos: ['https://example.com/only.jpg'],
      },
    ];

    await processBrightDataResult(pendingJob, records);

    const persistedPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.accountId, testProfileId));

    const post = persistedPosts.find((p) => p.postUrl === 'https://www.instagram.com/p/single-photo-end-to-end/');
    assert.ok(post);
    assert.strictEqual(post.additionalImageUrls, null);
  });

  // Story 3.6z follow-up: this webhook path persisted posts but never enqueued them, so prod's
  // daily batch (Bright Data first) left nearly every new post unextracted.
  await t.test('auto-enqueues a new post when the account has a key, and not again on re-delivery', async () => {
    const cleanupSeed = await seedSubscriberWithGeminiKey(testProfileId);
    const sends = captureAiQueueSends();
    try {
      const snapshotId = 'snapshot-autoenqueue-' + Date.now();
      const { id, webhookToken } = await createPendingJob({
        profileId: testProfileId,
        snapshotId,
        webhookToken: randomBytes(24).toString('hex'),
      });
      const pendingJob: BrightdataPendingJob = {
        id,
        profileId: testProfileId,
        snapshotId,
        webhookToken,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 3600000),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const records = [
        {
          url: 'https://www.instagram.com/p/auto-enqueue-bd/',
          description: 'Auto-enqueue Bright Data post',
          date_posted: '2026-08-08T00:00:00Z',
          photos: ['https://example.com/img.jpg'],
        },
      ];

      await processBrightDataResult(pendingJob, records);

      const [post] = await db.select().from(posts).where(eq(posts.accountId, testProfileId));
      assert.strictEqual(sends.bodies.length, 1, 'a new post with an available key should be auto-enqueued once');
      assert.strictEqual(JSON.parse(sends.bodies[0]).postId, post.id);

      // Re-delivery of the same record (webhook retry / stale-job sweep): already existed.
      await processBrightDataResult(pendingJob, records);
      assert.strictEqual(sends.bodies.length, 1, 're-delivered post must not be enqueued again');
    } finally {
      sends.restore();
      await db.delete(posts).where(eq(posts.accountId, testProfileId));
      await cleanupSeed();
    }
  });

  await t.test('does not enqueue a new post when the account has no key', async () => {
    const sends = captureAiQueueSends();
    try {
      const snapshotId = 'snapshot-nokey-' + Date.now();
      const { id, webhookToken } = await createPendingJob({
        profileId: testProfileId,
        snapshotId,
        webhookToken: randomBytes(24).toString('hex'),
      });
      const pendingJob: BrightdataPendingJob = {
        id,
        profileId: testProfileId,
        snapshotId,
        webhookToken,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 3600000),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await processBrightDataResult(pendingJob, [
        {
          url: 'https://www.instagram.com/p/no-key-bd/',
          description: 'No-key Bright Data post',
          date_posted: '2026-08-08T00:00:00Z',
          photos: ['https://example.com/img.jpg'],
        },
      ]);

      const persisted = await db.select().from(posts).where(eq(posts.accountId, testProfileId));
      assert.strictEqual(persisted.length, 1);
      assert.strictEqual(persisted[0].isExtracted, false);
      assert.strictEqual(sends.bodies.length, 0);
    } finally {
      sends.restore();
    }
  });

  await t.test('an enqueue failure on one post does not stop the rest of the batch or the job completing', async (st) => {
    const cleanupSeed = await seedSubscriberWithGeminiKey(testProfileId);
    const sends = captureAiQueueSends();
    st.mock.method(console, 'error', () => {});
    try {
      const snapshotId = 'snapshot-partial-failure-' + Date.now();
      const { id, webhookToken } = await createPendingJob({
        profileId: testProfileId,
        snapshotId,
        webhookToken: randomBytes(24).toString('hex'),
      });
      const pendingJob: BrightdataPendingJob = {
        id,
        profileId: testProfileId,
        snapshotId,
        webhookToken,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 3600000),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      let sendAttempts = 0;
      const delivered: string[] = [];
      setSendSqsMessage(async (_queueUrl, body) => {
        sendAttempts++;
        if (sendAttempts === 1) throw new Error('SQS throttled');
        delivered.push(body);
      });

      await processBrightDataResult(pendingJob, [
        {
          url: 'https://www.instagram.com/p/partial-failure-bd-1/',
          description: 'First post, enqueue will fail',
          date_posted: '2026-08-08T00:00:00Z',
          photos: ['https://example.com/img.jpg'],
        },
        {
          url: 'https://www.instagram.com/p/partial-failure-bd-2/',
          description: 'Second post, enqueue should still be attempted',
          date_posted: '2026-08-09T00:00:00Z',
          photos: ['https://example.com/img.jpg'],
        },
      ]);

      const persisted = await db.select().from(posts).where(eq(posts.accountId, testProfileId));
      assert.strictEqual(persisted.length, 2, 'both posts persist despite the first enqueue failing');
      assert.strictEqual(sendAttempts, 2, 'enqueue is still attempted for the second post');
      assert.strictEqual(delivered.length, 1);

      const [job] = await db.select().from(brightdataPendingJobs).where(eq(brightdataPendingJobs.id, id));
      assert.strictEqual(job.status, 'COMPLETED', 'job still completes');
    } finally {
      sends.restore();
      await db.delete(posts).where(eq(posts.accountId, testProfileId));
      await cleanupSeed();
    }
  });

  // A delivered post means the scrape reached the profile's own timeline, which seeds its history (so later
  // runs use the stored posts as the cursor); a delivery with no post must not, or an outage would seed it.
  await t.test('marks the history seeded when records are delivered, not when none are', async () => {
    const makeJob = async (snapshotId: string): Promise<BrightdataPendingJob> => {
      const { id, webhookToken } = await createPendingJob({ profileId: testProfileId, snapshotId, webhookToken: randomBytes(24).toString('hex') });
      return { id, profileId: testProfileId, snapshotId, webhookToken, status: 'PENDING', expiresAt: new Date(Date.now() + 3600000), createdAt: new Date(), updatedAt: new Date() };
    };
    const seededAt = async () => (await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfileId)))[0].historySeededAt;

    await processBrightDataResult(await makeJob('snapshot-seed-empty-' + Date.now()), []);
    assert.strictEqual(await seededAt(), null);

    await processBrightDataResult(await makeJob('snapshot-seed-error-' + Date.now()), [
      { url: 'https://www.instagram.com/example_profile', error: 'Page not found', error_code: 'dead_page' },
    ]);
    assert.strictEqual(await seededAt(), null);

    await processBrightDataResult(await makeJob('snapshot-seed-full-' + Date.now()), [
      { url: 'https://www.instagram.com/p/seed1/', description: 'Seed post', date_posted: '2026-10-20T00:00:00Z', photos: ['https://example.com/s.jpg'] },
    ]);
    assert.ok(await seededAt());
  });

  // A run that re-delivers only posts we already hold is as empty as one that delivered none, which is what a
  // scrape backoff needs to read from the run row.
  await t.test('counts only genuinely new posts on the run row; a re-delivery counts none', async () => {
    const runIds: string[] = [];
    try {
      const deliver = async (label: string) => {
        const snapshotId = `snapshot-newposts-${label}-${Date.now()}`;
        const auditRunId = await recordActorRunStart({ vendor: 'BRIGHTDATA', triggerMode: 'ASYNC', profileId: testProfileId, runId: snapshotId, rawInput: {}, status: 'PENDING' });
        assert.ok(auditRunId);
        runIds.push(auditRunId);
        const { id, webhookToken } = await createPendingJob({ profileId: testProfileId, snapshotId, webhookToken: randomBytes(24).toString('hex') });
        const job: BrightdataPendingJob = { id, profileId: testProfileId, snapshotId, webhookToken, status: 'PENDING', expiresAt: new Date(Date.now() + 3600000), createdAt: new Date(), updatedAt: new Date() };
        const result = await processBrightDataResult(job, [
          { url: 'https://www.instagram.com/p/np1/', description: 'One', date_posted: '2026-10-20T00:00:00Z', photos: ['https://example.com/1.jpg'] },
          { url: 'https://www.instagram.com/p/np2/', description: 'Two', date_posted: '2026-10-21T00:00:00Z', photos: ['https://example.com/2.jpg'] },
        ], auditRunId);
        const [run] = await db.select().from(scraperActorRuns).where(eq(scraperActorRuns.id, auditRunId));
        return { result, run };
      };

      const first = await deliver('first');
      assert.strictEqual(first.result.newPosts, 2);
      assert.strictEqual(first.run.newPosts, 2);

      const second = await deliver('second');
      assert.strictEqual(second.result.newPosts, 0);
      assert.strictEqual(second.run.newPosts, 0);
    } finally {
      // The posts reference their run, so they go first.
      await db.delete(posts).where(inArray(posts.postUrl, ['https://www.instagram.com/p/np1/', 'https://www.instagram.com/p/np2/']));
      if (runIds.length > 0) await db.delete(scraperActorRuns).where(inArray(scraperActorRuns.id, runIds));
    }
  });
});
