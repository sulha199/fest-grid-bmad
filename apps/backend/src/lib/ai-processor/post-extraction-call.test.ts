import test from 'node:test';
import assert from 'node:assert/strict';
import type { GeminiEventPayload } from '@festgrid/domain';
import {
  MAX_LOCATION_STRINGS_PER_CALL,
  POST_EXTRACTION_CALL_TIMEOUT_MS,
  runPostExtractionCall,
  type PostExtractionContext,
  type PostExtractionGeminiCall,
} from './post-extraction-call.js';
import { POST_CALL_S_SYSTEM, POST_CALL_TIER_SYSTEM, POST_CALL_X_SYSTEM } from './post-extraction-prompts.js';

// Fictional fixtures only (no real caption, name, URL or phone number).

function event(name: string, overrides: Partial<GeminiEventPayload> = {}): GeminiEventPayload {
  return {
    eventName: name,
    types: ['festival'],
    categories: ['OTHER'],
    confidenceScore: 0.9,
    location: 'Kabupaten Alpha',
    schedules: [
      { isMainSchedule: true, eventStartDate: '2026-11-02', location: 'Venue A, Gamma', ticketPrice: 'Rp 50.000' },
      { isMainSchedule: false, eventStartDate: '2026-11-09', location: 'Venue A, Gamma', ticketPrice: 'Rp 50.000' },
      { isMainSchedule: false, eventStartDate: '2026-11-16', location: 'Venue B' },
    ],
    ...overrides,
  } as GeminiEventPayload;
}

interface Seen {
  system?: string;
  contents: string;
  maxOutputTokens?: number;
  model?: string;
  subscriberUserIds: string[];
  schema: unknown;
}

/** A fake gateway: `answer(kind, request lines)` returns the object to serve, kind from the system text. */
function fakeCall(
  answer: (kind: 'S' | 'X' | 'tier', seen: Seen) => unknown,
  seen: Seen[]
): PostExtractionGeminiCall {
  return async (request) => {
    const kind = request.systemInstruction === POST_CALL_S_SYSTEM ? 'S' : request.systemInstruction === POST_CALL_X_SYSTEM ? 'X' : 'tier';
    assert.ok([POST_CALL_S_SYSTEM, POST_CALL_X_SYSTEM, POST_CALL_TIER_SYSTEM].includes(request.systemInstruction as string));
    const record: Seen = {
      system: request.systemInstruction,
      contents: request.contents as string,
      maxOutputTokens: request.maxOutputTokens,
      model: request.model,
      subscriberUserIds: request.subscriberUserIds,
      schema: request.responseSchema,
    };
    seen.push(record);
    const value = answer(kind, record);
    if (value instanceof Error) throw value;
    return { text: typeof value === 'string' ? value : JSON.stringify(value) };
  };
}

function quiet() {
  const original = { info: console.info, warn: console.warn };
  const lines: string[] = [];
  console.info = (...args: unknown[]) => void lines.push(args.join(' '));
  console.warn = (...args: unknown[]) => void lines.push(args.join(' '));
  return {
    lines,
    restore: () => {
      console.info = original.info;
      console.warn = original.warn;
    },
  };
}

const locationsOf = (record: Seen): Array<{ id: string; location: string }> =>
  record.contents
    .split('Location items (one JSON per line):\n')[1]
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line));

const NAMING = { coreEventName: 'Core A', activityType: 'NONE', registrationAudience: 'PUBLIC', participationMode: 'move' };
const context = (callGemini: PostExtractionGeminiCall, extra: Partial<PostExtractionContext> = {}): PostExtractionContext => ({
  callGemini,
  subscriberUserIds: ['user-1'],
  sourceText: 'Caption #tagA #tagB',
  postId: 'post-1',
  ...extra,
});

