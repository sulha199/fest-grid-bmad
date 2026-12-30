import test from 'node:test';
import * as assert from 'node:assert';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import {
  corrections,
  eventMatchCandidates,
  eventPosts,
  eventSlugAliases,
  events,
  posts,
  registrationOptions,
  schedules,
  socialMediaAccountProfiles,
  users,
} from '@festgrid/database';
import type { ExtractedEventMessage } from '@festgrid/domain';
import { transformGeminiResponseToEventInfo } from '@festgrid/domain/events';
import { detectRegistrationPhones } from '@festgrid/domain/contact';
import type { LinkRegistrationOptionDraft, RegistrationOptionDraft } from '@festgrid/domain/events';
import { EventType, EventCategory } from '@festgrid/shared-types';
import { processIngestionJob } from './process-ingestion-job.js';
import { enrichAndPromoteEvent } from '../events/set-event-primary-post.js';
import { setSendEventNotificationsSeam, sendEventNotifications } from '../notifications/send-event-notifications.js';

// Story 12.1 (AD-55, AC3/AC4) -- a new event gets its options in its own transaction; enrichment unions them; a correction that named
// `links` protects them; a pre-deploy message (no field) writes none.

const draft = (url: string, over: Partial<LinkRegistrationOptionDraft> = {}): RegistrationOptionDraft => ({
  type: 'LINK',
  url,
  label: null,
  source: 'CAPTION',
  lowConfidence: false,
  ...over,
});

