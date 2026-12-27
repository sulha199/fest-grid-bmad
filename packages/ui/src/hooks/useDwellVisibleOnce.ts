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
 * Returns a callback ref to put on the element.
 */
export function useDwellVisibleOnce(
  onDwell: () => void,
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
    const stop = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

    // A card taller than the viewport can never show `threshold` of its height: it counts as seen when `threshold` of the viewport is covered.
    const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight;
    const cardHeight = node.getBoundingClientRect().height;
    const needed = cardHeight > 0 && viewportHeight > 0 ? Math.min(threshold, (threshold * viewportHeight) / cardHeight) : threshold;

    const start = () => {
      if (timer !== undefined || hidden()) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (firedRef.current || hidden()) return;
        firedRef.current = true;
        observer.disconnect();
        callbackRef.current();
      }, dwellMs);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry || firedRef.current) return;
        qualifies = entry.intersectionRatio >= needed;
        if (qualifies) start();
        else stop();
      },
      { threshold: needed >= threshold ? [threshold] : [needed, threshold] },
    );
    // A hidden tab does not count: the timer is cleared and starts again from zero when the tab returns while the card still qualifies.
    const onVisibility = () => {
      if (hidden()) stop();
      else if (qualifies) start();
    };
    document.addEventListener('visibilitychange', onVisibility);
    observer.observe(node);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
      observer.disconnect();
    };
  }, [node, enabled, threshold, dwellMs]);

  return ref;
}
