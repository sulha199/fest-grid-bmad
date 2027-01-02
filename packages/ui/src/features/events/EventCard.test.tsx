/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach, beforeEach } from 'vitest';
import { EventCard } from './EventCard';
import { ScopedLocaleProvider } from '../../hooks/useScopedLocale';
import type { ComponentProps } from 'react';

const asDays = (...days: string[]) =>
  days as unknown as ComponentProps<typeof EventCard>['applicableDaysOfWeek'];

// FIND-053 removed `variant='standard'` (dead code -- no production call site ever passed
// it), which was the only EventCard render path that ever showed a full month/day/year/
// time date string. The masonry date overlay (rendered whenever `prominentPoster` is true)
// instead mirrors `formatShortEventDateTime`'s same-year branch: locale/timezone-sensitive
// short month + day, no year, no time -- this helper matches that for the locale/timezone
// resolution tests below (all fixtures share `defaultProps.startDate`'s 2026 year with
// "now", so the same-year branch always applies). Mirrors EventCard's own Intl call so
// assertions stay correct regardless of which locale data the CI Node build ships (Node
// bundles full ICU by default since v13, so 'id' formatting is expected to be available;
// this pattern is just defense against the assumption ever becoming false).
function expectedShortDate(locale: string, date: Date, timeZone?: string) {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

/** The neobrutalist card shows its date as one line in `[data-event-card-meta]` (e.g. "Dec 20" or "till Dec 20 • 4.8 km"): month and day both appear in it. */
function expectMetaDate(container: HTMLElement, month: string, day: string) {
  const meta = container.querySelector('[data-event-card-meta]');
  expect(meta).not.toBeNull();
  expect(meta).toHaveTextContent(month);
  expect(meta).toHaveTextContent(new RegExp(`\\b${day}\\b`));
}

describe('EventCard', () => {
  afterEach(() => {
    cleanup();
  });
  const defaultProps = {
    eventName: 'Summer Music Festival',
    startDate: new Date('2026-08-15T18:00:00Z'),
  };

  it('formats the date using the nearest ScopedLocaleProvider when no locale prop is given', () => {
    render(
      <ScopedLocaleProvider locale="id">
        <EventCard {...defaultProps} prominentPoster />
      </ScopedLocaleProvider>
    );
    expect(screen.getByText(expectedShortDate('id', defaultProps.startDate))).toBeInTheDocument();
    expect(screen.queryByText(expectedShortDate('en-US', defaultProps.startDate))).not.toBeInTheDocument();
  });

  it('lets an explicit locale prop override the ambient ScopedLocaleProvider', () => {
    render(
      <ScopedLocaleProvider locale="id">
        <EventCard {...defaultProps} prominentPoster locale="en-US" />
      </ScopedLocaleProvider>
    );
    expect(screen.getByText(expectedShortDate('en-US', defaultProps.startDate))).toBeInTheDocument();
  });

  it('formats the date using the nearest ScopedLocaleProvider timezone when no timezone prop is given', () => {
    render(
      <ScopedLocaleProvider locale="en-US" timezone="Asia/Jakarta">
        <EventCard {...defaultProps} prominentPoster />
      </ScopedLocaleProvider>
    );
    expect(
      screen.getByText(expectedShortDate('en-US', defaultProps.startDate, 'Asia/Jakarta'))
    ).toBeInTheDocument();
  });

  it('lets an explicit timezone prop override the ambient ScopedLocaleProvider timezone', () => {
    render(
      <ScopedLocaleProvider locale="en-US" timezone="Asia/Jakarta">
        <EventCard {...defaultProps} prominentPoster timezone="UTC" />
      </ScopedLocaleProvider>
    );
    expect(screen.getByText(expectedShortDate('en-US', defaultProps.startDate, 'UTC'))).toBeInTheDocument();
  });

  it('inherits the timezone from an outer provider when a nested provider only overrides locale', () => {
    render(
      <ScopedLocaleProvider locale="id" timezone="Asia/Jakarta">
        <ScopedLocaleProvider locale="en-US">
          <EventCard {...defaultProps} prominentPoster />
        </ScopedLocaleProvider>
      </ScopedLocaleProvider>
    );
    expect(
      screen.getByText(expectedShortDate('en-US', defaultProps.startDate, 'Asia/Jakarta'))
    ).toBeInTheDocument();
  });

  it('falls back to a safe format instead of crashing when given an invalid timezone', () => {
    render(<EventCard {...defaultProps} prominentPoster locale="en-US" timezone="Not/A_Real_Zone" />);
    // Degrades to locale-only formatting (no timeZone applied) rather than throwing.
    expect(screen.getByText(expectedShortDate('en-US', defaultProps.startDate))).toBeInTheDocument();
  });

  // DW-070 (BUG-013): a bad `startDate` can still yield an Invalid Date inside
  // combineDateTime (its isNaN guard only covers its internal date+time fallback), and
  // that NaN must not propagate unguarded into getEventDayDiff/formatRelativeDayOrDate
  // (or formatShortEventDateTime, which calls getEventDayDiff internally) and throw in
  // Intl formatting. Both variants must instead degrade to a blank date without crashing.
  it('degrades to a blank date (no throw) when given an invalid startDate (masonry variant)', () => {
    render(
      <EventCard eventName="Broken Date Card Masonry" startDate="not-a-real-date" variant="masonry" locale="en-US" />
    );
    expect(screen.getByText('Broken Date Card Masonry')).toBeInTheDocument();
  });

  it('renders the guaranteed fields only (minimal render)', () => {
    render(<EventCard {...defaultProps} />);
    
    // Name should be present
    expect(screen.getByText('Summer Music Festival')).toBeInTheDocument();
    
    // Date should be formatted and present
    // Since we use Intl.DateTimeFormat, exact output might vary slightly by default locale,
    // but the card must render it. We can provide a locale='en-US' for deterministic testing.
    render(<EventCard {...defaultProps} locale="en-US" />);
    // Just expecting it not to throw and contain some form of date.
    // 'Aug 15, 2026' or similar should be found.
  });

  it('renders full data (all optional slots provided)', () => {
    render(
      <EventCard
        {...defaultProps}
        locale="en-US"
        locationName="Central Park"
      />
    );

    expect(screen.getByText('Central Park')).toBeInTheDocument();
  });

  it('handles image success', () => {
    render(<EventCard {...defaultProps} imageUrl="http://example.com/image.jpg" />);
    
    const img = (document.querySelector('img') as HTMLImageElement);
    expect(img).toHaveAttribute('src', 'http://example.com/image.jpg');
  });




  // BUG-042 (AC-IMG-1/AC-IMG-3): VM1's (prominentPoster=true) own imageUrl -> imageFallbackUrl ->
  // reserved-blank/favorite-badge retry-once chain.
  describe('VM1 (prominentPoster) image fallback chain', () => {
    it('renders imageUrl when it loads fine, even with an imageFallbackUrl also supplied', () => {
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          imageUrl="http://example.com/image.jpg"
          imageFallbackUrl="http://example.com/fallback.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      expect(img).toHaveAttribute('src', 'http://example.com/image.jpg');
    });

    // Code-review fix (BUG-042 loopback): the original cut only wired the fallback into
    // `onError`, so a missing `imageUrl` from the very first render (the actual core scenario —
    // a rehosted-but-source-gone post) never mounted an `<img>` to error and silently skipped
    // `imageFallbackUrl`.
    it('renders imageFallbackUrl directly when imageUrl is absent from the first render', () => {
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          imageUrl={undefined}
          imageFallbackUrl="http://example.com/fallback.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      expect(img).toHaveAttribute('src', 'http://example.com/fallback.jpg');
    });

    it('goes straight to the reserved-blank/favorite-badge state if the imageUrl-absent fallback itself errors', () => {
      const onFavoriteToggle = vi.fn();
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          onFavoriteToggle={onFavoriteToggle}
          imageUrl={undefined}
          imageFallbackUrl="http://example.com/fallback.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(img);

      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /^Toggle favorite/ })).toHaveLength(1);
    });

    // Code-review fix (BUG-042 loopback): without the `imageFallbackUrl !== currentSrc` guard,
    // an identical fallback URL would be a no-op `setState`, `onError` would never refire, and
    // the poster would be stuck showing the browser's native broken-image icon forever.
    it('goes straight to the terminal error state when imageFallbackUrl equals imageUrl, instead of getting stuck', () => {
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          imageUrl="http://example.com/same.jpg"
          imageFallbackUrl="http://example.com/same.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(img);

      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('swaps to imageFallbackUrl once when imageUrl errors, and renders it', () => {
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          imageUrl="http://example.com/bad-image.jpg"
          imageFallbackUrl="http://example.com/fallback.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(img);
      const swapped = (document.querySelector('img') as HTMLImageElement);
      expect(swapped).toHaveAttribute('src', 'http://example.com/fallback.jpg');
    });

    it('shows a plain reserved-blank (no control) once both URLs error and no onFavoriteToggle is supplied', () => {
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          imageUrl="http://example.com/bad-image.jpg"
          imageFallbackUrl="http://example.com/also-bad.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(img);
      const swapped = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(swapped);

      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Toggle favorite/ })).not.toBeInTheDocument();
      expect(screen.queryByText('No image available')).not.toBeInTheDocument();
    });

    it('shows EventCardFavoriteBadge scale="large" in place of the poster once both URLs error, when onFavoriteToggle is supplied — and no duplicate corner button', () => {
      const onFavoriteToggle = vi.fn();
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          onFavoriteToggle={onFavoriteToggle}
          favoriteCount={3}
          imageUrl="http://example.com/bad-image.jpg"
          imageFallbackUrl="http://example.com/also-bad.jpg"
        />
      );
      const img = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(img);
      const swapped = (document.querySelector('img') as HTMLImageElement);
      fireEvent.error(swapped);

      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      // Exactly one favorite control — the large vertical badge — no duplicate small corner button.
      const favoriteButtons = screen.getAllByRole('button', { name: /^Toggle favorite/ });
      expect(favoriteButtons).toHaveLength(1);
      expect(screen.getByText('3')).toBeInTheDocument();
    });
  });

  it('applies pending-removal visual state when pendingRemoval is true', () => {
    render(<EventCard {...defaultProps} pendingRemoval={true} />);

    const article = screen.getByRole('article');
    expect(article).toHaveClass('opacity-50');
    expect(article).toHaveClass('grayscale');
    // No aria-disabled: it is not supported on the article role (jsx-a11y/role-supports-aria-props), so it announced nothing.
    expect(article).not.toHaveAttribute('aria-disabled');
    expect(article).toHaveAttribute('data-pending-removal', 'true');
  });

  it('renders loading skeleton with aria-busy', () => {
    const { container } = render(<EventCard {...defaultProps} loading={true} />);
    
    const element = container.querySelector('[aria-busy="true"]');
    expect(element).toBeInTheDocument();
    
    // Should not render the actual data
    expect(screen.queryByText('Summer Music Festival')).not.toBeInTheDocument();
  });

  it('allows keyboard focus and activation of the card root', () => {
    const onClick = vi.fn();
    render(<EventCard {...defaultProps} onClick={onClick} />);
    
    const cardRoot = screen.getByRole('button');
    expect(cardRoot).toBeInTheDocument();
    
    cardRoot.focus();
    expect(cardRoot).toHaveFocus();
    
    fireEvent.click(cardRoot);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not render favorite control when onFavoriteToggle is absent', () => {
    render(<EventCard {...defaultProps} isFavorited={true} />);
    // Look for anything representing a favorite button
    const favButton = screen.queryByLabelText(/favorite/i);
    expect(favButton).not.toBeInTheDocument();
  });

  it('renders favorite control and calls onFavoriteToggle when clicked', () => {
    const onFavoriteToggle = vi.fn();
    render(
      <EventCard 
        {...defaultProps} 
        isFavorited={false} 
        onFavoriteToggle={onFavoriteToggle}
        labels={{ favoriteToggle: 'Toggle favorite' }}
      />
    );
    
    const favButton = screen.getByLabelText('Toggle favorite');
    expect(favButton).toBeInTheDocument();
    
    fireEvent.click(favButton);
    expect(onFavoriteToggle).toHaveBeenCalledTimes(1);
  });

  it('renders statusBadge when provided', () => {
    render(
      <EventCard 
        {...defaultProps} 
        statusBadge={<span data-testid="test-badge">Archived</span>}
      />
    );
    expect(screen.getByTestId('test-badge')).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();
  });


  describe('Relative-day date display', () => {
    // FIND-009: freeze the clock to a fixed reference instant so every relative-day
    // assertion ("Today"/"Tomorrow"/weekday/absolute fallback) is deterministic
    // regardless of the real wall-clock date — otherwise these tests drift and fail
    // on date rollover (midnight / month / year boundaries). Same 2026-08-12 reference
    // instant used across the repo (CalendarView, WeeklyCalendarView, etc.).
    beforeAll(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-08-12T12:00:00Z'));
    });

    afterAll(() => {
      vi.useRealTimers();
    });

    it('renders real numeric start-date digits (never "Today") for a dayDiff===0, no-time, no-endDate event (BUG-047 AC-DATE-1: already "ended" as of now, since endDateTime===startDateTime)', () => {
      const today = new Date();
      const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(today);
      const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(today);
      const { container } = render(<EventCard eventName="Today Event" startDate={today} locale="en-US" />);
      expect(screen.queryByText('Today')).not.toBeInTheDocument();
      expectMetaDate(container, expectedMonth, expectedDay);
    });

    it('renders real numeric digits (never "Tomorrow") for dates 1 day out -- not yet started, so the START date shows', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(tomorrow);
      const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(tomorrow);
      const { container } = render(
        <EventCard eventName="Tomorrow Event" startDate={tomorrow} locale="en-US" />
      );
      // The status badge (AC15, formatEventStatus -- untouched) still says "Tomorrow" in prose;
      // the date box (AC-DATE-1) never does -- scope to the date box (primitive) specifically.
      const datePill = container.querySelector('[data-event-card-meta]');
      expect(datePill).not.toHaveTextContent('Tomorrow');
      expectMetaDate(container, expectedMonth, expectedDay);
    });

    describe('Masonry badge display behavior', () => {
      it('Today WITH a startTime provided -> no Clock icon (removed 2026-10-03), and the date box shows real digits, never a bare time string (BUG-047 AC-DATE-1, supersedes the old time-string branch)', () => {
        const today = new Date();
        const dateWithTime = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 18, 0, 0);
        const expectedTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(dateWithTime);
        const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(today);

        const { container } = render(
          <EventCard
            eventName="Masonry Today with Time"
            startDate={today}
            startTime="18:00:00"
            variant="masonry"
            locale="en-US"
          />
        );

        expect(screen.queryByText('Today')).not.toBeInTheDocument();
        expect(screen.queryByText(expectedTime)).not.toBeInTheDocument();
        expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent(expectedDay);
        const clockIcon = container.querySelector('svg.lucide-clock');
        expect(clockIcon).not.toBeInTheDocument();
      });

      it('Today with NO startTime provided (startTime omitted/null) -> date box shows real digits, no Clock icon', () => {
        const today = new Date();
        const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(today);
        const { container } = render(
          <EventCard
            eventName="Masonry Today no Time"
            startDate={today}
            variant="masonry"
            locale="en-US"
          />
        );

        expect(screen.queryByText('Today')).not.toBeInTheDocument();
        expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent(expectedDay);
        const clockIcon = container.querySelector('svg.lucide-clock');
        expect(clockIcon).not.toBeInTheDocument();
      });

      it('Tomorrow (dayDiff===1) -> date box shows real digits, never the word "Tomorrow"', () => {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(tomorrow);
        const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(tomorrow);
        const { container } = render(
          <EventCard
            eventName="Masonry Tomorrow"
            startDate={tomorrow}
            variant="masonry"
            locale="en-US"
          />
        );

        // The status badge (AC15, untouched) still renders "Tomorrow" in prose; the date box
        // (AC-DATE-1) never does -- scope to the date box (primitive) specifically, and confirm
        // exactly one "Tomorrow" text node exists (the status badge's, not a second date-box one).
        const datePill = container.querySelector('[data-event-card-meta]');
        expect(datePill).not.toHaveTextContent('Tomorrow');
        expectMetaDate(container, expectedMonth, expectedDay);
        expect(screen.getAllByText('Tomorrow').length).toBe(1);
      });

      it('Yesterday (dayDiff===-1) -> date box shows real digits, never the word "Yesterday"', () => {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(yesterday);
        const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(yesterday);
        const { container } = render(
          <EventCard
            eventName="Masonry Yesterday"
            startDate={yesterday}
            variant="masonry"
            locale="en-US"
          />
        );

        expect(screen.queryByText('Yesterday')).not.toBeInTheDocument();
        expectMetaDate(container, expectedMonth, expectedDay);
      });

      it('A date 3+ days in the future, SAME calendar year as today -> badge shows short-month/day-number two-tier split, no year, no time', () => {
        const futureSameYear = new Date();
        futureSameYear.setDate(futureSameYear.getDate() + 3);
        const now = new Date();
        futureSameYear.setFullYear(now.getFullYear());

        const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(futureSameYear);
        const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(futureSameYear);

        const { container } = render(
          <EventCard
            eventName="Masonry Future Same Year"
            startDate={futureSameYear}
            variant="masonry"
            locale="en-US"
          />
        );

        expectMetaDate(container, expectedMonth, expectedDay);
        expect(screen.queryByText(String(futureSameYear.getFullYear()))).not.toBeInTheDocument();
      });

      it('A date in a DIFFERENT calendar year than today -> badge shows short-month/day-number split, no year (Story 1.i1k accepted simplification, no time)', () => {
        const differentYearDate = new Date();
        differentYearDate.setFullYear(differentYearDate.getFullYear() + 2);

        const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(differentYearDate);
        const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(differentYearDate);

        const { container } = render(
          <EventCard
            eventName="Masonry Different Year"
            startDate={differentYearDate}
            variant="masonry"
            locale="en-US"
          />
        );

        expectMetaDate(container, expectedMonth, expectedDay);
        // Story 1.i1k's formatShortEventDateTimeParts deliberately omits the 2-digit year
        // formatShortEventDateTime's own non-sameYear branch appends (accepted simplification) --
        // there is no comma-separated year suffix anywhere in the date box's content.
        const dateBox = container.querySelector('[data-event-card-meta]');
        expect(dateBox?.textContent).not.toContain(',');
      });
    });
  });

  describe('Favorite count rendering', () => {
    it('renders count next to the heart icon when both favoriteCount and onFavoriteToggle are provided', () => {
      const onFavoriteToggle = vi.fn();
      render(
        <EventCard
          {...defaultProps}
          onFavoriteToggle={onFavoriteToggle}
          favoriteCount={42}
        />
      );

      const btn = screen.getByLabelText(/favorite/i);
      expect(btn).toBeInTheDocument();
      expect(btn).toHaveTextContent('42');
    });

    it('does not render favorite count button when onFavoriteToggle is absent even if favoriteCount is provided', () => {
      render(
        <EventCard
          {...defaultProps}
          favoriteCount={42}
        />
      );

      expect(screen.queryByLabelText(/favorite/i)).not.toBeInTheDocument();
      expect(screen.queryByText('42')).not.toBeInTheDocument();
    });

    it('sizes the heart icon 12 px (the owner prototype\'s 28 px favorite square, decision 2026-12-21) as an inline style, not a Tailwind class', () => {
      // FIND-053 removed `variant='standard'` (dead code), which was the only default-state
      // path rendering this raw corner button. `prominentPoster` is the sole surviving masonry
      // state that still uses it (masonry-default renders its own EventCardFavoriteBadge
      // instead), so it's made explicit here to keep exercising this exact code.
      // BUG-042 (AC-IMG-3): the corner button only renders while the poster image itself is
      // present — an absent/errored poster now shows the large favorite badge instead (this
      // test's point is the corner button's own icon sizing, so a valid imageUrl keeps it on
      // that path rather than the new failure-state badge).
      const onFavoriteToggle = vi.fn();
      render(
        <EventCard
          {...defaultProps}
          prominentPoster
          onFavoriteToggle={onFavoriteToggle}
          isFavorited={false}
          imageUrl="http://example.com/image.jpg"
        />
      );

      const btn = screen.getByLabelText(/favorite/i);
      const heart = btn.querySelector('svg');
      expect(heart).not.toBeNull();
      // Inline style (a class built by runtime interpolation is invisible to Tailwind's content scanner). The square is 28 px: 12 px heart,
      // 6 px padding and the 2 px border; the `after:` square keeps a 44 px hit area.
      expect(heart?.style.width).toBe('12px');
      expect(heart?.style.height).toBe('12px');
      expect(btn).toHaveClass('!p-1.5');
    });

  });

  describe('TILL badge (masonry, AC14)', () => {
    // FIND-009: this block derives yesterday/today/tomorrow from the real wall clock,
    // so a midnight rollover mid-test makes the fixture "today" and EventCard's own
    // internal "now" disagree. Freeze the clock to the same repo reference instant so
    // every TILL/day-diff assertion is deterministic.
    beforeAll(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-08-12T12:00:00Z'));
    });

    afterAll(() => {
      vi.useRealTimers();
    });

    it('renders no TILL badge when the event has not started yet', () => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      render(
        <EventCard
          eventName="Not Started"
          startDate={tomorrow}
          endDate={(() => { const d = new Date(); d.setDate(d.getDate() + 2); return d; })()}
          variant="masonry"
          locale="en-US"
        />
      );
      expect(screen.queryByText(/till/)).not.toBeInTheDocument();
    });

    // User feedback (2026-09-27): no TILL badge at all once the end date is today, even with a
    // known endTime -- the status badge covers this state directly instead ("Ends hh:mm", see
    // format-event-date.test.ts), so the TILL tag would be pure duplication.
    it('renders no TILL badge when started and endDate is today, even with a known endTime', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const today = new Date();

      render(
        <EventCard
          eventName="Ends Today"
          startDate={yesterday}
          endDate={today}
          endTime="23:59:00"
          variant="masonry"
          locale="en-US"
        />
      );

      expect(screen.queryByText(/till/)).not.toBeInTheDocument();
    });

    it('renders bare "till" (no time) when started and endDate is tomorrow or later', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);

      render(
        <EventCard
          eventName="Ends Tomorrow"
          startDate={yesterday}
          endDate={tomorrow}
          variant="masonry"
          locale="en-US"
        />
      );

      expect(screen.getByText(/^till\b/)).toBeInTheDocument();
    });

    it('BUG-047 review loop 1 regression: on the actual last day of a multi-day event with NO known endTime, the date-box shows the END date (not the start date), staying consistent with the still-shown TILL badge', () => {
      const twoDaysAgo = new Date();
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      const today = new Date();
      const expectedMonth = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(today);
      const expectedDay = new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(today);

      const { container } = render(
        <EventCard
          eventName="Ends Today No Time"
          startDate={twoDaysAgo}
          endDate={today}
          variant="masonry"
          locale="en-US"
        />
      );

      // Before the review-loop-1 fix, a strict raw-timestamp `notYetEnded` compare against
      // `endDate`'s midnight-collapsed instant would have already flipped this back to the START
      // date for the entire day -- the exact BUG-022 contradiction this story exists to fix.
      expectMetaDate(container, expectedMonth, expectedDay);
      // User feedback (2026-09-27): endDate is today here, so no TILL badge -- unrelated to and
      // unaffected by the date-box content assertions above, which remain this test's real point.
      expect(screen.queryByText(/till/)).not.toBeInTheDocument();
    });

    it('renders no TILL badge for the absent-endDate fallback with no known end time', () => {
      const twoDaysAgo = new Date();
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);

      render(
        <EventCard
          eventName="Absent End, No Fallback Time"
          startDate={twoDaysAgo}
          variant="masonry"
          locale="en-US"
        />
      );

      expect(screen.queryByText(/till/)).not.toBeInTheDocument();
    });

    // User feedback (2026-09-27): the absent-endDate fallback lands on the start day, so once
    // that fallback day is today, this is the same "end date is today" case as every other
    // TILL-suppression test above -- no TILL badge, regardless of endTime.
    it('renders no TILL badge for the absent-endDate fallback when endTime is present and the fallback day is today', () => {
      const today = new Date();

      render(
        <EventCard
          eventName="Absent End, Fallback Time Present"
          startDate={today}
          startTime="00:00:01"
          endTime="23:59:00"
          variant="masonry"
          locale="en-US"
        />
      );

      expect(screen.queryByText(/till/)).not.toBeInTheDocument();
    });



  });

  describe('Status badge (masonry, AC15) and Nearby badge (AC16)', () => {


    it('omits the nearby badge when distanceKm is null or undefined', () => {
      const { container, rerender } = render(
        <EventCard {...defaultProps} variant="masonry" distanceKm={null} locale="en-US" />
      );
      expect(container.querySelector('[data-event-card-nearby-badge]')).toBeNull();

      rerender(<EventCard {...defaultProps} variant="masonry" locale="en-US" />);
      expect(container.querySelector('[data-event-card-nearby-badge]')).toBeNull();
    });




  });

  // ── Story 1.3k Task 6 (AC6) ───────────────────────────────────────────────
  describe('Repeat badge (masonry, Story 1.3k AC6)', () => {
    it('omits the repeat badge when applicableDaysOfWeek is absent/empty', () => {
      const { container, rerender } = render(
        <EventCard {...defaultProps} variant="masonry" locale="en-US" />
      );
      expect(container.querySelector('[data-event-card-repeat-badge]')).toBeNull();

      rerender(
        <EventCard {...defaultProps} variant="masonry" locale="en-US" applicableDaysOfWeek={[]} />
      );
      expect(container.querySelector('[data-event-card-repeat-badge]')).toBeNull();
    });


    it('always carries an aria-label on the repeat icon regardless of hover/focus state', () => {
      const { container } = render(
        <EventCard
          {...defaultProps}
          variant="masonry"
          locale="en-US"
          applicableDaysOfWeek={asDays('MON', 'TUE')}
          labels={{ dayOfWeekLabels: { MON: 'Monday', TUE: 'Tuesday' } }}
        />
      );
      const icon = container.querySelector('[data-event-card-repeat-badge] svg') as SVGElement;
      expect(icon).not.toBeNull();
      expect(icon.getAttribute('aria-label')).toBe('Repeats on Monday, Tuesday');
    });

    it('shows the tooltip when the card root (RootTag) is hovered, and hides it again on pointer leave', () => {
      const { container } = render(
        <EventCard
          {...defaultProps}
          variant="masonry"
          locale="en-US"
          applicableDaysOfWeek={asDays('MON')}
          labels={{ dayOfWeekLabels: { MON: 'Monday' } }}
        />
      );
      // RootTag is a <div> here (no href/onClick supplied) -- it's the flex-1 wrapper that
      // carries the shared useHoverFocusTooltip pointer/focus handlers (EventCard.tsx ~447-454).
      const rootTag = container.querySelector('.flex-1.flex.flex-col.focus-visible\\:outline-none') as HTMLElement;
      expect(rootTag).not.toBeNull();
      expect(container.querySelector('[role="tooltip"]')).toBeNull();

      fireEvent.pointerEnter(rootTag, { pointerType: 'mouse' });
      expect(container.querySelector('[role="tooltip"]')).not.toBeNull();
      expect(container.querySelector('[role="tooltip"]')).toHaveTextContent('Repeats on Monday');

      fireEvent.pointerLeave(rootTag, { pointerType: 'mouse' });
      expect(container.querySelector('[role="tooltip"]')).toBeNull();
    });

    it('shows the tooltip when the card root (RootTag) is focused, and hides it again on blur', () => {
      const { container } = render(
        <EventCard
          {...defaultProps}
          variant="masonry"
          locale="en-US"
          applicableDaysOfWeek={asDays('FRI')}
          labels={{ dayOfWeekLabels: { FRI: 'Friday' } }}
        />
      );
      const rootTag = container.querySelector('.flex-1.flex.flex-col.focus-visible\\:outline-none') as HTMLElement;

      fireEvent.focus(rootTag);
      expect(container.querySelector('[role="tooltip"]')).not.toBeNull();
      expect(container.querySelector('[role="tooltip"]')).toHaveTextContent('Repeats on Friday');

      fireEvent.blur(rootTag);
      expect(container.querySelector('[role="tooltip"]')).toBeNull();
    });

    it('resolves the tooltip/aria-label text through the caller-supplied repeatBadgeAriaLabel resolver when provided', () => {
      const repeatBadgeAriaLabel = (dayLabels: string[]) => `Every ${dayLabels.join(' & ')}`;
      const { container } = render(
        <EventCard
          {...defaultProps}
          variant="masonry"
          locale="en-US"
          applicableDaysOfWeek={asDays('MON', 'TUE')}
          labels={{ dayOfWeekLabels: { MON: 'Monday', TUE: 'Tuesday' }, repeatBadgeAriaLabel }}
        />
      );
      const icon = container.querySelector('[data-event-card-repeat-badge] svg') as SVGElement;
      expect(icon.getAttribute('aria-label')).toBe('Every Monday & Tuesday');
    });

    it('gives the repeat badge icon no independent focus stop', () => {
      const { container } = render(
        <EventCard
          {...defaultProps}
          variant="masonry"
          locale="en-US"
          applicableDaysOfWeek={asDays('MON')}
        />
      );
      const badge = container.querySelector('[data-event-card-repeat-badge]') as HTMLElement;
      expect(badge.querySelector('button, a, [tabindex]')).toBeNull();
    });
  });

  // ── Story 1.i1l ────────────────────────────────────────────────────────────
  // Rules 1, 4 and 7 of backlog row IDEA-046 originally edited lines shared by
  // `masonry+prominentPoster` AND `variant='standard'`. FIND-053 removed `standard`
  // entirely (dead code -- no production call site ever passed it), so these guards
  // now assert the masonry values directly instead of contrasting them against a
  // `standard` render.
  describe('Story 1.i1l — masonry sizing (AD-27)', () => {
    it('Story 0.45 AC7 — no longer caps the masonry card at 230px, but still declares a query container', () => {
      // Story 0.45 (AD-27): the fixed 230px cap is removed so the card fills its actual JS
      // masonry column width instead of centering inside a wider, mostly-empty grid cell. The
      // container-query mechanism (AC8) stays — it now steps off the card's real, JS-computed
      // width instead of a value that used to be pinned by the removed cap.
      const { container } = render(
        <EventCard {...defaultProps} variant="masonry" locale="en-US" />
      );
      const masonryRoot = container.querySelector('article') as HTMLElement;
      expect(masonryRoot).not.toHaveClass('max-w-[230px]');
      expect(masonryRoot).toHaveClass('[container-type:inline-size]');
      expect(masonryRoot).not.toHaveClass('max-w-sm');
      expect(masonryRoot).toHaveClass('w-full');
    });


    it('Story 0.45 AC8 — the masonry title scales via a container-query step, not a viewport breakpoint', () => {
      render(
        <EventCard {...defaultProps} variant="masonry" locale="en-US" />
      );
      const title = screen.getByText(defaultProps.eventName).closest('h3') as HTMLElement;
      expect(title).toHaveClass('text-xs');
      expect(title).toHaveClass('[@container(min-width:200px)]:text-base');
      // No viewport-breakpoint (sm:/md:/…) font-size class — the card's own rendered width
      // drives this, not the viewport (AC8's explicit constraint).
      expect(title.className).not.toMatch(/\b(sm|md|lg|xl|2xl):text-/);
    });

  });

  describe('Neobrutalist grid card (owner prototype 2026-12-20, prototypes/neobrutalism/frames/grid-mobile-2col.html)', () => {
    const base = { eventName: 'Festival Komedi', startDate: new Date('2099-12-20T10:00:00Z'), locale: 'en-US', timezone: 'UTC' };

    it('draws the card with a 2 px ink outline, the hard shadow and a lift on hover that respects reduced motion', () => {
      const { container } = render(<EventCard {...base} />);
      const article = container.querySelector('article') as HTMLElement;
      expect(article).toHaveClass('border-2', 'border-ink', 'shadow', 'rounded-lg');
      expect(article.className).toContain('motion-safe:hover:-translate-y-0.5');
      expect(article.className).toContain('hover:shadow-lg');
    });

    it('shows the first category as a pastel pill on the image, with the translated label', () => {
      const { container } = render(
        <EventCard {...base} categories={['MUSIC', 'ARTS_AND_CULTURE']} labels={{ categoryLabels: { MUSIC: 'Musik', ARTS_AND_CULTURE: 'Seni' } }} />,
      );
      const pill = container.querySelector('[data-event-card-category-pill]') as HTMLElement;
      expect(pill).toHaveTextContent('Musik');
      expect(pill).toHaveClass('bg-pastel-violet', 'border-2', 'border-ink');
      expect(container.querySelector('[data-event-card-media]')).toContainElement(pill);
      expect(screen.queryByText('Seni')).not.toBeInTheDocument();
    });

    it('falls back to the raw enum name when no label is given, and renders no pill without a category', () => {
      const { container, rerender } = render(<EventCard {...base} categories={['HOLIDAY']} />);
      expect(container.querySelector('[data-event-card-category-pill]')).toHaveTextContent('HOLIDAY');
      rerender(<EventCard {...base} categories={[]} />);
      expect(container.querySelector('[data-event-card-category-pill]')).toBeNull();
    });

    it('gives the same category the same pastel on every render', () => {
      const first = render(<EventCard {...base} categories={['TECHNOLOGY']} />);
      const a = first.container.querySelector('[data-event-card-category-pill]')?.className;
      first.unmount();
      const second = render(<EventCard {...base} categories={['TECHNOLOGY']} />);
      expect(second.container.querySelector('[data-event-card-category-pill]')?.className).toBe(a);
    });

    it('shows the stored highlight whole in the brand-yellow footer, truncated by CSS only', () => {
      const highlight = 'Performers (4): Band A, Band B, Band C, Band D, a very long tail that no component may cut';
      const { container } = render(<EventCard {...base} highlight={highlight} />);
      const footer = container.querySelector('[data-event-card-footer]') as HTMLElement;
      expect(footer).toHaveClass('bg-brand', 'border-t-2', 'border-ink');
      const text = container.querySelector('[data-event-card-highlight]') as HTMLElement;
      expect(text.textContent).toBe(highlight);
      expect(text).toHaveClass('truncate');
    });

    it('shows only the arrow on a cream footer when the event has no highlight', () => {
      const { container } = render(<EventCard {...base} highlight={null} />);
      const footer = container.querySelector('[data-event-card-footer]') as HTMLElement;
      expect(footer).toHaveClass('bg-background');
      expect(container.querySelector('[data-event-card-highlight]')).toBeNull();
      expect(footer.querySelector('svg')).not.toBeNull();
      expect(footer.querySelector('[aria-hidden="true"]')).not.toBeNull();
    });

    it('puts the distance in the date row as text for any known distance, not only a nearby one', () => {
      const { container, rerender } = render(<EventCard {...base} distanceKm={4.8} />);
      expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent('5 km');
      rerender(<EventCard {...base} distanceKm={42} />);
      expect(container.querySelector('[data-event-card-meta]')).toHaveTextContent('42 km');
      rerender(<EventCard {...base} distanceKm={null} />);
      expect(container.querySelector('[data-event-card-meta]')).not.toHaveTextContent('km');
      rerender(<EventCard {...base} distanceKm={Number.NaN} />);
      expect(container.querySelector('[data-event-card-meta]')).not.toHaveTextContent('NaN');
    });

    it('draws the status as a tilted bordered pill; the live state is the brand yellow with a decorative pulsing dot', () => {
      const now = new Date();
      const live = render(
        <EventCard {...base} startDate={new Date(now.getTime() - 3600_000)} endDate={new Date(now.getTime() + 3 * 86_400_000)} />,
      );
      const badge = live.container.querySelector('[data-event-card-status-badge]') as HTMLElement;
      expect(badge).toHaveClass('border-2', 'border-ink', '-rotate-1', 'bg-brand', 'text-brand-foreground');
      const dot = badge.querySelector('[aria-hidden="true"]') as HTMLElement;
      expect(dot).not.toBeNull();
      expect(dot.className).toContain('motion-safe:animate-pulse');
      live.unmount();
      const later = render(<EventCard {...base} />);
      const other = later.container.querySelector('[data-event-card-status-badge]') as HTMLElement;
      expect(other).toHaveClass('border-dashed');
      expect(other.querySelector('[aria-hidden="true"]')).toBeNull();
    });

    it('keeps the favorite control a sibling of the card link, never inside it, and one control only', () => {
      const { container } = render(<EventCard {...base} href="/events/x" onFavoriteToggle={vi.fn()} />);
      const link = container.querySelector('a') as HTMLElement;
      const favorite = screen.getByRole('button', { name: /^Toggle favorite/ });
      expect(link.contains(favorite)).toBe(false);
      expect(link.querySelector('button')).toBeNull();
      expect(screen.getAllByRole('button')).toHaveLength(1);
    });

    it('draws the favorite as a bordered square: ink heart on the card fill when off, white heart on coral when on (the prototype)', () => {
      const off = render(<EventCard {...base} onFavoriteToggle={vi.fn()} />);
      const offButton = screen.getByRole('button', { name: /^Toggle favorite/ });
      expect(offButton).toHaveClass('rounded-md', 'border-2', 'border-ink', 'bg-card', 'text-foreground');
      expect(offButton).toHaveAttribute('aria-pressed', 'false');
      off.unmount();
      render(<EventCard {...base} isFavorited onFavoriteToggle={vi.fn()} />);
      const onButton = screen.getByRole('button', { name: /^Toggle favorite/ });
      expect(onButton).toHaveClass('bg-secondary', 'text-white');
      expect(onButton).not.toHaveClass('text-foreground', 'text-secondary-foreground');
      expect(onButton).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows the venue with the prototype\'s solid location-dot: a filled svg, 0.75em x 1em, in the destructive token', () => {
      const { container } = render(<EventCard {...base} locationName="Place" />);
      const pin = container.querySelector('[data-event-card-venue-icon]') as unknown as HTMLElement;
      expect(pin).toHaveAttribute('aria-hidden', 'true');
      expect(pin).toHaveAttribute('fill', 'currentColor');
      expect(pin).toHaveClass('text-destructive');
      expect(pin.style.width).toBe('0.75em');
      expect(pin.style.height).toBe('1em');
    });

    it('puts a solid (filled, not outline) kind icon before the footer highlight and a white arrow on the ink square', () => {
      const pathOf = (container: HTMLElement) => {
        const icon = container.querySelector('[data-event-card-highlight-icon]') as SVGElement;
        expect(icon.tagName.toLowerCase()).toBe('svg');
        expect(icon).toHaveAttribute('aria-hidden', 'true');
        expect(icon).toHaveAttribute('fill', 'currentColor');
        expect(icon).not.toHaveAttribute('stroke');
        expect(icon).toHaveClass('text-destructive');
        expect((icon as unknown as HTMLElement).style.height).toBe('1em');
        return icon.querySelector('path')?.getAttribute('d');
      };
      const none = render(<EventCard {...base} highlight="Total Hadiah Rp 15 Juta" />);
      const neutral = pathOf(none.container);
      const arrow = none.container.querySelector('[data-event-card-footer] > span[aria-hidden]') as HTMLElement;
      expect(arrow).toHaveClass('bg-ink', 'text-white', 'dark:text-background');
      none.unmount();
      const prize = render(<EventCard {...base} highlight="Total Hadiah Rp 15 Juta" highlightKind="PRIZE" />);
      const trophy = pathOf(prize.container);
      expect((prize.container.querySelector('[data-event-card-highlight-icon]') as unknown as HTMLElement).style.width).toBe('1.125em');
      expect(trophy).not.toBe(neutral);
      prize.unmount();
      const free = render(<EventCard {...base} highlight="Gratis" highlightKind="FREE" />);
      expect(pathOf(free.container)).not.toBe(trophy);
      free.unmount();
      const unknown = render(<EventCard {...base} highlight="x" highlightKind="SOMETHING_NEW" />);
      expect(pathOf(unknown.container)).toBe(neutral);
      unknown.unmount();
      const noText = render(<EventCard {...base} />);
      expect(noText.container.querySelector('[data-event-card-highlight-icon]')).toBeNull();
    });

    it('uses the 4:3 image area, 16:10 from a 300 px card, and one layout whether or not prominentPoster is set', () => {
      const a = render(<EventCard {...base} imageUrl="http://example.com/a.jpg" prominentPoster />);
      const media = a.container.querySelector('[data-event-card-media]') as HTMLElement;
      expect(media).toHaveClass('aspect-[4/3]', 'border-b-2', 'border-ink');
      expect(media.className).toContain('[@container(min-width:300px)]:aspect-[16/10]');
      const markupA = a.container.innerHTML;
      a.unmount();
      const b = render(<EventCard {...base} imageUrl="http://example.com/a.jpg" prominentPoster={false} />);
      expect(b.container.innerHTML).toBe(markupA);
    });

    it('sizes every item of the card like the owner prototype, stepping on the card width at 200 px (owner decision 2026-12-21, replaces the 145 px step of A-9)', () => {
      const { container } = render(<EventCard {...base} categories={['MUSIC']} highlight="x" locationName="Place" />);
      const step = (selector: string, small: string, large: string) => {
        const el = container.querySelector(selector) as HTMLElement;
        expect(el.className, selector).toContain(small);
        expect(el.className, selector).toContain(`[@container(min-width:200px)]:${large}`);
      };
      step('[data-event-card-category-pill]', 'text-[9px]', 'text-[10px]');
      step('[data-event-card-status-badge]', 'text-[9px]', 'text-[11px]');
      step('[data-event-card-meta]', 'text-[9px]', 'text-[11px]');
      const row = (container.querySelector('[data-event-card-highlight]') as HTMLElement).parentElement as HTMLElement;
      expect(row.className).toContain('text-[10px]');
      expect(row.className).toContain('[@container(min-width:200px)]:text-xs');
      const venue = screen.getByText('Place');
      expect(venue.parentElement?.className).toContain('text-[10px]');
      expect(venue.parentElement?.className).toContain('[@container(min-width:200px)]:text-xs');
    });

    it('shows the venue with a decorative pin and truncates it', () => {
      const { container } = render(<EventCard {...base} locationName="Ramayana Ballet Purawisata" />);
      const venue = screen.getByText('Ramayana Ballet Purawisata');
      expect(venue).toHaveClass('truncate');
      expect(venue.parentElement?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(container.querySelector('article')).toBeInTheDocument();
    });

    it('shows a loading skeleton with the same outline, 4:3 image block and footer strip as the card (no layout shift)', () => {
      const { container } = render(<EventCard eventName="" startDate="" loading />);
      const article = container.querySelector('article') as HTMLElement;
      expect(article).toHaveAttribute('aria-busy', 'true');
      expect(article).toHaveClass('border-2', 'border-ink', 'rounded-lg');
      expect(article.querySelector('.aspect-\\[4\\/3\\]')).not.toBeNull();
      expect(article.lastElementChild).toHaveClass('border-t-2', 'border-ink');
    });

    it('swaps the poster for the fallback URL once on error and then shows no broken image', () => {
      const { container } = render(
        <EventCard {...base} imageUrl="http://example.com/a.jpg" imageFallbackUrl="http://example.com/b.jpg" />,
      );
      const img = container.querySelector('img') as HTMLImageElement;
      fireEvent.error(img);
      expect((container.querySelector('img') as HTMLImageElement).getAttribute('src')).toBe('http://example.com/b.jpg');
      fireEvent.error(container.querySelector('img') as HTMLImageElement);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('[data-event-card-media]')).toHaveClass('bg-muted');
    });
  });

  describe('Masonry default state favorite composition (AC4/AC5/AC6)', () => {
    it('renders exactly one focusable favorite-toggle control (outer top-right button suppressed) when onFavoriteToggle is provided', () => {
      const { container } = render(
        <EventCard {...defaultProps} variant="masonry" imageUrl="http://example.com/image.jpg" onFavoriteToggle={vi.fn()} />
      );
      // No href/onClick here, so RootTag is a <div> — the ONLY button on the card is the favorite control.
      expect(container.querySelectorAll('button')).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: /^Toggle favorite/ })).toHaveLength(1);
    });

    it('calls onFavoriteToggle — and not the card onClick/navigation — when the sibling favorite badge is clicked', () => {
      const onFavoriteToggle = vi.fn();
      const onClick = vi.fn();
      render(
        <EventCard {...defaultProps} variant="masonry" imageUrl="http://example.com/image.jpg" onFavoriteToggle={onFavoriteToggle} onClick={onClick} />
      );
      fireEvent.click(screen.getByRole('button', { name: /^Toggle favorite/ }));
      expect(onFavoriteToggle).toHaveBeenCalledTimes(1);
      expect(onClick).not.toHaveBeenCalled();
    });

    it('navigates (fires the card onClick) when clicking the thumbnail image area, not the favorite button (AC6)', () => {
      const onClick = vi.fn();
      const onFavoriteToggle = vi.fn();
      render(
        <EventCard {...defaultProps} variant="masonry" imageUrl="http://example.com/image.jpg" onFavoriteToggle={onFavoriteToggle} onClick={onClick} />
      );
      fireEvent.click((document.querySelector('img') as HTMLImageElement));
      expect(onClick).toHaveBeenCalledTimes(1);
      expect(onFavoriteToggle).not.toHaveBeenCalled();
    });

    it('places the favorite control before the navigate-to-event root among <article> children (tab order, AC5)', () => {
      const { container } = render(
        <EventCard {...defaultProps} variant="masonry" imageUrl="http://example.com/image.jpg" onFavoriteToggle={vi.fn()} onClick={vi.fn()} />
      );
      const article = container.querySelector('article') as HTMLElement;
      const favButton = screen.getByRole('button', { name: /^Toggle favorite/ });
      const favWrapper = favButton.parentElement as HTMLElement;
      const rootButton = Array.from(article.children).find(
        (child) => child.tagName === 'BUTTON' || child.tagName === 'A'
      ) as HTMLElement;
      const children = Array.from(article.children);
      expect(favWrapper).not.toBeNull();
      expect(rootButton).toBeDefined();
      expect(children.indexOf(favWrapper)).toBeGreaterThanOrEqual(0);
      expect(children.indexOf(favWrapper)).toBeLessThan(children.indexOf(rootButton));
    });


    // Pixel-perfect pass (2026-09-27, user feedback): the with-thumbnail favorite icon keeps its
    // ORIGINAL standalone size (no `--event-card-badge-font-size` override) -- an earlier same-
    // dated revision of this pass tried inheriting masonry `size='default'`'s larger 1.125rem
    // basis here, but follow-up user feedback ("fav-icon on small-thumbnail mode is too big, use
    // the previous size") reverted it back to this default.
    it('the grid card passes its own 12 px heart size (prototype 28 px square) to the favorite badge, leaving the badge\'s font-size variable unset', () => {
      render(
        <EventCard
          {...defaultProps}
          variant="masonry"
          imageUrl="http://example.com/image.jpg"
          onFavoriteToggle={vi.fn()}
        />
      );
      const favButton = screen.getByRole('button', { name: /^Toggle favorite/ });
      const favWrapper = favButton.parentElement as HTMLElement;
      expect(favWrapper.style.getPropertyValue('--event-card-badge-font-size')).toBe('');

      const heart = favButton.querySelector('svg');
      expect(heart?.style.width).toBe('12px');
    });

  });

});

