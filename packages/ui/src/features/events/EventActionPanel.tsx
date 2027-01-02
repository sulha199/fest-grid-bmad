'use client';

import * as React from 'react';
import { CalendarPlus, ExternalLink, Heart, Navigation, Share2 } from 'lucide-react';

import { cn } from '../../lib/utils';
import { BUTTON_PRESS_CLASS, Button } from '../../core/ui/button';
import { IconButton, ToggleIconButton } from '../../core/ui/icon-button';
import { useScrollEndWiggle } from '../../hooks/useScrollEndWiggle';
import { SolidIcon, EXTERNAL_LINK_ICON, CALENDAR_PLUS_ICON } from './SolidIcon';
import { EventActionRegisterPrimary, EventActionRegisterSkeleton } from './EventActionRegisterPrimary';
import { EventActionRegisterOptionsButton } from './EventActionRegisterOptionsButton';
import { RegistrationStatusBlock } from './RegistrationStatusBlock';
import type { EventActionPanelProps, EventActionPanelSkeletonProps } from './EventActionPanel.types';

// The bar's filler (owner fix 4, 2026-12-16, G2 option A): 10 px + a 44 px control + 10 px = 64 px of content plus the 1 px top border
// and the bottom inset (border-box, so the height adds the border: the 44 px row is never squeezed),
// for every primary (the Directions trust line is the second line INSIDE the primary, so it never adds a row). The skeleton has the
// same class, so the swap shifts nothing. It follows the slot's contract (Story 12.5b): in flow, own height/background/top border,
// lg:hidden, never fixed/ms-*/bottom-*. The line's distance to the bottom edge is the 10 px padding plus the inset.
// Side inset 16 px and 8 px between the primary and the icon buttons (owner answer, 2026-12-18: follow the prototype `bar-states.html`, `px-4` / `gap-2`;
// `prototype-parity` in packages/visual-audit pins it). The modal footer keeps its own 24 px inset and 4 px gap.
const BAR_BASE_CLASS = 'lg:hidden flex flex-col justify-center pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] bg-cta-bar text-cta-bar-foreground border-t-2 border-ink px-4';
// The two heights (phone bar only): 64 px of content (+ the 2 px top border and the inset) without a status line, one row of 70 px
// (14 + a 40 px control + 14, the owner prototype's bar, decision 2026-12-21) with it. The skeleton keeps the 64 px class, so a bar with a
// status line grows by 4 px when it replaces the skeleton; a test pins both classes.
export const BAR_HEIGHT_CLASS = 'h-[calc(4rem+2px+env(safe-area-inset-bottom))]';
export const BAR_LIVE_HEIGHT_CLASS = 'h-[calc(4.375rem+env(safe-area-inset-bottom))]';
// With a status line the bar is ONE row, as the owner prototype (`detail-mobile`, decision 2026-12-21): the status on the left, the call to action on
// the right at the width of its content. Without one the call to action stays full width.
const BAR_ROW_CLASS = `lg:hidden flex items-center justify-between gap-4 bg-cta-bar text-cta-bar-foreground border-t-2 border-ink px-4 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] ${BAR_LIVE_HEIGHT_CLASS}`;
const BAR_CLASS = `${BAR_BASE_CLASS} ${BAR_HEIGHT_CLASS}`;
// Story 12.5a (owner, 2026-12-23, after the one-row layout did not fit a phone): the Register bar is stacked: the full-width two-line button
// (label, then the host) and the calendar control, with a low-confidence line above them when the option was read from an image. No registration
// status on the bar (it is the chip's job). Its height is a MINIMUM. The 64 px skeleton is not changed: the shift is an accepted deviation.
export const BAR_REGISTER_MIN_HEIGHT_CLASS = 'min-h-[calc(4.375rem+env(safe-area-inset-bottom))]';
const BAR_REGISTER_CLASS = `${BAR_BASE_CLASS} gap-1.5 ${BAR_REGISTER_MIN_HEIGHT_CLASS}`;
// The footer (layout fix L4, L11): one row, py-3 (1.5 rem) + the 44 px row + the 1 px border = 4.3125 rem plus the inset, for every primary
// (the Directions trust line is the second line inside the primary, as in the bar; the 10 px below it is the footer's own 12 px
// padding plus the inset). Skeleton: same height. Layout fix L11 (AC 10): the footer is the last row of the dialog's flex column, not
// `sticky` and with no negative margins: the dialog has no padding, so it sits on the dialog's bottom edge at every scroll position,
// and its rounded bottom corners follow the dialog's (`rounded-b-xl`, the dialog is `rounded-xl`).
const FOOTER_HEIGHT_CLASS = 'h-[calc(4.375rem+env(safe-area-inset-bottom))]';
const FOOTER_BASE_CLASS = `shrink-0 rounded-b-xl ${FOOTER_HEIGHT_CLASS} bg-background border-t-2 border-ink`;
const FOOTER_CLASS = `${FOOTER_BASE_CLASS} px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] flex flex-col justify-center`;
const ASIDE_CLASS = 'hidden lg:block lg:w-[352px] sticky top-6 self-start z-overlay-sticky rounded-lg border-2 border-ink bg-card text-card-foreground shadow p-4 space-y-3';

