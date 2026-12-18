import test from 'node:test';
import assert from 'node:assert/strict';
import { POST_CALL_S_SYSTEM, POST_CALL_TIER_SYSTEM, POST_CALL_X_SYSTEM } from '../ai-processor/post-extraction-prompts.js';
import { FakeLocalModelReader, LocalModelError, type LocalModelRequest } from './local-model-reader.js';
import { readPost, type ReadPostInput } from './read-post.js';

// Made-up fixtures only: fictional names, a fictional caption, no URL.
const MAIN_SYSTEM = 'MAIN-SYSTEM-TEXT';
const POST_ID = '00000000-0000-4000-8000-0000000000aa';
const CAPTION = 'Fictional caption: Gratis entry for Zork Fest';

const eventPayload = (name: string, date: string, extra: Record<string, unknown> = {}) => ({
  eventName: name,
  types: ['FESTIVAL'],
  categories: ['OTHER'],
  confidenceScore: 0.9,
  location: 'Nowhere Hall',
  schedules: [{ isMainSchedule: true, eventStartDate: date, title: 'Day one', performers: ['Alpha Band'] }],
  ...extra,
});

const builtRequest = (contents: unknown, aiImageInput = 'blurred', overCapSlides = 0) =>
  async () =>
    ({
      request: { contents, systemInstruction: MAIN_SYSTEM, responseSchema: { type: 'OBJECT' }, responseMimeType: 'application/json' },
      aiImageInput,
      imagesAvailable: 2,
      imagesSent: 1,
      imageOutcomes: { cover: 'READ', slides: [], overCapSlides },
    }) as never;

const withImage = [{ text: 'wrapped caption' }, { inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }];

function baseInput(reader: FakeLocalModelReader, extra: Partial<ReadPostInput> = {}): ReadPostInput {
  return {
    post: { id: POST_ID, content: CAPTION, imageUrl: null, additionalImageUrls: [], coverExpiresAt: null, publishedAt: '2031-01-01T00:00:00.000Z', curator: false },
    storedEvents: [{ id: 'e1', eventName: 'Zork Fest', startDates: ['2031-03-01'], deleted: false, priceTexts: ['Stored 25k'] }],
    reader,
    now: new Date('2031-01-02T00:00:00.000Z'),
    maxEvents: 10,
    maxCarouselImages: 3,
    buildRequest: builtRequest(withImage),
    ...extra,
  };
}

function answerFor(events: unknown[], namingByEvent = true) {
  return (request: LocalModelRequest): string => {
    if (request.systemInstruction === MAIN_SYSTEM) return JSON.stringify({ isEvent: true, events });
    if (request.systemInstruction === POST_CALL_S_SYSTEM) return JSON.stringify({ locations: [], options: [], coreEventName: 'Zork', activityType: 'NONE' });
    if (request.systemInstruction === POST_CALL_X_SYSTEM) {
      return JSON.stringify({ locations: [], events: namingByEvent ? (events as Array<{ eventName: string }>).map((e) => ({ event: e.eventName, coreEventName: `Core ${e.eventName}`, activityType: 'NONE' })) : [] });
    }
    assert.equal(request.systemInstruction, POST_CALL_TIER_SYSTEM);
    return JSON.stringify({ options: [] });
  };
}

test('one event: the production request goes through the reader, the arm S gets the STORED price, facts only come back', async () => {
  const reader = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01', { inclusions: ['Medal'], isFree: true })]));
  const result = await readPost(baseInput(reader));
  assert.equal(result.outcome, 'read');
  assert.equal(result.requests, 2);
  assert.ok(Math.abs(result.costUsd - 0.02) < 1e-9);
  assert.equal(reader.requests[0].images.length, 1, 'the blurred image goes to the model');
  assert.match(reader.requests[1].text, /Price text stored for this event: Stored 25k/);
  const event = result.answer!.events[0];
  assert.equal(event.coreEventName, 'Zork');
  assert.equal(event.activityType, 'NONE');
  assert.deepEqual(event.inclusions, ['Medal']);
  assert.equal(event.isFree, true);
  assert.deepEqual(event.schedules[0].performers, ['Alpha Band']);
  assert.deepEqual(result.answer!.read, { caption: true, imagesRead: 1, imagesAvailable: 2, childrensData: false, curator: false, partial: false });
  assert.equal(JSON.stringify(result.answer).includes('Fictional caption'), false, 'no caption in the answer');
});

test('an image-only read never writes is_free (no caption, no free cue)', async () => {
  const reader = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01', { isFree: true })]));
  const input = baseInput(reader);
  input.post.content = '';
  const result = await readPost(input);
  assert.equal(result.outcome, 'read');
  assert.equal(result.answer!.events[0].isFree, null);
  assert.equal(result.answer!.read.caption, false);
});

test('two events use arm X and the tier call, and the stored price line is not used', async () => {
  const reader = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01'), eventPayload('Quux Fest', '2031-04-01')]));
  const result = await readPost(baseInput(reader));
  assert.equal(result.outcome, 'read');
  assert.equal(result.requests, 3);
  assert.deepEqual(result.answer!.events.map((e) => e.coreEventName), ['Core Zork Fest', 'Core Quux Fest']);
  assert.ok(reader.requests.every((r) => !/Price text stored/.test(r.text)));
});

