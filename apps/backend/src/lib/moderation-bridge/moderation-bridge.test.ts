import test from 'node:test';
import * as assert from 'node:assert';
import { constants, createDecipheriv, createHash, generateKeyPairSync, privateDecrypt } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import {
  accountTypeClassificationReviews,
  defaultLocationChangeRequests,
  eventPosts,
  events,
  posts,
  reports,
  schedules,
  socialMediaAccountProfiles,
  unprocessedScraperPayloads,
  users,
} from '@festgrid/database';
import { db } from '../../db/client.js';
import { registerGeolocationCacheCleanup } from '../test-support/geolocation-cache-cleanup.js';
import { setCached } from '../geolocation/cache-store.js';
import { buildLocationCacheKey } from '@festgrid/domain/geolocation';
import {
  isModerationApplyEnabled,
  ModerationBridgeInputError,
  parseDecisions,
  parsePerRunCap,
  parseSkipIds,
  type ModerationDecision,
  type ModerationQueue,
} from './contract.js';
import { listFinishedCancelledReportEventIds, listModerationItems } from './queues.js';
import { runModerationDecisions } from './apply.js';
import { parsePublicKey, sealPayload, SEAL_BEGIN, SEAL_END } from './seal.js';

registerGeolocationCacheCleanup();

test('moderation bridge contract', async (t) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const evidenceHash = 'a'.repeat(64);
  const decisions = (entry: Record<string, unknown>) => JSON.stringify({ decisions: [{ id, evidenceHash, ...entry }] });

  await t.test('reads each action with exactly the keys it takes', () => {
    assert.deepStrictEqual(parseDecisions('account-types', decisions({ action: 'classify', accountType: 'PERSONAL' })), [
      { id, evidenceHash, action: 'classify', accountType: 'PERSONAL' },
    ]);
  });

  await t.test('refuses anything else, without quoting it', () => {
    const bad: Array<[ModerationQueue, string]> = [
      ['reports', decisions({ action: 'delete' })],
      ['reports', decisions({ action: 'dismiss', note: 'free text' })],
      ['account-types', decisions({ action: 'classify' })],
      ['default-locations', decisions({ action: 'set' })],
      ['default-locations', decisions({ action: 'set', fromScheduleId: 'x', latitude: 1 })],
      ['reports', JSON.stringify({ decisions: [] })],
      ['reports', 'not json'],
      ['ghost-posts', decisions({ action: 'delete' })],
    ];
    for (const [queue, json] of bad) assert.throws(() => parseDecisions(queue, json), ModerationBridgeInputError, json);
    assert.throws(() => parseSkipIds('nope'), ModerationBridgeInputError);
    assert.throws(() => parsePerRunCap('101'), ModerationBridgeInputError);
  });

  await t.test('apply is off unless the variable says false', () => {
    assert.deepStrictEqual([undefined, '', 'true', 'no', 'false', '0'].map(isModerationApplyEnabled), [false, false, false, false, true, true]);
  });

  await t.test('the sealed block opens only with the private key', () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 });
    const key = parsePublicKey(publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
    const lines = sealPayload({ secret: 'name of a person' }, key, 'tag-1');
    assert.strictEqual(lines[0], `${SEAL_BEGIN} tag-1`);
    assert.strictEqual(lines.at(-1), `${SEAL_END} tag-1`);
    assert.ok(!lines.join('').includes('name of a person'));

    const envelope = JSON.parse(Buffer.from(lines.slice(1, -1).join(''), 'base64').toString());
    const aes = privateDecrypt({ key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(envelope.ek, 'base64'));
    const decipher = createDecipheriv('aes-256-gcm', aes, Buffer.from(envelope.iv, 'base64'));
    decipher.setAAD(Buffer.from('tag-1'));
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const opened = Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString();
    assert.deepStrictEqual(JSON.parse(opened), { secret: 'name of a person' });
  });

  await t.test('a short or missing key is refused', () => {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    assert.throws(() => parsePublicKey(publicKey.export({ type: 'spki', format: 'der' }).toString('base64')), ModerationBridgeInputError);
    assert.throws(() => parsePublicKey(undefined), ModerationBridgeInputError);
  });
});

