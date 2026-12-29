import { test } from 'node:test';
import assert from 'node:assert';
import {
  ACTIVITY_TYPES,
  captionHasFreeCue,
  countNonEventModelStages,
  decideIsFree,
  guardScheduleStages,
  normalizeActivityType,
  normalizeCoreEventName,
  normalizeParticipationMode,
  normalizePublicService,
  normalizeRegistrationAudience,
  readEventNaming,
  readPrizeFacts,
  readPromoFacts,
  boundExtractedFacts,
} from './extraction-facts.js';

test('closed-list normalizers return null for an unknown value', () => {
  assert.strictEqual(normalizeRegistrationAudience('VENDOR'), 'VENDOR');
  assert.strictEqual(normalizeRegistrationAudience('vendor'), null);
  assert.strictEqual(normalizeRegistrationAudience(3), null);
  assert.strictEqual(normalizeParticipationMode('move'), 'move');
  assert.strictEqual(normalizeParticipationMode('MOVE'), null);
  assert.strictEqual(normalizeActivityType('NONE'), 'NONE');
  assert.strictEqual(normalizeActivityType('SOMETHING'), null);
  // Story 11.39: only a JSON boolean is an answer; the string "true" is not true
  assert.strictEqual(normalizePublicService(true), true);
  assert.strictEqual(normalizePublicService(false), false);
  for (const value of ['true', 'false', 1, 0, null, undefined, {}, []]) assert.strictEqual(normalizePublicService(value), null);
  assert.strictEqual(ACTIVITY_TYPES.length, 8);
});

test('normalizeCoreEventName trims, collapses and caps', () => {
  assert.strictEqual(normalizeCoreEventName('  Fun   Run  '), 'Fun Run');
  assert.strictEqual(normalizeCoreEventName('   '), null);
  assert.strictEqual(normalizeCoreEventName(5), null);
  assert.strictEqual(normalizeCoreEventName(`${'a'.repeat(119)} ${'b'.repeat(10)}`)?.length, 119);
});

test('readEventNaming validates each field alone', () => {
  assert.deepStrictEqual(readEventNaming({ coreEventName: 'X', activityType: 'BAD', registrationAudience: 'PUBLIC', participationMode: 'bad' }), {
    coreEventName: 'X',
    activityType: null,
    registrationAudience: 'PUBLIC',
    participationMode: null,
  });
  assert.deepStrictEqual(readEventNaming(null), { coreEventName: null, activityType: null, registrationAudience: null, participationMode: null });
});

test('free cue and decideIsFree', () => {
  for (const caption of ['Masuk GRATIS', 'Free entry', 'tanpa biaya', 'tidak dipungut biaya', 'bebas biaya', 'cuma-cuma', 'no fee', 'HTM Rp 0', 'Rp. 0']) {
    assert.ok(captionHasFreeCue(caption), caption);
  }
  assert.ok(!captionHasFreeCue('HTM Rp 50.000'));
  assert.ok(!captionHasFreeCue('carefree'));
  assert.ok(!captionHasFreeCue(null));
  assert.strictEqual(decideIsFree(true, 'masuk gratis'), true);
  assert.strictEqual(decideIsFree(true, 'tiket 50rb'), null);
  assert.strictEqual(decideIsFree(false, 'masuk gratis'), null);
  assert.strictEqual(decideIsFree(null, 'masuk gratis'), null);
  assert.strictEqual(decideIsFree(undefined, ''), null);
});

test('guardScheduleStages keeps valid model stages and fills the rest by the title rule', () => {
  const rows = [
    { title: 'Race Day', startDate: '2026-12-10', endDate: null, stage: 'registration' },
    { title: 'Pendaftaran Batch 1', startDate: '2026-11-01', endDate: '2026-11-20', stage: undefined },
    { title: 'Pengumuman Pemenang', startDate: '2026-12-15', endDate: null, stage: 'nonsense' },
    { title: 'Anything', startDate: '2026-12-16', endDate: null, stage: 'other' },
    { title: null, startDate: null, endDate: null, stage: 7 },
  ];
  assert.deepStrictEqual(guardScheduleStages(rows), [
    { stage: 'registration', stageSource: 'model' },
    { stage: 'registration', stageSource: 'rule_v2' },
    { stage: 'announcement', stageSource: 'rule_v2' },
    { stage: 'other', stageSource: 'model' },
    { stage: 'event', stageSource: 'rule_v2' },
  ]);
});