// Story 11.14: the short dummy-date label on the mono line, with the pill saying "Upcoming" while it shows.
describe('EventCard dummy-date label (Story 11.14)', () => {
  const TEMPLATES: Record<string, Record<string, string>> = {
    en: { registration: 'Reg. by {date}', announcement: 'Notice {date}', preparation: 'Pickup {date}', submission: 'Due {date}' },
    id: { registration: 'Daftar s/d {date}', announcement: 'Pengumuman {date}', preparation: 'Ambil kit {date}', submission: 'Submit s/d {date}' },
  };
  const resolver = (lang: string) => (stage: string, date: string) => TEMPLATES[lang][stage]?.replace('{date}', date) ?? null;
  const meta = (c: HTMLElement) => c.querySelector('[data-event-card-meta]');
  const pill = (c: HTMLElement) => c.querySelector('[data-event-card-status-badge]');
  const renderCard = (extra: Partial<ComponentProps<typeof EventCard>> = {}, lang = 'en', locale = 'en-US') =>
    render(
      <EventCard
        eventName="Fictional Fest"
        startDate="2026-11-06"
        locale={locale}
        timezone="Asia/Jakarta"
        dummyDate={{ stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' }}
        labels={{ dummyDateLabel: resolver(lang) }}
        {...extra}
      />,
    );

  // The clock is reset around every test, so a failed assertion cannot leak a moved clock into the next one.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-20T05:00:00Z'));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the English label in the card format and the "Upcoming" pill, with no countdown', () => {
    const { container } = renderCard();
    expect(meta(container)).toHaveTextContent('Reg. by Nov 6');
    expect(meta(container)).toHaveTextContent(/^Reg\. by Nov 6$/);
    expect(pill(container)).toHaveTextContent('Upcoming');
  });

  it('shows every stage in English and Indonesian', () => {
    const cases: Array<[string, string, string]> = [
      ['registration', 'Reg. by Nov 6', 'Daftar s/d 6 Nov'],
      ['announcement', 'Notice Nov 6', 'Pengumuman 6 Nov'],
      ['preparation', 'Pickup Nov 6', 'Ambil kit 6 Nov'],
      ['submission', 'Due Nov 6', 'Submit s/d 6 Nov'],
    ];
    for (const [stage, en, idText] of cases) {
      const dummyDate = { stage, day: '2026-11-06', lastDay: '2026-11-06' };
      const a = renderCard({ dummyDate });
      expect(meta(a.container)).toHaveTextContent(en);
      a.unmount();
      const b = renderCard({ dummyDate }, 'id', 'id-ID');
      expect(meta(b.container)).toHaveTextContent(idText);
      expect(pill(b.container)).toHaveTextContent('Upcoming');
      b.unmount();
    }
  });

  it('puts the label before the distance, and shows the label alone without one', () => {
    const withDistance = renderCard({ distanceKm: 2.4 });
    expect(meta(withDistance.container)?.textContent).toMatch(/^Reg\. by Nov 6 • .*km$/);
    withDistance.unmount();
    const alone = renderCard({ distanceKm: null });
    expect(meta(alone.container)?.textContent).toBe('Reg. by Nov 6');
  });

  it('does not repeat the plain date beside the label', () => {
    const { container } = renderCard({ startDate: '2026-12-25', dummyDate: { stage: 'registration', day: '2026-11-06', lastDay: '2026-11-06' } });
    expect(meta(container)?.textContent).not.toMatch(/Dec/);
  });

  it('still shows the label through the whole last day in the venue zone', () => {
    vi.setSystemTime(new Date('2026-11-06T16:59:00Z')); // 23:59 on Nov 6 in Jakarta
    const { container } = renderCard();
    expect(meta(container)).toHaveTextContent('Reg. by Nov 6');
  });

  it('after the last day the card shows its normal date line and normal pill', () => {
    vi.setSystemTime(new Date('2026-11-06T17:00:00Z')); // Nov 7 in Jakarta
    const { container } = renderCard({ startDate: '2026-11-20' });
    expect(meta(container)?.textContent).not.toMatch(/Reg\./);
    expect(meta(container)).toHaveTextContent(/Nov/);
    expect(meta(container)).toHaveTextContent('20');
    expect(pill(container)).toHaveTextContent('In 13 days');
  });

  it('a multi-day row prints its start day and keeps the label through its last day', () => {
    const dummyDate = { stage: 'announcement', day: '2026-11-06', lastDay: '2026-11-10' };
    vi.setSystemTime(new Date('2026-11-08T05:00:00Z'));
    const between = renderCard({ dummyDate, endDate: '2026-11-10' });
    expect(meta(between.container)?.textContent).toBe('Notice Nov 6');
    expect(pill(between.container)).toHaveTextContent(/^Upcoming$/);
    between.unmount();
    vi.setSystemTime(new Date('2026-11-10T17:00:00Z')); // Nov 11 in Jakarta
    const after = renderCard({ dummyDate, endDate: '2026-11-10' });
    expect(meta(after.container)?.textContent).not.toMatch(/Notice/);
    expect(pill(after.container)).toHaveTextContent(/^Ended$/);
  });

  it('uses the venue zone, not the viewer zone, for the last day', () => {
    vi.setSystemTime(new Date('2026-11-06T20:00:00Z')); // Nov 6 in Los Angeles, Nov 7 in Jakarta
    const la = renderCard({ timezone: 'America/Los_Angeles' });
    expect(meta(la.container)).toHaveTextContent('Reg. by Nov 6');
    la.unmount();
    const jkt = renderCard({ startDate: '2026-11-20' });
    expect(meta(jkt.container)?.textContent).not.toMatch(/Reg\./);
  });

  it('keeps the normal line without a resolver, without dummyDate, or when the resolver has no label', () => {
    const noResolver = renderCard({ labels: {} });
    expect(meta(noResolver.container)?.textContent).not.toMatch(/Reg\./);
    expect(meta(noResolver.container)).toHaveTextContent(/Nov/);
    noResolver.unmount();
    const noDummy = renderCard({ dummyDate: null });
    expect(meta(noDummy.container)?.textContent).not.toMatch(/Reg\./);
    noDummy.unmount();
    const nullLabel = renderCard({ labels: { dummyDateLabel: () => null } });
    expect(meta(nullLabel.container)).toHaveTextContent(/Nov/);
  });

  it('the pill is "Upcoming", not the weekday or a countdown, while the label shows, and the normal pill returns without it', () => {
    // 3 days out: without the override the normal pill reads "Friday" (Upcoming is the pill only beyond 14 days; within a week it names the weekday).
    const withLabel = renderCard({ startDate: '2026-10-23' });
    expect(pill(withLabel.container)).toHaveTextContent(/^Upcoming$/);
    expect(pill(withLabel.container)).not.toHaveTextContent('Friday');
    withLabel.unmount();
    const nullLabel = renderCard({ startDate: '2026-10-23', labels: { dummyDateLabel: () => null } });
    expect(pill(nullLabel.container)).toHaveTextContent('Friday');
  });

  it('a day on the calendar shape but not on the calendar falls back to the normal line', () => {
    const { container } = renderCard({ dummyDate: { stage: 'registration', day: '2026-02-30', lastDay: '2026-11-06' } });
    expect(meta(container)?.textContent).not.toMatch(/Reg\.|Mar/);
  });

  it('a day that is not a date falls back to the normal line', () => {
    const { container } = renderCard({ dummyDate: { stage: 'registration', day: 'soon', lastDay: '2026-11-06' } });
    expect(meta(container)?.textContent).not.toMatch(/Reg\./);
  });

  it('keeps the card link and the favorite button as siblings', () => {
    const { container } = renderCard({ href: '/events/fictional', onFavoriteToggle: () => {} });
    expect(container.querySelector('a button')).toBeNull();
    expect(container.querySelector('button a')).toBeNull();
  });
});

