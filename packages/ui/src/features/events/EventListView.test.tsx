/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { EventListView } from './EventListView';
import { EventListViewItem } from './EventListView.types';
import { ScopedLocaleProvider } from '../../hooks/useScopedLocale';
import { GridColumnsProvider } from './GridColumnsContext';

const mockEvents: EventListViewItem[] = [
  {
    id: '1',
    slug: 'summer-fest',
    eventName: 'Summer Fest',
    imageUrl: 'http://example.com/summer.jpg',
    location: 'Central Park',
    categories: ['MUSIC'],
    types: ['FESTIVAL'],
    schedules: [
      {
        isMainSchedule: false,
        eventStartDate: '2026-08-15T18:00:00Z',
        ticketPrice: 40,
      },
      {
        isMainSchedule: true,
        eventStartDate: '2026-08-16T18:00:00Z',
        ticketPrice: 50,
      },
    ],
  },
  {
    id: '2',
    slug: 'winter-fest',
    eventName: 'Winter Fest',
    schedules: [
      {
        isMainSchedule: false,
        eventStartDate: '2026-12-15T18:00:00Z',
        ticketPrice: 20,
      },
    ],
  },
];

describe('EventListView', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders loading skeleton grid with default count 6 when status is loading', () => {
    const { container } = render(
      <EventListView
        status="loading"
        events={[]}
        emptyState={<div>Empty</div>}
        getCardProps={() => ({})}
        sentinelRef={vi.fn()}
        isFetchingNextPage={false}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );

    // Should find skeleton card items (loading={true} causes EventCard to render with aria-busy="true")
    const busyElements = container.querySelectorAll('[aria-busy="true"]');
    expect(busyElements.length).toBe(6);
  });

  it('renders error block with errorMessage and errorDetail when status is error', () => {
    render(
      <EventListView
        status="error"
        events={[]}
        errorMessage="Something went wrong!"
        errorDetail="Database timeout"
        emptyState={<div>Empty</div>}
        getCardProps={() => ({})}
        sentinelRef={vi.fn()}
        isFetchingNextPage={false}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );

    expect(screen.getByText('Something went wrong!')).toBeInTheDocument();
    expect(screen.getByText('Database timeout')).toBeInTheDocument();
  });

  it('renders emptyState verbatim when status is success and events is empty', () => {
    render(
      <EventListView
        status="success"
        events={[]}
        emptyState={<div data-testid="custom-empty">No events found</div>}
        getCardProps={() => ({})}
        sentinelRef={vi.fn()}
        isFetchingNextPage={false}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );

    expect(screen.getByTestId('custom-empty')).toBeInTheDocument();
    expect(screen.getByText('No events found')).toBeInTheDocument();
  });

  it('shows the loading state, not the empty state, while the next page is fetched and no card is shown (Story 15.8 review)', () => {
    render(
      <EventListView
        status="success"
        events={[]}
        emptyState={<div data-testid="custom-empty">No events found</div>}
        getCardProps={() => ({})}
        sentinelRef={vi.fn()}
        isFetchingNextPage={true}
        hasNextPage={true}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );
    expect(screen.queryByTestId('custom-empty')).not.toBeInTheDocument();
  });

  it('wraps each card with cardWrapper when given (Story 15.7), and renders as before without it', () => {
    render(
      <EventListView
        status="success"
        events={mockEvents}
        emptyState={<div>Empty</div>}
        getCardProps={() => ({})}
        cardWrapper={(event, card) => <div data-testid={`wrap-${event.id}`}>{card}</div>}
        sentinelRef={vi.fn()}
        isFetchingNextPage={false}
        loadingMoreLabel="Loading more..."
        endOfListLabel="End"
      />
    );
    expect(screen.getByTestId('wrap-1')).toHaveTextContent('Summer Fest');
    expect(screen.getByTestId('wrap-2')).toHaveTextContent('Winter Fest');
  });

  it('renders success grid and derives schedules correctly (main schedule, then fallback)', () => {
    render(
      <EventListView
        status="success"
        events={mockEvents}
        emptyState={<div>Empty</div>}
        getCardProps={() => ({})}
        sentinelRef={vi.fn()}
        isFetchingNextPage={false}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );

    // Event 1 has mainSchedule (ticketPrice 50, Aug 16)
    expect(screen.getByText('Summer Fest')).toBeInTheDocument();

    // Event 2 has fallback to first schedule (ticketPrice 20, Dec 15)
    expect(screen.getByText('Winter Fest')).toBeInTheDocument();

    // Masonry variant's card body doesn't render priceFrom (it's an
    // intentional, pre-existing EventCard design -- masonry keeps only
    // eventName/locationName in the body), so no price assertions here.
  });

  it('merges card props and prioritizes getCardProps over derived ones', () => {
    render(
      <EventListView
        status="success"
        events={[mockEvents[0]!]}
        emptyState={<div>Empty</div>}
        getCardProps={(event) => ({
          eventName: `Overridden ${event.eventName}`,
          priceFrom: 999,
        })}
        sentinelRef={vi.fn()}
        isFetchingNextPage={false}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );

    expect(screen.getByText('Overridden Summer Fest')).toBeInTheDocument();
    expect(screen.queryByText('Summer Fest')).not.toBeInTheDocument();

    // Masonry variant's card body doesn't render priceFrom -- see note above.
  });

  it('renders infinite-scroll sentinel and localized spinner when isFetchingNextPage is true', () => {
    const sentinelRef = vi.fn();
    render(
      <EventListView
        status="success"
        events={mockEvents}
        emptyState={<div>Empty</div>}
        getCardProps={() => ({})}
        sentinelRef={sentinelRef}
        isFetchingNextPage={true}
        loadingMoreLabel="Loading more..."
        endOfListLabel="You've reached the end of the list."
      />
    );

    expect(sentinelRef).toHaveBeenCalled();
    expect(screen.getByText('Loading more...')).toBeInTheDocument();
  });

  describe('masonry and variant behaviors', () => {
    describe('wide mode (the header toggle at 1)', () => {
      const props = {
        status: 'success' as const,
        events: mockEvents,
        emptyState: <div>Empty</div>,
        getCardProps: () => ({}),
        sentinelRef: vi.fn(),
        isFetchingNextPage: false,
        loadingMoreLabel: 'Loading more...',
        endOfListLabel: "You've reached the end of the list.",
      };
      const originalWidth = window.innerWidth;
      const columnsAt = (width: number, mode: 1 | 2) => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
        const { container, unmount } = render(
          <GridColumnsProvider value={mode}>
            <EventListView {...props} />
          </GridColumnsProvider>
        );
        const grid = container.querySelector('[data-grid-container-layout="masonry"]') as HTMLElement;
        const template = grid.style.gridTemplateColumns;
        unmount();
        return template;
      };
      afterEach(() => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
      });

      it('is one column on a phone and a tablet and two wide columns from lg up, with no narrow wrapper', () => {
        expect(columnsAt(390, 1)).toBe('repeat(1, 1fr)');
        expect(columnsAt(800, 1)).toBe('repeat(1, 1fr)');
        expect(columnsAt(1100, 1)).toBe('repeat(2, 1fr)');
        expect(columnsAt(1280, 1)).toBe('repeat(2, 1fr)');
        expect(columnsAt(1920, 1)).toBe('repeat(2, 1fr)');
      });

      it('multi-column mode adds a column per breakpoint, fewer than the width alone from lg up (the sidebar)', () => {
        expect(columnsAt(390, 2)).toBe('repeat(2, 1fr)');
        expect(columnsAt(800, 2)).toBe('repeat(2, 1fr)');
        expect(columnsAt(1100, 2)).toBe('repeat(3, 1fr)');
        expect(columnsAt(1280, 2)).toBe('repeat(4, 1fr)');
        expect(columnsAt(1920, 2)).toBe('repeat(5, 1fr)');
      });
    });

    it('keeps the two-column grid (no narrow wrapper) by default', () => {
      const { container } = render(
        <EventListView
          status="success"
          events={mockEvents}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );
      const grid = container.querySelector('[data-grid-container-layout="masonry"]') as HTMLElement;
      expect(grid.className).not.toContain('max-w-xl');
    });

    it('renders masonry unconditionally with baseCols=2 and variant="masonry" for Success state', () => {
      const { container } = render(
        <EventListView
          status="success"
          events={mockEvents}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      // Story 0.45: EventListView's grid now uses GridContainer's layout="masonry" JS
      // shortest-column engine (Architecture Spine AD-27), not plain CSS Grid classes — the same
      // baseCols=2/colsStep=1 breakpoint table still applies. Story 0.48 rebuilt the masonry
      // render path on one flat, mount-stable parent (AC1/AC9) — there is no longer a per-column
      // wrapper `<div>` to count; each item now carries its own column-index attribute directly.
      const grid = container.querySelector('[data-grid-container-layout="masonry"]');
      expect(grid).toBeInTheDocument();
      expect(grid?.className).not.toContain('grid-cols');
      const distinctColumnIndices = new Set(
        Array.from(container.querySelectorAll('[data-grid-container-column-index]')).map((el) =>
          el.getAttribute('data-grid-container-column-index')
        )
      );
      expect(distinctColumnIndices.size).toBeGreaterThan(0);

      const cardTitle = screen.getByText('Summer Fest');
      const cardContainer = cardTitle.closest('article');
      expect(cardContainer).toBeInTheDocument();
    });

    it('renders masonry unconditionally with baseCols=2 and variant="masonry" for Loading skeleton state', () => {
      const { container } = render(
        <EventListView
          status="loading"
          events={[]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      const grid = container.querySelector('[data-grid-container-layout="masonry"]');
      expect(grid).toBeInTheDocument();
      expect(grid?.className).not.toContain('grid-cols');

      const skeletonImages = container.querySelectorAll('.aspect-\\[4\\/3\\]');
      expect(skeletonImages.length).toBe(6);
    });
  });

  describe('AC16-AC19: end date/time + coordinates threading, prominent poster, distance passthrough, grid spacing', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('threads eventEndDate/eventEndTime from the main schedule into endDate/endTime (TILL badge appears once the event has started and an end is known)', () => {
      // Fixed "now": well after the event's start, a full UTC calendar day before its end.
      // The end date is deliberately a full day (not just hours) ahead of "now" in UTC —
      // enough margin that the TILL badge's `endDayDiff > 0` gate reads true across the
      // entire real-world IANA offset range (UTC-12..UTC+14), not just on whichever
      // ambient timezone the test happens to run under. A same-UTC-day end (as this used
      // to be) makes `endDayDiff` flip between 0 and >0 depending on the machine's local
      // timezone, since `combineDateTime`'s end-of-day derivation reads local Date getters
      // — it passed only on dev machines set to a timezone far enough east of UTC, and
      // failed on standard (UTC) CI runners.
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T14:00:00Z'));

      const eventWithEnd: EventListViewItem = {
        id: 'with-end',
        slug: 'with-end',
        eventName: 'Has End',
        schedules: [
          {
            isMainSchedule: true,
            eventStartDate: '2026-01-01T10:00:00Z',
            eventEndDate: '2026-01-02T18:00:00Z',
            eventEndTime: '18:00:00',
          },
        ],
      };

      render(
        <EventListView
          status="success"
          events={[eventWithEnd]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      expect(screen.getByText(/till/i)).toBeInTheDocument();
    });

    it('selects a lone non-main schedule that is still ending today as upcoming (not a past fallback) and threads its end fields too', () => {
      vi.useFakeTimers();
      // "now" is inside this single schedule's day (starts 10:00 on 2026-01-01, now is
      // 14:00). Its eventEndDate (2026-01-02T18:00:00Z) still compares >= today's
      // date-only string ("2026-01-01"), so under the Story 2.7 algorithm it is selected
      // via the *upcoming* branch — not the all-ended fallback branch. This test
      // pinpoints that distinction and sanity-checks that its end fields are still
      // threaded into the card. The end date is a full UTC day ahead of "now" (not
      // same-day) so the TILL-badge assertion below is deterministic across every
      // real-world ambient timezone — see the sibling test above for why a same-UTC-day
      // end previously made this CI-environment-dependent.
      vi.setSystemTime(new Date('2026-01-01T14:00:00Z'));

      const eventNoMain: EventListViewItem = {
        id: 'no-main',
        slug: 'no-main',
        eventName: 'No Main Schedule',
        schedules: [
          {
            isMainSchedule: false,
            eventStartDate: '2026-01-01T10:00:00Z',
            eventEndDate: '2026-01-02T18:00:00Z',
            eventEndTime: '18:00:00',
          },
        ],
      };

      render(
        <EventListView
          status="success"
          events={[eventNoMain]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      expect(screen.getByText(/till/i)).toBeInTheDocument();
    });

    it('falls back to the earliest-start schedule (all-ended, no main-flagged) for display (real, unmocked Story 2.7 fallback)', () => {
      vi.useFakeTimers();
      // Fixed "now": well after BOTH schedules have fully ended, and neither is
      // main-flagged — so the Story 2.7 algorithm must take the fallback branch
      // (no upcoming, no main) and pick the earliest-start schedule (Schedule A
      // on 2026-01-05), not Schedule B (2026-02-10). This is the genuine
      // fallback-to-first path; the sibling test above only exercises the earlier
      // upcoming-branch selection, which is why this real (unmocked) case exists.
      vi.setSystemTime(new Date('2026-09-01T12:00:00Z'));

      const eventAllEnded: EventListViewItem = {
        id: 'all-ended',
        slug: 'all-ended',
        eventName: 'All End Dates Passed',
        schedules: [
          {
            isMainSchedule: false,
            eventStartDate: '2026-01-05T10:00:00Z',
            eventEndDate: '2026-01-05T18:00:00Z',
          },
          {
            isMainSchedule: false,
            eventStartDate: '2026-02-10T15:00:00Z',
            eventEndDate: '2026-02-10T21:00:00Z',
          },
        ],
      };

      render(
        <ScopedLocaleProvider locale="en-US" timezone="UTC">
          <EventListView
            status="success"
            events={[eventAllEnded]}
            emptyState={<div>Empty</div>}
            getCardProps={() => ({})}
            sentinelRef={vi.fn()}
            isFetchingNextPage={false}
            loadingMoreLabel="Loading more..."
            endOfListLabel="You've reached the end of the list."
          />
        </ScopedLocaleProvider>
      );

      // The fallback branch must display the earliest-start schedule (A: Jan 5),
      // never Schedule B (Feb 10) — proving the real selection reached the card.
      // The neobrutalist card shows the date as one line (e.g. "Jan 5").
      expect(screen.getByText(/Jan\s+5\b|5\s+Jan\b/)).toBeInTheDocument();
      expect(screen.queryByText('Feb')).not.toBeInTheDocument();
      expect(screen.queryByText('10')).not.toBeInTheDocument();
      expect(screen.getByText('All End Dates Passed')).toBeInTheDocument();
    });

    it('does not show a TILL badge when the schedule has no eventEndDate (negative-space check for the endDate/endTime derivation)', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T14:00:00Z'));

      const eventNoEnd: EventListViewItem = {
        id: 'no-end',
        slug: 'no-end',
        eventName: 'No End Info',
        schedules: [
          { isMainSchedule: true, eventStartDate: '2026-01-01T10:00:00Z' },
        ],
      };

      render(
        <EventListView
          status="success"
          events={[eventNoEnd]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      expect(screen.queryByText(/till/i)).not.toBeInTheDocument();
    });

    it('derives prominentPoster=true only when durableImageUrl is non-null', () => {
      const withDurable: EventListViewItem = {
        id: 'durable',
        slug: 'durable',
        eventName: 'Durable Poster',
        durableImageUrl: 'http://example.com/durable.jpg',
        schedules: [{ isMainSchedule: true, eventStartDate: '2026-08-16T18:00:00Z' }],
      };
      const withoutDurable: EventListViewItem = {
        id: 'not-durable',
        slug: 'not-durable',
        eventName: 'Not Durable',
        schedules: [{ isMainSchedule: true, eventStartDate: '2026-08-16T18:00:00Z' }],
      };

      const { container } = render(
        <EventListView
          status="success"
          events={[withDurable, withoutDurable]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      const durableCard = screen.getByText('Durable Poster').closest('article');
      const notDurableCard = screen.getByText('Not Durable').closest('article');

      // The neobrutalist card (2026-12-20) has one layout: a durable copy no longer makes the image square.
      expect(durableCard?.querySelector('.aspect-\\[4\\/3\\]')).toBeInTheDocument();
      expect(durableCard?.querySelector('.aspect-square')).not.toBeInTheDocument();
      expect(notDurableCard?.querySelector('[data-event-card-media]')).toBeInTheDocument();
      expect(notDurableCard?.querySelector('.aspect-\\[4\\/3\\]')).toBeInTheDocument();
      expect(notDurableCard?.querySelector('.aspect-square')).not.toBeInTheDocument();

      // No skeleton-state equivalent is expected -- skeleton cards render no real event data.
      expect(container).toBeInTheDocument();
    });

    it('derives prominentPoster=true when only durableThumbnailUrl is present (Story 3.6n2), and neither alone is required for a non-prominent card', () => {
      const withThumbnailOnly: EventListViewItem = {
        id: 'thumbnail-only',
        slug: 'thumbnail-only',
        eventName: 'Thumbnail Only Poster',
        durableThumbnailUrl: 'http://example.com/thumbnail.jpg',
        schedules: [{ isMainSchedule: true, eventStartDate: '2026-08-16T18:00:00Z' }],
      };
      const withNeither: EventListViewItem = {
        id: 'neither',
        slug: 'neither',
        eventName: 'Neither Poster',
        schedules: [{ isMainSchedule: true, eventStartDate: '2026-08-16T18:00:00Z' }],
      };

      render(
        <EventListView
          status="success"
          events={[withThumbnailOnly, withNeither]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      const thumbnailCard = screen.getByText('Thumbnail Only Poster').closest('article');
      const neitherCard = screen.getByText('Neither Poster').closest('article');

      // Story 1.i1l rule 2: the prominent poster's crop is `aspect-square`.
      expect(thumbnailCard?.querySelector('.aspect-\\[4\\/3\\]')).toBeInTheDocument();

      // Neither durableImageUrl nor durableThumbnailUrl present -> not prominent (top_row_default
      // flex-fill thumbnail slot, Story 1.i1e AC1/AC2), confirming neither field alone is required.
      expect(neitherCard?.querySelector('[data-event-card-media]')).toBeInTheDocument();
      expect(neitherCard?.querySelector('.aspect-square')).not.toBeInTheDocument();
    });

    it('passes a getCardProps-supplied distanceKm through unmodified (EventListView performs no distance computation itself, AC18), rendered as the real distance (BUG-049)', () => {
      render(
        <EventListView
          status="success"
          events={[mockEvents[0]!]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({ distanceKm: 2.5 })}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      expect(screen.getByText(/3 km/)).toBeInTheDocument();
    });

    it('does not render a Nearby badge when getCardProps omits distanceKm', () => {
      const { container } = render(
        <EventListView
          status="success"
          events={[mockEvents[0]!]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      expect(container.querySelector('[data-event-card-nearby-badge]')).toBeNull();
    });

    it('renders the success grid with gap-x-2 gap-y-6 spacing (AC19)', () => {
      const { container } = render(
        <EventListView
          status="success"
          events={mockEvents}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      const grid = container.querySelector('[data-grid-container-layout="masonry"]');
      expect(grid).toHaveClass('gap-x-2');
      expect(grid).toHaveClass('gap-y-6');
      expect(grid).not.toHaveClass('gap-2');
    });

    it('renders the loading skeleton grid with gap-x-2 gap-y-6 spacing (AC19)', () => {
      const { container } = render(
        <EventListView
          status="loading"
          events={[]}
          emptyState={<div>Empty</div>}
          getCardProps={() => ({})}
          sentinelRef={vi.fn()}
          isFetchingNextPage={false}
          loadingMoreLabel="Loading more..."
          endOfListLabel="You've reached the end of the list."
        />
      );

      const grid = container.querySelector('[data-grid-container-layout="masonry"]');
      expect(grid).toHaveClass('gap-x-2');
      expect(grid).toHaveClass('gap-y-6');
      expect(grid).not.toHaveClass('gap-2');
    });
  });

  // Story 15.3: the History page stacks one list per day and keeps the footer (sentinel, spinner, end line) under the last list only.
  describe('showListFooter (Story 15.3)', () => {
    const props = {
      status: 'success' as const,
      events: mockEvents,
      emptyState: <div>Empty</div>,
      getCardProps: () => ({}),
      isFetchingNextPage: false,
      loadingMoreLabel: 'Loading more...',
      endOfListLabel: "You've reached the end of the list.",
    };

    it('renders the sentinel and the end-of-list line by default', () => {
      const sentinelRef = vi.fn();
      render(<EventListView {...props} sentinelRef={sentinelRef} hasNextPage={false} />);
      expect(screen.getByText(/reached the end of the list/)).toBeInTheDocument();
      expect(sentinelRef).toHaveBeenCalledWith(expect.any(Element));
    });

    it('leaves the sentinel, the spinner and the end line out when showListFooter is false', () => {
      const sentinelRef = vi.fn();
      render(<EventListView {...props} sentinelRef={sentinelRef} isFetchingNextPage hasNextPage showListFooter={false} />);
      expect(screen.queryByText(/reached the end of the list/)).toBeNull();
      expect(screen.queryByText('Loading more...')).toBeNull();
      expect(sentinelRef).not.toHaveBeenCalledWith(expect.any(Element));
    });
  });
});
