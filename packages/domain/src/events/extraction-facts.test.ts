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
  normalizeRegistrationAudience,
  readEventNaming,
  readPrizeFacts,
  readPromoFacts,
} from './extraction-facts.js';

test('closed-list normalizers return null for an unknown value', () => {
  assert.strictEqual(normalizeRegistrationAudience('VENDOR'), 'VENDOR');
  assert.strictEqual(normalizeRegistrationAudience('vendor'), null);
  assert.strictEqual(normalizeRegistrationAudience(3), null);
  assert.strictEqual(normalizeParticipationMode('move'), 'move');
  assert.strictEqual(normalizeParticipationMode('MOVE'), null);
  assert.strictEqual(normalizeActivityType('NONE'), 'NONE');
  assert.strictEqual(normalizeActivityType('SOMETHING'), null);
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
