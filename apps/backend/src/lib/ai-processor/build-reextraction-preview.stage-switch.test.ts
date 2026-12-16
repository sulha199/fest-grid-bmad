import test from 'node:test';
import * as assert from 'node:assert';
import { db } from '../../db/client.js';
import type { GeminiEventPayload } from '@festgrid/domain/events';
import { buildReextractionPreview } from './build-reextraction-preview.js';

// Story 11.4 (AC 16, 19; review round 2): the re-extract preview reads the stage switch as Apply does, so the flags the moderator
// approves are the ones Apply stores. Fictional data; the preview writes nothing.

const event: GeminiEventPayload = {
  eventName: 'Stage Switch Preview Event',
  types: ['OTHER'],
  categories: ['OTHER'],
  confidenceScore: 0.9,
  schedules: [
    { isMainSchedule: true, eventStartDate: '2031-04-01', title: 'Day A', stage: 'preparation' },
    { isMainSchedule: true, eventStartDate: '2031-04-10', title: 'Day B', stage: 'event' },
  ],
};

async function preview(stageWritesEnabled: boolean | undefined, source: GeminiEventPayload = event) {
  const result = await buildReextractionPreview({
    executor: db,
    payload: { events: [source], groupingReason: 'single-event' },
    message: { postId: '00000000-0000-0000-0000-000000000002', accountId: '', content: 'caption', postUrl: 'https://instagram.com/p/x', publishedAt: '2031-01-01T00:00:00Z' } as never,
    postStored: false,
    rescraped: false,
    maxEvents: 10,
    imagesAvailable: 1,
    imagesSent: 1,
    stageWritesEnabled,
  });
  return result.events[0].schedules.map((s) => [s.title, s.isMain]);
}

test('the preview shows the stages Apply would write when the switch is on, and `event` for every row when it is off', async () => {
  // Off: every row is `event` (what is stored), so the earliest row is the main one.
  assert.deepStrictEqual(await preview(false), [['Day A', true], ['Day B', false]]);
  // On: the model's stages count, so the `event` row is the main one (the same flags Apply stores).
  assert.deepStrictEqual(await preview(true), [['Day A', false], ['Day B', true]]);
});

test('the preview reads the same environment switch as Apply when none is passed', async () => {
  const original = process.env.STAGE_WRITES_ENABLED;
  try {
    process.env.STAGE_WRITES_ENABLED = 'true';
    assert.deepStrictEqual(await preview(undefined), await preview(true));
    delete process.env.STAGE_WRITES_ENABLED;
    assert.deepStrictEqual(await preview(undefined), await preview(false));
  } finally {
    if (original === undefined) delete process.env.STAGE_WRITES_ENABLED;
    else process.env.STAGE_WRITES_ENABLED = original;
  }
});

test('AC 13 (Task 6.3): the preview ignores the model isMainSchedule: every true shows the same flags as every false', async () => {
  const withMain = (value: boolean): GeminiEventPayload => ({ ...event, schedules: event.schedules.map((schedule) => ({ ...schedule, isMainSchedule: value })) });
  for (const stageSwitch of [false, true]) {
    assert.deepStrictEqual(await preview(stageSwitch, withMain(true)), await preview(stageSwitch, withMain(false)));
  }
});