describe('EventCard month-date line and pill (Story 11.33 part B)', () => {
  const LABEL: Record<string, Record<string, string>> = {
    en: { event: '{m} · date TBC', registration: 'Reg. {m} · date TBC' },
    id: { event: '{m} · tgl menyusul', registration: 'Daftar {m} · tgl menyusul' },
  };
  const SENTENCE: Record<string, string> = {
    en: 'The exact date has not been announced; planned for {m}.',
    id: 'Tanggal pastinya belum diumumkan; dijadwalkan {m}.',
  };
  const labelsFor = (lang: string) => ({
    monthDateLabel: (stage: string, m: string) => (LABEL[lang][stage] ?? LABEL[lang].event).replace('{m}', m),
    monthDateSentence: (m: string) => SENTENCE[lang].replace('{m}', m),
    statusThisMonth: lang === 'id' ? 'Bulan ini' : 'This month',
    statusUpcoming: lang === 'id' ? 'Akan Datang' : 'Upcoming',
    statusEnded: lang === 'id' ? 'Berakhir' : 'Ended',
  });
  const MAY = { stage: 'event', month: '2027-05-01', lastDay: '2027-05-31' };
  const meta = (c: HTMLElement) => c.querySelector('[data-event-card-meta]') as HTMLElement;
  const pill = (c: HTMLElement) => c.querySelector('[data-event-card-status-badge]');
  const renderCard = (extra: Partial<ComponentProps<typeof EventCard>> = {}, lang = 'en', locale = 'en-US') =>
    render(
      <EventCard
        eventName="Fictional Fest"
        startDate="2027-05-01"
        endDate="2027-05-31"
        locale={locale}
        timezone="Asia/Jakarta"
        monthDate={MAY}
        labels={labelsFor(lang)}
        {...extra}
      />,
    );
  const at = (iso: string) => {
    vi.setSystemTime(new Date(iso));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    at('2027-04-10T05:00:00Z');
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('shows the month and the text marker in English and Indonesian, and reads the full sentence', () => {
    const en = renderCard();
    expect(meta(en.container).querySelector('[aria-hidden="true"]')).toHaveTextContent('May 2027 · date TBC');
    expect(meta(en.container).querySelector('.sr-only')).toHaveTextContent('The exact date has not been announced; planned for May 2027.');
    en.unmount();
    const id = renderCard({}, 'id', 'id-ID');
    expect(meta(id.container).querySelector('[aria-hidden="true"]')).toHaveTextContent('Mei 2027 · tgl menyusul');
    expect(meta(id.container).querySelector('.sr-only')).toHaveTextContent('Tanggal pastinya belum diumumkan; dijadwalkan Mei 2027.');
  });

  it('puts the stage word first for a stage row and does not repeat the date', () => {
    const { container } = renderCard({ monthDate: { ...MAY, stage: 'registration' } }, 'id', 'id-ID');
    expect(meta(container).querySelector('[aria-hidden="true"]')).toHaveTextContent(/^Daftar Mei 2027 · tgl menyusul$/);
    expect(meta(container).textContent).not.toMatch(/\b1\b|\b31\b/);
    // The spoken text for a stage row is the stage-less sentence (the owner-approved copy; the visible stage word is `aria-hidden`).
    expect(meta(container).querySelector('.sr-only')).toHaveTextContent(/^Tanggal pastinya belum diumumkan; dijadwalkan Mei 2027\.$/);
  });

  it('has priority over a dummy-date label and keeps the distance after it', () => {
    const { container } = renderCard({
      dummyDate: { stage: 'registration', day: '2027-05-06', lastDay: '2027-05-06' },
      labels: { ...labelsFor('en'), dummyDateLabel: () => 'Reg. by May 6' },
      distanceKm: 2.4,
    });
    expect(meta(container).querySelector('[aria-hidden="true"]')).toHaveTextContent('May 2027 · date TBC • 2 km');
    expect(meta(container).textContent).not.toContain('Reg. by');
    expect(meta(container).querySelector('.sr-only')).toHaveTextContent('planned for May 2027. • 2 km');
  });

  it('pill: the day before the month reads Upcoming, with no countdown', () => {
    at('2027-04-30T05:00:00Z');
    const { container } = renderCard();
    expect(pill(container)).toHaveTextContent('Upcoming');
  });

  it('pill: the first day (venue zone) reads This month, never Today or live', () => {
    at('2027-04-30T20:00:00Z'); // 1 May 03:00 in Jakarta
    const { container } = renderCard();
    expect(pill(container)).toHaveTextContent('This month');
    expect(pill(container)?.textContent).not.toMatch(/today|now/i);
  });

  it('pill: the last day reads This month, and the day after reads Ended', () => {
    at('2027-05-31T10:00:00Z');
    const last = renderCard();
    expect(pill(last.container)).toHaveTextContent('This month');
    last.unmount();
    at('2027-05-31T20:00:00Z'); // 1 June 03:00 in Jakarta
    const after = renderCard();
    expect(pill(after.container)).toHaveTextContent('Ended');
  });

  it('pill words in Indonesian: Akan Datang, Bulan ini, Berakhir', () => {
    const a = renderCard({}, 'id', 'id-ID');
    expect(pill(a.container)).toHaveTextContent('Akan Datang');
    a.unmount();
    at('2027-05-15T05:00:00Z');
    const b = renderCard({}, 'id', 'id-ID');
    expect(pill(b.container)).toHaveTextContent('Bulan ini');
    b.unmount();
    at('2027-06-02T05:00:00Z');
    const c = renderCard({}, 'id', 'id-ID');
    expect(pill(c.container)).toHaveTextContent('Berakhir');
  });

  it('pill uses its own English default for "This month" when the caller gives no word', () => {
    at('2027-05-15T05:00:00Z');
    const { container } = renderCard({ labels: { monthDateLabel: labelsFor('en').monthDateLabel, monthDateSentence: labelsFor('en').monthDateSentence } });
    expect(pill(container)).toHaveTextContent('This month');
  });

  it('a day row, a card with no resolver, or a bad month keeps the normal line and pill', () => {
    at('2027-05-15T05:00:00Z');
    const none = renderCard({ monthDate: null });
    expect(meta(none.container).textContent).not.toContain('date TBC');
    none.unmount();
    const noResolver = renderCard({ labels: {} });
    expect(meta(noResolver.container).textContent).not.toContain('TBC');
    noResolver.unmount();
    const bad = renderCard({ monthDate: { stage: 'event', month: 'nope', lastDay: 'nope' } });
    expect(meta(bad.container).textContent).not.toContain('TBC');
    bad.unmount();
    const nullLabel = renderCard({ labels: { ...labelsFor('en'), monthDateLabel: () => null } });
    expect(meta(nullLabel.container).textContent).not.toContain('TBC');
  });

  it('a malformed lastDay gives the normal line and pill, never "This month" for ever (review)', () => {
    at('2027-09-15T05:00:00Z');
    for (const lastDay of ['soon', '2027-02-31', '', undefined as unknown as string]) {
      const { container, unmount } = renderCard({ monthDate: { stage: 'event', month: '2027-05-01', lastDay } });
      expect(meta(container).textContent).not.toContain('TBC');
      expect(pill(container)).not.toHaveTextContent('This month');
      unmount();
    }
  });

  it('uses the short month name on the line and the long one in the sentence (August: Aug / August, Agu / Agustus)', () => {
    const aug = { stage: 'event', month: '2027-08-01', lastDay: '2027-08-31' };
    const en = renderCard({ monthDate: aug, startDate: '2027-08-01', endDate: '2027-08-31' });
    expect(meta(en.container).querySelector('[aria-hidden="true"]')).toHaveTextContent('Aug 2027 · date TBC');
    expect(meta(en.container).querySelector('.sr-only')).toHaveTextContent('planned for August 2027.');
    en.unmount();
    const id = renderCard({ monthDate: aug, startDate: '2027-08-01', endDate: '2027-08-31' }, 'id', 'id-ID');
    expect(meta(id.container).querySelector('[aria-hidden="true"]')).toHaveTextContent('Agu 2027 · tgl menyusul');
    expect(meta(id.container).querySelector('.sr-only')).toHaveTextContent('dijadwalkan Agustus 2027.');
  });

  it('without a sentence resolver the short label is the text and there is no sr-only duplicate', () => {
    const { container } = renderCard({ labels: { monthDateLabel: labelsFor('en').monthDateLabel } });
    expect(meta(container)).toHaveTextContent('May 2027 · date TBC');
    expect(meta(container).querySelector('.sr-only')).toBeNull();
  });
});

describe('EventCard: the Not interested three dots (Story 15.8 AC 13)', () => {
  const props = { eventName: 'Summer Fest', startDate: '2999-08-15', href: '/en/events/summer' }
  it('draws nothing without onNotInterested (a signed-out visitor, a filtered list, the switch off)', () => {
    const { container } = render(<EventCard {...props} />);
    expect(screen.queryByRole('button', { name: 'More actions for this event' })).toBeNull();
    expect(container.querySelector('[data-event-card-not-interested]')).toBeNull();
  });
  it('draws the three dots as a sibling of the card link, with one item that calls onNotInterested', () => {
    const pick = vi.fn();
    const { container } = render(<EventCard {...props} onNotInterested={pick} />);
    const dots = screen.getByRole('button', { name: 'More actions for this event' });
    const link = container.querySelector('[data-event-card-link]')!;
    expect(link.tagName).toBe('A');
    expect(link.contains(dots)).toBe(false);
    expect(dots.closest('article')).toBe(link.closest('article'));
    fireEvent.click(dots);
    expect(screen.getAllByRole('menuitem')).toHaveLength(1);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Not interested' }));
    expect(pick).toHaveBeenCalledTimes(1);
  });
  it('takes the names from the labels (the caller translates)', () => {
    render(<EventCard {...props} onNotInterested={vi.fn()} labels={{ notInterestedMenuItem: 'Tidak tertarik', notInterestedCardMenuLabel: 'Aksi lainnya untuk acara ini' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Aksi lainnya untuk acara ini' }));
    expect(screen.getByRole('menuitem', { name: 'Tidak tertarik' })).toBeInTheDocument();
  });
  it('reserves room at the end of the status row for the dots only when they are drawn', () => {
    const plain = render(<EventCard {...props} />);
    const row = (c: HTMLElement) => c.querySelector('[data-event-card-link] > div:nth-child(2)') as HTMLElement;
    expect(row(plain.container).className).toContain('pe-2.5');
    plain.unmount();
    const withDots = render(<EventCard {...props} onNotInterested={vi.fn()} />);
    expect(row(withDots.container).className).toContain('pe-11');
    expect(row(withDots.container).className).not.toContain('pe-9');
  });
  it('the end gap class and the dots target class match in every variant (poster, no image, prominent poster); class names, not measured geometry', () => {
    // pe-11 = 2.75rem = 44 px = the dots' min-w-11: no part of the target can sit over the meta text (review 2026-12-27).
    for (const extra of [{}, { prominentPoster: true }, { posterImgSrc: 'https://example.test/p.jpg' }, { prominentPoster: true, posterImgSrc: 'https://example.test/p.jpg' }]) {
      const { container, unmount } = render(<EventCard {...props} {...extra} onNotInterested={vi.fn()} />);
      const row = container.querySelector('[data-event-card-link] > div:nth-child(2)') as HTMLElement;
      expect(row.className).toContain('pe-11');
      expect(container.querySelector('[data-event-card-link] [class*="aspect-[4/3]"]')).not.toBeNull();
      const trigger = container.querySelector('[data-event-card-not-interested] button') as HTMLElement;
      expect(trigger.className).toContain('min-w-11');
      unmount();
    }
  });
});
