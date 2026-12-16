import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../../db/client.js';
import { setSendSqsMessage, sendSqsMessage } from '../aws/send-sqs-message.js';
import {
  callGeminiSeam,
  markPostExtractedSeam,
  processAiJob,
  setCallGeminiSeam,
  setMarkPostExtractedSeam,
} from './process-ai-job.js';
import { resolveLocationSeam, setResolveLocationSeam } from './resolve-account-and-locations.js';

// Story 11.23 (AD-62): the tier merge through the single-pass path of processAiJob, with a stub model (no real call, no geocoder).
// Off (default): the stored result is what it was before the story and one decision line is logged. On: one merged event with its tiers.

process.env.DATA_INGESTION_INLINE_FALLBACK_ENABLED = 'false';
process.env.BLUR_FACES_BEFORE_AI = 'false';

const mainAnswer = JSON.stringify({
  isEvent: true,
  groupingReason: 'separate-events',
  events: [
    {
      eventName: 'City Run - 3K Fun Run',
      types: ['COMPETITION'],
      categories: ['SPORTS_AND_FITNESS'],
      location: 'Field A',
      schedules: [{ isMainSchedule: true, eventStartDate: '2027-03-01', location: 'Field A', ticketPrice: 'Rp 100.000' }],
      confidenceScore: 0.9,
    },
    {
      eventName: 'City Run - 5K Race',
      types: ['COMPETITION'],
      categories: ['SPORTS_AND_FITNESS'],
      location: 'Field A',
      schedules: [{ isMainSchedule: true, eventStartDate: '2027-03-01', location: 'Field A', ticketPrice: 'Rp 150.000' }],
      confidenceScore: 0.9,
    },
  ],
});

// The post-extraction call (arm X): the naming and mode of each event; its tier call returns no options.
const armXAnswer = JSON.stringify({
  locations: [],
  events: [
    { event: 'City Run - 3K Fun Run', coreEventName: 'City Run', activityType: 'NONE', registrationAudience: 'PUBLIC', participationMode: 'move' },
    { event: 'City Run - 5K Race', coreEventName: 'City Run', activityType: 'NONE', registrationAudience: 'PUBLIC', participationMode: 'compete' },
  ],
});

