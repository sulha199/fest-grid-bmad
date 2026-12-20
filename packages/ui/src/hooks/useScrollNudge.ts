'use client';

import { RefObject, useEffect } from 'react';

/** The header only nudges once the page is scrolled at least this far (the prototype's 12 px). */
const NUDGE_AFTER_SCROLL_PX = 12;

/** The header settles back this long after the last scroll event (the prototype's 180 ms). */
const SETTLE_MS = 180;

/**
 * Owner prototype 2026-12-20 ("floating top header scroll behavior"): while the page scrolls DOWN the header
 * shifts up a little, and it comes back when the scrolling stops or turns upward.
 *
 * It only sets `data-nudged="true|false"` on the element (no state, so scrolling never re-renders); the
 * caller draws the shift with a variant such as `motion-safe:data-[nudged=true]:-translate-y-7`, which also
 * keeps it off for `prefers-reduced-motion`. The detail page's header nudges in both directions (`direction: 'any'`, prototype 2026-12-20). It never nudges while focus is inside the element or `disabled`
 * is true (an open drawer), so a control the user is using never moves away from them.
 */
export interface ScrollNudgeOptions {
  /** `down` (default, the grid header): only while scrolling down. `any` (the detail header): in both directions. */
  direction?: 'down' | 'any';
  /** The page must be scrolled further than this (px) before the first nudge. Default 12 (grid); the detail prototype uses 10. */
  after?: number;
}

export function useScrollNudge(ref: RefObject<HTMLElement | null>, disabled = false, options: ScrollNudgeOptions = {}): void {
  const { direction = 'down', after = NUDGE_AFTER_SCROLL_PX } = options;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lastY = window.scrollY;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const set = (nudged: boolean) => el.setAttribute('data-nudged', nudged ? 'true' : 'false');
    set(false);
    if (disabled) return;

    const onScroll = () => {
      const y = window.scrollY;
      // A scroll event without movement (smooth scrolling fires them) keeps the current state; only its settle timer restarts.
      if (y !== lastY) set((direction === 'any' || y > lastY) && y > after && !el.contains(document.activeElement));
      lastY = y;
      clearTimeout(timer);
      timer = setTimeout(() => set(false), SETTLE_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(timer);
      set(false);
    };
  }, [ref, disabled, direction, after]);
}
