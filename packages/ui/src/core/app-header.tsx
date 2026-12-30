'use client';

import * as React from 'react';
import { LogoMark } from './app-shell/LogoMark';
import { useScrollNudge } from '../hooks/useScrollNudge';
import { cn } from '../lib/utils';
import type { AppHeaderProps } from './app-header.types';

/** The `sticky` offset of the card (`0.5rem`): what is stuck under the header starts below this gap and the card. */
const STICKY_GAP_PX = 8;

/**
 * Publishes the room the card takes at the top as `--app-header-h` on <html> (0 while it is not drawn), like the ambient banner's
 * `--ambient-banner-h`, so another sticky bar (the calendar's day headers) can stick below the header instead of behind it.
 */
function usePublishedHeight(ref: React.RefObject<HTMLDivElement | null>) {
  React.useEffect(() => {
    const root = document.documentElement;
    const el = ref.current;
    if (!el) return undefined;
    const apply = () => {
      const height = Math.round(el.getBoundingClientRect().height);
      root.style.setProperty('--app-header-h', height > 0 ? `${height + STICKY_GAP_PX}px` : '0px');
    };
    apply();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(apply);
      observer.observe(el);
    }
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--app-header-h');
    };
  }, [ref]);
}

/**
 * The header card at the top of every page (owner prototype 2026-12-20): the brand row on a phone or tablet (below `lg`;
 * from `lg` the AppShell sidebar owns the logo, never two), then whatever the page puts under it (`bar`, `children`).
 *
 * It sticks under the ambient banner and shifts up 28 px while a page scrolls down (`useScrollNudge`, below `lg` only).
 * Sticking works inside the parent only, so render it as the first child of the block that spans the whole page
 * (`PageContainer`). With nothing under the brand row it draws nothing from `lg` up and leaves no gap there.
 */
export function AppHeader({ children, bar, nudgeDisabled = false, aboveChrome = false, testId = 'app-header', className }: AppHeaderProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  useScrollNudge(ref, nudgeDisabled);
  usePublishedHeight(ref);
  const brandOnly = React.Children.toArray(bar).length === 0 && React.Children.toArray(children).length === 0;

  return (
    <div
      ref={ref}
      data-testid={testId}
      className={cn(
        'sticky top-[calc(var(--ambient-banner-h,0px)+0.5rem)] -mt-2 rounded-lg border-2 border-ink bg-card shadow overflow-hidden will-change-transform motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:max-lg:data-[nudged=true]:-translate-y-7',
        // AD-33: `Overlay-sticky` while the card holds an open panel, so the panel is drawn over the tab bar (`z-chrome`).
        aboveChrome ? 'z-overlay-sticky' : 'z-10',
        // Brand only: the gap to the next block is the discovery page's 16 / 26 px, and from `lg` neither card nor gap is left
        // (`!` because the parent's `space-y-*` counts a `display: none` sibling).
        brandOnly && 'lg:hidden [&+*]:!mt-4 sm:[&+*]:!mt-[26px] lg:[&+*]:!mt-0',
        className,
      )}
    >
      <div className="grid grid-cols-[1fr_auto]">
        <div className="col-start-1 row-start-1 flex items-center gap-2.5 px-3.5 py-2.5 lg:hidden">
          {/* The prototype's coral tile (40 px, ink border, hard shadow) around the mark (owner decision 2026-12-21). */}
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-secondary shadow-sm">
            <LogoMark className="size-5" />
          </span>
          <span className="text-base font-bold leading-none tracking-tight sm:text-lg">
            Fest<span className="font-light">Daily</span>
          </span>
        </div>
        {bar}
      </div>
      {children}
    </div>
  );
}

export * from './app-header.types';
