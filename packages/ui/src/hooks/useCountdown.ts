'use client';

import { useEffect, useState } from 'react';

/**
 * A whole-second countdown (Story 12.10 part B, U5). SSR-safe: the server render and the first client render show the initial `seconds`. At mount
 * the end is fixed from `Date.now()` plus `seconds`, and the remaining time is recomputed from the clock on every tick, on `visibilitychange` and on
 * `pageshow`, so a sleeping tab or a throttled timer cannot drift. Never goes below 0; cleans its timer and listeners. `null` means "no countdown"
 * (the wait is unknown, or not a finite number) and returns `null`.
 */
export function toFiniteSeconds(seconds: number | null | undefined): number | null {
  return typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : null;
}

export function useCountdown(rawSeconds: number | null): number | null {
  // NaN and Infinity are "unknown" (review round 2): they would render "NaN" or never end.
  const seconds = toFiniteSeconds(rawSeconds);
  const [remaining, setRemaining] = useState<number | null>(seconds);

  useEffect(() => {
    if (seconds === null) {
      setRemaining(null);
      return;
    }
    const endsAt = Date.now() + Math.max(0, seconds) * 1000;
    const update = () => setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('pageshow', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('pageshow', update);
    };
  }, [seconds]);

  return remaining;
}