test('ingestion and enrichment write registration options', async (t) => {
  const suffix = Date.now() + '-ing-ro';
  const originalSeam = sendEventNotifications;
  setSendEventNotificationsSeam(async () => {});

  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'acc-ro-' + suffix, platform: 'instagram', displayName: 'RO Ingest', username: 'ro_ingest_' + suffix })
    .returning();
  const [user] = await db.insert(users).values({ email: `ing-ro-${suffix}@example.com`, name: 'Ing RO' }).returning();
  const postIds: string[] = [];

  async function makePost(label: string) {
    const [post] = await db
      .insert(posts)
      .values({ accountId: profile.id, platform: 'instagram', postUrl: `https://instagram.com/p/ro-${label}-${suffix}`, publishedAt: new Date('2026-10-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    return post;
  }

  const message = (postId: string, over: Partial<ExtractedEventMessage> = {}): ExtractedEventMessage => ({
    postId,
    sourceSocialMediaAccountId: profile.accountId,
    eventName: 'RO Event ' + suffix,
    types: [EventType.OTHER],
    categories: [EventCategory.OTHER],
    confidenceScore: 0.9,
    schedules: [],
    ...over,
  });

  const optionsOf = (eventId: string) => db.select().from(registrationOptions).where(eq(registrationOptions.eventId, eventId));
  const eventOf = async (postId: string) => (await db.select().from(events).where(eq(events.postId, postId)))[0];

  t.after(async () => {
    setSendEventNotificationsSeam(originalSeam);
    const rows = await db.select({ id: events.id }).from(events).where(inArray(events.postId, postIds));
    const ids = rows.map((r) => r.id);
    if (ids.length) {
      await db.delete(corrections).where(inArray(corrections.eventId, ids));
      await db.delete(eventMatchCandidates).where(inArray(eventMatchCandidates.eventId, ids));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, ids));
      await db.delete(schedules).where(inArray(schedules.eventId, ids));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, ids));
      await db.delete(events).where(inArray(events.id, ids));
    }
    await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    await db.delete(users).where(eq(users.id, user.id));
  });

  await t.test('a new event gets a CAPTION option and an IMAGE option (low confidence) in the same write; no phone', async () => {
    const post = await makePost('new');
    const result = await processIngestionJob(
      message(post.id, {
        eventName: 'RO New ' + suffix,
        registrationOptions: [draft('https://forms.gle/c', { label: 'Daftar' }), draft('https://tally.so/i', { source: 'IMAGE', lowConfidence: true })],
      })
    );
    assert.strictEqual(result.inserted, true);
    const rows = await optionsOf((await eventOf(post.id)).id);
    assert.strictEqual(rows.length, 2);
    assert.ok(rows.every((r) => r.type === 'LINK' && r.phoneE164 === null));
    assert.deepStrictEqual(rows.map((r) => [r.url, r.source, r.lowConfidence]).sort(), [
      ['https://forms.gle/c', 'CAPTION', false],
      ['https://tally.so/i', 'IMAGE', true],
    ]);
  });

  // Story 12.2 (AC 11): a QR draft in the message is written like a link draft, with its source and low confidence.
  await t.test('a new event gets a QR option (low confidence) beside a caption option', async () => {
    const post = await makePost('qr');
    const result = await processIngestionJob(
      message(post.id, {
        eventName: 'RO Qr ' + suffix,
        registrationOptions: [draft('https://forms.gle/qc', { label: 'Daftar' }), draft('https://tally.so/qr', { source: 'QR', lowConfidence: true })],
      })
    );
    assert.strictEqual(result.inserted, true);
    const rows = await optionsOf((await eventOf(post.id)).id);
    assert.deepStrictEqual(rows.map((r) => [r.url, r.source, r.lowConfidence]).sort(), [
      ['https://forms.gle/qc', 'CAPTION', false],
      ['https://tally.so/qr', 'QR', true],
    ]);
  });

  await t.test('a message with no options, an empty list, and a pre-deploy message (no field) write none and do not throw', async () => {
    const cases: Array<[string, Partial<ExtractedEventMessage>]> = [
      ['none', {}],
      ['empty', { registrationOptions: [] }],
    ];
    for (const [label, over] of cases) {
      const post = await makePost(label);
      const msg = message(post.id, { eventName: `RO ${label} ${suffix}`, ...over });
      if (label === 'none') assert.ok(!('registrationOptions' in msg));
      assert.strictEqual((await processIngestionJob(msg)).inserted, true);
      assert.strictEqual((await optionsOf((await eventOf(post.id)).id)).length, 0);
    }
  });

  await t.test('a (post, ordinal) skip writes no options', async () => {
    const post = await makePost('skip');
    const msg = message(post.id, { eventName: 'RO Skip ' + suffix, registrationOptions: [draft('https://forms.gle/skip')] });
    assert.strictEqual((await processIngestionJob(msg)).inserted, true);
    const again = message(post.id, { eventName: 'RO Skip ' + suffix, registrationOptions: [draft('https://forms.gle/skip-other')] });
    assert.strictEqual((await processIngestionJob(again)).inserted, false);
    assert.deepStrictEqual((await optionsOf((await eventOf(post.id)).id)).map((r) => r.url), ['https://forms.gle/skip']);
  });

  await t.test('a wa.me link in the extraction yields no option row, end to end through the transform', async () => {
    const post = await makePost('wa');
    const msg = transformGeminiResponseToEventInfo(
      {
        eventName: 'RO WA ' + suffix,
        types: ['OTHER'],
        categories: ['OTHER'],
        schedules: [],
        confidenceScore: 0.9,
        links: [{ url: 'https://wa.me/000', label: 'Daftar' }],
      },
      { postId: post.id, sourceSocialMediaAccountId: profile.accountId, resolvedScheduleLocations: new Map(), sourcePostText: 'wa.me/000' }
    );
    assert.ok(!('registrationOptions' in msg));
    await processIngestionJob(msg);
    assert.strictEqual((await optionsOf((await eventOf(post.id)).id)).length, 0);
  });

  await t.test('a high-score match unions the new options into the existing ones, keeps the old, and a replay changes nothing', async () => {
    const first = await makePost('hi-1');
    const second = await makePost('hi-2');
    const name = 'RO High Match ' + suffix;
    const link = 'https://tickets.example.com/ro-high-' + suffix;
    const common = { eventName: name, location: 'Shared Venue', links: [{ url: link }], schedules: [{ isMainSchedule: true, eventStartDate: '2026-09-01', location: 'Shared Venue' }] };
    await processIngestionJob(message(first.id, { ...common, registrationOptions: [draft('https://forms.gle/old', { source: 'IMAGE', lowConfidence: true })] }));
    const seed = await eventOf(first.id);

    const enriching = message(second.id, {
      ...common,
      registrationOptions: [draft('https://forms.gle/old'), draft('https://typeform.com/new')],
    });
    await processIngestionJob(enriching);
    assert.strictEqual((await db.select().from(events).where(inArray(events.postId, [first.id, second.id]))).length, 1, 'enriched in place');
    const rows = await optionsOf(seed.id);
    assert.deepStrictEqual(rows.map((r) => [r.url, r.source, r.lowConfidence]).sort(), [
      ['https://forms.gle/old', 'CAPTION', false],
      ['https://typeform.com/new', 'CAPTION', false],
    ]);
    await processIngestionJob(enriching); // replay: an idempotent skip
    assert.strictEqual((await optionsOf(seed.id)).length, 2);
  });

  await t.test('enrichAndPromoteEvent: an additive enrich (stub repeat) does not union; a normal enrich does; an applied correction naming links blocks the union', async () => {
    const candidatePost = await makePost('enr-c');
    await processIngestionJob(message(candidatePost.id, { eventName: 'RO Enrich ' + suffix, registrationOptions: [draft('https://forms.gle/e0')] }));
    const candidate = await eventOf(candidatePost.id);
    const newEvent = (postId: string) => ({ postId, sourceSocialMediaAccountId: profile.accountId, eventName: candidate.eventName, types: [], categories: [], location: 'Nowhere', hasPrivateContact: false });

    const additivePost = await makePost('enr-a');
    await enrichAndPromoteEvent(db, candidate, newEvent(additivePost.id), [], additivePost.id, 0, {
      additive: true,
      registrationOptions: [draft('https://forms.gle/curator')],
    });
    // events.links is left alone on an additive enrich, so the options stay as they were too.
    assert.deepStrictEqual((await optionsOf(candidate.id)).map((r) => r.url), ['https://forms.gle/e0']);

    const normalPost = await makePost('enr-n');
    await enrichAndPromoteEvent(db, candidate, newEvent(normalPost.id), [], normalPost.id, 0, {
      registrationOptions: [draft('https://tally.so/e1')],
    });
    assert.strictEqual((await optionsOf(candidate.id)).length, 2);

    await db.insert(corrections).values({
      eventId: candidate.id,
      submittedByUserId: user.id,
      status: 'applied',
      source: 'manual',
      proposedData: { eventName: candidate.eventName, types: [], categories: [], location: 'Nowhere', links: [], schedules: [] },
    });
    const blockedPost = await makePost('enr-b');
    await enrichAndPromoteEvent(db, candidate, newEvent(blockedPost.id), [], blockedPost.id, 0, {
      registrationOptions: [draft('https://typeform.com/e2')],
    });
    assert.deepStrictEqual((await optionsOf(candidate.id)).map((r) => r.url).sort(), ['https://forms.gle/e0', 'https://tally.so/e1']);
  });

  // Story 12.8 (AC 2, 3, 4, 5, 6, 9) -- phones end to end: the transform, the message, the ingestor. Every number is fictional (+62 8xx).
  const REG_NUMBER = '+6281200000011';
  const phoneEvent = {
    eventName: 'RO Phone ' + suffix,
    types: ['OTHER'],
    categories: ['OTHER'],
    schedules: [],
    confidenceScore: 0.9,
    description: 'Daftar via 0812-0000-0011 sekarang',
    contactInfo: 'Kantor (021) 555-0100, panitia 0812-0000-0011',
  };
  const caption = 'Pendaftaran: 0812-0000-0011';

  await t.test('a single-event post with a registration number stores one phone row (E.164, type, closed label, no URL) and scrubs the text', async () => {
    const post = await makePost('ph-one');
    const detected = detectRegistrationPhones(caption);
    const msg = transformGeminiResponseToEventInfo(
      { ...phoneEvent, eventName: 'RO Phone One ' + suffix },
      { postId: post.id, sourceSocialMediaAccountId: profile.accountId, resolvedScheduleLocations: new Map(), sourcePostText: caption, detectedPhones: detected, postEventCount: 1 }
    );
    await processIngestionJob(msg);
    const event = await eventOf(post.id);
    const rows = await optionsOf(event.id);
    assert.deepStrictEqual(rows.map((r) => [r.type, r.phoneE164, r.url, r.label, r.source, r.lowConfidence]), [['PHONE', REG_NUMBER, null, 'Register', 'CAPTION', false]]);
    assert.strictEqual(event.description, 'Daftar via [removed] sekarang');
    assert.strictEqual(event.contactInfo, 'Kantor (021) 555-0100, panitia [removed]');
  });

  await t.test('a post with two events stores no phone, and the number is still gone from the text and contactInfo', async () => {
    const post = await makePost('ph-two');
    const msg = transformGeminiResponseToEventInfo(
      { ...phoneEvent, eventName: 'RO Phone Two ' + suffix },
      { postId: post.id, sourceSocialMediaAccountId: profile.accountId, resolvedScheduleLocations: new Map(), sourcePostText: caption, detectedPhones: detectRegistrationPhones(caption), postEventCount: 2 }
    );
    await processIngestionJob(msg);
    const event = await eventOf(post.id);
    assert.strictEqual((await optionsOf(event.id)).length, 0);
    assert.ok(!/0812|\+62/.test(`${event.description} ${event.contactInfo}`));
  });

  await t.test('a phone draft with no valid number is ignored by the ingestor (mixed-version rollout)', async () => {
    const post = await makePost('ph-bad');
    await processIngestionJob(
      message(post.id, {
        eventName: 'RO Phone Bad ' + suffix,
        registrationOptions: [{ type: 'PHONE', url: null, label: 'Register', source: 'CAPTION', lowConfidence: false } as unknown as RegistrationOptionDraft],
      })
    );
    assert.strictEqual((await optionsOf((await eventOf(post.id)).id)).length, 0);
  });

  await t.test('enrichAndPromoteEvent unions phones: additive does not, a normal enrich does (no second row), a links correction does not block a phone', async () => {
    const candidatePost = await makePost('ph-enr');
    await processIngestionJob(message(candidatePost.id, { eventName: 'RO Phone Enrich ' + suffix }));
    const candidate = await eventOf(candidatePost.id);
    const newEvent = (postId: string) => ({ postId, sourceSocialMediaAccountId: profile.accountId, eventName: candidate.eventName, types: [], categories: [], location: 'Nowhere', hasPrivateContact: false });
    const phoneDraft = (e164: string): RegistrationOptionDraft => ({ type: 'PHONE', phoneE164: e164, url: null, label: 'Register', source: 'CAPTION', lowConfidence: false });

    const additivePost = await makePost('ph-enr-a');
    await enrichAndPromoteEvent(db, candidate, newEvent(additivePost.id), [], additivePost.id, 0, { additive: true, registrationOptions: [phoneDraft(REG_NUMBER)] });
    assert.strictEqual((await optionsOf(candidate.id)).length, 0, 'a stub repeat unions none');

    await db.insert(corrections).values({
      eventId: candidate.id,
      submittedByUserId: user.id,
      status: 'applied',
      source: 'manual',
      proposedData: { eventName: candidate.eventName, types: [], categories: [], location: 'Nowhere', links: [], schedules: [] },
    });
    const normalPost = await makePost('ph-enr-n');
    const draftList = [phoneDraft(REG_NUMBER), draft('https://forms.gle/blocked-by-correction')];
    await enrichAndPromoteEvent(db, candidate, newEvent(normalPost.id), [], normalPost.id, 0, { registrationOptions: draftList });
    await enrichAndPromoteEvent(db, candidate, newEvent(normalPost.id), [], normalPost.id, 0, { registrationOptions: draftList });
    const rows = await optionsOf(candidate.id);
    assert.deepStrictEqual(rows.map((r) => [r.type, r.phoneE164, r.url]), [['PHONE', REG_NUMBER, null]], 'the links correction blocks the link, not the phone');

    const replacePost = await makePost('ph-enr-r');
    await enrichAndPromoteEvent(db, candidate, newEvent(replacePost.id), [], replacePost.id, 0, { registrationOptions: [], replaceCaptionPhones: true });
    assert.strictEqual((await optionsOf(candidate.id)).length, 0, 'replaceCaptionPhones deletes a phone the re-extract no longer found');
  });
});
