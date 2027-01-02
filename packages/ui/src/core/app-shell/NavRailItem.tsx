'use client';

import React from 'react';
import { useNavRailItemInteraction } from '../../hooks/useNavRailItemInteraction';
import { NavRailItemProps } from './NavRailItem.types';
import { SidebarHoverLabel } from './SidebarHoverLabel';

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
  // A collapsed sidebar shows the icon alone in a 48 px square and the label beside it on hover or focus (owner prototype 2026-12-23).
  const collapsed = props.collapsed === true;
  const justify = collapsed ? 'lg:justify-center' : 'lg:justify-start';
  // One surface per state (never two `lg:bg-*` in the string: the stylesheet order, not the string order, would pick the winner).
  const mdSurface = emphasis
    ? 'lg:justify-center lg:bg-ink lg:text-brand lg:hover:bg-secondary lg:hover:text-secondary-foreground dark:lg:bg-brand dark:lg:text-brand-foreground dark:lg:hover:bg-secondary dark:lg:hover:text-secondary-foreground'
    : isActive
      ? `${justify} lg:bg-brand lg:text-brand-foreground`
      : `${justify} lg:bg-card lg:text-foreground lg:hover:bg-brand/40`;
  // Below `lg` the item is a tab of the floating black bar: the current one is a yellow button with a black border, the others stay bare.
  const mobileSurface = isActive
    ? 'max-lg:bg-brand max-lg:text-brand-foreground max-lg:border-2 max-lg:border-black'
    : 'max-lg:text-background/90 max-lg:border-2 max-lg:border-transparent dark:max-lg:text-foreground/90';
  // From `lg` the item is the owner prototype's (2026-12-22) chunky sidebar button: 2 px ink border, hard shadow, yellow when it is the current page.
  const hitAreaClass = `min-h-11 min-w-11 flex items-center gap-3 justify-center max-lg:rounded-md ${mobileSurface} lg:rounded-md ${collapsed ? 'lg:size-12 lg:gap-0 lg:p-0' : 'lg:px-3.5 lg:py-2.5'} lg:border-2 lg:border-ink lg:shadow-sm lg:transition-[transform,box-shadow,background-color] lg:motion-reduce:transition-none lg:hover:shadow-md lg:active:shadow-pressed lg:motion-safe:hover:-translate-x-px lg:motion-safe:hover:-translate-y-px ${mdSurface}`;
  const labelClass = collapsed ? 'hidden' : 'hidden lg:inline text-sm font-medium lg:font-bold';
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

  // The expanded sidebar shows every label and the tab bar shows them under its icons, so only a collapsed sidebar needs the hover label.
  const hoverLabel = collapsed ? <SidebarHoverLabel>{label}</SidebarHoverLabel> : null;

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
        {hoverLabel}
      </LinkComponent>
    );
  }

  // Trigger variant (button root)
  const { ariaExpanded = false, buttonRef } = props;

  return (
    <button
      type="button"
      data-testid={props.testId}
      className={baseClasses}
      aria-label={props.accessibleLabel ?? label}
      aria-haspopup="true"
      aria-expanded={ariaExpanded}
      ref={buttonRef}
      {...handlers}
    >
      {renderedIcon}
      {renderedLabel}
      {hoverLabel}
    </button>
  );
}
