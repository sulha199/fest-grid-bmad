import { test } from 'node:test';
import assert from 'node:assert';
import type { ScheduleStage } from '@festgrid/shared-types';
import { computeDisplayFlags, type DisplayFlagInput, type DisplayFlagRow } from './compute-display-flags.js';
import { isVendorRegistrationTitle } from './registration-audience-label.js';

function row(id: string, stage: ScheduleStage, startDate = '2027-03-10', title: string | null = null, endDate: string | null = null): DisplayFlagRow {
  return { id, stage, title, startDate, endDate };
}

function flagged(input: DisplayFlagInput): string[] {
  return computeDisplayFlags(input)
    .filter((f) => f.isDisplay)
    .map((f) => f.id);
}

function mainOf(input: DisplayFlagInput): string[] {
  return computeDisplayFlags(input)
    .filter((f) => f.isMainSchedule)
    .map((f) => f.id);
}

test('empty input returns an empty list', () => {
  assert.deepStrictEqual(computeDisplayFlags({ rows: [] }), []);
});

test('rule 1: event rows are flagged and nothing else is', () => {
  const rows = [row('a', 'registration', '2027-03-01'), row('b', 'event', '2027-03-10'), row('c', 'announcement', '2027-03-12'), row('d', 'other', '2027-03-11')];
  assert.deepStrictEqual(flagged({ rows }), ['b']);
});

test('rule 1: every row other means every row is flagged; other beside another stage is not', () => {
  assert.deepStrictEqual(flagged({ rows: [row('a', 'other'), row('b', 'other', '2027-03-11')] }), ['a', 'b']);
  assert.deepStrictEqual(flagged({ rows: [row('a', 'other'), row('b', 'preparation')] }), ['b']);
});

test('rule 1: an event row beats a competition submission and a registration', () => {
  const rows = [row('a', 'submission'), row('b', 'event'), row('c', 'registration')];
  assert.deepStrictEqual(flagged({ rows, types: ['COMPETITION'] }), ['b']);
});

test('rule 2: a competition without an event row flags its submission rows', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Pendaftaran Lomba'), row('b', 'submission', '2027-03-05'), row('c', 'announcement', '2027-03-20')];
  assert.deepStrictEqual(flagged({ rows, types: ['COMPETITION'] }), ['b']);
});

test('rule 3: a competition with only registration rows flags the unblocked ones (the dummy date)', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Pendaftaran Lomba'), row('b', 'registration', '2027-03-02', 'Booth tenant'), row('c', 'announcement', '2027-03-20')];
  assert.deepStrictEqual(flagged({ rows, types: ['COMPETITION'] }), ['a']);
});

test('rule 3 applies only to a competition: a non-competition with registration plus announcement flags both (rule 5)', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Pendaftaran'), row('b', 'announcement', '2027-03-20')];
  assert.deepStrictEqual(flagged({ rows, types: ['SEMINAR'] }), ['a', 'b']);
  assert.deepStrictEqual(flagged({ rows }), ['a', 'b']);
});

test('rule 3 with only blocked registration rows falls through to rule 5, which flags the other rows', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Tenant registration'), row('b', 'announcement', '2027-03-20')];
  assert.deepStrictEqual(flagged({ rows, types: ['COMPETITION'] }), ['b']);
});

test('rule 4: a race pack flags the unblocked registration rows', () => {
  const rows = [row('a', 'registration', '2027-03-01'), row('b', 'preparation', '2027-03-05')];
  assert.deepStrictEqual(flagged({ rows, activityType: 'RACE_PACK_COLLECTION' }), ['a']);
});

test('rule 4: a race pack with only a preparation row flags the pickup row', () => {
  const rows = [row('a', 'preparation', '2027-03-05'), row('b', 'announcement', '2027-03-06')];
  assert.deepStrictEqual(flagged({ rows, activityType: 'RACE_PACK_COLLECTION' }), ['a']);
});

test('rule 4: a race pack with neither falls through to rule 5; another or missing activity type is rule 5', () => {
  const rows = [row('a', 'announcement', '2027-03-05'), row('b', 'registration', '2027-03-01', 'Booth vendor')];
  assert.deepStrictEqual(flagged({ rows, activityType: 'RACE_PACK_COLLECTION' }), ['a']);
  const plain = [row('a', 'registration', '2027-03-01'), row('b', 'preparation', '2027-03-05')];
  assert.deepStrictEqual(flagged({ rows: plain, activityType: 'OTHER' }), ['a', 'b']);
  assert.deepStrictEqual(flagged({ rows: plain, activityType: null }), ['a', 'b']);
});