// The card's skeleton height, border-box: border 2 + p-4 32 + primary 44 + 12 + the 44 px secondary row = 134 px (the common case,
// a calendar primary). The card is taller for a Directions primary (trust line, 162 px) and shorter for an ended event (114 px); the
// shape is not known while the event loads, so the swap can shift by 28 px or 20 px there (accepted, review of 2026-12-16).
const ASIDE_SKELETON_HEIGHT_CLASS = 'h-[8.5rem]';

const PRIMARY_CLASS = 'min-h-11 w-full';
// The call-to-action of the owner prototype (event detail, 2026-12-20): bold capitals, it presses itself like a stamp every few seconds
// (off on hover and for `prefers-reduced-motion`) and wiggles once when scrolling stops (`useScrollEndWiggle` sets `data-wiggle`).
const CTA_MOTION_CLASS = 'font-bold uppercase tracking-wide motion-safe:animate-cta-stamp hover:animate-none motion-safe:data-[wiggle=true]:animate-cta-wiggle';

/**
 * The event action panel: the primary action plus favorite, calendar and share. Presentation only, props only (no fetching, no
 * router, no `next-intl`). It lives OUTSIDE the carousel (a fixed or sticky child would be positioned against Embla's transform).
 * `ph-no-capture` on every root: PostHog autocapture would otherwise record the text and the `href`.
 */
