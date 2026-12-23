import * as React from 'react';

/**
 * The label a collapsed sidebar shows beside an icon on hover or keyboard focus (owner prototype 2026-12-23): a black pill with a bold yellow word
 * (inverted in the dark theme). Pure CSS: the parent carries `group` and `relative`. It is `aria-hidden` because the control already has its name
 * (`aria-label`), so a screen reader never hears it twice. Shown from `lg` up only (below it there is no sidebar).
 */
export function SidebarHoverLabel({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      data-testid="sidebar-hover-label"
      className="pointer-events-none absolute start-full top-1/2 z-chrome ms-3 hidden -translate-y-1/2 whitespace-nowrap rounded-md border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-brand opacity-0 shadow-sm transition-opacity duration-150 motion-reduce:transition-none group-hover:opacity-100 group-focus-visible:opacity-100 lg:block dark:bg-brand dark:text-brand-foreground"
    >
      {children}
    </span>
  );
}