test('an invalid answer is retried once; a second invalid answer is recorded failed and nothing is returned', async () => {
  let calls = 0;
  const flaky = new FakeLocalModelReader((request) => (calls++ === 0 ? 'not json' : answerFor([eventPayload('Zork Fest', '2031-03-01')])(request)));
  assert.equal((await readPost(baseInput(flaky))).outcome, 'read');

  const broken = new FakeLocalModelReader(() => '{"events": 5}');
  const failed = await readPost(baseInput(broken));
  assert.deepEqual([failed.outcome, failed.failure, failed.answer, failed.requests], ['failed', 'invalid-answer', undefined, 2]);
});

test('a reader failure is recorded failed with the class only', async () => {
  const reader = new FakeLocalModelReader(() => new LocalModelError('timeout'));
  const result = await readPost(baseInput(reader));
  assert.deepEqual([result.outcome, result.failure, result.requests], ['failed', 'LocalModelError', 1]);
});

test('no caption and no image is no-input and no model call is made', async () => {
  const reader = new FakeLocalModelReader(() => '{}');
  const input = baseInput(reader, { buildRequest: builtRequest('(no caption)', 'no_image_sent') });
  input.post.content = '';
  const result = await readPost(input);
  assert.deepEqual([result.outcome, reader.requests.length], ['no-input', 0]);
});

test('an image the blur did not cover is never sent (fail closed), the caption is still read', async () => {
  const reader = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01')]));
  const result = await readPost(baseInput(reader, { buildRequest: builtRequest(withImage, 'original_mode_off') }));
  assert.equal(result.outcome, 'read');
  assert.equal(reader.requests[0].images.length, 0);
});

test('a builder failure is recorded failed; a children\'s-data caption drops performers; partial is reported', async () => {
  const reader = new FakeLocalModelReader(() => '{}');
  const failed = await readPost(baseInput(reader, { buildRequest: async () => { throw new TypeError('x'); } }));
  assert.deepEqual([failed.outcome, failed.failure], ['failed', 'TypeError']);

  const kids = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01')]));
  const input = baseInput(kids, { buildRequest: builtRequest(withImage, 'blurred', 2) });
  input.post.content = 'Lomba anak di Zork Fest';
  const result = await readPost(input);
  assert.deepEqual(result.answer!.events[0].schedules[0].performers, []);
  assert.equal(result.answer!.read.childrensData, true);
  assert.equal(result.answer!.read.partial, true);
});

test('a not-an-event answer reads as zero events; a post with an unpaired event gets no stored price line', async () => {
  const none = new FakeLocalModelReader(() => JSON.stringify({ isEvent: false, events: [] }));
  const result = await readPost(baseInput(none));
  assert.equal(result.outcome, 'read');
  assert.deepEqual(result.answer!.events, []);

  const unpaired = new FakeLocalModelReader(answerFor([eventPayload('Totally Different', '2031-09-09')]));
  await readPost(baseInput(unpaired));
  assert.doesNotMatch(unpaired.requests[1].text, /Price text stored/);
});

test('console output of the builder is silenced and restored', async () => {
  const before = console.error;
  const reader = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01')]));
  await readPost(baseInput(reader, { buildRequest: async (...args) => { console.error('https://example.invalid/leak'); void args; return builtRequest(withImage)(); } }));
  assert.equal(console.error, before);
});

test('a failed naming call is recorded failed (post-call), not saved as a good read', async () => {
  const good = answerFor([eventPayload('Zork Fest', '2031-03-01')]);
  const reader = new FakeLocalModelReader((request) => (request.systemInstruction === POST_CALL_S_SYSTEM ? new LocalModelError('timeout') : good(request)));
  const result = await readPost(baseInput(reader));
  assert.deepEqual([result.outcome, result.failure, result.answer], ['failed', 'post-call', undefined]);
});

test('an image-only read of a poster keeps no performers (childrens data cannot be ruled out)', async () => {
  const reader = new FakeLocalModelReader(answerFor([eventPayload('Zork Fest', '2031-03-01')]));
  const input = baseInput(reader);
  input.post.content = '';
  const result = await readPost(input);
  assert.equal(result.outcome, 'read');
  assert.equal(result.answer!.read.childrensData, true);
  assert.deepEqual(result.answer!.events[0].schedules[0].performers, []);
});

test('the spending cap counts failed calls and caps each call at what is left', async () => {
  const good = answerFor([eventPayload('Zork Fest', '2031-03-01')]);
  const seen: Array<number | undefined> = [];
  const reader = new FakeLocalModelReader((request, index) => {
    seen.push(request.maxBudgetUsd);
    return index === 0 ? 'not json' : good(request);
  }, 0.4);
  const result = await readPost(baseInput(reader, { maxCostUsd: 1 }));
  // call 1 (0.4, invalid), call 2 (0.4, valid), then the post call has 0.2 left and is capped at it
  assert.equal(seen[0], 1);
  assert.ok(Math.abs((seen[1] ?? 0) - 0.6) < 1e-9);
  assert.ok(Math.abs((seen[2] ?? 0) - 0.2) < 1e-9);
  assert.ok(result.costUsd >= 1 - 1e-9 || result.outcome !== 'read');

  const billed = new FakeLocalModelReader(() => new LocalModelError('budget', 0.7));
  const failed = await readPost(baseInput(billed, { maxCostUsd: 0.5 }));
  assert.deepEqual([failed.outcome, failed.costUsd], ['failed', 0.7]);
});
