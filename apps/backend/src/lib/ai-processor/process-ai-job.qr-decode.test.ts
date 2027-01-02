import test from 'node:test';
import * as assert from 'node:assert';
import { db } from '../../db/client.js';
import { socialMediaAccountProfiles, subscriptions, users, posts } from '@festgrid/database';
import { inArray } from 'drizzle-orm';
import {
  processAiJob,
  setCallGeminiSeam,
  callGeminiSeam,
  setMarkPostExtractedSeam,
  markPostExtractedSeam,
  setRehostPostImageSeam,
  rehostPostImageSeam,
  setBackfillAccountProfileAndInferDefaultLocationSeam,
  backfillAccountProfileAndInferDefaultLocationSeam,
} from './process-ai-job.js';
import { setResolveLocationSeam, resolveLocationSeam } from './resolve-account-and-locations.js';
import { setSendSqsMessage, sendSqsMessage } from '../aws/send-sqs-message.js';
import { setDetectAndBlurFacesSeam, detectAndBlurFacesSeam } from './detect-and-blur-faces.js';
import { setUploadFaceBlurThumbnailSeam, uploadFaceBlurThumbnailSeam } from './upload-face-blur-thumbnail.js';
import { setBackfillFaceDetectionAuditResultSeam, backfillFaceDetectionAuditResultSeam } from './backfill-face-detection-audit-result.js';
import { setDecodeQrCodesSeam, decodeQrCodesSeam } from './decode-qr-codes.js';
import { type GeminiExtractionPayload } from '@festgrid/domain';
import { type ProcessingJobMessage } from '@festgrid/domain/posts';

// Story 12.2 (AC 2, 5, 6, 10 (a), AC 9 wiring) -- end to end through processAiJob with every seam: a stubbed decoder, a stubbed Gemini, a fake image
// fetch. One event gets the decoded link as a QR option; two events get none; the switch off never touches the decoder.
process.env.DATA_INGESTION_INLINE_FALLBACK_ENABLED = 'false';
process.env.BLUR_FACES_BEFORE_AI = 'false';

const QR_URL = 'https://tickets.example.org/fun-run';

function payload(eventNames: string[]): GeminiExtractionPayload {
  return {
    isEvent: true,
    hasFaceImage: false,
    events: eventNames.map((eventName, i) => ({
      eventName,
      types: ['PERFORMANCE'],
      categories: ['MUSIC'],
      schedules: [{ isMainSchedule: false, eventStartDate: `2031-11-0${i + 1}`, title: 'Day 1' }],
      confidenceScore: 0.9,
    })),
  };
}

