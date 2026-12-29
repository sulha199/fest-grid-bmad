'use client';

import { useEffect, useState } from 'react';
import posthog from 'posthog-js';

export interface FeatureFlagVariantResult {
  /** True once the flags loaded or `timeoutMs` passed; never goes back to false for the same key. */
  settled: boolean;
  /** The variant name, or null (no such flag, no answer in time, or the SDK never loaded). */
  variant: string | null;
}

/**
 * Story 15.7 (AD-5 rule 1, AD-69 rule 2): the one place a feature reads a PostHog feature flag. A page that must not wait on analytics
 * gives `timeoutMs`: with no answer by then it gets `{ settled: true, variant: null }` and goes on.
 *
 * `enabled: false` (an addition to the contract's options) never subscribes and answers `{ settled: true, variant: null }` at once: a caller that
 * must not read the flag (a signed-out visitor, the server switch off) does not wait for it. (The Discovery page still makes a signed-in viewer's
 * first request wait for the `getMySettings` answer, which says whether the switch is on; owner, 2026-12-27, AC 12 amended. That wait is the
 * page's, not this hook's.)
 *
 * The answer is frozen for this hook instance once `settled`: a later flag load (after the timeout) never changes it. Freezing it for the
 * whole visit, across leaving and entering the page, is the Discovery page's job (the pinned store's visit state), not this hook's.
 */
export function useFeatureFlagVariant(key: string, options: { timeoutMs: number; enabled?: boolean }): FeatureFlagVariantResult {
  const { timeoutMs, enabled = true } = options;
  // `on` is the `enabled` the state was written under. A new enabling (sign-out, then sign-in) never reuses the answer of an earlier one: the
  // state is replaced during render, so the first render after the switch already returns the unsettled value.
  const [result, setResult] = useState<FeatureFlagVariantResult & { key: string; on: boolean }>({ key, settled: false, variant: null, on: enabled });
  const stale = result.on !== enabled;
  if (stale) setResult({ key, settled: false, variant: null, on: enabled });

  useEffect(() => {
    if (!enabled) return undefined;
    let done = false;
    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (variant: string | null) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
      setResult({ key, settled: true, variant, on: true });
    };

    timer = setTimeout(() => finish(null), timeoutMs);
    try {
      // Fires at once when the flags are already loaded, else when they arrive.
      const off = posthog.onFeatureFlags(() => {
        const value = posthog.getFeatureFlag(key);
        finish(typeof value === 'string' ? value : null);
      });
      unsubscribe = typeof off === 'function' ? off : undefined;
      if (done) unsubscribe?.();
    } catch {
      // The SDK is not initialised (no key in this environment): the timeout answers.
    }

    return () => {
      done = true;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
    };
  }, [key, timeoutMs, enabled]);

  if (!enabled) return { settled: true, variant: null };
  return !stale && result.key === key ? { settled: result.settled, variant: result.variant } : { settled: false, variant: null };
}