export function EventActionPanel({
  variant,
  fromPriceText = null,
  actions,
  directionsHref,
  favorite,
  onAddToCalendar,
  onShare,
  onDirectionsOpen,
  statusLine,
  registration,
  registrationPending = false,
  onOpenRegistrationSheet,
  registrationSheetExpanded = false,
  registrationTriggerKey,
  labels,
  className,
}: EventActionPanelProps) {
  const countId = React.useId();
  const primaryRef = React.useRef<HTMLElement | null>(null);
  useScrollEndWiggle(primaryRef);
  const setPrimaryRef = (node: HTMLElement | null) => {
    primaryRef.current = node;
  };
  // The phone bar follows the prototype `bar-states.html` (owner answer 2026-12-18, "samakan ikon dan border"; `prototype-parity` in packages/visual-audit
  // pins it): 20 px icons and a 1 px border on the icon buttons. The shared Button forces every icon to 16 px with `[&_svg]:size-4`, which beats an
  // `h-5 w-5` on the svg itself, so the bar overrides it on the button (a local override, the primitive stays as it is). Other variants are unchanged.
  const isBar = variant === 'bar';
  // A bar with a status line is one row: the status, then the call to action at the width of its content (owner decision 2026-12-21).
  const ended = !actions.stickyBar;
  // Story 12.5a: while the options are read the primary slot is a skeleton (the stacked layout, never an ended event); a Register bar is
  // always stacked (the host is the second line inside the button).
  const pending = registrationPending && !ended;
  const registerMode = isBar && !pending && actions.primary === 'REGISTER' && !!registration;
  // Story 12.6: two or more options: the primary opens the sheet, and the host, caution and low-confidence lines are in the rows, not here.
  // The button needs a visible name: without a label it is never drawn (the single Register anchor stays).
  const multiOptions = (registration?.optionCount ?? 1) >= 2 && !!onOpenRegistrationSheet && !!registration?.optionsButtonLabel;
  const rowMode = isBar && !!statusLine && !pending && !registerMode;
  const barIconSize = isBar ? 'h-5 w-5' : 'h-4 w-4';
  // A two-line status (see the row layout below) needs the width: the call to action loses side padding on a phone.
  const compactCta = rowMode && statusLine!.includes(' · ') ? 'max-md:px-3' : undefined;
  const barIconButton = isBar ? `${BUTTON_PRESS_CLASS} bg-card text-card-foreground hover:bg-accent hover:text-accent-foreground [&_svg]:size-5` : undefined;
  const hasCount = favorite.count !== undefined;

  // The bar and the footer are never rendered for an ended event (no sticky bar below lg, no footer in the modal).
  if (ended && (variant === 'bar' || variant === 'footer')) return null;

  // The favorite count sits INSIDE the favorite button (owner fix 2, 2026-12-06): after the label on the card, beside the heart (L2) on the
  // other surfaces. Owner answer F7 (2026-12-16, option B): the figure is NOT DOM text. It is drawn by CSS from `data-count`
  // (`after:content-[attr(data-count)]`), so it is not visible text for the accessible-name check (axe label-content-name-mismatch,
  // WCAG 2.5.3) and the name stays the fixed "Favorite". The control's description points at a hidden element OUTSIDE the button that
  // holds the figure as text, so a screen reader says it once ("Favorite, toggle button, pressed, 12"). Never put the count in an aria-label.
  const countText = hasCount ? (
    <span aria-hidden="true" data-count={favorite.count} className="text-sm tabular-nums after:content-[attr(data-count)]" />
  ) : null;
  const countDescription = hasCount ? (
    <span id={countId} hidden>
      {favorite.count}
    </span>
  ) : null;
  const describedBy = hasCount ? countId : undefined;

  const primary = (() => {
    if (pending) {
      return <EventActionRegisterSkeleton label={labels.registerLoadingLabel} />;
    }
    if (actions.primary === 'REGISTER' && registration && multiOptions) {
      return (
        <EventActionRegisterOptionsButton
          variant={variant === 'bar' || variant === 'aside' ? variant : 'footer'}
          label={registration.optionsButtonLabel!}
          expanded={registrationSheetExpanded}
          onOpen={onOpenRegistrationSheet!}
          triggerKey={registrationTriggerKey}
          setRef={setPrimaryRef}
        />
      );
    }
    if (actions.primary === 'REGISTER' && registration) {
      return (
        <EventActionRegisterPrimary
          variant={variant === 'bar' || variant === 'aside' ? variant : 'footer'}
          optionId={registration.optionId}
          label={registration.buttonLabel}
          hostText={registration.hostText}
          linkOpensNewTabLabel={labels.linkOpensNewTabLabel}
          secondLine={
            registerMode
              ? registration.caution
                ? { text: registration.caution.label, caution: true }
                : registration.hostText
                  ? { text: registration.hostText, caution: false }
                  : null
              : null
          }
          setRef={setPrimaryRef}
        />
      );
    }
    // Review of Story 12.5a: REGISTER without its data (a refetch gap) keeps the skeleton in the slot; it never falls through to a branch that
    // belongs to another primary, which would leave the bar with no call to action at all.
    if (actions.primary === 'REGISTER') {
      return <EventActionRegisterSkeleton label={labels.registerLoadingLabel} />;
    }
    if (actions.primary === 'DIRECTIONS' && directionsHref) {
      // G2 option A (bar) and layout fix L4 (footer): the trust line is the second line inside the 44 px primary (primary text colour, full opacity).
      if (variant === 'bar' || variant === 'footer') {
        // One anchor for both bar layouts (the outbound-link ratchet counts `href={directionsHref}` per file): the one-row look is the prototype's call to
        // action (label and a 12 px icon, px-5 py-2.5, 40 px tall, a 48 px hit area); the trust line of the two-line button is read, not shown, in that row.
        return (
          <a
            ref={setPrimaryRef}
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onDirectionsOpen}
            className={cn(
              CTA_MOTION_CLASS,
              rowMode
                ? "relative inline-flex shrink-0 items-center gap-2 px-5 py-2.5 text-xs leading-4 after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
                : 'inline-flex h-11 flex-col items-center justify-center px-4 text-sm leading-4',
              'rounded-md bg-brand text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-[transform,box-shadow,background-color,color] motion-reduce:transition-none',
              BUTTON_PRESS_CLASS,
              !rowMode && PRIMARY_CLASS,
              rowMode && 'shadow',
              rowMode && compactCta,
            )}
          >
            {rowMode ? (
              <>
                <span>{labels.directionsButtonLabel}</span>
                <span className="sr-only"> {labels.directionsTrustLine} {labels.linkOpensNewTabLabel}</span>
                <SolidIcon icon={EXTERNAL_LINK_ICON} className="shrink-0 text-xs" />
              </>
            ) : (
              <>
            <span className="inline-flex max-w-full min-w-0 items-center gap-2">
              <Navigation className={barIconSize} aria-hidden="true" />
              <span className="min-w-0 truncate">{labels.directionsButtonLabel}</span>
              <span className="sr-only"> {labels.linkOpensNewTabLabel}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="max-w-full truncate text-xs font-normal leading-4">{labels.directionsTrustLine}</span>
              </>
            )}
          </a>
        );
      }
      return (
        <a
          ref={setPrimaryRef}
          href={directionsHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onDirectionsOpen}
          className={cn(
            CTA_MOTION_CLASS,
            'inline-flex items-center justify-center gap-2 rounded-md bg-brand px-4 py-2 text-sm text-brand-foreground hover:bg-highlight hover:text-highlight-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-[transform,box-shadow,background-color,color] motion-reduce:transition-none',
            BUTTON_PRESS_CLASS,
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
      if (rowMode) {
        return (
          <Button
            ref={setPrimaryRef}
            type="button"
            onClick={(e) => onAddToCalendar(e.currentTarget)}
            className={cn(CTA_MOTION_CLASS, "relative after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']", 'h-auto w-auto shrink-0 gap-2 px-5 py-2.5 text-xs leading-4 shadow [&_svg]:size-auto', compactCta)}
          >
            {labels.addToCalendarButtonLabel}
            <SolidIcon icon={CALENDAR_PLUS_ICON} className="shrink-0 text-xs" />
          </Button>
        );
      }
      return (
        <Button ref={setPrimaryRef} type="button" onClick={(e) => onAddToCalendar(e.currentTarget)} className={cn(CTA_MOTION_CLASS, PRIMARY_CLASS, isBar && '[&_svg]:size-5')}>
          <CalendarPlus className={barIconSize} aria-hidden="true" />
          {labels.addToCalendarButtonLabel}
        </Button>
      );
    }
    return null;
  })();

  const showCalendarControl = actions.icons.includes('CALENDAR') && !!onAddToCalendar;
  const trustLine =
    actions.primary === 'DIRECTIONS' && directionsHref && variant === 'aside' ? (
      <p className="h-4 truncate text-xs leading-4 text-muted-foreground">{labels.directionsTrustLine}</p>
    ) : null;

  const heart = (filled: boolean) => (
    <Heart className={cn('h-5 w-5', filled && 'fill-red-500 text-red-500')} aria-hidden="true" />
  );

  // Layout fix L2 (owner answer Q1, option A): the count sits beside the heart inside the favorite button, never over it.
  const heartWithCount = (
    <span className="inline-flex items-center gap-1">
      {heart(favorite.isFavorited)}
      {countText}
    </span>
  );
  const favoriteButtonClass = 'w-auto min-w-11 px-2';

  if (variant === 'row') {
    return (
      <div role="region" aria-label={labels.actionRegionLabel} className={cn('ph-no-capture flex items-center gap-1', className)}>
        <ToggleIconButton
          label={labels.actionFavoriteLabel}
          icon={heartWithCount}
          className={favoriteButtonClass}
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
            {/* The "Mulai dari" line follows the frame's order inside the status block under the button; without that block it stands alone. */}
            {!(!pending && actions.primary === 'REGISTER' && registration) && fromPriceText && (
              <p data-from-price className="font-mono text-xs font-normal leading-normal text-foreground">{fromPriceText}</p>
            )}
            {!pending && actions.primary === 'REGISTER' && registration && (
              <RegistrationStatusBlock
                variant="aside"
                fromPriceText={fromPriceText}
                status={registration.status}
                hostText={multiOptions ? null : registration.hostText}
                caution={multiOptions ? null : registration.caution}
                lowConfidence={multiOptions ? null : registration.lowConfidence}
              />
            )}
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

  if (registerMode && registration) {
    return (
      <div role="region" aria-label={labels.actionRegionLabel} className={cn('ph-no-capture', BAR_REGISTER_CLASS, className)}>
        {/* An option read from an image: the mark and the post link sit above the call to action (a link cannot nest inside it). */}
        {registration.lowConfidence && !multiOptions && (
          <RegistrationStatusBlock variant="bar" status={null} hostText={null} caution={null} lowConfidence={registration.lowConfidence} />
        )}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{primary}</div>
          {showCalendarControl && (
            <IconButton label={labels.actionCalendarLabel} icon={<CalendarPlus className="h-5 w-5" />} className={barIconButton} onClick={(e) => onAddToCalendar(e.currentTarget)} />
          )}
        </div>
      </div>
    );
  }

  if (rowMode) {
    // "Happening now · until {date}" does not fit one line beside the button on a phone (owner, 2026-12-23: the date was cut off), so below `md`
    // the part after the separator is a second line and nothing is truncated; from `md` it stays one line. Both locales write " · " there.
    // Below `md` the status is also never narrower than its longer line (`statusTail` below): the gap and the button padding tighten, and on a
    // screen where it still does not fit beside the buttons, it takes its own row above them. Below 375 px it always does (owner: a 110 px
    // bar there), so the height does not depend on the font the device falls back to.
    const [statusHead, ...statusRest] = statusLine!.split(' · ');
    const statusTail = statusRest.join(' · ');
    return (
      <div role="region" aria-label={labels.actionRegionLabel} className={cn('ph-no-capture', BAR_ROW_CLASS, statusTail &&
        // 12 px above and below keeps the one row at 70 px; the height is only a minimum so the two-row case can grow.
        'max-md:h-auto max-md:min-h-[calc(4.375rem+env(safe-area-inset-bottom))] max-md:flex-wrap max-md:content-center max-md:gap-2 max-md:pt-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))]', className)}>
        {/* Plain text before the call to action, in reading order; not a live region. The registration caption lives in `RegistrationStatusBlock` (Story 12.5a), used only by the Register bar. */}
        <p className={cn('flex min-w-0 items-center gap-1.5 text-xs font-bold text-cta-bar-foreground', statusTail && 'max-md:min-w-max max-md:items-start max-[374px]:w-full')}>
          <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full border border-ink bg-brand motion-safe:animate-pulse', statusTail && 'max-md:mt-[3px]')} />
          {statusTail ? (
            <span className="min-w-0 md:truncate">
              <span className="block md:inline">{statusHead}</span>
              <span aria-hidden="true" className="hidden md:inline">{' · '}</span>
              <span className="block md:inline">{statusTail}</span>
            </span>
          ) : (
            <span className="min-w-0 truncate">{statusLine}</span>
          )}
        </p>
        <div className={cn('flex shrink-0 items-center gap-2', statusTail && 'max-md:ms-auto')}>
          {primary}
          {showCalendarControl && (
            <IconButton label={labels.actionCalendarLabel} icon={<CalendarPlus className="h-5 w-5" />} className={barIconButton} onClick={(e) => onAddToCalendar(e.currentTarget)} />
          )}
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
      <div className={cn('flex h-11 items-center', variant === 'bar' ? 'gap-2' : 'gap-1')}>
        {primary && <div className="min-w-0 flex-1">{primary}</div>}
        <div className={cn('flex items-center', variant === 'bar' ? 'gap-2' : 'gap-1', !primary && 'flex-1 justify-end')}>
          {/* The phone bar has no Favorite and no Share (owner prototype 2026-12-20): they sit in the floating header (`EventHeaderActions`). */}
          {variant === 'footer' && (
            <>
              <ToggleIconButton
                label={labels.actionFavoriteLabel}
                icon={heartWithCount}
                className={favoriteButtonClass}
                pressed={favorite.isFavorited}
                onPressedChange={favorite.onToggle}
                aria-describedby={describedBy}
              />
              {countDescription}
            </>
          )}
          {showCalendarControl && (
            <IconButton label={labels.actionCalendarLabel} icon={<CalendarPlus className="h-5 w-5" />} className={barIconButton} onClick={(e) => onAddToCalendar(e.currentTarget)} />
          )}
          {variant === 'footer' && <IconButton label={labels.actionShareLabel} icon={<Share2 className="h-5 w-5" />} onClick={onShare} />}
        </div>
      </div>
    </div>
  );
}

/** Same height as the real variant (no layout shift), `role="status"`, no text. The bar's skeleton is `lg:hidden` too. */
export function EventActionPanelSkeleton({ variant, label, className }: EventActionPanelSkeletonProps) {
  const sizeClass =
    variant === 'bar' ? BAR_CLASS : variant === 'footer' ? FOOTER_BASE_CLASS : `hidden lg:block lg:w-[352px] sticky top-6 self-start z-overlay-sticky ${ASIDE_SKELETON_HEIGHT_CLASS} rounded-lg border-2 border-ink bg-card shadow`;
  return <div role="status" aria-busy="true" aria-label={label} className={cn('ph-no-capture', sizeClass, className)} />;
}