test('processAiJob QR decode wiring (Story 12.2)', async (t) => {
  const original = {
    queue: process.env.DATA_INGESTION_QUEUE_URL,
    qr: process.env.QR_DECODE_ENABLED,
    gemini: callGeminiSeam,
    mark: markPostExtractedSeam,
    rehost: rehostPostImageSeam,
    backfill: backfillAccountProfileAndInferDefaultLocationSeam,
    location: resolveLocationSeam,
    sqs: sendSqsMessage,
    blur: detectAndBlurFacesSeam,
    thumb: uploadFaceBlurThumbnailSeam,
    audit: backfillFaceDetectionAuditResultSeam,
    decode: decodeQrCodesSeam,
    fetch: globalThis.fetch,
  };
  const [user] = await db.select().from(users).limit(1);
  assert.ok(user, 'Must have at least one seeded user');
  const profileIds: string[] = [];
  const postIds: string[] = [];

  async function makePost(): Promise<{ postId: string; accountId: string }> {
    const suffix = Date.now() + '-' + Math.random().toString(36).slice(2);
    const [profile] = await db
      .insert(socialMediaAccountProfiles)
      .values({ accountId: 'platform-acc-qr-' + suffix, platform: 'instagram', displayName: 'QR Test Account', username: 'qr_test_' + suffix })
      .returning();
    profileIds.push(profile.id);
    await db.insert(subscriptions).values({ userId: user.id, accountId: profile.id, isNewlyAdded: true });
    const [post] = await db
      .insert(posts)
      .values({ accountId: profile.id, platform: 'instagram', postUrl: 'https://www.instagram.com/p/qr-' + suffix + '/', publishedAt: new Date('2026-10-03T10:00:00Z') })
      .returning();
    postIds.push(post.id);
    return { postId: post.id, accountId: profile.id };
  }

  const restore = () => {
    setCallGeminiSeam(original.gemini);
    setMarkPostExtractedSeam(original.mark);
    setRehostPostImageSeam(original.rehost);
    setBackfillAccountProfileAndInferDefaultLocationSeam(original.backfill);
    setResolveLocationSeam(original.location);
    setSendSqsMessage(original.sqs);
    setDetectAndBlurFacesSeam(original.blur);
    setUploadFaceBlurThumbnailSeam(original.thumb);
    setBackfillFaceDetectionAuditResultSeam(original.audit);
    setDecodeQrCodesSeam(original.decode);
    globalThis.fetch = original.fetch;
    if (original.qr === undefined) delete process.env.QR_DECODE_ENABLED;
    else process.env.QR_DECODE_ENABLED = original.qr;
  };

  t.after(async () => {
    if (postIds.length > 0) await db.delete(posts).where(inArray(posts.id, postIds));
    if (profileIds.length > 0) {
      await db.delete(subscriptions).where(inArray(subscriptions.accountId, profileIds));
      await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, profileIds));
    }
    process.env.DATA_INGESTION_QUEUE_URL = original.queue;
    restore();
  });

  let sent: any[] = [];
  let decodeCalls = 0;
  t.beforeEach(() => {
    sent = [];
    decodeCalls = 0;
    process.env.DATA_INGESTION_QUEUE_URL = 'https://sqs.mock-qr-url';
    setBackfillAccountProfileAndInferDefaultLocationSeam(async () => {});
    setSendSqsMessage(async (_queueUrl, body) => {
      sent.push(JSON.parse(body));
    });
    setMarkPostExtractedSeam(async () => ({}) as any);
    setResolveLocationSeam(async () => ({ location: undefined }) as any);
    setRehostPostImageSeam(async () => 'https://cdn.test.com/posts/full-mock');
    setUploadFaceBlurThumbnailSeam(async () => null);
    setBackfillFaceDetectionAuditResultSeam(async () => {});
    setDecodeQrCodesSeam(async () => {
      decodeCalls += 1;
      return { payloads: [QR_URL, 'tel:+6281234567890', '000201payment'], status: 'ok' };
    });
    globalThis.fetch = (async () => ({
      ok: true,
      headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/jpeg' : null) },
      arrayBuffer: async () => Buffer.from('qr-poster-bytes'),
    })) as any;
  });
  t.afterEach(restore);

  async function run(eventNames: string[], qrEnabled: boolean) {
    const { postId, accountId } = await makePost();
    if (qrEnabled) process.env.QR_DECODE_ENABLED = 'true';
    else delete process.env.QR_DECODE_ENABLED;
    setCallGeminiSeam(async () => ({ text: JSON.stringify(payload(eventNames)) }));
    const message: ProcessingJobMessage = {
      postId,
      accountId,
      content: 'Fun run. Register with the code on the poster.',
      imageUrl: 'https://test.example/poster.jpg',
      postUrl: 'https://www.instagram.com/p/qr-wiring/',
      publishedAt: '2026-10-03T10:00:00Z',
    };
    await processAiJob(message);
  }

  await t.test('switch on, one event: the decoded link is a low-confidence QR option; payment and tel: payloads add nothing', async () => {
    await run(['QR One Event'], true);
    assert.strictEqual(decodeCalls, 1);
    assert.strictEqual(sent.length, 1);
    assert.deepStrictEqual(sent[0].registrationOptions, [{ type: 'LINK', url: QR_URL, label: null, source: 'QR', lowConfidence: true }]);
    assert.ok(!JSON.stringify(sent[0]).includes('000201'), 'a payment payload is never carried');
  });

  await t.test('switch on, two events: the decoder runs but no event gets an option', async () => {
    await run(['QR Event A', 'QR Event B'], true);
    assert.strictEqual(sent.length, 2);
    assert.ok(sent.every((message) => message.registrationOptions === undefined));
  });

  await t.test('switch off: the decoder is never called and the message has no QR option', async () => {
    await run(['QR Off Event'], false);
    assert.strictEqual(decodeCalls, 0);
    assert.strictEqual(sent.length, 1);
    assert.strictEqual(sent[0].registrationOptions, undefined);
  });
});
