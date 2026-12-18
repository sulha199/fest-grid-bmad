import { describe, it, expect } from 'vitest';
import { getScheduleTimeState } from './schedule-time-state';

const NOW = new Date('2026-12-10T05:00:00Z');

describe('getScheduleTimeState (Story 11.25, PB7)', () => {
  it('ENDED when the end day is before today in the row zone', () => {
    expect(getScheduleTimeState({ eventStartDate: '2026-12-01', eventEndDate: '2026-12-02' }, NOW, 'UTC')).toBe('ENDED');
  });

  it('NOW when the row started and has not ended (a multi-day run)', () => {
    expect(getScheduleTimeState({ eventStartDate: '2026-12-09', eventEndDate: '2026-12-12' }, NOW, 'UTC')).toBe('NOW');
  });

  it('UPCOMING when the row starts later', () => {
    expect(getScheduleTimeState({ eventStartDate: '2026-12-20', eventEndDate: null }, NOW, 'UTC')).toBe('UPCOMING');
  });

  it('a timed row that started earlier today and has an end time later today is NOW; after its end time it is ENDED', () => {
    const row = { eventStartDate: '2026-12-10', eventStartTime: '09:00:00', eventEndDate: '2026-12-10', eventEndTime: '21:00:00' };
    expect(getScheduleTimeState(row, NOW, 'Asia/Jakarta')).toBe('NOW'); // 12:00 in Jakarta
    expect(getScheduleTimeState(row, new Date('2026-12-10T15:00:00Z'), 'Asia/Jakarta')).toBe('ENDED'); // 22:00 in Jakarta
    expect(getScheduleTimeState(row, new Date('2026-12-10T01:00:00Z'), 'Asia/Jakarta')).toBe('UPCOMING'); // 08:00 in Jakarta
  });

  it('reads the row in its own RESOLVED zone, not the viewer zone; a NEEDS_CLARIFICATION zone is ignored', () => {
    const row = { eventStartDate: '2026-12-10', eventStartTime: '09:00:00', eventEndDate: '2026-12-10', eventEndTime: '10:00:00' };
    // 05:00Z is 12:00 in Jakarta (after the 10:00 end) but 05:00 in UTC (before the 09:00 start).
    expect(getScheduleTimeState({ ...row, timezone: 'Asia/Jakarta', timezoneStatus: 'RESOLVED' }, NOW, 'UTC')).toBe('ENDED');
    expect(getScheduleTimeState({ ...row, timezone: 'Asia/Jakarta', timezoneStatus: 'NEEDS_CLARIFICATION' }, NOW, 'UTC')).toBe('UPCOMING');
  });

  it('a row with no start date reads as upcoming and does not throw', () => {
    expect(getScheduleTimeState({ eventStartDate: undefined } as never, new Date('2026-12-10T05:00:00Z'), 'UTC')).toBe('UPCOMING');
  });
});
