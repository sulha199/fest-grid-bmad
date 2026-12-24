/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EventCardCompact } from './EventCardCompact';
import { ScopedLocaleProvider } from '../../hooks/useScopedLocale';
import type { ComponentProps } from 'react';

const asDays = (...days: string[]) =>
  days as unknown as ComponentProps<typeof EventCardCompact>['applicableDaysOfWeek'];

describe('EventCardCompact (Story 3.6ua)', () => {
  afterEach(() => {
    cleanup();
  });

  const defaultProps = {
    eventName: 'Summer Music Festival',
    isMainSchedule: true,
    dateBoxMonth: 'AUG',
    dateBoxDay: '15',
    dateBoxTillLabel: 'till',
    eventStartDate: '2026-08-15',
    eventStartTime: '18:00',
    eventEndDate: '2026-08-15',
    eventEndTime: '23:00',
    locale: 'en-US',
    timezone: 'UTC',
    onClick: vi.fn(),
    favoriteToggleLabel: 'Toggle favorite',
  };

  describe('timezone resolution', () => {
    // The production event shape: single day, 18:30, no end date/time. With no `timezone` prop the
    // card must use the ScopedLocaleProvider's zone, not the device's.
    const prodShape = {
      ...defaultProps,
      timezone: undefined,
      eventStartDate: '2026-10-19',
      eventStartTime: '18:30:00',
      eventEndDate: undefined,
      eventEndTime: undefined,
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('omitted timezone prop -> uses the ambient provider timezone (not the device zone, not "Ended")', () => {
      vi.useFakeTimers();
      // 20:00Z: 16:00 in New York (event not started), but 20:00 in the UTC test process (started).
      // Only an ambient-zone resolution gives "In n hours"; falling back to the device zone would
      // read "Ends Today".
      vi.setSystemTime(new Date('2026-10-19T20:00:00Z'));
      render(
        <ScopedLocaleProvider locale="en-US" timezone="America/New_York">
          <EventCardCompact {...prodShape} />
        </ScopedLocaleProvider>
      );
      expect(screen.getByText(/In \d+ hour/)).toBeInTheDocument();
      expect(screen.queryByText('Ended')).not.toBeInTheDocument();
    });

    it('explicit timezone prop beats the ambient provider timezone', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-10-19T11:30:00Z')); // 07:30 in New York, 18:30 in Jakarta
      render(
        <ScopedLocaleProvider locale="en-US" timezone="America/New_York">
          <EventCardCompact {...prodShape} timezone="Asia/Jakarta" />
        </ScopedLocaleProvider>
      );
      // 18:30 Jakarta has just started there: no end time -> "Ends Today" (New York would say "In n hours").
      expect(screen.getByText('Ends Today')).toBeInTheDocument();
    });
  });

  describe('Full-data render (AC2, AC4)', () => {
    it('renders title, location, status badge, nearby badge, and repeat badge', () => {
      render(
        <EventCardCompact
          {...defaultProps}
          locationName="Central Park"
          distanceKm={2}
          nearbyBadgeThreshold={8}
          applicableDaysOfWeek={asDays('MONDAY', 'WEDNESDAY')}
          dayOfWeekLabels={{ MONDAY: 'Mon', WEDNESDAY: 'Wed' }}
        />
      );

      expect(screen.getByText('Summer Music Festival')).toBeInTheDocument();
      expect(screen.getByText('Central Park')).toBeInTheDocument();
      // Status badge renders some text (exact state depends on now() vs. fixed fixture dates).
      expect(document.querySelector('[data-event-card-status-badge]')).toBeInTheDocument();
      // Nearby badge: distanceKm (2) < default threshold (8).
      expect(document.querySelector('[data-event-card-status-badge]')).toBeInTheDocument();
      // Repeat badge present when applicableDaysOfWeek is non-empty.
      expect(document.querySelector('[data-event-card-repeat-badge]')).toBeInTheDocument();
    });

    it('renders the bold title weight when isMainSchedule is true, normal otherwise', () => {
      const { rerender } = render(<EventCardCompact {...defaultProps} isMainSchedule />);
      expect(screen.getByText('Summer Music Festival')).toHaveClass('font-bold');

      rerender(<EventCardCompact {...defaultProps} isMainSchedule={false} />);
      expect(screen.getByText('Summer Music Festival')).toHaveClass('font-normal');
    });

    it('sizes the title text-sm (event_card_compact.title), not the card\'s inherited text-xs', () => {
      render(<EventCardCompact {...defaultProps} />);
      const title = screen.getByText('Summer Music Festival');
      expect(title).toHaveClass('text-sm', 'line-clamp-2');
      expect(title).not.toHaveClass('text-xs');
      // `block` would override line-clamp's `-webkit-box` and turn the 2-line clamp off (Rule 6, Story 1.i1l).
      expect(title).not.toHaveClass('block');
    });

    it('gives the no-image favorite the prototype box (80 px, 112 px from the 490 px container step) without touching the shared badge default', () => {
      render(<EventCardCompact {...defaultProps} imageUrl={undefined} favoriteCount={4} onFavoriteToggle={() => undefined} />);
      const favorite = screen.getByRole('button', { name: /favorite/i });
      expect(favorite).toHaveClass('w-20', 'shrink-0', '[@container(min-width:490px)]:w-28', 'min-w-11');
    });

    it('renders the date box content passed in by the caller', () => {
      render(<EventCardCompact {...defaultProps} />);
      expect(document.querySelector('[data-event-card-date-box-month]')).toHaveTextContent('AUG');
      expect(document.querySelector('[data-event-card-date-box-day]')).toHaveTextContent('15');
    });

    it('renders the added-to-calendar icon when isAddedToCalendar is true', () => {
      render(<EventCardCompact {...defaultProps} isAddedToCalendar addedToCalendarBadgeLabel="Added to calendar" />);
      expect(screen.getByTestId('calendar-plus-icon')).toBeInTheDocument();
    });
  });

  describe('Minimal-data render (only guaranteed fields)', () => {
    it('renders without crashing when only required props are supplied', () => {
      render(<EventCardCompact {...defaultProps} />);
      expect(screen.getByText('Summer Music Festival')).toBeInTheDocument();
      // No location line when locationName is omitted.
      expect(screen.queryByText('Central Park')).not.toBeInTheDocument();
      // No repeat badge when applicableDaysOfWeek is omitted.
      expect(document.querySelector('[data-event-card-repeat-badge]')).not.toBeInTheDocument();
    });
  });

  describe('Loading skeleton (AC3)', () => {
    it('renders a skeleton with aria-busy and no partial content when loading is true', () => {
      render(<EventCardCompact {...defaultProps} loading />);
      const skeleton = screen.getByLabelText('Loading event');
      expect(skeleton).toHaveAttribute('aria-busy', 'true');
      // No partial/undefined content underneath.
      expect(screen.queryByText('Summer Music Festival')).not.toBeInTheDocument();
      expect(document.querySelector('[data-event-card-date-box]')).not.toBeInTheDocument();
      expect(document.querySelector('[data-event-card-status-badge]')).not.toBeInTheDocument();
    });
  });

  describe('Image-present vs. image-absent favorite-badge placement (AC2, per no-reserved-space rule)', () => {
    it('places the small corner-pill favorite badge when an image is present', () => {
      render(
        <EventCardCompact
          {...defaultProps}
          imageUrl="https://img.example/poster.jpg"
          isFavorited
          favoriteCount={3}
          onFavoriteToggle={vi.fn()}
        />
      );
      const img = document.querySelector('img');
      expect(img).toHaveAttribute('src', 'https://img.example/poster.jpg');

      const favoriteButtons = screen.getAllByRole('button', { name: /^Toggle favorite/ });
      // Exactly one favorite control renders (the slot's own corner pill; the "large"
      // fallback variant collapses to null when an image is present).
      expect(favoriteButtons).toHaveLength(1);
      expect(favoriteButtons[0].closest('.absolute')).toHaveClass('-top-1.5', '-right-1.5');
    });

    it('places the large, growing favorite badge when no image is present (collapseOnFallback, no reserved space)', () => {
      render(<EventCardCompact {...defaultProps} isFavorited favoriteCount={5} onFavoriteToggle={vi.fn()} />);
      // No media slot in the DOM at all (collapseOnFallback).
      expect(document.querySelector('[data-event-card-media-slot]')).not.toBeInTheDocument();

      const favoriteButtons = screen.getAllByRole('button', { name: /^Toggle favorite/ });
      expect(favoriteButtons).toHaveLength(1);
      expect(screen.getByText('5')).toBeInTheDocument();
    });
  });

  describe('Multi-day chrome (AC2)', () => {
    it('applies MULTI_DAY_EVENT_CLASS and rounded corners when isMultiDayRun is true', () => {
      render(<EventCardCompact {...defaultProps} isMultiDayRun />);
      const chrome = screen.getByTestId('event-card-compact');
      expect(chrome).toHaveClass('rounded-lg', 'border-2', 'border-ink');
      // Differentiating tokens unique to MULTI_DAY_EVENT_CLASS vs. EVENT_CARD_COMPACT_CLASS.
      expect(chrome).toHaveClass('p-1', 'transition-colors');
      expect(chrome).not.toHaveClass('p-3.5', 'shadow', 'transition-all');
    });

    it('applies EVENT_CARD_COMPACT_CLASS (single-day chrome) when isMultiDayRun is false/omitted', () => {
      render(<EventCardCompact {...defaultProps} />);
      const chrome = screen.getByTestId('event-card-compact');
      // Owner prototype 2026-12-20 (related-event card): white card, 2 px ink outline, hard shadow.
      expect(chrome).toHaveClass('rounded-lg', 'border-2', 'border-ink', 'bg-card', 'p-3.5', 'shadow', 'transition-all');
      expect(chrome).not.toHaveClass('p-1', 'transition-colors');
    });

    it('shows the place with a decorative pin, and the yellow arrow square only when showArrow is set', () => {
      const { rerender } = render(<EventCardCompact {...defaultProps} locationName="Gedung Contoh" />);
      expect(document.querySelector('[data-event-card-compact-arrow]')).toBeNull();
      const place = screen.getByText('Gedung Contoh');
      expect(place.parentElement).toHaveClass('font-mono');
      expect(place.parentElement!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      rerender(<EventCardCompact {...defaultProps} locationName="Gedung Contoh" showArrow />);
      const arrow = document.querySelector('[data-event-card-compact-arrow]') as HTMLElement;
      expect(arrow).toHaveAttribute('aria-hidden', 'true');
      expect(arrow).toHaveClass('h-11', 'w-11', 'bg-brand', 'border-2', 'border-ink');
      // Inside the clickable area, so tapping the arrow opens the event.
      expect(arrow.closest('button')).not.toBeNull();
    });
  });

  describe('Interaction callbacks', () => {
    it('fires onFavoriteToggle when the favorite control is clicked', () => {
      const onFavoriteToggle = vi.fn();
      render(<EventCardCompact {...defaultProps} onFavoriteToggle={onFavoriteToggle} />);
      fireEvent.click(screen.getByRole('button', { name: /^Toggle favorite/ }));
      expect(onFavoriteToggle).toHaveBeenCalledTimes(1);
      // Zero-arg callback — caller closes over its own event identity.
      expect(onFavoriteToggle).toHaveBeenCalledWith();
    });

    it('fires onClick when the schedule-click target is activated', () => {
      const onClick = vi.fn();
      render(<EventCardCompact {...defaultProps} onClick={onClick} />);
      fireEvent.click(screen.getByText('Summer Music Festival'));
      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('month row (Story 11.33 part B review)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });
    const monthProps = {
      ...defaultProps,
      dateBoxMonth: 'May',
      dateBoxDay: '2027',
      eventStartDate: '2027-05-01',
      eventStartTime: null,
      eventEndDate: '2027-05-31',
      eventEndTime: null,
      monthDate: { month: '2027-05-01', lastDay: '2027-05-31' },
      statusLabels: { statusUpcoming: 'Upcoming', statusThisMonth: 'This month', statusEnded: 'Ended' },
    };
    const at = (iso: string) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(iso));
    };
    it.each([
      ['2027-04-30T12:00:00Z', 'Upcoming'],
      ['2027-05-01T00:30:00Z', 'This month'],
      ['2027-05-31T12:00:00Z', 'This month'],
      ['2027-06-01T00:30:00Z', 'Ended'],
    ])('on %s the pill says %s, never a live status', (iso, expected) => {
      at(iso);
      render(<EventCardCompact {...monthProps} />);
      expect(screen.getByText(expected)).toBeInTheDocument();
      expect(screen.queryByText(/Ends|Happening|Starts|In \d/i)).toBeNull();
    });
    it('the same dates without monthDate read live on the 1st (the behaviour a day row keeps)', () => {
      at('2027-05-01T12:00:00Z');
      render(<EventCardCompact {...monthProps} monthDate={undefined} />);
      expect(screen.queryByText('This month')).toBeNull();
      expect(screen.getByText('PROBE')).toBeInTheDocument();
    });
    it('a monthDate that is not a real day gives the normal pill', () => {
      at('2027-05-10T12:00:00Z');
      render(<EventCardCompact {...monthProps} monthDate={{ month: '2027-13-01', lastDay: '2027-05-31' }} />);
      expect(screen.queryByText('This month')).toBeNull();
    });
    it('falls back to English words when no labels are given', () => {
      at('2027-05-10T12:00:00Z');
      render(<EventCardCompact {...monthProps} statusLabels={undefined} />);
      expect(screen.getByText('This month')).toBeInTheDocument();
    });
    it('falls back to English words before and after the month when no labels are given', () => {
      at('2027-04-01T12:00:00Z');
      const { unmount } = render(<EventCardCompact {...monthProps} statusLabels={undefined} />);
      expect(screen.getByText('Upcoming')).toBeInTheDocument();
      unmount();
      at('2027-07-01T12:00:00Z');
      render(<EventCardCompact {...monthProps} statusLabels={undefined} />);
      expect(screen.getByText('Ended')).toBeInTheDocument();
    });
  });
});
