'use client';

import * as React from 'react';
import { CalendarPlus, ExternalLink, Heart, Navigation, Share2 } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Button } from '../../core/ui/button';
import { IconButton, ToggleIconButton } from '../../core/ui/icon-button';
import type { EventActionPanelProps, EventActionPanelSkeletonProps } from './EventActionPanel.types';

// The bar's filler (owner fix 4, 2026-12-16, G2 option A): 10 px + a 44 px control + 10 px = 64 px of content plus the 1 px top border
// and the bottom inset (border-box, so the height adds the border: the 44 px row is never squeezed),
// for every primary (the Directions trust line is the second line INSIDE the primary, so it never adds a row). The skeleton has the
// same class, so the swap shifts nothing. It follows the slot's contract (Story 12.5b): in flow, own height/background/top border,
// lg:hidden, never fixed/ms-*/bottom-*. The line's distance to the bottom edge is the 10 px padding plus the inset.
const BAR_CLASS = 'lg:hidden flex flex-col justify-center h-[calc(4rem+1px+env(safe-area-inset-bottom))] pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] bg-background border-t border-border px-3';
// The footer: py-3 (1.5 rem) + 3.5 rem row + 1 rem trust line + 1 px border = 6.0625 rem plus the inset (the line has 12 px of padding
// below it, at least 10 px, plus the inset), always reserved (skeleton: same height).
const FOOTER_HEIGHT_CLASS = 'h-[calc(6.0625rem+env(safe-area-inset-bottom))]';
const FOOTER_CLASS = `sticky bottom-0 z-overlay-sticky -mx-6 -mb-6 mt-6 px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex flex-col justify-center ${FOOTER_HEIGHT_CLASS} bg-background border-t border-border`;
const ASIDE_CLASS = 'hidden lg:block lg:w-[352px] sticky top-6 self-start z-overlay-sticky rounded-2xl border bg-card text-card-foreground p-4 space-y-3';

// The card's skeleton heights, border-box: border 2 + p-4 32 + the rows (space-y-3 = 12 between them). The secondary row is 44 px.
// CALENDAR: primary 44 + 12 + row 44 = 100 -> 134 px. DIRECTIONS: + 12 + the 16 px trust line -> 162 px.
// ENDED: the 24 px notice + 12 + row 44 = 80 -> 114 px.
export const ASIDE_SKELETON_HEIGHT_CLASS = {
  CALENDAR: 'h-[8.375rem]',
  DIRECTIONS: 'h-[10.125rem]',
  ENDED: 'h-[7.125rem]',
} as const;

const PRIMARY_CLASS = 'min-h-11 w-full';

/**
 * The event action panel: the primary action plus favorite, calendar and share. Presentation only, props only (no fetching, no
 * router, no `next-intl`). It lives OUTSIDE the carousel (a fixed or sticky child would be positioned against Embla's transform).
 * `ph-no-capture` on every root: PostHog autocapture would otherwise record the text and the `href`.
 */
