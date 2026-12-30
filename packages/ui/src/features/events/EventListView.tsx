import * as React from 'react';
import { EventCard } from './EventCard';
import { EventListViewItem, EventListViewProps } from './EventListView.types';
import { GridContainer } from '../../core/grid-container';
import { useGridColumns } from './GridColumnsContext';
import { mapEventToCardProps } from './map-event-to-card-props';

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
  getDisplaySchedule,
  startTimeOnly,
  now,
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
            // Story 16.10: the mapping is `mapEventToCardProps` (shared with the Scout page); a caller's own props win over it.
            const derivedProps = mapEventToCardProps(event, {
              now: now ?? new Date(),
              viewerTimezone,
              cardLabels,
              ...(getDisplaySchedule ? { displaySchedule: getDisplaySchedule(event) } : {}),
              startTimeOnly,
              cardClock: now,
            });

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
