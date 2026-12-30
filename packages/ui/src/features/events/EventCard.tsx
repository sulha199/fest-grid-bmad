"use client"

/** @jsxImportSource react */
// The pragma above is a no-op for this package's own build (tsconfig already defaults JSX to
// React's automatic runtime) -- it exists only so packages/visual-audit's `react-component`
// RenderSpec (which mounts this component through Playwright's test transform) doesn't have this
// file's JSX default to Playwright's own internal `playwright/jsx-runtime` instead of React's.
// Same fix as `count-badge.tsx`/`EventCardMediaPrimitives.tsx`; see either file's header for the
// direct repro this is based on.
import React, { useState, useEffect } from 'react';
import { SolidIcon, LOCATION_DOT_ICON } from './SolidIcon';
import { EventActionsMenu, PLAIN_OVERFLOW_TRIGGER_CLASS } from './EventActionsMenu';
import { useScopedLocale, useEventTimezone, useHoverFocusTooltip } from '../../hooks';
import { useLocationDisplayText } from './LocationNotSpecifiedLabel';
import type { EventCardProps } from './EventCard.types';
import { isDummyDateLabelActive, isRealCalendarDay, getMonthRowStatus } from '@festgrid/domain/events';
import {
  formatEventCardDateBoxLine,
  formatEventStatus,
  formatEventTime,
  combineDateTime,
  getLocalDateInTimezone,
  getCalendarDayDifference,
} from './format-event-date';
import {
  EventCardFavoriteBadge,
  EventCardStatusBadge,
  EventCardRepeatBadge,
  EventCardCategoryPill,
  EventCardHighlightFooter,
  formatNearbyBadgeDistance,
  EVENT_CARD_CONTAINER_CLASS,
  EVENT_CARD_SMALL_TEXT_SIZE_CLASS,
  EVENT_CARD_META_TEXT_SIZE_CLASS,
  EVENT_CARD_TITLE_TEXT_SIZE_CLASS,
} from './EventCardMediaPrimitives';