test('rule 5: other rows are not flagged beside real stages', () => {
  const rows = [row('a', 'other'), row('b', 'preparation'), row('c', 'submission')];
  assert.deepStrictEqual(flagged({ rows }), ['b', 'c']);
});

test('blocked registration: vendor and sponsor audience block, the others never do', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Pendaftaran'), row('b', 'announcement', '2027-03-05')];
  assert.deepStrictEqual(flagged({ rows, registrationAudience: 'VENDOR' }), ['b']);
  assert.deepStrictEqual(flagged({ rows, registrationAudience: 'SPONSOR' }), ['b']);
  for (const audience of ['MIXED', 'PUBLIC', null, undefined] as const) {
    assert.deepStrictEqual(flagged({ rows, registrationAudience: audience }), ['a', 'b'], String(audience));
  }
});

test('a vendor-only event has no flagged row and still has one main row', () => {
  const rows = [row('b', 'registration', '2027-03-05', 'Daftar tenant'), row('a', 'registration', '2027-03-05', 'Booth UMKM')];
  const result = computeDisplayFlags({ rows });
  assert.deepStrictEqual(result.map((f) => f.isDisplay), [false, false]);
  assert.deepStrictEqual(mainOf({ rows }), ['a']);
});

test('main row: the earliest start date among flagged rows, ties by id, not the nearest to now', () => {
  const rows = [row('z', 'event', '2027-03-10'), row('y', 'event', '2027-03-01'), row('x', 'event', '2027-03-01'), row('w', 'event', '2027-04-01')];
  assert.deepStrictEqual(flagged({ rows }), ['z', 'y', 'x', 'w']);
  assert.deepStrictEqual(mainOf({ rows }), ['x']);
});

test('main row: an earlier unflagged row never becomes main while a row is flagged', () => {
  const rows = [row('a', 'registration', '2027-01-01', 'Pendaftaran'), row('b', 'event', '2027-03-10')];
  assert.deepStrictEqual(mainOf({ rows }), ['b']);
});

test('output keeps input order for unsorted input', () => {
  const rows = [row('c', 'event', '2027-05-01'), row('a', 'event', '2027-03-01'), row('b', 'other', '2027-04-01')];
  assert.deepStrictEqual(computeDisplayFlags({ rows }).map((f) => f.id), ['c', 'a', 'b']);
  assert.deepStrictEqual(mainOf({ rows }), ['a']);
});

test('a row object that carries a model main flag is ignored', () => {
  const rows = [{ ...row('a', 'event', '2027-03-10'), isMainSchedule: true }, row('b', 'event', '2027-03-01')];
  assert.deepStrictEqual(mainOf({ rows }), ['b']);
});

test('isVendorRegistrationTitle: whole words, any case, per word', () => {
  for (const word of ['tenant', 'booth', 'vendor', 'sponsor', 'UMKM']) {
    assert.strictEqual(isVendorRegistrationTitle(`Open ${word} now`), true, word);
    assert.strictEqual(isVendorRegistrationTitle(word.toUpperCase()), true, word);
  }
  assert.strictEqual(isVendorRegistrationTitle('Pendaftaran Tenant, Booth & Sponsor'), true);
  assert.strictEqual(isVendorRegistrationTitle('sponsorship deck'), false);
  assert.strictEqual(isVendorRegistrationTitle('booths'), false);
  assert.strictEqual(isVendorRegistrationTitle('Pendaftaran peserta'), false);
  assert.strictEqual(isVendorRegistrationTitle(null), false);
  assert.strictEqual(isVendorRegistrationTitle(''), false);
});

// Story 11.27 (AD-58): the ACTIVITY type has no rule of its own; compute-display-flags.ts is unchanged.
test('Story 11.27: an ACTIVITY event follows the default rule, with and without a race-pack row', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Pendaftaran'), row('b', 'announcement', '2027-03-20')];
  assert.deepStrictEqual(flagged({ rows, types: ['ACTIVITY'] }), flagged({ rows }));
  assert.deepStrictEqual(flagged({ rows, types: ['ACTIVITY'] }), ['a', 'b']);
  const withPickup = [row('a', 'registration', '2027-03-01', 'Pendaftaran'), row('b', 'preparation', '2027-03-05')];
  assert.deepStrictEqual(flagged({ rows: withPickup, types: ['ACTIVITY'] }), flagged({ rows: withPickup }));
  assert.deepStrictEqual(flagged({ rows: withPickup, types: ['ACTIVITY'], activityType: 'RACE_PACK_COLLECTION' }), flagged({ rows: withPickup, activityType: 'RACE_PACK_COLLECTION' }));
});

