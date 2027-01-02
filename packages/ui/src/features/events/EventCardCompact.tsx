"use client"

/** @jsxImportSource react */
// BUG-050 verification: a no-op for this package's own build (tsconfig already defaults JSX to
// React's automatic runtime) -- added only so packages/visual-audit's `react-component`
// RenderSpec (which mounts real components through Playwright's own test transform) resolves
// this file's JSX to React's runtime instead of Playwright's internal one. Same fix already
// applied to EventCardMediaPrimitives.tsx/count-badge.tsx/WeeklyCalendarView.tsx/
// EventCardCalendarGridItem.tsx for the identical reason -- see EventCardMediaPrimitives.tsx's
// header comment for the root-cause writeup.
/**
 * EventCardCompact — Story 3.6ua: the mobile calendar row card
 * (`DESIGN.md`/`EVENT-CARD-DESIGN.md` § `components.event_card_compact`), extracted verbatim
 * from `WeeklyCalendarView.tsx`'s `CalendarCard` `variant === 'list'` branch into its own
 * standalone, exported primitive so a non-calendar caller (Story 3.6u's event-detail Related
 * Events section) can reuse the exact same card without exporting a calendar-internal component
 * with dummy calendar props, or duplicating its markup/tokens a second time.
 *
 * Zero behavior change versus the branch it was extracted from (AC1) — `CalendarCard` now
 * delegates to this component internally, passing through the same data it already computed.
 * Takes a flattened, non-generic props contract (AC2, see `EventCardCompact.types.ts`): the
 * date-box content (`dateBoxMonth`/`dateBoxDay`/`dateBoxTillLabel`) is pre-computed by the
 * caller via the existing `computeCalendarSegmentDateBoxContent` helper, while the status badge
 * is computed internally via `formatEventStatus` (asymmetric by design — see the story's Dev
 * Notes § Design Decisions).
 */
import React, { useState } from 'react';
import { ArrowRight, CalendarPlus, MapPin } from 'lucide-react';
import {
  EventCardMediaSlot,
  EventCardDateBox,
  EventCardStatusBadge,
  EventCardNearbyBadge,
  EventCardFavoriteBadge,
  EventCardRepeatBadge,
  EVENT_CARD_CONTAINER_CLASS,
} from './EventCardMediaPrimitives';
import { useHoverFocusTooltip, useEventTimezone } from '../../hooks';
import { useLocationDisplayText } from './LocationNotSpecifiedLabel';
import { formatEventStatus } from './format-event-date';
import { isRealCalendarDay, getMonthRowStatus } from '@festgrid/domain/events';
import {
  badgeFontSizeStyleFor,
  eventCardRowFavoriteIconGrowingStyle,
  EVENT_CARD_ROW_FAVORITE_COUNT_TEXT_SIZE_CLASS,
} from './event-card-media-tokens';
import type { EventCardCompactProps } from './EventCardCompact.types';

/** Moved out of `WeeklyCalendarView.tsx` (Task 2a) — its only other usage there was this same list-variant branch. */
export const EVENT_CARD_COMPACT_CLASS = "rounded-lg border-2 border-ink bg-card shadow p-3.5 text-left text-xs transition-all hover:bg-brand/20 motion-safe:hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:z-10";
/** Moved out of `WeeklyCalendarView.tsx` (Task 2a) — its only other usage there was this same list-variant branch. */
export const MULTI_DAY_EVENT_CLASS = "w-full rounded-lg border-2 border-ink bg-card p-1 relative text-left text-xs transition-colors hover:bg-brand/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:z-10";

/**
 * The favorite control's own box in the no-image row, following the prototype `event-card-calendar-row/thumbnail-fallback.html`
 * (owner answer 2026-12-20, "ikut prototype"): 80 px (`w-20`) in the narrow row, 112 px (`w-28`) in the wide one, the same 490 px
 * container step as the count text (`EVENT_CARD_ROW_FAVORITE_COUNT_TEXT_SIZE_CLASS`), with the prototype's `gap-0.5` -> `gap-1`.
 * It is a class passed to this row's badge only: the shared `EventCardFavoriteBadge` (masonry, grid item) keeps `min-w-11`.
 * Kept here, not in `event-card-media-tokens.ts`, because that file is a token source (a change there reaches every card).
 */
