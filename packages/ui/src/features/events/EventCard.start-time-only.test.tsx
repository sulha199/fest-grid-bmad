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

  it('the schedule own zone decides the time, not the viewer zone', () => {
    const { container } = renderCard({ eventTimezone: 'America/Los_Angeles', timezone: undefined });
    expect(meta(container)).toHaveTextContent(/^7:30\s?PM$/);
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

    it('ends today: the start time stays (no till)', () => {
      vi.setSystemTime(new Date('2026-11-07T05:00:00Z'));
      const { container } = renderCard({ startDate: '2026-11-06', endDate: '2026-11-07' });
      expect(meta(container)).toHaveTextContent(/^7:30\s?PM$/);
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
});