test('one event: ONE request (arm S) fills locations, naming, audience, mode and tiers; no per-call model is set', async () => {
  const q = quiet();
  try {
    const seen: Seen[] = [];
    const events = [event('Event A')];
    const call = fakeCall((kind, record) => {
      assert.equal(kind, 'S');
      return {
        locations: locationsOf(record).map((l) => ({ id: l.id, locationKeywords: [l.location, 'Gamma'], countryCode: 'ID' })),
        options: [
          { label: '5K', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 50.000' },
          { label: '10K', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 80.000' },
        ],
        ...NAMING,
      };
    }, seen);
    const result = await runPostExtractionCall(events, context(call));
    assert.equal(seen.length, 1);
    assert.equal(seen[0].model, undefined);
    assert.deepEqual(seen[0].subscriberUserIds, ['user-1']);
    assert.equal(result.arm, 'S');
    assert.equal(result.requests, 1);
    assert.deepEqual([result.locations, result.naming, result.tiers], ['ok', 'ok', 'ok']);
    // The event level location, every distinct schedule location, one request, and the stored price text rides along.
    assert.deepEqual(locationsOf(seen[0]).map((l) => l.location), ['Kabupaten Alpha', 'Venue A, Gamma', 'Venue B']);
    assert.match(seen[0].contents, /Event name:\nEvent A\n\nPrice text stored for this event: Rp 50.000\n\n/);
    assert.equal(seen[0].maxOutputTokens, Math.min(8192, 2048 + 200 * 3) + 1500);
    assert.deepEqual(events[0].locationKeywords, ['Kabupaten Alpha', 'Gamma']);
    assert.equal(events[0].schedules[0].locationKeywords?.[0], 'Venue A, Gamma');
    assert.equal(events[0].schedules[1].locationKeywords?.[0], 'Venue A, Gamma');
    assert.equal(events[0].schedules[0].locationCountryCode, 'ID', 'the country code travels on the event and schedule payload as before');
    assert.equal(events[0].coreEventName, 'Core A');
    assert.equal(events[0].activityType, 'NONE');
    assert.equal(events[0].registrationAudience, 'PUBLIC');
    assert.equal(events[0].participationMode, 'move');
    assert.deepEqual(events[0].eventTiers?.map((t) => [t.label, t.price]), [['5K', 50000], ['10K', 80000]]);
    const logLine = q.lines.join('\n');
    assert.match(logLine, /\[postExtractionCall\] post=post-1 arm=S requests=1 events=1 locations=ok naming=ok tiers=ok/);
    assert.ok(!/Caption|Event A|Venue/.test(logLine), 'the log line holds counts only');
  } finally {
    q.restore();
  }
});

test('two or more events: THREE requests (X, then the per-event tier call); names go to the event they name', async () => {
  const q = quiet();
  try {
    const seen: Seen[] = [];
    const events = [event('Event A'), event('Event B', { location: undefined, schedules: [{ isMainSchedule: true, eventStartDate: '2026-12-01' }] })];
    const call = fakeCall((kind, record) => {
      if (kind === 'X') {
        return {
          locations: [],
          events: [
            { event: 'Event B', coreEventName: 'Core B', activityType: 'SIDE_ACTIVITY', registrationAudience: 'VENDOR', participationMode: 'spend' },
            { event: 'Event A', coreEventName: 'Core A', activityType: 'NONE', registrationAudience: 'PUBLIC', participationMode: 'compete' },
          ],
        };
      }
      assert.equal(kind, 'tier');
      assert.match(record.contents, /^Events of this post:\n1\. Event A\n2\. Event B\n\nPost caption:\n"Caption #tagA #tagB"$/);
      return {
        options: [
          { event: 'Event A', label: '5K', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 50.000' },
          { event: 'Event A', label: '10K', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 80.000' },
          { event: 'Event B', label: 'Solo', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 1.000' },
        ],
      };
    }, seen);
    const result = await runPostExtractionCall(events, context(call));
    assert.deepEqual(seen.map((s) => s.system === POST_CALL_X_SYSTEM || s.system === POST_CALL_TIER_SYSTEM), [true, true]);
    assert.equal(result.requests, 2, 'the second call and the tier call; with the main call that is 3 requests per post');
    assert.equal(result.arm, 'X');
    assert.equal(seen[1].maxOutputTokens, 1500);
    assert.deepEqual([events[0].coreEventName, events[1].coreEventName], ['Core A', 'Core B']);
    assert.deepEqual([events[0].registrationAudience, events[1].registrationAudience], ['PUBLIC', 'VENDOR']);
    assert.deepEqual([events[0].participationMode, events[1].participationMode], ['compete', 'spend']);
    assert.equal(events[0].eventTiers?.length, 2);
    assert.equal(events[1].eventTiers, undefined, 'one tier is not written');
    assert.deepEqual([result.naming, result.tiers], ['ok', 'ok']);
  } finally {
    q.restore();
  }
});

test('the stepped path asks for no tier request and discards the options of an arm S answer', async () => {
  const q = quiet();
  try {
    const seenX: Seen[] = [];
    const events = [event('Event A'), event('Event B')];
    const resultX = await runPostExtractionCall(
      events,
      context(fakeCall(() => ({ locations: [], events: [] }), seenX), { stepped: true })
    );
    assert.equal(seenX.length, 1);
    assert.equal(resultX.tiers, 'off');

    const seenS: Seen[] = [];
    const single = [event('Event A')];
    const resultS = await runPostExtractionCall(
      single,
      context(
        fakeCall(
          () => ({
            locations: [],
            options: [
              { label: '5K', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 1.000' },
              { label: '10K', kind: 'VARIANT', audience: 'PUBLIC', price: 'Rp 2.000' },
            ],
            ...NAMING,
          }),
          seenS
        ),
        { stepped: true }
      )
    );
    assert.equal(seenS.length, 1);
    assert.equal(resultS.tiers, 'off');
    assert.equal(single[0].eventTiers, undefined);
    assert.equal(single[0].coreEventName, 'Core A', 'the naming part still applies');
  } finally {
    q.restore();
  }
});

test('each part fails alone: a bad locations part leaves naming; a failing tier call leaves the others', async () => {
  const q = quiet();
  try {
    const events = [event('Event A'), event('Event B')];
    const seen: Seen[] = [];
    const call = fakeCall((kind) => {
      if (kind === 'X') {
        return { locations: 'nonsense', events: [{ event: 'Event A', ...NAMING }, { event: 'Unknown', ...NAMING }, 'junk', { coreEventName: 'x' }] };
      }
      return new Error('503 UNAVAILABLE high demand');
    }, seen);
    const result = await runPostExtractionCall(events, context(call));
    assert.deepEqual([result.locations, result.naming, result.tiers], ['failed', 'partial', 'failed']);
    assert.equal(events[0].coreEventName, 'Core A');
    assert.equal(events[1].coreEventName, undefined);
    assert.equal(events[0].locationKeywords, undefined);
    assert.ok(q.lines.some((l) => l.includes('tier outcome=failed')));
  } finally {
    q.restore();
  }
});

test('a failing second call never throws and leaves the events as they were; the tier call still runs', async () => {
  const q = quiet();
  try {
    const events = [event('Event A'), event('Event B')];
    const seen: Seen[] = [];
    const call = fakeCall((kind) => (kind === 'X' ? new Error('boom') : { options: [{ event: 'GENERAL', label: 'Reg', kind: 'OTHER', audience: 'PUBLIC', price: 'Rp 5.000' }, { event: 'GENERAL', label: 'Late', kind: 'TIME_WINDOW', audience: 'PUBLIC', price: 'Rp 9.000' }] }), seen);
    const result = await runPostExtractionCall(events, context(call));
    assert.equal(seen.length, 2);
    assert.deepEqual([result.locations, result.naming, result.tiers], ['failed', 'failed', 'ok']);
    assert.equal(events[0].eventTiers?.length, 2, 'GENERAL options count for every event');
    assert.equal(events[1].eventTiers?.length, 2);
  } finally {
    q.restore();
  }
});

test('unparseable JSON, a non-object answer and a missing options array are handled', async () => {
  const q = quiet();
  try {
    for (const body of ['not json', '[]', '"x"', 'null']) {
      const events = [event('Event A')];
      const result = await runPostExtractionCall(events, context(fakeCall(() => body, [])));
      assert.deepEqual([result.locations, result.naming, result.tiers], ['failed', 'failed', 'failed'], body);
    }
    const events = [event('Event A'), event('Event B')];
    const result = await runPostExtractionCall(events, context(fakeCall((kind) => (kind === 'X' ? { locations: [], events: [] } : { options: 'x' }), [])));
    assert.equal(result.tiers, 'failed');
    const noText = await runPostExtractionCall([event('Event A')], context((async () => ({ text: undefined })) as unknown as PostExtractionGeminiCall));
    assert.equal(noText.naming, 'failed');
  } finally {
    q.restore();
  }
});

test('a request that outlives its timeout is given up on', async () => {
  const q = quiet();
  try {
    const events = [event('Event A')];
    const slow: PostExtractionGeminiCall = () => new Promise(() => undefined);
    const started = Date.now();
    const result = await runPostExtractionCall(events, context(slow, { timeoutMs: 20 }));
    assert.ok(Date.now() - started < 2000);
    assert.deepEqual([result.locations, result.naming, result.tiers], ['failed', 'failed', 'failed']);
    assert.equal(POST_EXTRACTION_CALL_TIMEOUT_MS, 20_000);
    assert.ok(q.lines.some((l) => l.includes('reason=TimeoutError')));
  } finally {
    q.restore();
  }
});

test('a failure log line names the error class only, never the error text (AC 15)', async () => {
  const q = quiet();
  try {
    const secret = 'CAPTION-FRAGMENT-DO-NOT-LOG';
    const bad: PostExtractionGeminiCall = async () => ({ text: `{"x": ${secret}` }) as never;
    await runPostExtractionCall([event('Event A')], context(bad));
    const failed = q.lines.filter((l) => l.includes('outcome=failed'));
    assert.ok(failed.length > 0);
    assert.ok(failed.every((l) => !l.includes(secret)));
    assert.ok(failed.some((l) => l.includes('reason=SyntaxError')));
  } finally {
    q.restore();
  }
});

test('an id the answer names that was not sent is ignored; duplicates count once; a model value is not overwritten', async () => {
  const q = quiet();
  try {
    const events = [event('Event A', { locationKeywords: ['Kept'] })];
    const call = fakeCall(
      (_kind, record) => {
        const first = locationsOf(record)[0].id;
        return {
          locations: [
            { id: first, locationKeywords: ['Replaced?'], countryCode: 'ID' },
            { id: first, locationKeywords: ['Duplicate'], countryCode: 'US' },
            { id: 's999', locationKeywords: ['Never sent'], countryCode: 'US' },
            null,
            { locationKeywords: ['no id'] },
          ],
          options: [],
          ...NAMING,
        };
      },
      []
    );
    const result = await runPostExtractionCall(events, context(call));
    assert.deepEqual(events[0].locationKeywords, ['Kept']);
    assert.equal(events[0].locationCountryCode, 'ID');
    assert.equal(result.locations, 'partial');
    assert.equal(JSON.stringify(events).includes('Never sent'), false);
  } finally {
    q.restore();
  }
});

test('no location text: the request still goes out with (none) and the naming applies', async () => {
  const q = quiet();
  try {
    const seen: Seen[] = [];
    const events = [event('Event A', { location: undefined, schedules: [{ isMainSchedule: true, eventStartDate: '2026-12-01' }] })];
    const result = await runPostExtractionCall(events, context(fakeCall(() => ({ locations: [], options: [], ...NAMING }), seen), { sourceText: undefined }));
    assert.match(seen[0].contents, /Post caption:\n""\n\nEvent name:\nEvent A\n\nLocation items \(one JSON per line\):\n\(none\)$/);
    assert.equal(result.locations, 'none');
    assert.equal(result.naming, 'ok');
    assert.equal(result.tiers, 'none');
  } finally {
    q.restore();
  }
});

test('no events means no request', async () => {
  const seen: Seen[] = [];
  const result = await runPostExtractionCall([], context(fakeCall(() => ({}), seen)));
  assert.equal(seen.length, 0);
  assert.deepEqual(result, { arm: null, requests: 0, locations: 'none', naming: 'none', tiers: 'none' });
});

test('more distinct texts than the cap are not all sent', async () => {
  const q = quiet();
  try {
    const seen: Seen[] = [];
    const schedules = Array.from({ length: MAX_LOCATION_STRINGS_PER_CALL + 5 }, (_, i) => ({
      isMainSchedule: i === 0,
      eventStartDate: '2026-12-01',
      location: `Place ${i}`,
    }));
    const events = [event('Event A', { location: undefined, schedules })];
    const result = await runPostExtractionCall(events, context(fakeCall((_k, record) => ({ locations: locationsOf(record).map((l) => ({ id: l.id, locationKeywords: [l.location] })), options: [], ...NAMING }), seen)));
    assert.equal(locationsOf(seen[0]).length, MAX_LOCATION_STRINGS_PER_CALL);
    assert.equal(seen[0].maxOutputTokens, 8192 + 1500);
    assert.equal(result.locations, 'partial');
  } finally {
    q.restore();
  }
});

test('a location past the cap was never sent: the country consensus gives it no country (review round 1 patch 5, round 2)', async () => {
  const q = quiet();
  try {
    const total = MAX_LOCATION_STRINGS_PER_CALL + 5;
    const schedules = Array.from({ length: total }, (_, i) => ({ isMainSchedule: i === 0, eventStartDate: '2026-12-01', location: `Place ${i}` }));
    const events = [event('Event A', { location: undefined, schedules })];
    // Every sent string is coded `ID`: the consensus is clear, and it must not reach the five strings that were not sent.
    const call = fakeCall((_k, record) => ({ locations: locationsOf(record).map((l) => ({ id: l.id, locationKeywords: [l.location], countryCode: 'ID' })), options: [], ...NAMING }), []);
    await runPostExtractionCall(events, context(call));
    const codes = events[0].schedules.map((s) => s.locationCountryCode);
    assert.equal(codes.slice(0, MAX_LOCATION_STRINGS_PER_CALL).every((code) => code === 'ID'), true);
    assert.deepEqual(codes.slice(MAX_LOCATION_STRINGS_PER_CALL), [undefined, undefined, undefined, undefined, undefined]);
    assert.deepEqual(events[0].schedules.slice(MAX_LOCATION_STRINGS_PER_CALL).map((s) => s.locationKeywords), [undefined, undefined, undefined, undefined, undefined]);
  } finally {
    q.restore();
  }
});

test('a text without a code takes the country most of the call strings share, but only with at least two coded strings', async () => {
  const q = quiet();
  try {
    const mk = () => event('Event A', { location: undefined, schedules: ['P1', 'P2', 'P3', 'P4'].map((location, i) => ({ isMainSchedule: i === 0, eventStartDate: '2026-12-01', location })) });
    const coded = (codes: Array<string | null>) =>
      fakeCall((_k, record) => ({ locations: locationsOf(record).map((l, i) => ({ id: l.id, locationKeywords: [l.location], countryCode: codes[i] })), options: [], ...NAMING }), []);
    const events = [mk()];
    await runPostExtractionCall(events, context(coded(['ID', 'ID', 'US', null])));
    assert.deepEqual(events[0].schedules.map((s) => s.locationCountryCode), ['ID', 'ID', 'US', 'ID']);
    const one = [mk()];
    await runPostExtractionCall(one, context(coded(['ID', null, null, null])));
    assert.deepEqual(one[0].schedules.map((s) => s.locationCountryCode), ['ID', undefined, undefined, undefined]);
    const tie = [mk()];
    await runPostExtractionCall(tie, context(coded(['ID', 'US', null, null])));
    assert.deepEqual(tie[0].schedules.map((s) => s.locationCountryCode), ['ID', 'US', undefined, undefined]);
  } finally {
    q.restore();
  }
});

test('the frozen location text names the home country ID and the call never reads the environment for it', async () => {
  assert.match(POST_CALL_S_SYSTEM, /Most places are in the country with code "ID"/);
  assert.match(POST_CALL_X_SYSTEM, /Most places are in the country with code "ID"/);
});

test('duplicate event names in arm X: each name goes to its own event in order', async () => {
  const q = quiet();
  try {
    const events = [event('Event A'), event('Event A')];
    const call = fakeCall(
      (kind) =>
        kind === 'X'
          ? { locations: [], events: [{ event: 'Event A', ...NAMING, coreEventName: 'First' }, { event: 'Event A', ...NAMING, coreEventName: 'Second' }] }
          : { options: [] },
      []
    );
    await runPostExtractionCall(events, context(call));
    assert.deepEqual(events.map((e) => e.coreEventName), ['First', 'Second']);
  } finally {
    q.restore();
  }
});

// Story 11.15: the optional `storedPriceTexts` replaces the arm-S price line; omitted, the request is the one above.
test('storedPriceTexts replaces the arm S price line, drops blanks and repeats, and arm X is unchanged', async () => {
  const seenS: Seen[] = [];
  await runPostExtractionCall(
    [event('Event A')],
    context(fakeCall(() => ({ locations: [], options: [], ...NAMING }), seenS), { storedPriceTexts: [['  Stored 10k ', 'Stored 10k', '', 'Stored 20k']] })
  );
  assert.match(seenS[0].contents, /Event name:\nEvent A\n\nPrice text stored for this event: Stored 10k; Stored 20k\n\n/);
  assert.doesNotMatch(seenS[0].contents, /Rp 50.000/);

  const seenNone: Seen[] = [];
  await runPostExtractionCall([event('Event A')], context(fakeCall(() => ({ locations: [], options: [], ...NAMING }), seenNone), { storedPriceTexts: [[]] }));
  assert.doesNotMatch(seenNone[0].contents, /Price text stored/);
  const seenMissing: Seen[] = [];
  await runPostExtractionCall([event('Event A')], context(fakeCall(() => ({ locations: [], options: [], ...NAMING }), seenMissing), { storedPriceTexts: [] }));
  assert.doesNotMatch(seenMissing[0].contents, /Price text stored/);

  const withTexts: Seen[] = [];
  const without: Seen[] = [];
  const x = () => [event('Event A'), event('Event B')];
  const answerX = (kind: string) => (kind === 'tier' ? { options: [] } : { locations: [], events: [] });
  await runPostExtractionCall(x(), context(fakeCall((k) => answerX(k), withTexts), { storedPriceTexts: [['A'], ['B']] }));
  await runPostExtractionCall(x(), context(fakeCall((k) => answerX(k), without)));
  assert.deepEqual(withTexts.map((s) => s.contents), without.map((s) => s.contents));
});

const NAMING_OTHER = { ...NAMING, participationMode: 'other' };

// Story 11.39: `publicService` is applied to the types and goes no further.

test('publicService (arm S): true adds PUBLIC_SERVICE and removes no type; the field is never stored on the event', async () => {
  const q = quiet();
  try {
    const events = [event('Event A', { types: ['PROMOTION', 'OTHER'] as GeminiEventPayload['types'] })];
    const seen: Seen[] = [];
    const result = await runPostExtractionCall(events, context(fakeCall(() => ({ locations: [], options: [], ...NAMING, participationMode: 'spend', publicService: true }), seen)));
    assert.deepEqual(events[0].types, ['PROMOTION', 'OTHER', 'PUBLIC_SERVICE']);
    assert.equal(result.naming, 'ok');
    assert.ok(!('publicService' in events[0]), 'a matching input: not on the payload');
    assert.ok(!JSON.stringify(events[0]).includes('publicService'));
    assert.ok(!q.lines.join(' ').includes('publicService'), 'the log line is unchanged');
    // the request itself asks for it
    assert.match(seen[0].system as string, /PART "public service" - publicService:/);
    assert.deepEqual((seen[0].schema as { required: string[] }).required.at(-1), 'publicService');
  } finally {
    q.restore();
  }
});

test('publicService (arm X): per event, one true and one false; the other types are kept', async () => {
  const q = quiet();
  try {
    const events = [event('Event A', { types: ['CIVIC'] as GeminiEventPayload['types'] }), event('Event B', { types: ['PROMOTION'] as GeminiEventPayload['types'] })];
    const call = fakeCall((kind) =>
      kind === 'X'
        ? {
            locations: [],
            events: [
              { event: 'Event A', ...NAMING, participationMode: 'other', publicService: false },
              { event: 'Event B', ...NAMING, participationMode: 'spend', publicService: true },
            ],
          }
        : { options: [] },
    []);
    await runPostExtractionCall(events, context(call));
    assert.deepEqual(events[0].types, ['CIVIC']);
    assert.deepEqual(events[1].types, ['PROMOTION', 'PUBLIC_SERVICE']);
  } finally {
    q.restore();
  }
});

test('publicService: a missing or malformed field leaves the types and does not change the naming outcome; a type already there is not repeated', async () => {
  const q = quiet();
  try {
    for (const bad of [undefined, null, 'true', 1, {}, []]) {
      const events = [event('Event A', { types: ['PROMOTION'] as GeminiEventPayload['types'] })];
      const answer = { locations: [], options: [], ...NAMING_OTHER, ...(bad === undefined ? {} : { publicService: bad }) };
      const result = await runPostExtractionCall(events, context(fakeCall(() => answer, [])));
      assert.deepEqual(events[0].types, ['PROMOTION'], String(bad));
      assert.equal(result.naming, 'ok');
    }
    // with only publicService true and no naming field the outcome stays `failed`: the outcome counts the four naming fields only
    const only = [event('Event A', { types: ['PROMOTION'] as GeminiEventPayload['types'] })];
    const onlyResult = await runPostExtractionCall(only, context(fakeCall(() => ({ locations: [], options: [], publicService: true }), [])));
    assert.equal(onlyResult.naming, 'failed');
    assert.deepEqual(only[0].types, ['PROMOTION', 'PUBLIC_SERVICE'], 'the field is independent of the naming part');
    const twice = [event('Event A', { types: ['PUBLIC_SERVICE'] as GeminiEventPayload['types'] })];
    await runPostExtractionCall(twice, context(fakeCall(() => ({ locations: [], options: [], ...NAMING_OTHER, publicService: true }), [])));
    assert.deepEqual(twice[0].types, ['PUBLIC_SERVICE']);
    // an event with no types is given none by a false answer (the mode step may already turn undefined into an empty list)
    const none = [event('Event A', { types: undefined })];
    await runPostExtractionCall(none, context(fakeCall(() => ({ locations: [], options: [], ...NAMING_OTHER, publicService: false }), [])));
    assert.deepEqual(none[0].types ?? [], []);
  } finally {
    q.restore();
  }
});

test('publicService: a failed call leaves the types', async () => {
  const q = quiet();
  try {
    const events = [event('Event A', { types: ['PROMOTION'] as GeminiEventPayload['types'] })];
    await runPostExtractionCall(events, context(fakeCall(() => new Error('boom'), [])));
    assert.deepEqual(events[0].types, ['PROMOTION']);
  } finally {
    q.restore();
  }
});