const EVENT_CARD_ROW_FAVORITE_BOX_CLASS = 'w-20 shrink-0 [@container(min-width:490px)]:w-28 [@container(min-width:490px)]:gap-1';

/**
 * AC3 — loading skeleton matching the real card's layout zones (date-box block, title/
 * location/badge-row block, thumbnail block), per `project-context.md`'s "Keep Skeletons in
 * Sync With Their Real Component" rule.
 */
function EventCardCompactSkeleton({ className = '' }: { className?: string }) {
  return (
    <div className="relative w-full">
      <div
        className={`${EVENT_CARD_COMPACT_CLASS} relative w-full flex items-stretch gap-2 animate-pulse ${className}`}
        aria-busy="true"
        aria-label="Loading event"
      >
        {/* Date-box block */}
        <div className="w-14 h-14 shrink-0 rounded-lg border-2 border-ink bg-muted" />
        {/* Title/location/badge-row block */}
        <div className="flex min-w-0 w-full flex-col gap-1.5 justify-center">
          <div className="h-4 w-3/4 rounded bg-muted" />
          <div className="h-3 w-1/2 rounded bg-muted" />
          <div className="h-3 w-1/3 rounded bg-muted" />
        </div>
        {/* Thumbnail block */}
        <div className="w-16 h-16 shrink-0 rounded bg-muted" />
      </div>
    </div>
  );
}

/**
 * Standalone, exported mobile calendar-row card (`components.event_card_compact`). See this
 * file's header comment and `EventCardCompact.types.ts` for the full contract.
 */
