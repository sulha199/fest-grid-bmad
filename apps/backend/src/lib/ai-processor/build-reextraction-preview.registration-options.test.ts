import test from 'node:test';
import * as assert from 'node:assert';
import { count } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { eventPosts, events, posts, registrationOptions, schedules } from '@festgrid/database';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { buildReextractionPreview } from './build-reextraction-preview.js';

// Story 12.1 (AD-40, AC6) -- the re-extract preview shows the options the extraction would store, write-free, host only, masked phone null.

const CAPTION = 'Pendaftaran: https://forms.gle/PreviewSecretPath?token=abc dan beli di tiket.com/e/9';

const rawEvent = (links: GeminiEventPayload['links']): GeminiEventPayload => ({
  eventName: 'Preview RO ' + Date.now(),
  types: ['OTHER'],
  categories: ['OTHER'],
  schedules: [{ isMainSchedule: true, eventStartDate: '2031-03-01', title: 'Day' }],
  confidenceScore: 0.9,
  links,
});

async function rowCounts() {
  const tables = { events, schedules, posts, eventPosts, registrationOptions };
  const out: Record<string, number> = {};
  for (const [name, table] of Object.entries(tables)) {
    const [row] = await db.select({ n: count() }).from(table);
    out[name] = row.n;
  }
  return out;
}

test('buildReextractionPreview carries registration options, write-free', async () => {
  const payload = {
    events: [
      rawEvent([
        { url: 'https://forms.gle/PreviewSecretPath?token=abc', label: 'Daftar' }, // in the caption
        { url: 'https://tally.so/only-in-the-image' }, // not in the caption
        { url: 'https://wa.me/000', label: 'Daftar' }, // a number: never an option
        { url: 'https://instagram.com/acme' }, // not a registration link
      ]),
      rawEvent(undefined),
    ],
    groupingReason: 'single-event',
  };
  const before = await rowCounts();
  const result = await buildReextractionPreview({
    executor: db,
    payload,
    message: { postId: '00000000-0000-0000-0000-000000000001', accountId: '', content: CAPTION, postUrl: 'https://instagram.com/p/x', publishedAt: '2031-01-01T00:00:00Z' } as never,
    postStored: false,
    rescraped: false,
    maxEvents: 10,
    imagesAvailable: 1,
    imagesSent: 1,
  });
  assert.deepStrictEqual(await rowCounts(), before, 'the preview writes nothing');

  const [withLinks, withoutLinks] = result.events;
  assert.deepStrictEqual(withLinks.registrationOptions, [
    { type: 'LINK', label: 'Daftar', destinationHost: 'forms.gle', maskedPhone: null, source: 'CAPTION', lowConfidence: false },
    { type: 'LINK', label: null, destinationHost: 'tally.so', maskedPhone: null, source: 'IMAGE', lowConfidence: true },
  ]);
  assert.deepStrictEqual(withoutLinks.registrationOptions, []);
  const shown = JSON.stringify(result.events.map((e) => e.registrationOptions));
  assert.ok(!/PreviewSecretPath|token=|https?:|wa\.me|\d{6,}/.test(shown), 'no URL, path or number in the shown options');

  // What Apply needs: the drafts, index-aligned with `extracted.events`, and no phone key anywhere.
  const stored = result.extracted?.registrationOptions;
  assert.strictEqual(stored?.length, 2);
  assert.deepStrictEqual(stored?.[0].map((d) => [d.url, d.source]), [
    ['https://forms.gle/PreviewSecretPath?token=abc', 'CAPTION'],
    ['https://tally.so/only-in-the-image', 'IMAGE'],
  ]);
  assert.deepStrictEqual(stored?.[1], []);
  assert.ok(!/phone/i.test(JSON.stringify(result.extracted?.registrationOptions)));
  assert.ok(!JSON.stringify(result.extracted).includes('Pendaftaran'), 'the caption itself is never kept');
});
