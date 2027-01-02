'use client';

import posthog from 'posthog-js';
import { getPostHogEnv } from './env';
import { getAnalyticsConsent, isAnalyticsBlockedPath } from './analytics-consent';
import { buildPostHogInitOptions } from './posthog-init-options';

/**
 * The one place PostHog is started and stopped. `posthog.init` is never called before the visitor said yes, so without a yes there is no
 * cookie, no request and no recording; every `posthog.capture` in the app is then a silent no-op.
 */
let started = false;
let userId: string | null = null;

/** Removes what an earlier visit (before the question, or before a "no") left in this browser. */
function clearPostHogStorage(): void {
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try {
      const store = window[storage];
      Object.keys(store)
        .filter((key) => key.startsWith('ph_') || key.startsWith('__ph_'))
        .forEach((key) => store.removeItem(key));
    } catch {
      // Storage blocked: nothing was kept there.
    }
  }
  const host = window.location.hostname;
  const domains = ['', `; domain=${host}`, `; domain=.${host.split('.').slice(-2).join('.')}`];
  document.cookie
    .split(';')
    .map((cookie) => cookie.split('=')[0].trim())
    .filter((name) => name.startsWith('ph_'))
    .forEach((name) => domains.forEach((domain) => (document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`)));
}

/** Makes PostHog match the stored answer. Safe to call any number of times. */
export function applyAnalyticsConsent(): void {
  if (typeof window === 'undefined') return;
  const consent = getAnalyticsConsent();
  if (consent !== 'granted') {
    if (started) {
      posthog.stopSessionRecording();
      // With `opt_out_persistence_by_default` this also removes what PostHog stored.
      posthog.opt_out_capturing();
    } else if (consent === 'denied') {
      clearPostHogStorage();
    }
    return;
  }
  if (isAnalyticsBlockedPath(window.location.pathname)) return;
  const { key, host, defaults } = getPostHogEnv();
  if (!key || !host || !defaults) {
    console.warn('PostHog environment variables missing or invalid. Analytics disabled.');
    return;
  }
  if (!started) {
    posthog.init(key, buildPostHogInitOptions(host, defaults));
    started = true;
  }
  if (posthog.has_opted_out_capturing?.()) {
    posthog.opt_in_capturing({ captureEventName: false });
    posthog.startSessionRecording();
  }
  if (userId) posthog.identify(userId);
}

/** Remembered even before the visitor answered, so a later "yes" is linked to the signed-in account. */
export function setAnalyticsUserId(id: string): void {
  userId = id;
}

/** Sign-out. `posthog.reset()` also forgets an opt-out, so a "no" is applied again after it. */
export function forgetAnalyticsUser(): void {
  userId = null;
}

/** For tests only. */
export function resetPostHogRuntimeForTests(): void {
  started = false;
  userId = null;
}