export function EventCardCompact({
  eventName,
  isMainSchedule,
  locationName,
  dateBoxMonth,
  dateBoxDay,
  dateBoxTillLabel,
  isMultiDayRun = false,
  eventStartDate,
  eventStartTime,
  eventEndDate,
  eventEndTime,
  statusLabels,
  monthDate,
  imageUrl,
  imageFallbackUrl,
  isFavorited,
  favoriteCount,
  onFavoriteToggle,
  favoriteToggleLabel,
  isAddedToCalendar,
  addedToCalendarBadgeLabel,
  distanceKm,
  nearbyBadgeLabel,
  nearbyBadgeThreshold,
  applicableDaysOfWeek,
  dayOfWeekLabels,
  repeatBadgeAriaLabel,
  locale,
  timezone: timezoneProp,
  onClick,
  loading = false,
  showArrow = false,
  className = '',
}: EventCardCompactProps) {
  // Resolved here (explicit prop -> ScopedLocaleProvider), so a caller that omits `timezone` gets
  // the app timezone, never the viewer's device zone.
  const timezone = useEventTimezone(timezoneProp);
  const locationText = useLocationDisplayText()(locationName);

  // Story 1.3k Task 4 (AC11), kept from the extraction source — needed even though the
  // grid-only time-range tooltip itself is dropped (AC2): the same hover/focus state also
  // drives the repeat badge's own tooltip.
  const { isVisible: interactionVisible, handlers: tooltipHandlers } = useHoverFocusTooltip({
    enabled: true,
  });

  // Story 1.i1m AC1/AC4 — seeded from the caller-supplied `imageUrl`, kept current via
  // `EventCardMediaSlot`'s `onImagePresenceChange`, mirroring `EventCard.tsx`'s identical
  // masonry-side pattern. Local component state only.
  const [imagePresent, setImagePresent] = useState(!!imageUrl);

  if (loading) {
    return <EventCardCompactSkeleton className={className} />;
  }

  const weightClass = isMainSchedule ? "font-bold" : "font-normal";
  const multiDayRoundingClass = "";
  const baseButtonClass = isMultiDayRun ? MULTI_DAY_EVENT_CLASS : EVENT_CARD_COMPACT_CLASS;

  // AC2, Design Decision #2 — computed internally, not pre-computed by the caller: this helper
  // isn't calendar-bucket-specific (masonry `EventCard.tsx` already calls it the same way).
  const now = new Date();
  // Story 11.33 part B: a `month` row never reads live (owner Q-f, 2026-12-24): upcoming before its month, "this month" during it, ended after.
  const monthStatus =
    monthDate && isRealCalendarDay(monthDate.month) && isRealCalendarDay(monthDate.lastDay) ? getMonthRowStatus(monthDate, now, timezone) : null;
  const { text: statusText, variant: statusVariant } = monthStatus
    ? {
        text: {
          UPCOMING: statusLabels?.statusUpcoming ?? 'Upcoming',
          THIS_MONTH: statusLabels?.statusThisMonth ?? 'This month',
          ENDED: statusLabels?.statusEnded ?? 'Ended',
        }[monthStatus],
        variant: 'default' as const,
      }
    : formatEventStatus(locale, timezone, now, eventStartDate, eventStartTime, eventEndDate, eventEndTime, statusLabels);

  const repeatBadge = (
    <EventCardRepeatBadge
      daysOfWeek={applicableDaysOfWeek}
      dayOfWeekLabels={dayOfWeekLabels}
      repeatBadgeAriaLabel={repeatBadgeAriaLabel}
      tooltipVisible={interactionVisible}
    />
  );

  return (
    <div className={`relative w-full ${className}`}>
      {/* Story 1.i1m AC6/AC7/Task 3.2/4.1: this row is the CSS container-query root
          (`EVENT_CARD_CONTAINER_CLASS`, reused from Story 1.i1l's masonry mechanism, not
          redefined) for the favorite badge's continuous growth and stepped count text
          (Task 4), and the AD-15 icon-scale custom property's declaration point
          (`badgeFontSizeStyleFor('compact')`). Declaring it here — not on the media slot,
          which may not exist in the DOM once the image is absent/errored (AC1) — is what
          lets the externally-composed favorite badge below inherit both mechanisms via
          ordinary CSS whether or not the slot is mounted. */}
      <div
        data-testid="event-card-compact"
        className={`${baseButtonClass} ${multiDayRoundingClass} relative w-full flex items-stretch gap-2 ${EVENT_CARD_CONTAINER_CLASS}`}
        style={badgeFontSizeStyleFor('compact')}
      >
        <button
          type="button"
          tabIndex={0}
          className="group min-w-0 flex-1 flex items-stretch gap-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:z-10 rounded-md"
          onClick={onClick}
          onKeyDown={tooltipHandlers.onKeyDown}
          onFocus={tooltipHandlers.onFocus}
          onBlur={tooltipHandlers.onBlur}
          onPointerEnter={tooltipHandlers.onPointerEnter}
          onPointerLeave={tooltipHandlers.onPointerLeave}
        >
          <EventCardDateBox
            size="compact"
            month={dateBoxMonth}
            day={dateBoxDay}
            tillLabel={dateBoxTillLabel}
          />
          <span className="flex min-w-0 w-full flex-col text-left">
            {/* Rule 6 (Story 1.i1l, DESIGN.md § event_card_compact.title): the title wraps
                to 2 lines. The parent's own `truncate` is removed deliberately — leaving it
                clips the row to one line and makes the child's `line-clamp-2` a no-op — and
                `items-center` becomes `items-start` so the inline favorited /
                added-to-calendar icons pin to the first line rather than centring against a
                2-line block. */}
            <span className="flex items-start gap-1 w-full text-left">
              {/* User feedback (2026-09-27): "should not have favorite icon+count on the
                  event-title area" -- the isFavorited Heart icon that used to sit inline here
                  is removed; favorite state is only shown via the real interactive favorite
                  control (the thumbnail's own corner pill / large fallback icon below). */}
              {isAddedToCalendar && (
                <CalendarPlus className="w-3 h-3 mt-0.5 text-emerald-600 shrink-0 inline" aria-label={addedToCalendarBadgeLabel || 'Added to calendar'} data-testid="calendar-plus-icon" />
              )}
              {/* Story 1.3k (AC7) — outside the title's own `line-clamp-2` span so it is never
                  clipped; before the title text, beside the added-to-calendar icon. */}
              {repeatBadge}
              {/* `text-sm`: `event_card_compact.title` in EVENT-CARD-DESIGN.md is `text-sm font-bold line-clamp-2` (revised 2026-09-14, "was text-xs").
                  The 2-line clamp above was applied by Story 1.i1l, the size was not, so the title inherited the card's `text-xs`.
                  Found by the prototype-parity triage of 2026-12-19 (`_bmad-output/specs/prototype-parity-triage/`).
                  No `block` here: it sets `display: block` after `line-clamp-2`'s `-webkit-box`, which switched the clamp off (a long title ran to 3 or more lines). */}
              <span className={`${weightClass} text-sm leading-snug line-clamp-2 decoration-red-600 decoration-2 group-hover:underline dark:decoration-red-400`}>{eventName}</span>
            </span>
            {/* User feedback (2026-09-27): "should show location-name in one line, break-word:
                all" -- single line (`line-clamp-1`) with mid-word breaking (`break-all`) if a
                single long word overflows, matching masonry's own locationName treatment
                (minus the centering, which wasn't asked for here). */}
            {locationText && (
              <span className="mt-1 flex min-w-0 items-start gap-1.5 font-mono text-xs text-muted-foreground">
                <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                <span className="line-clamp-1 break-all">{locationText}</span>
              </span>
            )}
            {/* AC2/AC3/AC4 (Story 1.i1j) — status + nearby badges, appended as the content
                column's last child. Mirrors EventCard.tsx's masonry `badge_row` classes for
                visual family consistency. */}
            <span className="flex items-center gap-1.5 flex-wrap mt-0.5">
              <EventCardStatusBadge text={statusText} variant={statusVariant} />
              <EventCardNearbyBadge
                distanceKm={distanceKm}
                thresholdKm={nearbyBadgeThreshold}
                labels={{ nearbyBadge: nearbyBadgeLabel }}
              />
            </span>
          </span>
          {showArrow && (
            <span
              aria-hidden="true"
              data-event-card-compact-arrow=""
              className="ms-auto flex h-11 w-11 shrink-0 items-center justify-center self-center rounded-lg border-2 border-ink bg-brand text-brand-foreground shadow-sm transition-colors group-hover:bg-highlight"
            >
              <ArrowRight className="h-4 w-4" />
            </span>
          )}
        </button>
        <EventCardMediaSlot
          layout="fixed-square"
          size="compact"
          imageUrl={imageUrl}
          imageFallbackUrl={imageFallbackUrl}
          imageAlt="" // decorative: the row's title already names the event
          collapseOnFallback
          // The with-image favorite pill is composed externally below (card-corner position,
          // like the TILL tag) -- the slot itself renders no favorite control at all (Story
          // 1.i1p removed that capability once every real caller was found to suppress it).
          onImagePresenceChange={setImagePresent}
        />
        {imagePresent && (
          <EventCardFavoriteBadge
            scale="default"
            isFavorited={isFavorited}
            favoriteCount={favoriteCount}
            onFavoriteToggle={onFavoriteToggle ? () => onFavoriteToggle() : undefined}
            labels={{ favoriteToggle: favoriteToggleLabel }}
            // Mirrors the TILL tag's own `-top-1.5 -left-1.5` corner offset on the opposite
            // (top-right) corner of the card container, which is `relative` (above) and not
            // `overflow-hidden`.
            className="absolute -top-1.5 -right-1.5 z-30"
            iconSizeStyle={{ width: '12px', height: '12px' }}
          />
        )}
        {/* Story 1.i1m AC1/AC4: the favorite control, externally composed as a plain flex
            sibling (not absolutely positioned — unlike masonry's `EventCard.tsx` overlay,
            this row has no image to overlay when collapsed, so the badge is simply the
            row's last flex child) whenever the media slot above has collapsed to `null`.
            With an image present, the externally composed corner pill above renders
            instead (the slot itself never renders a favorite control of its own — Story
            1.i1p removed that capability from `EventCardMediaSlot` entirely), so this and
            that pill are mutually exclusive, never both. */}
        {!imagePresent && (
          <EventCardFavoriteBadge
            scale="large"
            isFavorited={isFavorited}
            favoriteCount={favoriteCount}
            onFavoriteToggle={onFavoriteToggle ? () => onFavoriteToggle() : undefined}
            labels={{ favoriteToggle: favoriteToggleLabel }}
            iconSizeStyle={eventCardRowFavoriteIconGrowingStyle()}
            largeTextSizeClassName={EVENT_CARD_ROW_FAVORITE_COUNT_TEXT_SIZE_CLASS}
            className={EVENT_CARD_ROW_FAVORITE_BOX_CLASS}
          />
        )}
      </div>
    </div>
  );
}
