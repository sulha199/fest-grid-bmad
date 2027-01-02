import test from 'node:test';
import * as assert from 'node:assert';
import { db } from '../../db/client.js';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { buildReextractionPreview } from './build-reextraction-preview.js';

// Story 12.2 (AC 10 (b), AC 6) -- the re-extract preview carries a decoded QR link as a draft Apply stores without reading an image. Fictional URLs.

const QR_URL = 'https://tickets.example.org/fun-run';

const rawEvent = (name: string): GeminiEventPayload => ({
  eventName: name,
  types: ['OTHER'],
  categories: ['OTHER'],
  schedules: [{ isMainSchedule: true, eventStartDate: '2031-03-01', title: 'Day' }],
  confidenceScore: 0.9,
});

async function preview(events: GeminiEventPayload[], decodedQrPayloads?: string[]) {
  return buildReextractionPreview({
    executor: db,
    payload: { events, groupingReason: 'single-event' },
    message: { postId: '00000000-0000-0000-0000-000000000002', accountId: '', content: 'Fun run', postUrl: 'https://instagram.com/p/x', publishedAt: '2031-01-01T00:00:00Z' } as never,
    postStored: false,
    rescraped: false,
    maxEvents: 10,
    tierMergeEnabled: false,
    imagesAvailable: 1,
    imagesSent: 1,
    decodedQrPayloads,
  });
}

test('a one-event preview shows the decoded link as a QR option with its host only, and stores the draft for Apply', async () => {
  const result = await preview([rawEvent('Preview QR One')], [QR_URL, 'WIFI:T:WPA;S:Home;P:secret;;', '000201payment']);
  assert.deepStrictEqual(
    (result.events[0].registrationOptions ?? []).map((o) => [o.type, o.label, o.destinationHost, o.source, o.lowConfidence]),
    [['LINK', null, 'tickets.example.org', 'QR', true]]
  );
  assert.deepStrictEqual(result.extracted?.registrationOptions, [[{ type: 'LINK', url: QR_URL, label: null, source: 'QR', lowConfidence: true }]]);
  const stored = JSON.stringify(result.extracted);
  assert.ok(!stored.includes('WIFI') && !stored.includes('000201'), 'a payload that is not an option is never stored');
});

test('a two-event preview attaches no QR option, and without payloads nothing changes', async () => {
  const two = await preview([rawEvent('Preview QR A'), rawEvent('Preview QR B')], [QR_URL]);
  assert.ok(two.events.every((e) => (e.registrationOptions ?? []).length === 0));
  const none = await preview([rawEvent('Preview QR None')]);
  assert.ok((none.events[0].registrationOptions ?? []).length === 0);
});