test('Story 11.27: an event typed ACTIVITY and COMPETITION follows the competition rule', () => {
  const rows = [row('a', 'registration', '2027-03-01', 'Pendaftaran Lomba'), row('b', 'submission', '2027-03-05'), row('c', 'announcement', '2027-03-20')];
  assert.deepStrictEqual(flagged({ rows, types: ['ACTIVITY', 'COMPETITION'] }), ['b']);
  assert.deepStrictEqual(flagged({ rows, types: ['ACTIVITY', 'COMPETITION'] }), flagged({ rows, types: ['COMPETITION'] }));
});

// Story 11.33, rule 0 (fictional May 2027 fixtures).
function monthRow(id: string, stage: ScheduleStage, startDate = '2027-05-01', endDate = '2027-05-31'): DisplayFlagRow {
  return { id, stage, title: null, startDate, endDate, datePrecision: 'month' };
}

test('rule 0: a month row is not flagged when a day row of that month has stage event', () => {
  const rows = [monthRow('m', 'registration'), row('d', 'event', '2027-05-12')];
  assert.deepStrictEqual(flagged({ rows }), ['d']);
  assert.deepStrictEqual(mainOf({ rows }), ['d']);
});

test('rule 0: a month row is not flagged when a day row of that month has the same stage', () => {
  const rows = [monthRow('m', 'registration'), row('d', 'registration', '2027-05-01', 'Pendaftaran')];
  assert.deepStrictEqual(flagged({ rows }), ['d']);
  assert.deepStrictEqual(mainOf({ rows }), ['d']);
});

test('rule 0: a day row of another month or another stage does not supersede the month row', () => {
  assert.deepStrictEqual(flagged({ rows: [monthRow('m', 'event'), row('d', 'event', '2027-06-02')] }), ['m', 'd']);
  assert.deepStrictEqual(flagged({ rows: [monthRow('m', 'registration'), row('d', 'announcement', '2027-05-12')] }), ['m', 'd']);
});

test('rule 0: a month row beside a day row of the same month is not the main row even when both start on the 1st', () => {
  const rows = [monthRow('a', 'event'), row('b', 'event', '2027-05-01')];
  assert.deepStrictEqual(mainOf({ rows }), ['b']);
});

test('rule 0: a month-only event follows rules 1 to 5 unchanged', () => {
  assert.deepStrictEqual(flagged({ rows: [monthRow('m', 'event')] }), ['m']);
  assert.deepStrictEqual(flagged({ rows: [monthRow('m', 'registration'), monthRow('n', 'announcement', '2027-06-01', '2027-06-30')] }), ['m', 'n']);
  assert.deepStrictEqual(mainOf({ rows: [monthRow('m', 'event'), monthRow('n', 'event', '2027-06-01', '2027-06-30')] }), ['m']);
});

test('rule 0: an event with no month row gets the same flags with an explicit day precision as without it', () => {
  const plain = [row('a', 'registration', '2027-03-01'), row('b', 'event', '2027-03-10'), row('c', 'announcement', '2027-03-12'), row('d', 'other', '2027-03-11')];
  const explicit = plain.map((r) => ({ ...r, datePrecision: 'day' as const }));
  assert.deepStrictEqual(computeDisplayFlags({ rows: explicit }), computeDisplayFlags({ rows: plain }));
});

test('Story 11.39: a PUBLIC_SERVICE event follows the default rule (the type changes no flag)', () => {
  const inputs: DisplayFlagRow[][] = [
    [row('a', 'registration', '2027-03-01'), row('b', 'event', '2027-03-10'), row('c', 'announcement', '2027-03-12')],
    [row('a', 'other'), row('b', 'other', '2027-03-11')],
    [row('a', 'submission'), row('b', 'registration')],
    [row('a', 'event', '2027-03-10', null, '2027-03-12'), row('b', 'event', '2027-03-20')],
    [],
  ];
  for (const rows of inputs) {
    assert.deepStrictEqual(computeDisplayFlags({ rows, types: ['PUBLIC_SERVICE'] }), computeDisplayFlags({ rows }));
    assert.deepStrictEqual(computeDisplayFlags({ rows, types: ['PUBLIC_SERVICE', 'PROMOTION'] }), computeDisplayFlags({ rows, types: ['PROMOTION'] }));
  }
});
