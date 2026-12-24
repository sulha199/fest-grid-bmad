'use client';

import { RefObject, useEffect } from 'react';

/** The wiggle starts this long after the last scroll event (the prototype's 180 ms). */
const SETTLE_MS = 180;

/** The page must be scrolled at least this far from the top for the wiggle to fire (the prototype's 40 px). */
const MIN_SCROLL_PX = 40;

/**
 * Owner prototype 2026-12-20 (event detail, "Scroll-End Attention Wiggle"): when the user stops scrolling, the call-to-action
 * wiggles once. It only sets `data-wiggle="true"` for the length of the animation (restarting it if it is already running);
 * the caller draws it with `motion-safe:data-[wiggle=true]:animate-cta-wiggle`, which keeps it off for `prefers-reduced-motion`.
 * Nothing re-renders while scrolling. It fires once per scroll gesture, never at the top of the page.
 */
export function useScrollEndWiggle(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let scrolledSinceLastWiggle = false;
    const stop = () => el.removeAttribute('data-wiggle');
    const onAnimationEnd = (e: AnimationEvent) => {
      if (e.target === el) stop();
    };
    const onScroll = () => {
      scrolledSinceLastWiggle = true;
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!scrolledSinceLastWiggle || window.scrollY <= MIN_SCROLL_PX) return;
        scrolledSinceLastWiggle = false;
        stop();
        void el.offsetWidth; // restart the animation if it is still running
        el.setAttribute('data-wiggle', 'true');
      }, SETTLE_MS);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('animationend', onAnimationEnd);
    return () => {
      window.removeEventListener('scroll', onScroll);
      el.removeEventListener('animationend', onAnimationEnd);
      clearTimeout(timer);
      stop();
    };
  }, [ref]);
}
