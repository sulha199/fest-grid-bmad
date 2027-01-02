import test from 'node:test';
import assert from 'node:assert/strict';
import type { GeminiEventPayload } from '@festgrid/domain';
import { runPostExtractionCall, type PostExtractionGeminiCall } from './post-extraction-call.js';

// The exact user text of the post-extraction requests, byte for byte. Fictional fixtures only.

function event(name: string, price?: string, location = 'Venue A, Gamma'): GeminiEventPayload {
  return {
    eventName: name,
    types: ['festival'],
    categories: ['OTHER'],
    confidenceScore: 0.9,
    location: 'Kabupaten Alpha',
    schedules: [{ isMainSchedule: true, eventStartDate: '2026-11-02', location, ...(price ? { ticketPrice: price } : {}) }],
  } as GeminiEventPayload;
}

async function userTexts(events: GeminiEventPayload[], sourceText: string | undefined): Promise<string[]> {
  const seen: string[] = [];
  const callGemini: PostExtractionGeminiCall = async (request) => {
    seen.push(request.contents as string);
    return { text: '{}' };
  };
  const original = { info: console.info, warn: console.warn };
  console.info = () => {};
  console.warn = () => {};
  try {
    await runPostExtractionCall(events, { callGemini, subscriberUserIds: [], sourceText });
  } finally {
    Object.assign(console, original);
  }
  return seen;
}

// The event's own location goes first and has no area; a schedule's location carries it as `eventArea`.
const line = (id: string, location: string, eventName: string, hashtags: string[], eventArea: string | null = 'Kabupaten Alpha') =>
  JSON.stringify({ id, location, event: eventName, eventArea, hashtags });

test('one event with a stored price', async () => {
  const [text] = await userTexts([event('Fest One', 'Rp 50.000')], 'Caption #tagA');
  assert.strictEqual(
    text,
    'Post caption:\n"Caption #tagA"\n\nEvent name:\nFest One\n\nPrice text stored for this event: Rp 50.000\n\n' +
      `Location items (one JSON per line):\n${line('s0', 'Kabupaten Alpha', 'Fest One', ['#tagA'], null)}\n${line('s1', 'Venue A, Gamma', 'Fest One', ['#tagA'])}`
  );
});

test('one event without a price, a caption or a location', async () => {
  const bare = { eventName: 'Fest One', types: [], categories: [], confidenceScore: 0.9, schedules: [] } as unknown as GeminiEventPayload;
  assert.deepStrictEqual(await userTexts([bare], undefined), ['Post caption:\n""\n\nEvent name:\nFest One\n\nLocation items (one JSON per line):\n(none)']);
});

test('two events: the second call and the tier call', async () => {
  const [second, tier] = await userTexts([event('Fest One'), event('Fest Two', undefined, 'Venue B')], 'Caption');
  assert.strictEqual(
    second,
    'Post caption:\n"Caption"\n\nEvents of this post:\n1. Fest One\n2. Fest Two\n\n' +
      `Location items (one JSON per line):\n${line('s0', 'Kabupaten Alpha', 'Fest One', [], null)}\n${line('s1', 'Venue A, Gamma', 'Fest One', [])}\n${line('s2', 'Venue B', 'Fest Two', [])}`
  );
  assert.strictEqual(tier, 'Events of this post:\n1. Fest One\n2. Fest Two\n\nPost caption:\n"Caption"');
});