test('guardScheduleStages: a lone one-date ticket-sale row is the event day, but not beside a real event row', () => {
  const sale = { title: 'Early Bird Ticket Sale', startDate: '2026-11-01', endDate: null, stage: undefined };
  assert.deepStrictEqual(guardScheduleStages([sale]), [{ stage: 'event', stageSource: 'rule_v2' }]);
  assert.deepStrictEqual(
    guardScheduleStages([sale, { title: 'Main Show', startDate: '2026-12-01', endDate: null, stage: undefined }]).map((g) => g.stage),
    ['registration', 'event'],
  );
  assert.deepStrictEqual(guardScheduleStages([]), []);
});

test('readPrizeFacts and readPromoFacts read arrays, jsonb strings and legacy strings', () => {
  assert.deepStrictEqual(
    readPrizeFacts([{ kind: 'MONEY', value: ' Rp 1 juta ', isTotal: true }, { kind: 'X', value: 'Medal' }, { kind: 'ITEM', value: '' }, 'Trophy', '  ', 5, null, { kind: 'ITEM', value: 'Bag', isTotal: 'yes' }, { kind: 'ITEM', value: 42 }]),
    [
      { kind: 'MONEY', value: 'Rp 1 juta', isTotal: true },
      { kind: 'OTHER', value: 'Medal' },
      { kind: 'OTHER', value: 'Trophy' },
      { kind: 'ITEM', value: 'Bag' },
    ],
  );
  assert.deepStrictEqual(readPrizeFacts(JSON.stringify([{ kind: 'ITEM', value: 'Bag' }])), [{ kind: 'ITEM', value: 'Bag' }]);
  assert.deepStrictEqual(readPrizeFacts('not json'), []);
  assert.deepStrictEqual(readPrizeFacts(null), []);
  assert.deepStrictEqual(readPrizeFacts({ a: 1 }), []);
  assert.deepStrictEqual(
    readPromoFacts([{ kind: 'PERCENT_OFF', value: '20%', conditions: ' member ' }, { kind: 'Z', value: 'Deal', conditions: '' }, 'Old text', ' ', 3, null, { value: '' }]),
    [
      { kind: 'PERCENT_OFF', value: '20%', conditions: 'member' },
      { kind: 'OTHER', value: 'Deal' },
      { kind: 'OTHER', value: 'Old text' },
    ],
  );
  assert.deepStrictEqual(readPromoFacts(undefined), []);
});

test('countNonEventModelStages counts valid non-event model stages only', () => {
  assert.strictEqual(countNonEventModelStages([{ stage: 'registration' }, { stage: 'event' }, { stage: 'other' }, { stage: 'bogus' }, {}, { stage: 3 }]), 2);
  assert.strictEqual(countNonEventModelStages([]), 0);
});

// V8's own check is the oracle for the tests (the project's TypeScript `lib` predates the method).
const wellFormed = (text: string): boolean => (text as unknown as { isWellFormed(): boolean }).isWellFormed();
// Story 11.4 review round 3, patch 2: the write-path bounds also strip lone surrogates (the model's, not only a cut's) and drop what is left empty.
const HIGH = '\ud83d';
const LOW = '\ude00';

test('boundExtractedFacts strips a lone surrogate in the middle, at the start and at the end of every text it writes', () => {
  const out = boundExtractedFacts({
    prizes: [{ kind: 'ITEM', value: `Sepeda${HIGH} gunung` }, { kind: 'MONEY', value: `${LOW}Rp 1 juta`, isTotal: true }],
    promos: [{ kind: 'PERCENT_OFF', value: `20%${HIGH}`, conditions: `Kode${LOW} A` }],
    inclusions: [`Medali${HIGH}`, `${LOW}Jersey`, `Snack${HIGH}${LOW}`],
  });
  assert.deepStrictEqual(out.prizes, [{ kind: 'ITEM', value: 'Sepeda gunung' }, { kind: 'MONEY', value: 'Rp 1 juta', isTotal: true }]);
  assert.deepStrictEqual(out.promos, [{ kind: 'PERCENT_OFF', value: '20%', conditions: 'Kode A' }]);
  // The last inclusion is a whole pair (a high then a low): it stays.
  assert.deepStrictEqual(out.inclusions, ['Medali', 'Jersey', `Snack${HIGH}${LOW}`]);
  assert.ok(!/\\ud[89a-f][0-9a-f]{2}/i.test(JSON.stringify(out)), 'JSON.stringify writes no lone surrogate escape');
});

