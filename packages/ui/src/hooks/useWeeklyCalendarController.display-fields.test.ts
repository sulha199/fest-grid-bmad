import { describe, it, expect } from 'vitest';
import { mapCalendarSchedules } from './useWeeklyCalendarController';
import type { CalendarSourceEvent } from './useWeeklyCalendarController.types';

// Story 11.13 (AC 20): the weekly calendar drops unflagged rows and buckets by the display dates.
const event = (schedules: CalendarSourceEvent['schedules']): CalendarSourceEvent => ({ id: 'e1', slug: 'e', eventName: 'E', schedules });

describe('mapCalendarSchedules — display fields (Story 11.13)', () => {
  it('drops rows with isDisplay === false', () => {
    const out = mapCalendarSchedules<CalendarSourceEvent, { id: string }>([
      event([
        { id: 'a', eventStartDate: '2026-01-01', isDisplay: false },
        { id: 'b', eventStartDate: '2026-01-02', isDisplay: true },
      ]),
    ]);
    expect(out.map((s) => s.id)).toEqual(['b']);
  });

  it('buckets by displayStartDate / displayEndDate when present and passes the flags on', () => {
    const [s] = mapCalendarSchedules<CalendarSourceEvent, Record<string, unknown>>([
      event([
        {
          id: 'a',
          eventStartDate: '2026-03-01',
          eventEndDate: '2026-03-05',
          isDisplay: true,
          displayIsDummy: true,
          stage: 'registration',
          displayStartDate: '2026-02-01',
          displayEndDate: '2026-02-01',
        },
      ]),
    ]);
    expect(s.eventStartDate).toBe('2026-02-01');
    expect(s.eventEndDate).toBe('2026-02-01');
    expect(s.displayIsDummy).toBe(true);
    expect(s.isDisplay).toBe(true);
    expect(s.stage).toBe('registration');
  });

  it('keeps the real dates and every row when the fields are absent (older cache)', () => {
    const out = mapCalendarSchedules<CalendarSourceEvent, Record<string, unknown>>([
      event([{ id: 'a', eventStartDate: '2026-01-01', eventEndDate: '2026-01-02' }]),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].eventStartDate).toBe('2026-01-01');
    expect(out[0].eventEndDate).toBe('2026-01-02');
  });

  it('uses the real dates when the display columns are null (row never flagged or no display range)', () => {
    const [s] = mapCalendarSchedules<CalendarSourceEvent, Record<string, unknown>>([
      event([{ id: 'a', eventStartDate: '2026-01-01', isDisplay: true, displayStartDate: null, displayEndDate: null }]),
    ]);
    expect(s.eventStartDate).toBe('2026-01-01');
  });
});
