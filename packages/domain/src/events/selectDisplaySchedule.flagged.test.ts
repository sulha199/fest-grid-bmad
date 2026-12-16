import test from 'node:test';
import assert from 'node:assert';
import { selectDisplaySchedule, type SelectableSchedule } from './selectDisplaySchedule.js';

// Fixed "now": 2026-09-14 UTC.
const NOW = new Date(Date.UTC(2026, 8, 14, 12, 0, 0));

function row(partial: Partial<SelectableSchedule> & Pick<SelectableSchedule, 'eventStartDate'>): SelectableSchedule {
  return { isMainSchedule: false, ...partial };
}

test('flagged-rows mode ignores an unflagged row, even when it is the nearest upcoming one', () => {
  const picked = selectDisplaySchedule(
    [
      row({ id: 'window', isDisplay: false, eventStartDate: '2026-09-20', displayStartDate: null, displayEndDate: null }),
      row({ id: 'day', isDisplay: true, eventStartDate: '2026-10-05', displayStartDate: '2026-10-05', displayEndDate: '2026-10-05' }),
    ],
    NOW
  );
  assert.strictEqual(picked?.id, 'day');
});

test('flagged-rows mode reads the display dates: a registration window shows its end as the dummy date', () => {
  const picked = selectDisplaySchedule(
    [
      row({ id: 'closed', isDisplay: true, eventStartDate: '2026-08-01', displayStartDate: '2026-08-30', displayEndDate: '2026-08-30' }),
      row({ id: 'open', isDisplay: true, eventStartDate: '2026-08-01', eventEndDate: '2026-09-30', displayStartDate: '2026-09-30', displayEndDate: '2026-09-30' }),
    ],
    NOW
  );
  assert.strictEqual(picked?.id, 'open');
});

test('flagged-rows mode falls back to the real dates when a display field is absent', () => {
  const picked = selectDisplaySchedule(
    [
      row({ id: 'a', isDisplay: true, eventStartDate: '2026-10-09' }),
      row({ id: 'b', isDisplay: true, eventStartDate: '2026-10-01', eventEndDate: '2026-10-02' }),
    ],
    NOW
  );
  assert.strictEqual(picked?.id, 'b');
});

test('flagged-rows mode: no upcoming row falls back to the main row, then to the earliest flagged row', () => {
  const withMain = selectDisplaySchedule(
    [
      row({ id: 'early', isDisplay: true, eventStartDate: '2026-01-01', displayStartDate: '2026-01-01', displayEndDate: '2026-01-01' }),
      row({ id: 'main', isMainSchedule: true, isDisplay: true, eventStartDate: '2026-02-01', displayStartDate: '2026-02-01', displayEndDate: '2026-02-01' }),
      row({ id: 'hidden-main', isMainSchedule: false, isDisplay: false, eventStartDate: '2025-01-01' }),
    ],
    NOW
  );
  assert.strictEqual(withMain?.id, 'main');
  const noMain = selectDisplaySchedule(
    [
      row({ id: 'later', isDisplay: true, eventStartDate: '2026-02-01', displayStartDate: '2026-02-01', displayEndDate: '2026-02-01' }),
      row({ id: 'early', isDisplay: true, eventStartDate: '2026-01-01', displayStartDate: '2026-01-01', displayEndDate: '2026-01-01' }),
    ],
    NOW
  );
  assert.strictEqual(noMain?.id, 'early');
});

test('flagged-rows mode: a same-date tie goes to the earlier start time', () => {
  const picked = selectDisplaySchedule(
    [
      row({ id: 'late', isDisplay: true, eventStartDate: '2026-10-01', eventStartTime: '20:00:00' }),
      row({ id: 'early', isDisplay: true, eventStartDate: '2026-10-01', eventStartTime: '10:00:00' }),
    ],
    NOW
  );
  assert.strictEqual(picked?.id, 'early');
});

test('flagged-rows mode: no flagged row means no display schedule', () => {
  assert.strictEqual(selectDisplaySchedule([row({ isDisplay: false, eventStartDate: '2026-10-01' })], NOW), null);
});

test('real-date mode: with no isDisplay on any row the real dates and the main flag decide, as before', () => {
  const picked = selectDisplaySchedule(
    [
      row({ id: 'old-main', isMainSchedule: true, eventStartDate: '2026-01-01', displayStartDate: '2026-12-01', displayEndDate: '2026-12-01' }),
      row({ id: 'old', eventStartDate: '2026-02-01' }),
    ],
    NOW
  );
  assert.strictEqual(picked?.id, 'old-main');
});

test('a row whose isDisplay is null counts as flagged', () => {
  const picked = selectDisplaySchedule([row({ id: 'a', isDisplay: null, eventStartDate: '2026-10-01' }), row({ id: 'b', isDisplay: true, eventStartDate: '2026-11-01' })], NOW);
  assert.strictEqual(picked?.id, 'a');
});