/** The card's short day and month of a `YYYY-MM-DD` calendar day ("Nov 6", "6 Nov"); the day is not an instant, so it is read in UTC. `null` when unusable. */
function formatDummyDay(locale: string, day: string | undefined): string | null {
  if (!isRealCalendarDay(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
  } catch {
    return null;
  }
}

/** Story 11.33 part B: "May 2027" / "Mei 2027" from the first day of a month (`YYYY-MM-01`), short or long month name; `null` for a bad value. */
function formatMonthYear(locale: string, month: string | undefined, style: 'short' | 'long'): string | null {
  if (!isRealCalendarDay(month)) return null;
  try {
    return new Intl.DateTimeFormat(locale, { month: style, year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}T00:00:00Z`));
  } catch {
    return null;
  }
}

/**
 * EventCard is a reusable, framework-agnostic presentation component for displaying
 * an event's summary information, including its image, name, date, and optional
 * location. `categories`/`types`/`priceFrom` remain on `EventCardProps` for callers
 * but are currently accepted-and-ignored -- FIND-053 removed their only renderer
 * (the `variant='standard'` caption) without removing the props themselves; see
 * the deferred-work entry for that follow-up.
 * 
 * It supports a loading skeleton state (`loading={true}`) for non-blocking initial loads,
 * and graceful fallback states for missing or broken images.
 * 
 * It also reserves an interactive slot for a "Quick Favorite" toggle, which is rendered
 * only when `onFavoriteToggle` is provided.
 * 
 * @example
 * ```tsx
 * <EventCard 
 *   eventName="Summer Fest" 
 *   startDate={new Date()} 
 *   imageUrl="https://..." 
 *   href="/events/summer-fest" 
 * />
 * ```
 */
export function EventCard({
  isGreyedOut = false,
  eventName,
  startDate,
  startTime,
  locale,
  timezone,
  eventTimezone,
  imageUrl,
  imageFallbackUrl,
  imageAlt,
  loading = false,
  locationName,
  pendingRemoval = false,
  isFavorited = false,
  favoriteCount,
  onFavoriteToggle,
  href,
  onClick,
  labels = {},
  statusBadge,
  endDate,
  endTime,
  distanceKm,
  startTimeOnly = false,
  now: nowProp,
  categories,
  highlight,
  highlightKind,
  applicableDaysOfWeek,
  dummyDate,
  monthDate,
  onNotInterested,
}: EventCardProps) {
  const defaultLabels = {
    loading: 'Loading event details',
    favoriteToggle: 'Toggle favorite',
    today: 'Today',
    tomorrow: 'Tomorrow',
    yesterday: 'Yesterday',
    statusEnded: 'Ended',
    statusHappeningNow: 'Now',
    statusEndsToday: 'Ends Today',
    statusInHours: 'In {n} hour(s)',
    statusInDays: 'In {n} days',
    statusUpcoming: 'Upcoming',
    statusThisMonth: 'This month',
    tillLabel: 'till',
    notInterestedMenuItem: 'Not interested',
    notInterestedCardMenuLabel: 'More actions for this event',
    ...labels,
    // BUG-049 review finding: set after the spread with `??`, not spread-after-default, so an
    // explicit `labels={{ nearbyBadge: undefined }}` still falls back to the formatter instead
    // of crashing `EventCardNearbyBadge` when it calls `defaultLabels.nearbyBadge(distanceKm)`.
    nearbyBadge: labels.nearbyBadge ?? formatNearbyBadgeDistance,
  };

  // BUG-042 (AC-IMG-1/AC-IMG-3): VM1's (prominentPoster=true) own retry-once fallback chain,
  // mirroring EventImage.tsx/EventCardMediaSlot's exact shape. `onError` swaps to
  // `imageFallbackUrl` once (`posterHasTriedFallback`), then sets the terminal `posterImgError`
  // (no broken-image icon/placeholder ever rendered). VM1 previously had zero fallback UI at all
  // on image error; the failure state (both URLs missing/erroring) now renders
  // `EventCardFavoriteBadge scale="large"` in place of the poster, same as every sibling variant,
  // and the small corner favorite button is gated off in that state (no duplicate control).
  //
  // Code-review fix (BUG-042 loopback): the AC's "on missing/onError, fall back" wording covers
  // BOTH a `null`/`undefined` `imageUrl` from the very first render AND a later `onError` — the
  // original cut only wired the fallback into `onError`, so a report with no primary image at all
  // (the exact case this bug targets — a rehosted-but-source-gone post) silently skipped the
  // fallback and never mounted an `<img>` to error in the first place. `posterImgSrc` now starts
  // at `imageUrl ?? imageFallbackUrl` and `posterHasTriedFallback` starts `true` whenever that
  // initial pick was already the fallback (imageUrl absent) — so an error on that starting image
  // goes straight to the terminal state instead of "falling back" to the same URL again. The
  // `imageFallbackUrl !== posterImgSrc` guard in the handler below covers the sibling edge case
  // where both URLs happen to be identical: without it, `setPosterImgSrc` would be a no-op (same
  // string), the `<img>` would never re-request, `onError` would never refire, and the slot would
  // be stuck showing the browser's native broken-image icon forever instead of ever reaching the
  // reserved-blank/favorite-badge fallback this whole feature exists to guarantee.
  const [posterImgSrc, setPosterImgSrc] = useState<string | undefined>(imageUrl ?? imageFallbackUrl ?? undefined);
  const [posterHasTriedFallback, setPosterHasTriedFallback] = useState(!imageUrl && !!imageFallbackUrl);
  const [posterImgError, setPosterImgError] = useState(false);

  useEffect(() => {
    setPosterImgSrc(imageUrl ?? imageFallbackUrl ?? undefined);
    setPosterHasTriedFallback(!imageUrl && !!imageFallbackUrl);
    setPosterImgError(false);
  }, [imageUrl, imageFallbackUrl]);

  const handlePosterImageError = () => {
    if (imageFallbackUrl && imageFallbackUrl !== posterImgSrc && !posterHasTriedFallback) {
      setPosterHasTriedFallback(true);
      setPosterImgSrc(imageFallbackUrl);
    } else {
      setPosterImgError(true);
    }
  };

  const posterImagePresent = !!posterImgSrc && !posterImgError;

  // FIND-053: `variant='standard'` was dead code (EventListView, the only production call
  // site, always passed `variant="masonry"`), so it was removed. `variant` itself stays on
  // EventCardProps for callers (now narrowed to `'masonry'`) but is no longer destructured/
  // read here -- masonry is the only remaining variant, so every branch that used to be
  // gated on `isMasonry` is now unconditional.

  const displayLocationText = useLocationDisplayText();
  const locationText = displayLocationText(locationName);
  const contextLocale = useScopedLocale();
  // `||` (not `??`) so an accidental empty-string prop also falls through to context/default
  // instead of being passed straight to Intl and throwing.
  const activeLocale = locale || contextLocale;
  const activeTimezone = useEventTimezone(timezone, eventTimezone);

  // Story 1.3k Task 6 (AC6, "Tooltip trigger resolution" Dev Notes) — the repeat badge is never
  // an independently-focusable trigger of its own (it would nest a focusable element inside
  // RootTag, already an `<a>`/`<button>` when `href`/`onClick` is supplied — the same hazard
  // Story 1.i1d/1.i1e already solved for the favorite badge). Instead RootTag's own existing
  // hover/focus state, via the shared `useHoverFocusTooltip` hook, drives the badge's tooltip.
  // Called before the `loading` early return below so the hook order never changes between renders.
  const { isVisible: repeatBadgeTooltipVisible, handlers: repeatBadgeTooltipHandlers } =
    useHoverFocusTooltip({ enabled: true });

  if (loading) {
    return (
      <article
        aria-busy="true"
        aria-label={defaultLabels.loading}
        className={`w-full rounded-lg overflow-hidden border-2 border-ink bg-card shadow motion-safe:animate-pulse ${isGreyedOut ? 'opacity-50 grayscale' : ''}`}
      >
        <div className="aspect-[4/3] w-full border-b-2 border-ink bg-muted" />
        <div className="p-2.5 flex flex-col gap-2">
          <div className="h-5 bg-muted rounded w-1/2" />
          <div className="h-5 bg-muted rounded w-3/4" />
          <div className="h-4 bg-muted rounded w-5/6" />
        </div>
        <div className="h-9 border-t-2 border-ink bg-background" />
      </article>
    );
  }

  const dateObj = combineDateTime(startDate, startTime, activeTimezone);

  // DW-070 (BUG-013): `combineDateTime`'s own isNaN guard only covers its internal
  // date+time-combining fallback — a genuinely unusable `startDate` can still produce
  // an Invalid Date (getTime() === NaN). NaN must never reach getEventDayDiff /
  // formatRelativeDayOrDate (or formatShortEventDateTime, which calls getEventDayDiff
  // internally) unguarded, or Intl formatting throws. Guard the downstream propagation
  // once here and degrade gracefully to a blank date instead.
  const dateIsValid = !isNaN(dateObj.getTime());

  // Single "now" read for this whole render (code-review finding, both Blind Hunter and Edge
  // Case Hunter independently flagged separate `new Date()`/`Date.now()` reads for the date-box,
  // TILL badge, and status badge as a theoretical millisecond-boundary disagreement risk between
  // the three) — every "current instant" use below shares this one value instead.
  const now = nowProp ?? new Date();

  // AC14's TILL badge and BUG-047's date-box content both need the same effective-end-date
  // computation — hoisted here and computed unconditionally (previously only derived inside the
  // `started` branch below, when only the TILL badge needed it) so
  // `computeEventCardDateBoxParts` reuses these exact values instead of re-deriving a second,
  // divergent computation. Absent endDate falls back to startDate ("ends same day as start",
  // AC14/AC15's shared convention).
  const effectiveEndDate = endDate ?? startDate;
  const endDateTime = combineDateTime(effectiveEndDate, endTime, activeTimezone);

  // BUG-047 (Event-Card family consolidation, AC-DATE-1/2/3): the date-box's own numeric-only,
  // context-date-driven content — a NEW, dedicated computation, entirely separate from
  // `formatShortEventDateTime`/`formatShortEventDateTimeParts` (untouched, unaffected, still used
  // as-is by whatever else consumes them — e.g. `EventDetailView.tsx`). Shows the end date once
  // the event has started and not yet ended (resolves BUG-022's startDate-vs-TILL-badge
  // contradiction), otherwise the start date. `dateBoxParts` (month/day split) feeds VM2's
  // two-tier `EventCardDateBox`; `dateBoxLine` below (same resolution, one combined string)
  // feeds VM1's single-line inline overlay.
  // The card's one-line date text (the end date once the event has started and not yet ended, else the start date),
  // locale-correct (BUG-047 resolution shared with the date box of the compact and grid-item cards).
  const dateBoxLine = dateIsValid
    ? formatEventCardDateBoxLine(activeLocale, activeTimezone, now, dateObj, endDateTime, endTime)
    : '';

  // The card's link already speaks the title (the heading), so a poster whose alt is just the event name is decorative:
  // an empty alt stops the screen reader reading the title twice. A caller's own, different description is kept.
  const finalImageAlt = imageAlt && imageAlt !== eventName ? imageAlt : '';

  // AC14 — TILL sub-badge (masonry only): "till hh:mm" / bare "till" / no badge.
  const started = now.getTime() >= dateObj.getTime();
  let tillBadgeText: string | null = null;
  if (started) {
    const nowParts = getLocalDateInTimezone(now, activeTimezone);
    const endParts = getLocalDateInTimezone(endDateTime, activeTimezone);
    const endDayDiff = getCalendarDayDifference(nowParts, endParts);

    if (endDayDiff === 0) {
      // User feedback (2026-09-27): no TILL badge at all once the end date is today --
      // the status badge already communicates this state directly ("Ends Today", or "Ends
      // hh:mm" once the end time is known — see formatEventStatus's own endDayDiff === 0
      // branch), so the TILL tag would be pure duplication rather than distinct information.
    } else if (endDayDiff > 0) {
      tillBadgeText = defaultLabels.tillLabel;
    }
    // endDayDiff < 0 (already ended): no TILL badge — not explicitly specified by AC14, safest default.
  }

  // AC15 — status badge (masonry only): always one of 8 states. Story 1.i1i AC4 — the same
  // single computation now also surfaces the `happeningNow` discriminant that
  // `EventCardStatusBadge` renders as DESIGN.md's one sanctioned emerald exception.
  const eventStatus = formatEventStatus(
    activeLocale,
    activeTimezone,
    now,
    startDate,
    startTime,
    endDate,
    endTime,
    defaultLabels
  );

  // Story 11.14: a flagged dummy date (registration closing day, announcement, pickup, submission deadline) is not the event's date.
  // While the row's last day is not over (venue zone, the same `now` and zone as the pill), the mono line carries the short label of
  // its stage and the pill says "Upcoming" with no countdown. No resolver prop or no label: the normal line and pill, as always.
  const dummyDayText = dummyDate && labels.dummyDateLabel ? formatDummyDay(activeLocale, dummyDate.day) : null;
  const dummyDateLabelText =
    dummyDate && dummyDayText && isDummyDateLabelActive(dummyDate.lastDay, now, activeTimezone)
      ? (labels.dummyDateLabel?.(dummyDate.stage, dummyDayText) ?? null)
      : null;
  // Story 11.33 part B: a `month` row (the date is only a month) has priority over the dummy-date label. The line says the month and a
  // text marker ("May 2027 · date TBC"), the accessible text is the full sentence. Pill (owner Q-f, 2026-12-24): before the month "Upcoming",
  // during it (first to last day) "This month", after its last day "Ended"; never a countdown, never "Today", never live.
  // A `lastDay` that is not a real day (like a bad `month`) gives the normal line and pill: a string compare against it would read "This month" for ever.
  const monthShort = monthDate && labels.monthDateLabel && isRealCalendarDay(monthDate.lastDay) ? formatMonthYear(activeLocale, monthDate.month, 'short') : null;
  const monthDateLabelText = monthShort ? (labels.monthDateLabel?.(monthDate?.stage ?? 'event', monthShort) ?? null) : null;
  const monthLong = monthDateLabelText && monthDate ? formatMonthYear(activeLocale, monthDate.month, 'long') : null;
  const monthSentence = monthLong ? (labels.monthDateSentence?.(monthLong) ?? null) : null;
  const monthStatus = monthDateLabelText && monthDate ? getMonthRowStatus(monthDate, now, activeTimezone) : null;
  const { text: statusText, variant: statusVariant } = monthStatus
    ? {
        text: { UPCOMING: defaultLabels.statusUpcoming, THIS_MONTH: defaultLabels.statusThisMonth, ENDED: defaultLabels.statusEnded }[monthStatus],
        variant: 'default' as const,
      }
    : dummyDateLabelText
      ? { text: defaultLabels.statusUpcoming, variant: 'default' as const }
      : eventStatus;

  // AC5 (Story 1.i1f) / AC2 (Story 1.i1i) — the nearby badge's `< nearbyBadgeThreshold` gate
  // now lives inside `EventCardNearbyBadge` itself (Architecture Spine AD-24 Rule 2), so this
  // call site no longer precomputes a `showNearbyBadge` boolean.

  const RootTag = href ? 'a' : onClick ? 'button' : 'div';
  const interactiveProps = href
    ? { href }
    : onClick
      ? { onClick, type: 'button' as const }
      : {};

  const categoryList = (categories ?? []).filter(Boolean);
  const primaryCategory = categoryList[0];
  const primaryCategoryLabel = primaryCategory ? (labels.categoryLabels?.[primaryCategory] ?? primaryCategory) : undefined;
  const distanceKnown = distanceKm != null && Number.isFinite(distanceKm) && distanceKm >= 0;
  const dateLine = [tillBadgeText, dateBoxLine].filter(Boolean).join(' ');
  const nearbyText = distanceKnown ? defaultLabels.nearbyBadge(distanceKm as number) : '';
  // Story 16.10 (`startTimeOnly`, owner 2026-12-30): under a day heading the date part is the start time in the schedule's zone (or empty without
  // one). A flagged dummy row (or a month row) never falls back to a time: its label shows while it is active, else nothing.
  const startTimeText =
    startTimeOnly && !dummyDate && !monthDate && startTime && dateIsValid
      ? formatEventTime(activeLocale, activeTimezone, dateObj) // retries without the zone, then without the locale, when the scraped zone is invalid
      : '';
  // Owner, 2026-12-30: an event that is already happening and ends on a later day shows the same "till <end date>" line as the other lists
  // (`tillBadgeText` is set only then), in place of the start time. Every other card keeps the start time; an upcoming multi-day event shows no end.
  const happeningTillLater = Boolean(tillBadgeText) && !dummyDate && !monthDate && dateIsValid
  // Owner, 2026-12-30 (third review): an event that started on an EARLIER day and ends TODAY shows "till <end time>" in place of the old start
  // time (which would read as if it starts today); with no known end time it shows no time. An event that starts today keeps its start time.
  const runningEndsToday =
    startTimeOnly &&
    started &&
    dateIsValid &&
    !dummyDate &&
    !monthDate &&
    getCalendarDayDifference(getLocalDateInTimezone(now, activeTimezone), getLocalDateInTimezone(dateObj, activeTimezone)) < 0 &&
    getCalendarDayDifference(getLocalDateInTimezone(now, activeTimezone), getLocalDateInTimezone(endDateTime, activeTimezone)) === 0
  const endTimeLine = runningEndsToday && endTime ? `${defaultLabels.tillLabel} ${formatEventTime(activeLocale, activeTimezone, endDateTime)}` : ''
  const datePart = startTimeOnly
    ? (monthDateLabelText ?? dummyDateLabelText ?? (happeningTillLater ? dateLine : runningEndsToday ? endTimeLine : startTimeText))
    : (monthDateLabelText ?? dummyDateLabelText ?? dateLine);
  const metaLine = [datePart, nearbyText].filter(Boolean).join(' • ');
  // A month row's line is read as the full sentence, not as the short label.
  const metaLineSpoken = monthSentence ? [monthSentence, nearbyText].filter(Boolean).join(' • ') : null;

  // Neobrutalist grid card (owner prototype 2026-12-20, `prototypes/neobrutalism/frames/grid-mobile-2col.html`;
  // supersedes the date-box layout of Stories 1.3b/1.i1k, see EVENT-CARD-DESIGN.md). One layout for every card: the
  // `prominentPoster` split no longer changes the structure. The favorite control and the card link are siblings,
  // never nested (axe `nested-interactive`); the footer arrow is decoration inside the link.
  return (
    <article
      className={`w-full ${EVENT_CARD_CONTAINER_CLASS} rounded-lg overflow-hidden border-2 border-ink bg-card shadow motion-safe:transition-[transform,box-shadow] motion-safe:hover:-translate-x-0.5 motion-safe:hover:-translate-y-0.5 hover:shadow-lg relative group flex flex-col ${
        pendingRemoval ? 'opacity-50 grayscale' : ''
      }`}
      // Not aria-disabled: the article role does not support it, so it announced nothing. Tests and CSS hook on this.
      data-pending-removal={pendingRemoval ? 'true' : undefined}
    >
      {onFavoriteToggle && (
        <div className="absolute top-2 right-2 z-30">
          {/* A 28 px square with a 12 px heart, as the owner prototype (decision 2026-12-21, over the 44 px standard); the invisible `after:` square keeps a 44 px hit area. */}
          <EventCardFavoriteBadge
            scale="default"
            iconSizeStyle={{ width: 12, height: 12 }}
            className="relative !p-1.5 after:absolute after:-inset-2 after:content-['']"
            // The prototype's saved heart is white on coral (owner decision 2026-12-21); 3.1:1 is above the 3:1 of WCAG 1.4.11 for an icon, under the 4.5:1 of text.
            favoritedClassName="bg-secondary text-white"
            isFavorited={isFavorited}
            favoriteCount={favoriteCount}
            onFavoriteToggle={onFavoriteToggle}
            labels={{ favoriteToggle: defaultLabels.favoriteToggle }}
          />
        </div>
      )}

      <RootTag
        {...interactiveProps}
        data-event-card-link=""
        className="flex-1 flex flex-col text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onPointerEnter={repeatBadgeTooltipHandlers.onPointerEnter}
        onPointerLeave={repeatBadgeTooltipHandlers.onPointerLeave}
        onFocus={repeatBadgeTooltipHandlers.onFocus}
        onBlur={repeatBadgeTooltipHandlers.onBlur}
        onKeyDown={repeatBadgeTooltipHandlers.onKeyDown}
      >
        <div
          data-event-card-media=""
          className="relative aspect-[4/3] [@container(min-width:300px)]:aspect-[16/10] w-full overflow-hidden border-b-2 border-ink bg-muted"
        >
          {posterImagePresent && (
            <img
              src={posterImgSrc}
              alt={finalImageAlt}
              onError={handlePosterImageError}
              className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
            />
          )}
          {primaryCategory && primaryCategoryLabel && (
            <EventCardCategoryPill category={primaryCategory} label={primaryCategoryLabel} />
          )}
          {statusBadge && <div className="absolute bottom-2 right-2 z-10">{statusBadge}</div>}
        </div>

        {/* A reserved end gap (pe-11 = 44 px, the full width of the dots' hit area) keeps the meta line clear of the three dots, which are drawn over this row as a sibling of the link (below). */}
        <div className={`flex flex-wrap items-center justify-between gap-1.5 ps-2.5 pt-2.5 pb-1 ${onNotInterested ? 'pe-11' : 'pe-2.5'}`}>
          <div className="flex items-center gap-1.5 flex-wrap">
            <EventCardStatusBadge text={statusText} variant={statusVariant} textSizeClassName={EVENT_CARD_META_TEXT_SIZE_CLASS} />
            {/* Story 1.3k (AC6) — order: status, then repeat. */}
            <EventCardRepeatBadge
              daysOfWeek={applicableDaysOfWeek}
              dayOfWeekLabels={labels.dayOfWeekLabels}
              repeatBadgeAriaLabel={labels.repeatBadgeAriaLabel}
              tooltipVisible={repeatBadgeTooltipVisible}
            />
          </div>
          {metaLine && (
            // `relative` only for a spoken month line: its `sr-only` span is absolutely positioned and would otherwise sit at the end of the cut
            // line, outside the card, and give the card a horizontal scroll width (found by the 140 px width check, Story 11.33 part B).
            <span
              data-event-card-meta=""
              className={`min-w-0 truncate font-mono font-bold text-muted-foreground ${metaLineSpoken ? 'relative ' : ''}${EVENT_CARD_META_TEXT_SIZE_CLASS}`}
            >
              {metaLineSpoken ? (
                <>
                  <span aria-hidden="true">{metaLine}</span>
                  <span className="sr-only">{metaLineSpoken}</span>
                </>
              ) : (
                metaLine
              )}
            </span>
          )}
        </div>

        <h3 className={`${EVENT_CARD_TITLE_TEXT_SIZE_CLASS} px-2.5 pb-1 font-bold leading-snug text-card-foreground line-clamp-2 group-hover:underline decoration-2 decoration-secondary`}>
          {eventName}
        </h3>

        {locationText && (
          <div className={`flex items-center gap-1 px-2.5 pb-2.5 font-semibold text-muted-foreground ${EVENT_CARD_SMALL_TEXT_SIZE_CLASS}`}>
            {/* The prototype's solid location-dot (Font Awesome Free, see SolidIcon.tsx), 0.75em x 1em like its font icon. */}
            <SolidIcon icon={LOCATION_DOT_ICON} data-event-card-venue-icon="" className="shrink-0 text-destructive" />
            <span className="truncate">{locationText}</span>
          </div>
        )}

        <div className="mt-auto">
          <EventCardHighlightFooter highlight={highlight} highlightKind={highlightKind} />
        </div>
      </RootTag>

      {onNotInterested && (
        // Story 15.8 AC 13: the three dots at the right of the status-pill row, a SIBLING of the card link (never inside it: axe `nested-interactive`).
        // The row starts where the media ends (`aspect-[4/3]`, `16/10` from a 300 px card, both in container units). The plain trigger is 44 px tall
        // and the row's pill sits 10 px below its top, so the dots are drawn from the row's top and centre on the pill (mockup `kartu-titik-tiga`, A).
        <div
          data-event-card-not-interested=""
          className="absolute end-0 z-30 top-[75cqw] [@container(min-width:300px)]:top-[62.5cqw]"
        >
          <EventActionsMenu
            items={[{ label: defaultLabels.notInterestedMenuItem, onClick: onNotInterested }]}
            triggerLabel={defaultLabels.notInterestedCardMenuLabel}
            triggerClassName={PLAIN_OVERFLOW_TRIGGER_CLASS}
            horizontal
          />
        </div>
      )}
    </article>
  );
}