export function EventActionPanel({
  variant,
  actions,
  directionsHref,
  favorite,
  onAddToCalendar,
  onShare,
  onDirectionsOpen,
  labels,
  className,
}: EventActionPanelProps) {
  const countId = React.useId();
  const ended = !actions.stickyBar;
  const hasCount = favorite.count !== undefined;

  // The bar and the footer are never rendered for an ended event (no sticky bar below lg, no footer in the modal).
  if (ended && (variant === 'bar' || variant === 'footer')) return null;

  // The favorite count sits INSIDE the favorite button (owner fix 2, 2026-12-06): after the label on the card, a small badge on the
  // icon elsewhere. Owner answer F7 (2026-12-16, option B): the figure is NOT DOM text. It is drawn by CSS from `data-count`
  // (`after:content-[attr(data-count)]`), so it is not visible text for the accessible-name check (axe label-content-name-mismatch,
  // WCAG 2.5.3) and the name stays the fixed "Favorite". The control's description points at a hidden element OUTSIDE the button that
  // holds the figure as text, so a screen reader says it once ("Favorite, toggle button, pressed, 12"). Never put the count in an aria-label.
  const countText = hasCount ? (
    <span aria-hidden="true" data-count={favorite.count} className="text-sm tabular-nums after:content-[attr(data-count)]" />
  ) : null;
  const countBadge = hasCount ? (
    <span
      aria-hidden="true"
      data-count={favorite.count}
      className="absolute -end-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium leading-5 tabular-nums text-primary-foreground after:content-[attr(data-count)]"
    />
  ) : null;
  const countDescription = hasCount ? (
    <span id={countId} hidden>
      {favorite.count}
    </span>
  ) : null;
  const describedBy = hasCount ? countId : undefined;

  const primary = (() => {
    if (actions.primary === 'DIRECTIONS' && directionsHref) {
      // G2 option A: in the phone bar the trust line is the second line inside the 44 px primary (primary text colour, full opacity).
      if (variant === 'bar') {
        return (
          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onDirectionsOpen}
            className={cn(
              'inline-flex h-11 flex-col items-center justify-center rounded-md bg-primary px-4 text-sm font-medium leading-4 text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              PRIMARY_CLASS,
            )}
          >
            <span className="inline-flex max-w-full min-w-0 items-center gap-2">
              <Navigation className="h-4 w-4" aria-hidden="true" />
              <span className="min-w-0 truncate">{labels.directionsButtonLabel}</span>
              <span className="sr-only"> {labels.linkOpensNewTabLabel}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="max-w-full truncate text-xs font-normal leading-4">{labels.directionsTrustLine}</span>
          </a>
        );
      }
      return (
        <a
          href={directionsHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onDirectionsOpen}
          className={cn(
            'inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            PRIMARY_CLASS,
          )}
        >
          <Navigation className="h-4 w-4" aria-hidden="true" />
          <span>{labels.directionsButtonLabel}</span>
          <span className="sr-only"> {labels.linkOpensNewTabLabel}</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      );
    }
    if (actions.primary === 'ADD_TO_CALENDAR' && onAddToCalendar) {
      return (
        <Button type="button" onClick={(e) => onAddToCalendar(e.currentTarget)} className={PRIMARY_CLASS}>
          <CalendarPlus className="h-4 w-4" aria-hidden="true" />
          {labels.addToCalendarButtonLabel}
        </Button>
      );
    }
    return null;
  })();

  const showCalendarControl = actions.icons.includes('CALENDAR') && !!onAddToCalendar;
  const trustLine =
    actions.primary === 'DIRECTIONS' && directionsHref && variant !== 'bar' ? (
      <p className="h-4 truncate text-xs leading-4 text-muted-foreground">{labels.directionsTrustLine}</p>
    ) : null;

  const heart = (filled: boolean) => (
    <Heart className={cn('h-5 w-5', filled && 'fill-red-500 text-red-500')} aria-hidden="true" />
  );

  const heartWithBadge = (
    <span className="relative inline-flex">
      {heart(favorite.isFavorited)}
      {countBadge}
    </span>
  );

  if (variant === 'row') {
    return (
      <div role="region" aria-label={labels.actionRegionLabel} className={cn('ph-no-capture flex items-center gap-1', className)}>
        <ToggleIconButton
          label={labels.actionFavoriteLabel}
          icon={heartWithBadge}
          pressed={favorite.isFavorited}
          onPressedChange={favorite.onToggle}
          aria-describedby={describedBy}
        />
        {countDescription}
        <IconButton label={labels.actionShareLabel} icon={<Share2 className="h-5 w-5" />} onClick={onShare} />
      </div>
    );
  }

  if (variant === 'aside') {
    return (
      <div role="region" aria-label={labels.actionRegionLabel} className={cn('ph-no-capture', ASIDE_CLASS, className)}>
        {ended ? (
          <p className="text-base font-semibold text-foreground">{labels.eventEndedLabel}</p>
        ) : (
          <>
            {primary}
            {trustLine}
          </>
        )}
        <div className="flex items-stretch gap-2">
          <div className="flex flex-1 items-center gap-1">
            <Button
              type="button"
              variant="outline"
              aria-pressed={favorite.isFavorited}
              aria-describedby={describedBy}
              onClick={favorite.onToggle}
              className="min-h-11 flex-1 px-2"
            >
              {heart(favorite.isFavorited)}
              {labels.actionFavoriteLabel}
              {countText}
            </Button>
            {countDescription}
          </div>
          {showCalendarControl && (
            <Button type="button" variant="outline" onClick={(e) => onAddToCalendar(e.currentTarget)} className="min-h-11 flex-1 px-2">
              <CalendarPlus className="h-5 w-5" aria-hidden="true" />
              {labels.actionCalendarLabel}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onShare} className="min-h-11 flex-1 px-2">
            <Share2 className="h-5 w-5" aria-hidden="true" />
            {labels.actionShareLabel}
          </Button>
        </div>
      </div>
    );
  }

  // bar | footer: the primary full width, the icon buttons after it.
  return (
    <div
      role="region"
      aria-label={labels.actionRegionLabel}
      className={cn('ph-no-capture', variant === 'bar' ? BAR_CLASS : FOOTER_CLASS, className)}
    >
      <div className={cn('flex items-center gap-1', variant === 'bar' ? 'h-11' : 'h-14')}>
        {primary && <div className="min-w-0 flex-1">{primary}</div>}
        <div className={cn('flex items-center gap-1', !primary && 'flex-1 justify-end')}>
          <ToggleIconButton
            label={labels.actionFavoriteLabel}
            icon={heartWithBadge}
            pressed={favorite.isFavorited}
            onPressedChange={favorite.onToggle}
            aria-describedby={describedBy}
          />
          {countDescription}
          {showCalendarControl && (
            <IconButton label={labels.actionCalendarLabel} icon={<CalendarPlus className="h-5 w-5" />} onClick={(e) => onAddToCalendar(e.currentTarget)} />
          )}
          <IconButton label={labels.actionShareLabel} icon={<Share2 className="h-5 w-5" />} onClick={onShare} />
        </div>
      </div>
      {trustLine}
    </div>
  );
}

/** Same height as the real variant (no layout shift), `role="status"`, no text. The bar's skeleton is `lg:hidden` too. */
export function EventActionPanelSkeleton({ variant, label, asideShape = 'CALENDAR', className }: EventActionPanelSkeletonProps) {
  const sizeClass =
    variant === 'bar' ? BAR_CLASS : variant === 'footer' ? `sticky bottom-0 z-overlay-sticky -mx-6 -mb-6 mt-6 ${FOOTER_HEIGHT_CLASS} bg-background border-t border-border` : `hidden lg:block lg:w-[352px] sticky top-6 self-start z-overlay-sticky ${ASIDE_SKELETON_HEIGHT_CLASS[asideShape]} rounded-2xl border bg-card`;
  return <div role="status" aria-busy="true" aria-label={label} className={cn('ph-no-capture', sizeClass, className)} />;
}
