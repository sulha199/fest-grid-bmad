/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import { EventCard } from './EventCard';

// Story 16.10 (AC 11): `startTimeOnly`. Fictional fixtures only.
const resolver = (stage: string, date: string) => (stage === 'registration' ? `Register by ${date}` : null);
const meta = (c: HTMLElement) => c.querySelector('[data-event-card-meta]');

function renderCard(extra: Partial<ComponentProps<typeof EventCard>> = {}) {
  return render(
    <EventCard eventName="Fictional Fest" startDate="2026-11-06" startTime="19:30" locale="en-US" timezone="Asia/Jakarta" labels={{ dummyDateLabel: resolver }} startTimeOnly {...extra} />,
  );
}

describe('EventCard startTimeOnly (Story 16.10)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-20T05:00:00Z'));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the start time in the schedule zone in place of the date, joined with the distance', () => {
    const { container } = renderCard({ distanceKm: 4.8 });
    const text = meta(container)?.textContent ?? '';
    expect(text).toMatch(/^7:30\s?PM • /);
    expect(text).not.toMatch(/Nov/);
    expect(text).toContain('5 km');
  });

  // The zone only changes WHAT the line says through the day arithmetic (a wall time is formatted in the zone it was combined in), so the
  // instant is chosen where the two zones disagree: 2026-11-07 02:00Z is 6 PM on 6 Nov in Los Angeles and 9 AM on 7 Nov in Jakarta.
  it('the schedule own zone decides which line shows: in Los Angeles the event has not started, so the start time stays', () => {
    vi.setSystemTime(new Date('2026-11-07T02:00:00Z'));
    const { container } = renderCard({ eventTimezone: 'America/Los_Angeles', timezone: undefined, endDate: '2026-11-07', endTime: '21:00' });
    expect(meta(container)).toHaveTextContent(/^7:30\s?PM$/);
  });

  it('the same instant in an explicit Jakarta zone (beats the event zone): started on an earlier day, ends today, so "till <end time>"', () => {
    vi.setSystemTime(new Date('2026-11-07T02:00:00Z'));
    const { container } = renderCard({ eventTimezone: 'America/Los_Angeles', timezone: 'Asia/Jakarta', endDate: '2026-11-07', endTime: '21:00' });
    expect(meta(container)).toHaveTextContent(/^till 9:00\s?PM$/);
  });

  it('with no start time the date part is empty (no date either)', () => {
    const { container } = renderCard({ startTime: null });
    expect(meta(container)).toBeNull();
    const withDistance = renderCard({ startTime: null, distanceKm: 2 });
    expect(withDistance.container.querySelector('[data-event-card-meta]')?.textContent).not.toMatch(/Nov/);
  });

  it('an unusable start date gives no time', () => {
    const { container } = renderCard({ startDate: 'soon' });
    expect(meta(container)).toBeNull();
  });

  it('an active dummy label replaces the time', () => {
    const { container } = renderCard({ dummyDate: { stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' } });
    expect(meta(container)).toHaveTextContent(/^Register by Nov 6$/);
  });

  it('an inactive dummy label, or one with no resolver, shows no time at all, never the stage date as a start time', () => {
    vi.setSystemTime(new Date('2026-11-20T05:00:00Z'));
    const past = renderCard({ dummyDate: { stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' } });
    expect(meta(past.container)).toBeNull();
    cleanup();
    const noResolver = renderCard({ labels: {}, dummyDate: { stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' } });
    expect(meta(noResolver.container)).toBeNull();
  });

  it('the month label is unchanged', () => {
    const { container } = renderCard({
      startTime: null,
      monthDate: { stage: 'event', month: '2026-11-01', lastDay: '2026-11-30' },
      labels: { monthDateLabel: (_s, month) => `${month} · date TBC` },
    });
    expect(meta(container)).toHaveTextContent('Nov 2026 · date TBC');
  });

  it('an invalid scraped zone does not throw: the time is still shown', () => {
    const { container } = renderCard({ timezone: 'Not/A_Zone' });
    expect(meta(container)?.textContent ?? '').toMatch(/\d{1,2}:30\s?(AM|PM)/);
  });

  it('without the prop the card is as before (date line)', () => {
    const { container } = renderCard({ startTimeOnly: false });
    expect(meta(container)).toHaveTextContent(/Nov/);
  });

  describe('an event that is already happening (owner, 2026-12-30)', () => {
    it('ends on a later day: "till <end date>" in place of the start time, then the distance', () => {
      vi.setSystemTime(new Date('2026-11-07T05:00:00Z'));
      const { container } = renderCard({ endDate: '2026-11-10', distanceKm: 3 });
      const text = meta(container)?.textContent ?? '';
      expect(text).toMatch(/^till /);
      expect(text).toMatch(/10/);
      expect(text).not.toMatch(/7:30/);
      expect(text).toContain(' • ');
    });

    // Owner, 2026-12-30 (third review): started on an earlier day, ends TODAY: "till <end time>" (never the old start time, which reads as a start today).
    it('started on an earlier day and ends today: "till <end time>" in place of the start time, then the distance', () => {
      vi.setSystemTime(new Date('2026-11-07T05:00:00Z'));
      const { container } = renderCard({ startDate: '2026-11-06', endDate: '2026-11-07', endTime: '21:00', distanceKm: 3 });
      const text = meta(container)?.textContent ?? '';
      expect(text).toMatch(/^till 9:00\s?PM • /);
      expect(text).not.toMatch(/7:30/);
    });

    it('started on an earlier day, ends today, no end time known: no time at all', () => {
      vi.setSystemTime(new Date('2026-11-07T05:00:00Z'));
      const { container } = renderCard({ startDate: '2026-11-06', endDate: '2026-11-07' });
      expect(meta(container)).toBeNull();
      const withDistance = renderCard({ startDate: '2026-11-06', endDate: '2026-11-07', distanceKm: 2 });
      expect(withDistance.container.querySelector('[data-event-card-meta]')?.textContent).not.toMatch(/\d:\d\d|till/);
    });

    it('starts today and ends today: the start time stays (no till)', () => {
      vi.setSystemTime(new Date('2026-11-07T05:00:00Z'));
      const { container } = renderCard({ startDate: '2026-11-07', startTime: '09:00', endDate: '2026-11-07', endTime: '21:00' });
      expect(meta(container)).toHaveTextContent(/^9:00\s?AM$/);
    });

    it('an upcoming multi-day event shows no end date', () => {
      const { container } = renderCard({ endDate: '2026-11-10' });
      const text = meta(container)?.textContent ?? '';
      expect(text).toMatch(/^7:30\s?PM$/);
      expect(text).not.toMatch(/till/);
    });

    it('a dummy label still wins over the till line', () => {
      vi.setSystemTime(new Date('2026-11-07T05:00:00Z'));
      const { container } = renderCard({ endDate: '2026-11-10', dummyDate: { stage: 'registration', day: '2026-11-09', lastDay: '2026-11-09' } });
      expect(meta(container)).toHaveTextContent(/^Register by Nov 9$/);
    });
  });

  it('the `now` prop is the card clock: the pill and the line follow it, not the real clock (review round 3)', () => {
    // Real (faked) clock 2026-10-20: the event is upcoming. The handed-in clock is after its end: the pill says Ended.
    const { container } = renderCard({ endDate: '2026-11-06', endTime: '21:00', now: new Date('2026-11-08T05:00:00Z') });
    expect(container.textContent).toMatch(/Ended/);
    cleanup();
    const upcoming = renderCard({ endDate: '2026-11-06', endTime: '21:00' });
    expect(upcoming.container.textContent).not.toMatch(/Ended/);
  });
});
