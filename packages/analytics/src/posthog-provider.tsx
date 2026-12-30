'use client';

import posthog from 'posthog-js';
import { PostHogProvider as PHProvider } from 'posthog-js/react';
import { ReactNode, useEffect, useLayoutEffect } from 'react';
import { subscribeAnalyticsConsent } from './analytics-consent';
import { applyAnalyticsConsent } from './posthog-runtime';

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function PostHogProvider({ children }: { children: ReactNode }) {
  // A layout effect: for a visitor who already said yes, PostHog is running before any child's effect captures an event. The tree is the same
  // before and after, so answering the question never remounts the app.
  useBrowserLayoutEffect(() => {
    applyAnalyticsConsent();
    return subscribeAnalyticsConsent(applyAnalyticsConsent);
  }, []);

  return <PHProvider client={posthog}>{children}</PHProvider>;
}
