import { describe, it } from 'node:test';
import assert from 'node:assert';
import type { LocationDetails } from '@festgrid/shared-types';
import { transformGeminiResponseToEventInfo } from './transform-gemini-response-to-event-info.js';
import { buildEventInsertValues } from './build-event-insert-values.js';
import { decideEventTiers } from './event-tiers.js';
import type { GeminiEventPayload } from './types.js';
import {
  EXTRACTED_FACT_LIST_MAX_ENTRIES,
  EXTRACTED_INCLUSION_MAX_LENGTH,
  EXTRACTED_PRIZE_VALUE_MAX_LENGTH,
  EXTRACTED_PROMO_VALUE_MAX_LENGTH,
  EXTRACTED_PROMO_CONDITIONS_MAX_LENGTH,
  readPrizeFacts,
  readPromoFacts,
} from './extraction-facts.js';

// Story 11.4: stage, facts and post-extraction results through the message and into the insert values. Fictional data only.

const context = { postId: 'post-1', sourceSocialMediaAccountId: 'account-1', resolvedScheduleLocations: new Map<number, LocationDetails>() };

function payload(overrides: Partial<GeminiEventPayload> = {}, mainIsTrue = true): GeminiEventPayload {
  return {
    eventName: 'Event A',
    types: ['COMPETITION'],
    categories: ['OTHER'],
    location: 'Venue A',
    confidenceScore: 0.9,
    schedules: [
      { isMainSchedule: mainIsTrue, eventStartDate: '2026-12-01', title: 'Pendaftaran Batch 1', stage: 'registration' },
      { isMainSchedule: mainIsTrue, eventStartDate: '2026-12-20', title: 'Race Day', stage: 'nonsense' },
      { isMainSchedule: mainIsTrue, eventStartDate: '2026-12-25', title: 'Pengumuman Pemenang' },
    ],
    ...overrides,
  };
}

describe('stage through the message (AC 6, 7, 19)', () => {
  it('writes the valid model stage and fills a missing or invalid one by the title rule while the switch is on', () => {
    const message = transformGeminiResponseToEventInfo(payload(), { ...context, stageWritesEnabled: true });
    assert.deepStrictEqual(
      message.schedules.map((s) => [s.stage, s.stageSource]),
      [
        ['registration', 'model'],
        ['event', 'rule_v2'],
        ['announcement', 'rule_v2'],
      ]
    );
  });

  it('a schedule without a title or an end date still gets a stage (title rule, no dates read)', () => {
    const message = transformGeminiResponseToEventInfo(
      payload({ schedules: [{ isMainSchedule: false, eventStartDate: '2026-12-01' }, { isMainSchedule: false, eventStartDate: '2026-12-02', eventEndDate: '2026-12-03', title: 'Main Show' }] }),
      { ...context, stageWritesEnabled: true }
    );
    assert.deepStrictEqual(message.schedules.map((s) => [s.stage, s.stageSource]), [['event', 'rule_v2'], ['event', 'rule_v2']]);
  });

  it('carries no stage at all while the switch is off, unset or false', () => {
    for (const extra of [{}, { stageWritesEnabled: false }]) {
      const message = transformGeminiResponseToEventInfo(payload(), { ...context, ...extra });
      for (const schedule of message.schedules) {
        assert.ok(!('stage' in schedule) && !('stageSource' in schedule));
      }
    }
  });

  it('carries the stage into the schedule insert values only when present; the model main-schedule value is ignored (AC 13)', () => {
    const on = buildEventInsertValues(transformGeminiResponseToEventInfo(payload(), { ...context, stageWritesEnabled: true }), null);
    assert.deepStrictEqual(on.schedules.map((s) => [s.stage, s.stageSource]), [['registration', 'model'], ['event', 'rule_v2'], ['announcement', 'rule_v2']]);
    const off = buildEventInsertValues(transformGeminiResponseToEventInfo(payload(), context), null);
    assert.ok(off.schedules.every((s) => !('stage' in s) && !('stageSource' in s)));
    // Every isMainSchedule true and every false store the same flags (false: the refresh function decides).
    const allFalse = buildEventInsertValues(transformGeminiResponseToEventInfo(payload({}, false), context), null);
    assert.deepStrictEqual(off.schedules.map((s) => s.isMainSchedule), allFalse.schedules.map((s) => s.isMainSchedule));
    assert.ok(off.schedules.every((s) => s.isMainSchedule === false));
  });
});

