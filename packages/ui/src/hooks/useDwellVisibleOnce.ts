'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface UseDwellVisibleOnceOptions {
  /** Share of the element that must be visible (0 to 1). Default 0.6. */
  threshold?: number;
  /** How long it must stay that visible, without a break (ms). Default 1000. */
  dwellMs?: number;
  /** False observes nothing. */
  enabled?: boolean;
}

/**
 * Story 15.7 AC 11 (AD-69 rule 3): calls `onDwell` **once** when at least `threshold` of the element has been visible for `dwellMs` in a row
 * (a timer that restarts when visibility drops below the threshold, cleared on unmount). It contains no analytics call: the page passes the
 * callback. `useVisibleOnce` is a different primitive (threshold 0, no dwell) and is not changed.
 *
 * `onDwell` may return `false` to say it did not count the element (the page had no context for it yet): the hook then stays armed and asks
 * again after the next full dwell, so a card is never lost for the visit. Any other return value (including none) means counted: once.
 *
 * The threshold of an element taller than the viewport is recomputed whenever the element or the window is resized (an image that loads, a
 * rotation), so it is never judged against a height read once.
 *
 * Returns a callback ref to put on the element.
 */
export function useDwellVisibleOnce(
  onDwell: () => void | boolean,
  { threshold = 0.6, dwellMs = 1000, enabled = true }: UseDwellVisibleOnceOptions = {},
): (element: Element | null) => void {
  const [node, setNode] = useState<Element | null>(null);
  const firedRef = useRef(false);
  const callbackRef = useRef(onDwell);
  callbackRef.current = onDwell;

  const ref = useCallback((element: Element | null) => setNode(element), []);

  useEffect(() => {
    if (!enabled || !node || firedRef.current || typeof IntersectionObserver === 'undefined') return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let qualifies = false;
    let observer: IntersectionObserver | undefined;
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const start = () => {
      if (timer !== undefined || hidden()) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (firedRef.current || hidden()) return;
        // `false` = not counted: stay armed (the element still qualifies) and try again after another full dwell.
        if (callbackRef.current() === false) {
          if (qualifies) start();
          return;
        }
        firedRef.current = true;
        observer?.disconnect();
      }, dwellMs);
    };

    // A card taller than the viewport can never show `threshold` of its height: it counts as seen when `threshold` of the viewport is covered.
    // Measured again on every (re)observe, because the height changes after first paint.
    const observe = () => {
      observer?.disconnect();
      stop();
      qualifies = false;
      const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight;
      const cardHeight = node.getBoundingClientRect().height;
      const needed = cardHeight > 0 && viewportHeight > 0 ? Math.min(threshold, (threshold * viewportHeight) / cardHeight) : threshold;
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry || firedRef.current) return;
          qualifies = entry.intersectionRatio >= needed;
          if (qualifies) start();
          else stop();
        },
        { threshold: needed >= threshold ? [threshold] : [needed, threshold] },
      );
      observer.observe(node);
    };

    // A hidden tab does not count: the timer is cleared and starts again from zero when the tab returns while the card still qualifies.
    const onVisibility = () => {
      if (hidden()) stop();
      else if (qualifies) start();
    };
    // The dwell is measured against the size the element has now: re-observe when it or the window changes size.
    let lastHeight = node.getBoundingClientRect().height;
    let lastViewport = typeof window === 'undefined' ? 0 : window.innerHeight;
    const onResize = () => {
      const height = node.getBoundingClientRect().height;
      const viewport = typeof window === 'undefined' ? 0 : window.innerHeight;
      if (height === lastHeight && viewport === lastViewport) return;
      lastHeight = height;
      lastViewport = viewport;
      if (!firedRef.current) observe();
    };
    const resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(onResize);
    resizeObserver?.observe(node);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    observe();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      resizeObserver?.disconnect();
      observer?.disconnect();
    };
  }, [node, enabled, threshold, dwellMs]);

  return ref;
}