test('moderation bridge queues and apply', async (t) => {
  const suffix = `${Date.now()}-mbr`;
  const eventIds: string[] = [];
  const postIds: string[] = [];
  const accountIds: string[] = [];
  const payloadIds: string[] = [];
  const userIds: string[] = [];

  const mkUser = async (role: 'moderator' | 'user') => {
    const email = `mbr-${role}-${createHash('sha256').update(suffix + userIds.length).digest('hex').slice(0, 10)}@example.com`;
    const [row] = await db.insert(users).values({ email, name: 'Bridge Test', role }).returning();
    userIds.push(row.id);
    return row;
  };
  const moderator = await mkUser('moderator');
  const reporter = await mkUser('user');

  t.after(async () => {
    if (eventIds.length) {
      await db.delete(reports).where(inArray(reports.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length) await db.delete(posts).where(inArray(posts.id, postIds));
    if (accountIds.length) {
      await db.delete(accountTypeClassificationReviews).where(inArray(accountTypeClassificationReviews.accountId, accountIds));
      await db.delete(defaultLocationChangeRequests).where(inArray(defaultLocationChangeRequests.accountId, accountIds));
      await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, accountIds));
    }
    if (payloadIds.length) await db.delete(unprocessedScraperPayloads).where(inArray(unprocessedScraperPayloads.id, payloadIds));
    await db.delete(users).where(inArray(users.id, userIds));
  });

  const mkAccount = async (label: string, values: Partial<typeof socialMediaAccountProfiles.$inferInsert> = {}) => {
    const [row] = await db
      .insert(socialMediaAccountProfiles)
      .values({ accountId: `${label}-${suffix}`, platform: 'instagram', displayName: label, username: `${label}_${suffix}`, ...values })
      .returning();
    accountIds.push(row.id);
    return row;
  };
  const account = await mkAccount('venue', { accountType: 'ORGANIZER_VENUE_EVENT' });

  const mkEvent = async () => {
    const [post] = await db
      .insert(posts)
      .values({ accountId: account.id, platform: 'instagram', content: 'caption', postUrl: `https://example.com/p/${suffix}-${postIds.length}`, publishedAt: new Date('2026-01-01') })
      .returning();
    postIds.push(post.id);
    const [event] = await db.insert(events).values({ eventName: 'Bridge Event', location: 'Somewhere' }).returning();
    eventIds.push(event.id);
    await db.insert(eventPosts).values({ eventId: event.id, postId: post.id });
    const [schedule] = await db
      .insert(schedules)
      .values({
        eventId: event.id,
        eventStartDate: '2030-01-01',
        location: 'Hall',
        locationDetails: { coordinates: { latitude: -6.2, longitude: 106.8 }, formattedAddress: 'Hall, Jakarta', placeId: `place-${suffix}` },
      })
      .returning();
    return { event, schedule };
  };

  const decide = async (queue: ModerationQueue, id: string, extra: Omit<ModerationDecision, 'id' | 'evidenceHash'>, mode: 'validate' | 'apply' = 'apply') => {
    const [item] = await listModerationItems(db, queue, { ids: [id], limit: 1 });
    assert.ok(item, `no pending ${queue} item`);
    const [result] = await runModerationDecisions({ queue, decisions: [{ id, evidenceHash: item.evidenceHash, ...extra }], moderatorId: moderator.id, mode, perRunCap: 5 });
    return result;
  };
  const mkReport = async (eventId: string) => {
    const [row] = await db.insert(reports).values({ eventId, reporterUserId: reporter.id, reason: 'cancelled', details: 'it is off' }).returning();
    return row;
  };
  const reportStatus = async (id: string) => (await db.select().from(reports).where(eq(reports.id, id)))[0];
  const eventRow = async (id: string) => (await db.select().from(events).where(eq(events.id, id)))[0];

  await t.test('a report item carries no reporter identity, and validate writes nothing', async () => {
    const { event } = await mkEvent();
    const report = await mkReport(event.id);
    const [item] = await listModerationItems(db, 'reports', { ids: [event.id], limit: 1 });
    assert.ok(!JSON.stringify(item).includes(reporter.id));
    assert.deepStrictEqual(item.allowedActions, ['dismiss', 'uphold', 'uphold-hide']);
    assert.strictEqual((await decide('reports', event.id, { action: 'uphold-hide' }, 'validate')).outcome, 'eligible');
    assert.strictEqual((await reportStatus(report.id)).status, 'pending');
    assert.strictEqual((await eventRow(event.id)).deletedAt, null);
  });

  await t.test('uphold-hide takes the event down and resolves the report as the moderator', async () => {
    const { event } = await mkEvent();
    const report = await mkReport(event.id);
    assert.strictEqual((await decide('reports', event.id, { action: 'uphold-hide' })).outcome, 'applied');
    const resolved = await reportStatus(report.id);
    assert.strictEqual(resolved.status, 'upheld');
    assert.strictEqual(resolved.resolvedByModeratorId, moderator.id);
    assert.notStrictEqual((await eventRow(event.id)).deletedAt, null);
  });

  await t.test('restore is offered for a hidden event only, and brings it back', async () => {
    const { event } = await mkEvent();
    const report = await mkReport(event.id);
    assert.strictEqual((await decide('reports', event.id, { action: 'restore' })).reason, 'action-not-allowed');
    await db.update(events).set({ deletedAt: new Date() }).where(eq(events.id, event.id));
    assert.strictEqual((await decide('reports', event.id, { action: 'restore' })).outcome, 'applied');
    assert.strictEqual((await eventRow(event.id)).deletedAt, null);
    assert.strictEqual((await reportStatus(report.id)).status, 'dismissed');
  });

  await t.test('a finished event with only cancelled reports is left out; dangerous and personal ones are not', async () => {
    const TODAY = '2030-06-15';
    const onDates = async (start: string, end: string | null, reasons: Array<'cancelled' | 'dangerous' | 'personal'>) => {
      const { event } = await mkEvent();
      await db.update(schedules).set({ eventStartDate: start, eventEndDate: end }).where(eq(schedules.eventId, event.id));
      for (const reason of reasons) await db.insert(reports).values({ eventId: event.id, reporterUserId: reporter.id, reason });
      return event.id;
    };
    const moot = await onDates('2030-06-14', null, ['cancelled', 'cancelled']);
    const personal = await onDates('2030-06-14', null, ['personal']);
    const dangerous = await onDates('2030-06-14', null, ['cancelled', 'dangerous']);
    const endsToday = await onDates('2030-06-01', TODAY, ['cancelled']);
    const upcoming = await onDates('2030-07-01', null, ['cancelled']);
    const unscheduled = await onDates('2030-06-14', null, ['cancelled']);
    await db.delete(schedules).where(eq(schedules.eventId, unscheduled));
    const ids = [moot, personal, dangerous, endsToday, upcoming, unscheduled];

    const listed = await listModerationItems(db, 'reports', { ids, limit: 10, today: TODAY });
    assert.deepStrictEqual(listed.map((item) => item.id).sort(), [personal, dangerous, endsToday, upcoming, unscheduled].sort());
    const leftOut = await listFinishedCancelledReportEventIds(db, TODAY);
    assert.deepStrictEqual(leftOut.filter((id) => ids.includes(id)), [moot]);
    // Its reports are the oldest of these, and it still takes none of the limit.
    assert.strictEqual((await listModerationItems(db, 'reports', { ids, limit: 5, today: TODAY })).length, 5);
    assert.strictEqual((await db.select().from(reports).where(eq(reports.eventId, moot))).every((row) => row.status === 'pending'), true);
    // The day before it finished it is an ordinary item.
    assert.strictEqual((await listModerationItems(db, 'reports', { ids: [moot], limit: 1, today: '2030-06-14' })).length, 1);
  });

  await t.test('a decision for a finished, cancelled-only item is not applied', async () => {
    const { event } = await mkEvent();
    const report = await mkReport(event.id);
    const [item] = await listModerationItems(db, 'reports', { ids: [event.id], limit: 1 });
    await db.update(schedules).set({ eventStartDate: '2020-01-01' }).where(eq(schedules.eventId, event.id));
    const [result] = await runModerationDecisions({
      queue: 'reports',
      decisions: [{ id: event.id, evidenceHash: item.evidenceHash, action: 'uphold-hide' }],
      moderatorId: moderator.id,
      mode: 'apply',
      perRunCap: 5,
    });
    assert.strictEqual(result.reason, 'not-pending');
    assert.strictEqual((await reportStatus(report.id)).status, 'pending');
    assert.strictEqual((await eventRow(event.id)).deletedAt, null);
  });

  await t.test('evidence that changed after the export is refused', async () => {
    const { event } = await mkEvent();
    const report = await mkReport(event.id);
    const [item] = await listModerationItems(db, 'reports', { ids: [event.id], limit: 1 });
    await mkReport(event.id);
    const [result] = await runModerationDecisions({
      queue: 'reports',
      decisions: [{ id: event.id, evidenceHash: item.evidenceHash, action: 'dismiss' }],
      moderatorId: moderator.id,
      mode: 'apply',
      perRunCap: 5,
    });
    assert.strictEqual(result.reason, 'stale-evidence');
    assert.strictEqual((await reportStatus(report.id)).status, 'pending');
  });

  await t.test('a missing location is set only from one of the account own places', async () => {
    const venue = await mkAccount('setme', { accountType: 'ORGANIZER_VENUE_EVENT' });
    const { event, schedule } = await mkEvent();
    const [post] = await db
      .insert(posts)
      .values({ accountId: venue.id, platform: 'instagram', postUrl: `https://example.com/p/${suffix}-set`, publishedAt: new Date('2026-01-02') })
      .returning();
    postIds.push(post.id);
    await db.insert(eventPosts).values({ eventId: event.id, postId: post.id });

    const [item] = await listModerationItems(db, 'default-locations', { ids: [venue.id], limit: 5 });
    assert.deepStrictEqual(item.allowedActions, ['set']);
    const foreign = (await mkEvent()).schedule;
    assert.strictEqual((await decide('default-locations', venue.id, { action: 'set', fromScheduleId: foreign.id })).reason, 'candidate-not-found');
    assert.strictEqual((await decide('default-locations', venue.id, { action: 'set', fromScheduleId: schedule.id }, 'validate')).outcome, 'eligible');

    // The geocoder answer is cached, so the mutation needs no vendor call.
    const location = { coordinates: { latitude: -6.2, longitude: 106.8 }, formattedAddress: 'Hall, Jakarta', placeId: `place-${suffix}` };
    await setCached(buildLocationCacheKey({ kind: 'PLACE_ID', placeId: location.placeId }), 'PLACE_DETAILS', location);
    assert.strictEqual((await decide('default-locations', venue.id, { action: 'set', fromScheduleId: schedule.id })).outcome, 'applied');
    const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, venue.id));
    assert.strictEqual(profile.defaultLocation?.placeId, location.placeId);

    // Correcting a wrong inferred location edits the account and closes the open request.
    await db.update(socialMediaAccountProfiles).set({ defaultLocation: { coordinates: { latitude: 0, longitude: 0 } } }).where(eq(socialMediaAccountProfiles.id, venue.id));
    const [request] = await db
      .insert(defaultLocationChangeRequests)
      .values({ accountId: venue.id, newLocation: { coordinates: { latitude: 0, longitude: 0 } }, status: 'PENDING_REVIEW', changeSource: 'AI_INFERENCE' })
      .returning();
    assert.strictEqual((await decide('default-locations', request.id, { action: 'correct', fromScheduleId: schedule.id })).outcome, 'applied');
    const [corrected] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, venue.id));
    assert.strictEqual(corrected.defaultLocation?.placeId, location.placeId);
    const open = await db.select().from(defaultLocationChangeRequests).where(eq(defaultLocationChangeRequests.id, request.id));
    assert.strictEqual(open[0].status, 'SUPERSEDED');
  });

  await t.test('rejecting an inferred location leaves the account untouched', async () => {
    const venue = await mkAccount('reject', { accountType: 'ORGANIZER_VENUE_EVENT' });
    const [request] = await db
      .insert(defaultLocationChangeRequests)
      .values({ accountId: venue.id, newLocation: { coordinates: { latitude: 1, longitude: 2 } }, status: 'AWAITING_APPROVAL', changeSource: 'AI_INFERENCE' })
      .returning();
    assert.strictEqual((await decide('default-locations', request.id, { action: 'reject' })).outcome, 'applied');
    const [after] = await db.select().from(defaultLocationChangeRequests).where(eq(defaultLocationChangeRequests.id, request.id));
    assert.strictEqual(after.status, 'REJECTED');
    const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, venue.id));
    assert.strictEqual(profile.defaultLocation, null);
  });

  await t.test('classify confirms the type and does not leave a scrape marked as running', async () => {
    const target = await mkAccount('classify');
    const [review] = await db.insert(accountTypeClassificationReviews).values({ accountId: target.id, failureReason: 'low confidence' }).returning();
    assert.strictEqual((await decide('account-types', review.id, { action: 'classify', accountType: 'ORGANIZER_VENUE_EVENT' })).outcome, 'applied');
    const [profile] = await db.select().from(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, target.id));
    assert.strictEqual(profile.accountType, 'ORGANIZER_VENUE_EVENT');
    assert.strictEqual(profile.accountTypeStatus, 'CONFIRMED');
    assert.strictEqual(profile.scrapeTriggeredAt, null);
  });

  await t.test('ghost-posts lists only posts that hold nothing, profile pages first, with no action', async () => {
    const base = { accountId: account.id, platform: 'instagram', content: '', publishedAt: new Date('2026-01-02') };
    const rows = await db
      .insert(posts)
      .values([
        { ...base, postUrl: `https://www.instagram.com/p/${suffix}-empty/` },
        { ...base, postUrl: `https://www.instagram.com/${suffix}_profile`, publishedAt: new Date('2026-01-03') },
        { ...base, postUrl: `https://www.instagram.com/${suffix}_flyer`, imageUrl: 'https://example.com/f.jpg' },
        { ...base, postUrl: `https://www.instagram.com/${suffix}_cleared`, content: null },
      ])
      .returning();
    postIds.push(...rows.map((r) => r.id));

    const items = await listModerationItems(db, 'ghost-posts', { ids: rows.map((r) => r.id), limit: 10 });

    assert.deepStrictEqual(
      items.map((i) => [i.id, i.evidence.kind, i.evidence.events, i.allowedActions.length]),
      [
        [rows[1].id, 'profile-page', 0, 0],
        [rows[0].id, 'empty-permalink', 0, 0],
      ]
    );
  });

  await t.test('delete soft-deletes a payload, and the run cap holds', async () => {
    const rows = await db
      .insert(unprocessedScraperPayloads)
      .values([1, 2].map((n) => ({ rawPayload: { n }, validationError: [], context: { source: 'apify', note: suffix } })))
      .returning();
    payloadIds.push(...rows.map((r) => r.id));
    const items = await listModerationItems(db, 'unprocessed-payloads', { ids: payloadIds, limit: 5 });
    const results = await runModerationDecisions({
      queue: 'unprocessed-payloads',
      decisions: items.map((i) => ({ id: i.id, evidenceHash: i.evidenceHash, action: 'delete' as const })),
      moderatorId: moderator.id,
      mode: 'apply',
      perRunCap: 1,
    });
    assert.deepStrictEqual(results.map((r) => r.reason ?? r.outcome), ['applied', 'per-run-cap']);
    const after = await db.select().from(unprocessedScraperPayloads).where(inArray(unprocessedScraperPayloads.id, payloadIds));
    assert.strictEqual(after.filter((r) => r.deletedAt !== null).length, 1);
  });
});
