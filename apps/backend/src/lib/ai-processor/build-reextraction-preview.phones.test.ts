import test from 'node:test';
import * as assert from 'node:assert';
import { db } from '../../db/client.js';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { buildReextractionPreview } from './build-reextraction-preview.js';

// Story 12.8 (AC 7, AD-40) -- the re-extract preview shows a registration phone masked, and what it stores for Apply holds no number.
// Fictional number (+62 8xx).

const CAPTION = 'Pendaftaran: 0812-0000-0041 atau https://wa.me/6281200000042';

const rawEvent = (name: string): GeminiEventPayload => ({
  eventName: name,
  types: ['OTHER'],
  categories: ['OTHER'],
  schedules: [{ isMainSchedule: true, eventStartDate: '2031-03-01', title: 'Day, info 0812-0000-0041' }],
  confidenceScore: 0.9,
  description: 'Daftar lewat 0812-0000-0041',
  contactInfo: 'Kantor (021) 555-0100, panitia 0812-0000-0041',
});

async function preview(events: GeminiEventPayload[], tierMergeEnabled = false, postTitle?: string) {
  return buildReextractionPreview({
    executor: db,
    payload: { events, groupingReason: 'single-event', postTitle },
    message: { postId: '00000000-0000-0000-0000-000000000001', accountId: '', content: CAPTION, postUrl: 'https://instagram.com/p/x', publishedAt: '2031-01-01T00:00:00Z' } as never,
    postStored: false,
    rescraped: false,
    maxEvents: 10,
    tierMergeEnabled,
    imagesAvailable: 1,
    imagesSent: 1,
  });
}

test('the preview of a one-event post shows masked phones; its stored copy holds no number', async () => {
  const result = await preview([rawEvent('Preview Phone One')]);
  const [event] = result.events;
  assert.deepStrictEqual(
    (event.registrationOptions ?? []).map((o) => [o.type, o.label, o.destinationHost, o.maskedPhone]).sort(),
    [
      ['PHONE', 'Register', null, '+62 8** **** 41'],
      ['WHATSAPP', 'Register', null, '+62 8** **** 42'],
    ]
  );
  const stored = JSON.stringify(result.extracted);
  assert.ok(!/0812|81200000|\+62|wa\.me/.test(stored), 'no number in the stored result');
  assert.deepStrictEqual(result.extracted?.registrationOptions, [[]], 'the stored drafts are the non-phone ones only');
  assert.strictEqual(result.extracted?.events[0].description, 'Daftar lewat [removed]');
  assert.strictEqual(result.extracted?.events[0].contactInfo, 'Kantor (021) 555-0100, panitia [removed]');
  assert.strictEqual(result.extracted?.events[0].schedules[0].title, 'Day, info [removed]');
  assert.ok(!/0812|81200000/.test(JSON.stringify(result.events.map((e) => e.registrationOptions))), 'no number in the shown options');
});

test('a two-event post shows no phone option and still stores scrubbed events', async () => {
  const result = await preview([rawEvent('Preview Phone A'), rawEvent('Preview Phone B')]);
  assert.ok(result.events.every((e) => (e.registrationOptions ?? []).length === 0));
  assert.ok(!/0812|81200000|\+62/.test(JSON.stringify(result.extracted)));
});

// Review round 1 (Story 12.8, AC 3 vs AC 7): the count is the one ingest uses after the tier merge, so a post the merge joins into one event shows
// the masked phone the real ingest stores. Two events that merge (same series, one place and date, different distances); the preview's own events stay two.
const tierEvent = (name: string, mode: string): GeminiEventPayload => ({
  ...rawEvent(name),
  participationMode: mode as never,
  schedules: [{ isMainSchedule: true, stage: 'event', eventStartDate: '2031-03-01', title: 'Day', location: 'Quokka Field Number Seven', ticketPrice: 'Rp 150.000' }],
});

test('two events a switched-on tier merge joins into one show the phone as ingest stores it; switched off they show none', async () => {
  const pair = () => [tierEvent('Zebra Festival - 3K Fun Run', 'move'), tierEvent('Zebra Festival - 5K Race', 'compete')];
  const on = await preview(pair(), true);
  assert.strictEqual(on.events.length, 2, 'the preview does not merge');
  assert.ok(on.events.some((e) => (e.registrationOptions ?? []).length === 2), 'one event of the pair carries the masked phones');
  const off = await preview(pair(), false);
  assert.ok(off.events.every((e) => (e.registrationOptions ?? []).length === 0));
});

// Review round 2 (Story 12.8, AC 7, AC 11): model text outside the event fields, and the count Apply reuses.
test('the stored post title is scrubbed, a link that carries a number is dropped, and the count is stored for Apply', async () => {
  const event = { ...rawEvent('Preview Phone Title'), organizerHandle: '@panitia08120000043', links: [{ url: 'https://wa.me/6281200000044' }, { url: 'https://example.com/daftar', label: 'CP 0812-0000-0041' }] };
  const result = await preview([event], false, 'Lomba lari, info 0812-0000-0041');
  assert.strictEqual(result.extracted?.postTitle, 'Lomba lari, info [removed]');
  assert.strictEqual(result.extracted?.postEventCount, 1);
  assert.strictEqual(result.extracted?.events[0].organizerHandle, '[removed]');
  assert.deepStrictEqual(result.extracted?.events[0].links, [{ url: 'https://example.com/daftar', label: 'CP [removed]' }]);
  assert.ok(!/0812|81200000/.test(JSON.stringify(result.extracted)));
});

test('contactInfo of the stored copy loses a mobile number the detector dropped (a payment cue), and keeps the landline', async () => {
  const dropped = { ...rawEvent('Preview Phone Dropped'), contactInfo: 'Dana 0813-0000-0045, kantor (021) 555-0100' };
  const result = await preview([dropped]);
  assert.strictEqual(result.extracted?.events[0].contactInfo, 'Dana [removed], kantor (021) 555-0100');
});

// Review round 3: the title is scrubbed first and cut afterwards, so a number that straddles the 200-character cut is not left as a prefix.
test('a number that straddles the 200-character title cut is removed, not cut in half', async () => {
  const title = `${'x'.repeat(192)} 0812-0000-0041 end`;
  const result = await preview([rawEvent('Preview Phone Cut')], false, title);
  const stored = result.extracted?.postTitle ?? '';
  assert.ok(stored.length <= 200);
  assert.ok(!/0812|0000|-00/.test(stored), stored);
});