describe('facts and post-extraction results through the message (AC 9, 10, 11)', () => {
  const rich = payload({
    prizes: [{ kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }],
    promos: [{ kind: 'PERCENT_OFF', value: '20%', conditions: 'member' }],
    inclusions: [' Jersey ', '', 'Medali'],
    isFree: true,
    coreEventName: 'Core A',
    activityType: 'NONE',
    registrationAudience: 'MIXED',
    participationMode: 'move',
    eventTiers: [
      { label: '5K', kind: 'VARIANT', audience: 'PUBLIC', price: 50000, lowConfidence: false },
      { label: '10K', kind: 'VARIANT', audience: 'PUBLIC', price: 80000, lowConfidence: true },
    ],
  });

  it('carries every fact, the names and the tiers', () => {
    const message = transformGeminiResponseToEventInfo(rich, { ...context, sourcePostText: 'Pendaftaran GRATIS' });
    assert.deepStrictEqual(message.prizes, [{ kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }]);
    assert.deepStrictEqual(message.promos, [{ kind: 'PERCENT_OFF', value: '20%', conditions: 'member' }]);
    assert.deepStrictEqual(message.inclusions, ['Jersey', 'Medali']);
    assert.strictEqual(message.isFree, true);
    assert.strictEqual(message.coreEventName, 'Core A');
    assert.strictEqual(message.activityType, 'NONE');
    assert.strictEqual(message.registrationAudience, 'MIXED');
    assert.strictEqual(message.participationMode, 'move');
    assert.strictEqual(message.eventTiers?.length, 2);
    const values = buildEventInsertValues(message, null).event;
    assert.deepStrictEqual(
      [values.prizes, values.promos, values.inclusions, values.isFree, values.coreEventName, values.activityType, values.registrationAudience, values.participationMode, values.eventTiers?.length],
      [message.prizes, message.promos, message.inclusions, true, 'Core A', 'NONE', 'MIXED', 'move', 2]
    );
  });

  it('is_free: true needs a free cue in the caption; only the Apply (isFreeChecked) carries the preview-checked value without one; false and absent are never stored', () => {
    assert.strictEqual(transformGeminiResponseToEventInfo(rich, { ...context, sourcePostText: 'HTM Rp 50.000' }).isFree, undefined);
    // A missing caption (image-only or cleared post) is no free cue on every path except the Apply.
    assert.strictEqual(transformGeminiResponseToEventInfo(rich, context).isFree, undefined);
    assert.strictEqual(transformGeminiResponseToEventInfo(rich, { ...context, sourcePostText: '' }).isFree, undefined);
    // The Apply: no caption, `isFreeChecked: true` carries the value the preview already checked.
    assert.strictEqual(transformGeminiResponseToEventInfo(rich, { ...context, isFreeChecked: true }).isFree, true);
    assert.strictEqual(transformGeminiResponseToEventInfo(payload({ isFree: false }), { ...context, isFreeChecked: true }).isFree, undefined);
    assert.strictEqual(transformGeminiResponseToEventInfo(payload({ isFree: false }), { ...context, sourcePostText: 'gratis' }).isFree, undefined);
    assert.strictEqual(transformGeminiResponseToEventInfo(payload(), { ...context, sourcePostText: 'gratis' }).isFree, undefined);
  });

  it('a non-string inclusion is dropped', () => {
    const message = transformGeminiResponseToEventInfo(payload({ inclusions: [7 as never, 'Jersey'] }), context);
    assert.deepStrictEqual(message.inclusions, ['Jersey']);
  });

  it('unknown values become absent, one tier is not written, and an old-shape payload gives an old-shape message and insert', () => {
    const message = transformGeminiResponseToEventInfo(
      payload({
        prizes: [{ kind: 'ITEM', value: '' }],
        coreEventName: '  ',
        registrationAudience: 'NOPE' as never,
        participationMode: 'NOPE' as never,
        activityType: 'NOPE' as never,
        eventTiers: [{ label: 'Only', kind: 'VARIANT', audience: 'PUBLIC', lowConfidence: false }],
      }),
      context
    );
    for (const key of ['prizes', 'promos', 'inclusions', 'isFree', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode', 'eventTiers']) {
      assert.ok(!(key in message), key);
    }
    const values = buildEventInsertValues(message, null);
    for (const key of ['prizes', 'promos', 'inclusions', 'isFree', 'coreEventName', 'activityType', 'registrationAudience', 'participationMode', 'eventTiers']) {
      assert.ok(!(key in values.event), key);
    }
  });
});

describe('write-path bounds on prizes, promos and inclusions (review patch 3)', () => {
  const run = (overrides: Partial<GeminiEventPayload>) => transformGeminiResponseToEventInfo(payload(overrides), context);

  it('9 inclusions, one of 200 characters, become the first 6, each cut at 40', () => {
    const inclusions = ['Kaos', 'Medali', 'x'.repeat(200), 'Snack', 'Air', 'Sertifikat', 'Tas', 'Topi', 'Voucher'];
    const message = run({ inclusions });
    assert.strictEqual(message.inclusions?.length, EXTRACTED_FACT_LIST_MAX_ENTRIES);
    assert.deepStrictEqual(message.inclusions, ['Kaos', 'Medali', 'x'.repeat(EXTRACTED_INCLUSION_MAX_LENGTH), 'Snack', 'Air', 'Sertifikat']);
  });

  it('a promo with 150 characters of conditions keeps 80, and a 200-character value keeps 80', () => {
    const message = run({ promos: [{ kind: 'PERCENT_OFF', value: 'v'.repeat(200), conditions: 'c'.repeat(150) }] });
    assert.strictEqual(message.promos?.[0].conditions?.length, EXTRACTED_PROMO_CONDITIONS_MAX_LENGTH);
    assert.strictEqual(message.promos?.[0].value.length, EXTRACTED_PROMO_VALUE_MAX_LENGTH);
  });

  it('8 prizes become the first 6, a long value cut at 80', () => {
    const prizes = Array.from({ length: 8 }, (_, i) => ({ kind: 'MONEY' as const, value: i === 0 ? 'p'.repeat(150) : `Hadiah ${i}` }));
    const message = run({ prizes });
    assert.strictEqual(message.prizes?.length, EXTRACTED_FACT_LIST_MAX_ENTRIES);
    assert.strictEqual(message.prizes?.[0].value.length, EXTRACTED_PRIZE_VALUE_MAX_LENGTH);
    assert.strictEqual(message.prizes?.[5].value, 'Hadiah 5');
  });

  it('a cut in the middle of an emoji never leaves a lone surrogate (jsonb refuses it), for every capped text', () => {
    const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
    const emojiAt = (max: number) => `${'a'.repeat(max - 1)}😀 tail`; // the emoji starts at the last allowed unit
    const message = run({
      inclusions: [emojiAt(EXTRACTED_INCLUSION_MAX_LENGTH)],
      prizes: [{ kind: 'MONEY', value: emojiAt(EXTRACTED_PRIZE_VALUE_MAX_LENGTH) }],
      promos: [{ kind: 'PERCENT_OFF', value: emojiAt(EXTRACTED_PROMO_VALUE_MAX_LENGTH), conditions: emojiAt(EXTRACTED_PROMO_CONDITIONS_MAX_LENGTH) }],
    });
    // Before: 'a'*39 + the high half of the emoji (40 units, lone surrogate). After: the half is dropped, 39 characters remain.
    assert.strictEqual(message.inclusions?.[0], 'a'.repeat(EXTRACTED_INCLUSION_MAX_LENGTH - 1));
    assert.strictEqual(message.prizes?.[0].value, 'a'.repeat(EXTRACTED_PRIZE_VALUE_MAX_LENGTH - 1));
    assert.strictEqual(message.promos?.[0].value, 'a'.repeat(EXTRACTED_PROMO_VALUE_MAX_LENGTH - 1));
    assert.strictEqual(message.promos?.[0].conditions, 'a'.repeat(EXTRACTED_PROMO_CONDITIONS_MAX_LENGTH - 1));
    for (const text of [message.inclusions?.[0], message.prizes?.[0].value, message.promos?.[0].value, message.promos?.[0].conditions]) {
      assert.ok(!lone.test(text ?? ''));
    }
    // An emoji that fits whole is kept.
    assert.deepStrictEqual(run({ inclusions: ['Kaos 😀'] }).inclusions, ['Kaos 😀']);
  });

  it('a stored row with a longer value is read back unchanged (readers do not cap)', () => {
    const long = 'z'.repeat(300);
    assert.strictEqual(readPrizeFacts([{ kind: 'MONEY', value: long }])[0].value, long);
    const promo = readPromoFacts([{ kind: 'OTHER', value: long, conditions: long }])[0];
    assert.strictEqual(promo.value, long);
    assert.strictEqual(promo.conditions, long);
    assert.strictEqual(readPrizeFacts(Array.from({ length: 8 }, () => ({ kind: 'MONEY', value: 'a' }))).length, 8);
  });
});

// V8's own check is the oracle for the tests (the project's TypeScript `lib` predates the method).
const wellFormed = (text: string): boolean => (text as unknown as { isWellFormed(): boolean }).isWellFormed();
// Story 11.4 review round 3, patch 2: a lone surrogate the model returns anywhere reaches no stored value. Checked on the whole message and on
// the insert values (what the Drizzle write receives), by looking for a lone surrogate in every string, whatever the field.
describe('lone surrogates from the model reach no stored value (round 3, patch 2)', () => {
  const HIGH = '\ud83d';
  const LOW = '\ude00';

  function lonePaths(value: unknown, path = '$'): string[] {
    if (typeof value === 'string') return wellFormed(value) ? [] : [path];
    if (Array.isArray(value)) return value.flatMap((item, i) => lonePaths(item, `${path}[${i}]`));
    if (value !== null && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => lonePaths(item, `${path}.${key}`));
    return [];
  }

  const dirty = (): GeminiEventPayload =>
    payload({
      prizes: [{ kind: 'ITEM', value: `Sepeda${HIGH} gunung` }, { kind: 'ITEM', value: HIGH }] as unknown as GeminiEventPayload['prizes'],
      promos: [{ kind: 'OTHER', value: `Diskon${LOW}`, conditions: `Kode${HIGH} A` }] as unknown as GeminiEventPayload['promos'],
      inclusions: [`Medali${HIGH}`, `${LOW}`, 'Jersey 🏅'],
      coreEventName: `Fun${HIGH} Run`,
      locationKeywords: [`Sleman${HIGH}`, `${LOW}Gamping`],
      // The production path: the post-extraction call builds the tiers with `decideEventTiers`; the transform's `readStoredEventTiers` is a reader.
      eventTiers: decideEventTiers(
        [
          { event: 'GENERAL', label: `Early${HIGH}`, kind: 'TIME_WINDOW', audience: 'PUBLIC', conditions: `a${LOW}` },
          { event: 'GENERAL', label: `${'x'.repeat(5000)}`, kind: 'OTHER', audience: 'PUBLIC' },
        ],
        'Event A',
        ['Event A'],
        ''
      ),
    });

  it('the message carries cleaned facts, inclusions, core name and keywords', () => {
    const message = transformGeminiResponseToEventInfo(dirty(), context);
    assert.deepStrictEqual(message.prizes, [{ kind: 'ITEM', value: 'Sepeda gunung' }]);
    assert.deepStrictEqual(message.promos, [{ kind: 'OTHER', value: 'Diskon', conditions: 'Kode A' }]);
    assert.deepStrictEqual(message.inclusions, ['Medali', 'Jersey 🏅']);
    assert.strictEqual(message.coreEventName, 'Fun Run');
    assert.deepStrictEqual(message.locationKeywords, ['Sleman', 'Gamping']);
    assert.deepStrictEqual(message.eventTiers?.map((t) => [t.label.length, t.conditions]), [[5, 'a'], [80, undefined]]);
    assert.deepStrictEqual(lonePaths({ ...message, schedules: undefined }), []);
  });

  it('the insert values hold no lone surrogate in any string, and JSON.stringify of each jsonb value writes no \\ud8xx escape', () => {
    const message = transformGeminiResponseToEventInfo(dirty(), context);
    const built = buildEventInsertValues(message, null);
    const values = built.event as unknown as Record<string, unknown>;
    assert.deepStrictEqual(lonePaths(built), []);
    for (const column of ['prizes', 'promos', 'eventTiers']) {
      assert.ok(!/\\ud[89a-f][0-9a-f]{2}/i.test(JSON.stringify(values[column] ?? null)), column);
    }
  });
});
