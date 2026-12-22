'use client';

import React from 'react';
import { useNavRailItemInteraction } from '../../hooks/useNavRailItemInteraction';
import { NavRailItemProps } from './NavRailItem.types';
import { OVERLAY_MODAL_Z } from '../overlay-z';

export function NavRailItem(props: NavRailItemProps) {
  const { variant, icon, label, className = '' } = props;

  // Set default currentPath/href for hook signature compatibility
  const href = props.variant === 'link' ? props.href : undefined;
  const currentPath = props.variant === 'link' ? props.currentPath : undefined;
  const onActivate = props.variant === 'trigger' ? props.onActivate : undefined;

  const { isActive, tooltipVisible, isFlashing, handlers } = useNavRailItemInteraction({
    variant,
    href,
    currentPath,
    onActivate,
    menuOpen: props.variant === 'trigger' ? props.ariaExpanded : undefined,
  });

  // Token classes from DESIGN.md (with added padding-start for sidebar mode to create space from the active indicator)
  // From `lg` the item is the owner prototype's (2026-12-22) chunky sidebar button: 2 px ink border, hard shadow, yellow when it is the current page.
  const emphasis = props.emphasis === true;
  // One surface per state (never two `lg:bg-*` in the string: the stylesheet order, not the string order, would pick the winner).
  const lgSurface = emphasis
    ? 'lg:justify-center lg:bg-ink lg:text-brand lg:hover:bg-secondary lg:hover:text-secondary-foreground dark:lg:bg-brand dark:lg:text-brand-foreground dark:lg:hover:bg-secondary dark:lg:hover:text-secondary-foreground'
    : isActive
      ? 'lg:justify-start lg:bg-brand lg:text-brand-foreground'
      : 'lg:justify-start lg:bg-card lg:text-foreground lg:hover:bg-brand/40';
  // Below `md` the item is a tab of the floating black bar: the current one is a yellow button with a black border, the others stay bare.
  const mobileSurface = isActive
    ? 'max-md:bg-brand max-md:text-brand-foreground max-md:border-2 max-md:border-black'
    : 'max-md:text-background/90 max-md:border-2 max-md:border-transparent dark:max-md:text-foreground/90';
  const hitAreaClass = `min-h-11 min-w-11 flex items-center gap-3 justify-center md:ps-3 max-md:rounded-md ${mobileSurface} lg:rounded-md lg:px-3.5 lg:py-2.5 lg:border-2 lg:border-ink lg:shadow-sm lg:transition-[transform,box-shadow,background-color] lg:motion-reduce:transition-none lg:hover:shadow-md lg:active:shadow-pressed lg:motion-safe:hover:-translate-x-px lg:motion-safe:hover:-translate-y-px ${lgSurface}`;
  const labelClass = 'hidden lg:inline text-sm font-medium lg:font-bold';
  const tooltipClass = 'md:group-hover:opacity-100 md:group-focus-visible:opacity-100 lg:hidden';
  // The rail's thin accent bar marks the current page below `lg`; the yellow button does it from `lg`.
  const activeIndicatorClass = 'bg-nav-active-indicator w-1 rounded-full absolute top-0 md:inset-y-0 md:start-0 h-1 md:h-auto md:w-1 max-md:hidden lg:hidden';
  const activeIconClass = 'text-nav-active-indicator max-md:text-inherit lg:text-inherit';
  const focusRingClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary';

  // Base layout: group and relative are needed for tooltip and active-indicator positioning
  const baseClasses = `group relative ${hitAreaClass} ${focusRingClass} ${className}`;

  const renderedIcon = (
    // Decorative: the link or button already has `aria-label={label}`, and lucide-react 0.473 does not mark its svg
    // `aria-hidden` itself, so a screen reader would announce an unnamed "graphics-document" before every label.
    <span aria-hidden="true" className={`relative flex items-center justify-center h-5 w-5 ${isActive ? activeIconClass : ''}`}>
      {icon}
    </span>
  );

  const renderedLabel = (
    <span className={labelClass}>
      {label}
    </span>
  );

  const renderedActiveIndicator = isActive && (
    <span className={activeIndicatorClass} />
  );

  const renderedTooltip = (tooltipVisible || isFlashing) && (
    <span
      className={`absolute start-16 ${OVERLAY_MODAL_Z} rounded bg-popover text-popover-foreground px-2 py-1 text-xs border shadow-md pointer-events-none transition-opacity ${tooltipClass}`}
      role="tooltip"
    >
      {label}
    </span>
  );

  if (variant === 'link') {
    const { renderLink } = props;
    const LinkComponent = renderLink;

    return (
      <LinkComponent
        href={props.href}
        className={baseClasses}
        aria-label={label}
        aria-current={isActive ? 'page' : undefined}
        {...handlers}
      >
        {renderedActiveIndicator}
        {renderedIcon}
        {renderedLabel}
        {renderedTooltip}
      </LinkComponent>
    );
  }

  // Trigger variant (button root)
  const { ariaExpanded = false, buttonRef } = props;

  return (
    <button
      type="button"
      className={baseClasses}
      aria-label={props.accessibleLabel ?? label}
      aria-haspopup="true"
      aria-expanded={ariaExpanded}
      ref={buttonRef}
      {...handlers}
    >
      {renderedIcon}
      {renderedLabel}
      {renderedTooltip}
    </button>
  );
}