test('boundExtractedFacts drops a prize, a promo or an inclusion whose text is only a lone surrogate (stored empty is worse than absent)', () => {
  const out = boundExtractedFacts({
    prizes: [{ kind: 'ITEM', value: HIGH }, { kind: 'ITEM', value: ` ${LOW} ` }, { kind: 'ITEM', value: 'Piala' }],
    promos: [{ kind: 'OTHER', value: `${LOW}${HIGH}` }, { kind: 'OTHER', value: 'Diskon', conditions: HIGH }],
    inclusions: [HIGH, 'Medali', `${LOW}`],
  });
  assert.deepStrictEqual(out.prizes, [{ kind: 'ITEM', value: 'Piala' }]);
  // A promo whose conditions are only a lone surrogate keeps its value and writes no `conditions` key at all.
  assert.deepStrictEqual(out.promos, [{ kind: 'OTHER', value: 'Diskon' }]);
  assert.deepStrictEqual(out.inclusions, ['Medali']);
});

test('boundExtractedFacts: an entry that is empty after the strip does not use one of the 6 slots', () => {
  const out = boundExtractedFacts({
    prizes: [...Array.from({ length: 3 }, () => ({ kind: 'ITEM' as const, value: HIGH })), ...Array.from({ length: 6 }, (_, i) => ({ kind: 'ITEM' as const, value: `P${i}` }))],
    promos: [],
    inclusions: [HIGH, HIGH, 'a', 'b', 'c', 'd', 'e', 'f', 'g'],
  });
  assert.deepStrictEqual(out.prizes.map((p) => p.value), ['P0', 'P1', 'P2', 'P3', 'P4', 'P5']);
  assert.deepStrictEqual(out.inclusions, ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('boundExtractedFacts keeps the first 6 promos that are not empty, and a promo without conditions gets none', () => {
  const out = boundExtractedFacts({
    prizes: [],
    promos: [
      { kind: 'OTHER', value: HIGH },
      ...Array.from({ length: 8 }, (_, i) => ({ kind: 'OTHER' as const, value: `Promo ${i}`, ...(i === 1 ? { conditions: 'syarat' } : {}) })),
    ],
    inclusions: [],
  });
  assert.deepStrictEqual(out.promos.map((p) => p.value), ['Promo 0', 'Promo 1', 'Promo 2', 'Promo 3', 'Promo 4', 'Promo 5']);
  assert.deepStrictEqual(out.promos.map((p) => p.conditions), [undefined, 'syarat', undefined, undefined, undefined, undefined]);
  assert.ok(!('conditions' in out.promos[0]));
});

test('boundExtractedFacts keeps a valid emoji pair whole, and cuts at the bounds without half an emoji', () => {
  const out = boundExtractedFacts({
    prizes: [{ kind: 'ITEM', value: 'Piala 🏆 juara' }, { kind: 'ITEM', value: `${'p'.repeat(79)}😀 tail` }],
    promos: [{ kind: 'OTHER', value: 'Diskon 🎉', conditions: `${'c'.repeat(79)}😀 tail` }],
    inclusions: ['Medali 🏅', `${'i'.repeat(39)}😀 tail`],
  });
  assert.strictEqual(out.prizes[0].value, 'Piala 🏆 juara');
  assert.strictEqual(out.prizes[1].value, 'p'.repeat(79));
  assert.strictEqual(out.promos[0].value, 'Diskon 🎉');
  assert.strictEqual(out.promos[0].conditions, 'c'.repeat(79));
  assert.strictEqual(out.inclusions[0], 'Medali 🏅');
  assert.strictEqual(out.inclusions[1], 'i'.repeat(39));
  assert.ok(JSON.stringify(out).includes('🏆'));
});

test('boundExtractedFacts leaves the readers of stored rows alone: readPrizeFacts still returns a stored value as it is', () => {
  // The write path strips; a reader of a stored row never rewrites what is stored.
  assert.deepStrictEqual(readPrizeFacts([{ kind: 'ITEM', value: `a${HIGH}b` }]), [{ kind: 'ITEM', value: `a${HIGH}b` }]);
  assert.deepStrictEqual(readPromoFacts([{ kind: 'OTHER', value: `a${LOW}b` }]), [{ kind: 'OTHER', value: `a${LOW}b` }]);
});

test('normalizeCoreEventName strips a lone surrogate before it trims and caps', () => {
  assert.strictEqual(normalizeCoreEventName(`Fun${HIGH} Run`), 'Fun Run');
  assert.strictEqual(normalizeCoreEventName(` ${HIGH} `), null);
  assert.strictEqual(wellFormed(normalizeCoreEventName(`${'a'.repeat(118)}😀 b`) ?? ""), true);
});