test('processAiJob: the tier merge in shadow mode (off) and switched on', async (t) => {
  const originalGemini = callGeminiSeam;
  const originalMark = markPostExtractedSeam;
  const originalLocation = resolveLocationSeam;
  const originalSend = sendSqsMessage;
  const originalEnv = { queue: process.env.DATA_INGESTION_QUEUE_URL, merge: process.env.TIER_MERGE_ENABLED };
  const suffix = Date.now().toString();
  const [profile] = await db
    .insert(socialMediaAccountProfiles)
    .values({ accountId: 'tm-' + suffix, platform: 'instagram', username: 'tm_' + suffix, displayName: 'Tier Merge Fixture' })
    .returning();

  t.after(async () => {
    setCallGeminiSeam(originalGemini);
    setMarkPostExtractedSeam(originalMark);
    setResolveLocationSeam(originalLocation);
    setSendSqsMessage(originalSend);
    for (const [key, value] of [
      ['DATA_INGESTION_QUEUE_URL', originalEnv.queue],
      ['TIER_MERGE_ENABLED', originalEnv.merge],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
  });

  const run = async (switchValue: string | undefined, postId: string) => {
    process.env.DATA_INGESTION_QUEUE_URL = 'https://sqs.mock-queue-url';
    if (switchValue === undefined) delete process.env.TIER_MERGE_ENABLED;
    else process.env.TIER_MERGE_ENABLED = switchValue;
    const requests: Array<'main' | 'post'> = [];
    const messages: any[] = [];
    const info: string[] = [];
    t.mock.method(console, 'info', (line: string) => info.push(String(line)));
    t.mock.method(console, 'warn', () => {});
    setCallGeminiSeam(async (request: any) => {
      const contents = Array.isArray(request.contents) ? '' : String(request.contents);
      // The post-extraction requests are text-only: arm X starts with the caption, the tier request with the event list.
      if (!contents.startsWith('Post caption:') && !contents.startsWith('Events of this post:')) {
        requests.push('main');
        return { text: mainAnswer };
      }
      requests.push('post');
      return { text: contents.startsWith('Post caption:') ? armXAnswer : '{"options":[]}' };
    });
    setMarkPostExtractedSeam(async () => ({}) as any);
    setResolveLocationSeam(async () => {
      throw new Error('no geocoder in this test');
    });
    setSendSqsMessage(async (_queue, body) => {
      messages.push(JSON.parse(body));
    });
    await processAiJob({
      postId,
      accountId: profile.id,
      content: 'Caption with price Rp 100.000 and Rp 150.000',
      postUrl: `https://test.example/p/${postId}`,
      publishedAt: '2026-11-01T00:00:00.000Z',
    });
    (console.info as any).mock.restore();
    (console.warn as any).mock.restore();
    return { requests, messages, line: info.find((l) => l.startsWith('[tierMerge]')) };
  };

  await t.test('switch unset (off): two events are stored as before, three requests, one shadow line', async () => {
    const out = await run(undefined, '00000000-0000-4000-8000-0000000023a1');
    assert.deepStrictEqual(out.requests, ['main', 'post', 'post']);
    assert.strictEqual(out.messages.length, 2);
    assert.deepStrictEqual(out.messages.map((m) => m.eventName), ['City Run - 3K Fun Run', 'City Run - 5K Race']);
    assert.deepStrictEqual(out.messages.map((m) => m.participationMode), ['move', 'compete']);
    assert.ok(out.messages.every((m) => m.eventTiers === undefined));
    // AC 12: the stored result is what the model and the post-extraction call returned, event by event (nothing merged, nothing added or dropped).
    assert.deepStrictEqual(out.messages.map((m) => m.schedules.map((s: any) => s.ticketPrice)), [['Rp 100.000'], ['Rp 150.000']]);
    assert.deepStrictEqual(out.messages.map((m) => m.schedules.length), [1, 1]);
    assert.deepStrictEqual(out.messages.map((m) => m.confidenceScore), [0.9, 0.9]);
    assert.deepStrictEqual(out.messages.map((m) => m.categories), [['SPORTS_AND_FITNESS'], ['SPORTS_AND_FITNESS']]);
    assert.ok(out.line?.includes('switch=off decision=merge failed=none events=2'), out.line);
  });

  await t.test('switch "true": one merged event with its tiers is enqueued, same three requests, one line', async () => {
    const out = await run('true', '00000000-0000-4000-8000-0000000023a2');
    assert.deepStrictEqual(out.requests, ['main', 'post', 'post']);
    assert.strictEqual(out.messages.length, 1);
    const [message] = out.messages;
    assert.strictEqual(message.eventName, 'City Run');
    assert.strictEqual(message.schedules.length, 2);
    assert.deepStrictEqual(message.eventTiers.map((tier: any) => [tier.label, tier.kind, tier.audience, tier.price]), [
      ['3K Fun Run', 'VARIANT', 'PUBLIC', 100000],
      ['5K Race', 'VARIANT', 'PUBLIC', 150000],
    ]);
    assert.ok(message.eventTiers.every((tier: any) => tier.lowConfidence === false));
    assert.strictEqual(message.participationMode, 'move');
    assert.ok(out.line?.includes('switch=on decision=merge failed=none events=2'), out.line);
  });

  await t.test('any other value of the switch is off', async () => {
    const out = await run('TRUE', '00000000-0000-4000-8000-0000000023a3');
    assert.strictEqual(out.messages.length, 2);
    assert.ok(out.line?.includes('switch=off'));
  });
});
