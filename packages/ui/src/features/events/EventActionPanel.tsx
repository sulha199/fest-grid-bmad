'use client';

import * as React from 'react';
import { CalendarPlus, ExternalLink, Heart, Navigation, Share2 } from 'lucide-react';

import { cn } from '../../lib/utils';
import { Button } from '../../core/ui/button';
import { IconButton, ToggleIconButton } from '../../core/ui/icon-button';
import type { EventActionPanelProps, EventActionPanelSkeletonProps } from './EventActionPanel.types';

// The bar's filler: a 3.5 rem content row plus a 1 rem trust-line row (always reserved, so the Directions line never changes the
// height and the skeleton swap shifts nothing) plus the bottom inset. It follows the slot's contract (Story 12.5b): in flow, own
// height/background/top border, lg:hidden, never fixed/ms-*/bottom-*.
const BAR_CLASS = 'lg:hidden flex flex-col justify-center h-[calc(4.5rem+env(safe-area-inset-bottom))] pb-[env(safe-area-inset-bottom)] bg-background border-t border-border px-3';
// The footer: py-3 (1.5 rem) + 3.5 rem row + 1 rem trust line + 1 px border = 6.0625 rem, always reserved (skeleton: same height).
const FOOTER_HEIGHT_CLASS = 'h-[6.0625rem]';
const FOOTER_CLASS = `sticky bottom-0 z-overlay-sticky -mx-6 -mb-6 mt-6 px-6 py-3 flex flex-col justify-center ${FOOTER_HEIGHT_CLASS} bg-background border-t border-border`;
const ASIDE_CLASS = 'hidden lg:block lg:w-[352px] sticky top-6 self-start z-overlay-sticky rounded-2xl border bg-card text-card-foreground p-4 space-y-3';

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

  // The favorite count is an aria-hidden figure OUTSIDE the name; the control's description points at it, so a screen reader
  // says it once ("Favorite, toggle button, pressed, 12") and never as part of the name.
  const count = hasCount ? (
    <span id={countId} aria-hidden="true" className="text-sm tabular-nums text-muted-foreground">
      {favorite.count}
    </span>
  ) : null;
  const describedBy = hasCount ? countId : undefined;

  const primary = (() => {
    if (actions.primary === 'DIRECTIONS' && directionsHref) {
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
    actions.primary === 'DIRECTIONS' && directionsHref ? (
      <p className="h-4 truncate text-xs leading-4 text-muted-foreground">{labels.directionsTrustLine}</p>
    ) : null;

  const heart = (filled: boolean) => (
    <Heart className={cn('h-5 w-5', filled && 'fill-red-500 text-red-500')} aria-hidden="true" />
  );

  if (variant === 'row') {
    return (
      <div role="region" aria-label={labels.actionRegionLabel} className={cn('ph-no-capture flex items-center gap-1', className)}>
        <ToggleIconButton
          label={labels.actionFavoriteLabel}
          icon={heart(favorite.isFavorited)}
          pressed={favorite.isFavorited}
          onPressedChange={favorite.onToggle}
          aria-describedby={describedBy}
        />
        {count}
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
            </Button>
            {count}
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
      <div className="flex h-14 items-center gap-1">
        {primary && <div className="min-w-0 flex-1">{primary}</div>}
        <div className={cn('flex items-center gap-1', !primary && 'flex-1 justify-end')}>
          <ToggleIconButton
            label={labels.actionFavoriteLabel}
            icon={heart(favorite.isFavorited)}
            pressed={favorite.isFavorited}
            onPressedChange={favorite.onToggle}
            aria-describedby={describedBy}
          />
          {count}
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
export function EventActionPanelSkeleton({ variant, label, className }: EventActionPanelSkeletonProps) {
  const sizeClass =
    variant === 'bar' ? BAR_CLASS : variant === 'footer' ? `sticky bottom-0 z-overlay-sticky -mx-6 -mb-6 mt-6 ${FOOTER_HEIGHT_CLASS} bg-background border-t border-border` : 'hidden lg:block lg:w-[352px] sticky top-6 self-start z-overlay-sticky h-40 rounded-2xl border bg-card';
  return <div role="status" aria-busy="true" aria-label={label} className={cn('ph-no-capture', sizeClass, className)} />;
}
