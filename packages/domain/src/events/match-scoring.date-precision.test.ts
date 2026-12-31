import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateStubRepeat } from './match-scoring.js';
import { minScheduleDayDifference } from './match-signals.js';
import type { StubRepeatInput } from './match-types.js';

// Story 11.33, dedup safety rule. Fictional May 2027 fixtures.
const day = (d: string) => ({ eventStartDate: d, datePrecision: 'day' as const });
const month = (d: string) => ({ eventStartDate: d, datePrecision: 'month' as const });

test('minScheduleDayDifference: with every row day (or absent) the result is the same as before', () => {
  assert.equal(minScheduleDayDifference([{ eventStartDate: '2027-05-10' }], [{ eventStartDate: '2027-05-12' }]), 2);
  assert.equal(minScheduleDayDifference([day('2027-05-10')], [{ eventStartDate: '2027-05-10' }]), 0);
});

test('minScheduleDayDifference: two month rows are 0 apart in the same month and have no distance otherwise', () => {
  assert.equal(minScheduleDayDifference([month('2027-05-01')], [month('2027-05-01')]), 0);
  assert.equal(minScheduleDayDifference([month('2027-05-01')], [month('2027-06-01')]), Infinity);
  assert.equal(minScheduleDayDifference([month('2027-05-01')], [month('2027-04-01')]), Infinity);
});

test('minScheduleDayDifference: a month row against a day row has no distance, even on the 1st', () => {
  assert.equal(minScheduleDayDifference([month('2027-05-01')], [day('2027-05-01')]), Infinity);
  assert.equal(minScheduleDayDifference([day('2027-05-02')], [month('2027-05-01')]), Infinity);
});

test('minScheduleDayDifference: other pairs still count when one pair is skipped', () => {
  assert.equal(minScheduleDayDifference([month('2027-05-01'), day('2027-05-20')], [day('2027-05-21'), month('2027-05-01')]), 0);
  assert.equal(minScheduleDayDifference([month('2027-05-01'), day('2027-05-20')], [day('2027-05-21')]), 1);
});

test('minScheduleDayDifference: an unparseable date is skipped for a month row too', () => {
  assert.equal(minScheduleDayDifference([month('2027-05-01')], [month('not-a-date')]), Infinity);
});

function stub(newSchedules: StubRepeatInput['newSchedules'], candidateSchedules: StubRepeatInput['candidateSchedules']): StubRepeatInput {
  return {
    newIsStub: true,
    candidateIsStub: true,
    newEventName: 'Spring Night Market',
    candidateEventName: 'Spring Night Market',
    newSchedules,
    candidateSchedules,
  };
}

test('stub repeat: two month stubs of one month link; a month stub never links a day stub on the 1st', () => {
  const venue = { location: 'Hall A' };
  assert.equal(evaluateStubRepeat(stub([{ ...month('2027-05-01'), ...venue }], [{ ...month('2027-05-01'), ...venue }])), 'match');
  assert.equal(evaluateStubRepeat(stub([{ ...month('2027-05-01'), ...venue }], [{ ...day('2027-05-01'), ...venue }])), 'no-same-date');
  assert.equal(evaluateStubRepeat(stub([{ ...day('2027-05-01'), ...venue }], [{ ...day('2027-05-01'), ...venue }])), 'match');
});
