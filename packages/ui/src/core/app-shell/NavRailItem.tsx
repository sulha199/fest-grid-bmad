'use client';

import React from 'react';
import { useNavRailItemInteraction } from '../../hooks/useNavRailItemInteraction';
import { NavRailItemProps } from './NavRailItem.types';

export function NavRailItem(props: NavRailItemProps) {
  const { variant, icon, label, className = '' } = props;

  // Set default currentPath/href for hook signature compatibility
  const href = props.variant === 'link' ? props.href : undefined;
  const currentPath = props.variant === 'link' ? props.currentPath : undefined;
  const onActivate = props.variant === 'trigger' ? props.onActivate : undefined;

  const { isActive, handlers } = useNavRailItemInteraction({
    variant,
    href,
    currentPath,
    onActivate,
    menuOpen: props.variant === 'trigger' ? props.ariaExpanded : undefined,
  });

  // Token classes from DESIGN.md (with added padding-start for sidebar mode to create space from the active indicator)
  // From `lg` the item is the owner prototype's (2026-12-22) chunky sidebar button: 2 px ink border, hard shadow, yellow when it is the current page.
  const emphasis = props.emphasis === true;
  // One surface per state (never two `md:bg-*` in the string: the stylesheet order, not the string order, would pick the winner).
  const mdSurface = emphasis
    ? 'md:justify-center md:bg-ink md:text-brand md:hover:bg-secondary md:hover:text-secondary-foreground dark:md:bg-brand dark:md:text-brand-foreground dark:md:hover:bg-secondary dark:md:hover:text-secondary-foreground'
    : isActive
      ? 'md:justify-start md:bg-brand md:text-brand-foreground'
      : 'md:justify-start md:bg-card md:text-foreground md:hover:bg-brand/40';
  // Below `md` the item is a tab of the floating black bar: the current one is a yellow button with a black border, the others stay bare.
  const mobileSurface = isActive
    ? 'max-md:bg-brand max-md:text-brand-foreground max-md:border-2 max-md:border-black'
    : 'max-md:text-background/90 max-md:border-2 max-md:border-transparent dark:max-md:text-foreground/90';
  // From `md` the item is the owner prototype's (2026-12-22) chunky sidebar button: 2 px ink border, hard shadow, yellow when it is the current page.
  const hitAreaClass = `min-h-11 min-w-11 flex items-center gap-3 justify-center max-md:rounded-md ${mobileSurface} md:rounded-md md:px-3.5 md:py-2.5 md:border-2 md:border-ink md:shadow-sm md:transition-[transform,box-shadow,background-color] md:motion-reduce:transition-none md:hover:shadow-md md:active:shadow-pressed md:motion-safe:hover:-translate-x-px md:motion-safe:hover:-translate-y-px ${mdSurface}`;
  const labelClass = 'hidden md:inline text-sm font-medium md:font-bold';
  const activeIconClass = 'text-inherit';
  const focusRingClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary';

  // Base layout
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

  // No tooltip: the sidebar shows every label, and the tab bar shows them under its icons.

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
        {renderedIcon}
        {renderedLabel}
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
    </button>
  );
}
