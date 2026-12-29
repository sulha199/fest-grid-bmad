import * as React from 'react';
import { EventCard } from './EventCard';
import { EventListViewItem, EventListViewProps } from './EventListView.types';
import { GridContainer } from '../../core/grid-container';
import { useGridColumns } from './GridColumnsContext';
import { selectDisplaySchedule, selectCardDisplaySchedule, resolveScheduleTimezone, getDummyDateLabelParts, getMonthDateParts } from '@festgrid/domain/events';

/** The "wide" mode of the column toggle: one column on a phone or tablet, two wide columns from `lg` (the desktop sidebar) up (module constant: GridContainer memoizes on it). */
const WIDE_COLUMN_COUNTS = { base: 1, md: 1, lg: 2, xl: 2, twoXl: 2 };

/**
 * The multi-column mode: two columns on a phone and a tablet, then one more per breakpoint up to `xl`. From `lg` the desktop sidebar (256 px)
 * takes the left part of the width, so the counts are lower than the viewport alone would give (owner 2026-12-22: 4 columns at 1280 px).
 */
const MULTI_COLUMN_COUNTS = { base: 2, md: 2, lg: 3, xl: 4, twoXl: 5 };

export function EventListView<TEvent extends EventListViewItem>({
  status,
  events,
  errorMessage,
  errorDetail,
  emptyState,
  getCardProps,
  cardWrapper,
  cardLabels,
  sentinelRef,
  isFetchingNextPage,
  hasNextPage,
  loadingMoreLabel,
  endOfListLabel,
  skeletonCount = 6,
  className,
  viewerTimezone,
  showListFooter = true,
}: EventListViewProps<TEvent>) {
  // The header's column toggle (owner prototype 2026-12-22): "wide" is one column on a phone or tablet and two wide columns from `lg` up,
  // the other mode is the multi-column masonry that adds a column per breakpoint.
  const columns = useGridColumns();
  const gridProps =
    columns === 1
      ? { columnCounts: WIDE_COLUMN_COUNTS, className }
      : { columnCounts: MULTI_COLUMN_COUNTS, className };
  // Every loaded card was dismissed and the next page is being fetched: the loading state, not "no events" (Story 15.8 review).
  if (status === 'loading' || (status === 'success' && events.length === 0 && isFetchingNextPage)) {
    return (
      <GridContainer {...gridProps} gap="gap-x-2 gap-y-6" layout="masonry">
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <EventCard
            key={i}
            eventName=""
            startDate=""
            loading={true}
            variant="masonry"
          />
        ))}
      </GridContainer>
    );
  }

  if (status === 'error') {
    return (
      <div className="text-center py-10 text-destructive dark:text-red-400">
        {errorMessage && <p>{errorMessage}</p>}
        {errorDetail && (
          <pre className="text-xs mt-4 text-left max-w-full overflow-auto bg-destructive/10 p-4 rounded text-destructive dark:text-red-400">
            {errorDetail}
          </pre>
        )}
      </div>
    );
  }

  if (status === 'success' && events.length === 0) {
    return <>{emptyState}</>;
  }

  if (status === 'success' && events.length > 0) {
    return (
      // BUG-038: `display: contents` keeps this wrapper invisible to layout (children
      // participate in the parent's flex/grid exactly as if this div weren't here), while
      // `overflow-anchor: none` on it excludes the whole subtree (cards + sentinel) from CSS
      // scroll-anchoring's anchor-node selection, since exclusion propagates down the DOM to
      // the nearest scroll container (the page body here — there's no dedicated scroll div).
      // This is stronger than excluding the sentinel alone: without it, the browser can anchor
      // to whichever card sits nearest the bottom of the viewport, not just the sentinel.
      <div className="contents [overflow-anchor:none]">
        <GridContainer {...gridProps} gap="gap-x-2 gap-y-6" layout="masonry">
          {events.map((event) => {
            // Story 2.7 — prefer the next-upcoming schedule for display (falling
            // back to the main schedule, then the first schedule), instead of
            // always preferring the main schedule.
            // Story 11.14: the row choice follows the venue day for a flagged dummy-date row (`selectCardDisplaySchedule`).
            // Story 16.2 (AD-70 rule 3): `viewerTimezone` is the viewer's day the list is sorted by, so the card shows the date of its place in the list.
            const displaySchedule = selectCardDisplaySchedule(event.schedules ?? [], new Date(), viewerTimezone, selectDisplaySchedule);
            // Story 2.7 — the display schedule drives the shown date, but price
            // (and by extension any other main-schedule-only field this pattern is
            // applied to) inherits from the main schedule when the picked schedule
            // lacks it (sub-schedules are typically sparser than the main schedule
            // for AI/poster-extracted events).
            const mainSchedule =
              event.schedules?.find((s) => s.isMainSchedule) ?? null;

            const derivedProps = {
              eventName: event.eventName,
              startDate: displaySchedule?.displayStartDate ?? displaySchedule?.eventStartDate ?? '',
              startTime: displaySchedule?.eventStartTime ?? null,
              endDate: displaySchedule?.displayEndDate ?? displaySchedule?.eventEndDate ?? undefined,
              endTime: displaySchedule?.eventEndTime ?? null,
              // The displayed schedule's own timezone (RESOLVED only): its date/time -- and a
              // date with no time, 00:00 -- are in the venue's zone, not the viewer's.
              eventTimezone: resolveScheduleTimezone(displaySchedule),
              imageUrl: event.imageUrl ?? undefined,
              // BUG-042 (AC-IMG-1): the imageUrl -> imageFallbackUrl retry chain's second URL —
              // this single derivation point also fixes the Archive page, which routes through
              // this same EventListView/getCardProps composition (no separate Archive mapper).
              imageFallbackUrl: event.durableImageUrl ?? undefined,
              locationName: event.location ?? undefined,
              categories: event.categories ?? [],
              // Owner decision 2026-12-20 (neobrutalist grid card): the stored card highlight, shown in the card footer.
              highlight: event.highlight ?? undefined,
              types: event.types ?? [],
              priceFrom:
                displaySchedule?.ticketPrice ??
                mainSchedule?.ticketPrice ??
                undefined,
              // Story 11.14: the flagged dummy-date label parts of the displayed schedule (`null` for an `event`/`other` or unflagged row).
              dummyDate: displaySchedule ? getDummyDateLabelParts(displaySchedule) : null,
              // Story 11.33 part B: the month parts of a `month` row (`null` for a `day` row); the card gives them priority over `dummyDate`.
              monthDate: displaySchedule ? getMonthDateParts(displaySchedule) : null,
              // Story 1.3k (AC6) — passed through to `EventCard`'s repeat badge.
              applicableDaysOfWeek: displaySchedule?.applicableDaysOfWeek ?? undefined,
              // A durable copy (sharp) or a face-blurred durable thumbnail (Story 3.6n2) always
              // selects the prominent card (an empty string is "no copy"). Which image it shows
              // is the server's call (`resolveServedImageUrl`: the original while unexpired, else
              // durableImageUrl when opted-in, else durableThumbnailUrl) with `imageFallbackUrl`
              // as the retry.
              prominentPoster: !!(event.durableImageUrl || event.durableThumbnailUrl),
              labels: cardLabels,
              variant: 'masonry' as const,
            };

            const mergedProps = {
              ...derivedProps,
              ...getCardProps(event),
            };

            const card = <EventCard key={event.id} {...mergedProps} />;
            return cardWrapper ? <React.Fragment key={event.id}>{cardWrapper(event, card)}</React.Fragment> : card;
          })}
        </GridContainer>

        {showListFooter && (
          <>
            {/*
              Infinite scroll sentinel: kept at consistent height to prevent scroll-anchoring jumps.
              BUG-031 fix: the sentinel's height must not change between loading/loaded states,
              otherwise the browser's scroll-anchoring algorithm can jump when the element shrinks.
              Using min-h-16 ensures the sentinel is tall enough for either the spinner or the
              end-of-list message, preventing height collapse on page load.

              BUG-038 fix: even with a stable sentinel height, the browser's native CSS
              scroll-anchoring can still anchor to this bottom-of-DOM sentinel and, when a new
              page's cards are inserted above it, pull the viewport down to the new bottom of the
              list on every page load. See the `overflow-anchor: none` wrapper above (also
              covers the cards, since an anchored last-card can cause the same jump) — the class
              here is a belt-and-suspenders duplicate directly on the node most likely to be
              picked as the anchor. Validated live against production (see BUG-038 backlog note).
            */}
            <div
              ref={sentinelRef}
              className="min-h-16 py-4 flex justify-center items-center [overflow-anchor:none]"
            >
              {isFetchingNextPage && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span className="animate-spin inline-block w-4 h-4 border-2 border-current border-t-transparent rounded-full" />
                  <span>{loadingMoreLabel}</span>
                </div>
              )}
              {!isFetchingNextPage && !hasNextPage && (
                <div className="text-sm text-muted-foreground">
                  {endOfListLabel}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  return null;
}
