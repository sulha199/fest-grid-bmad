'use client';

import { useSyncExternalStore } from 'react';
import { getPostHogEnv } from './env';

/**
 * FIND-261227-9k2 (owner 2026-12-30): analytics and session replay run only after a visitor said yes. The answer is kept in this browser
 * (`localStorage`), for signed-out and signed-in visitors alike, and can be changed at any time.
 */
export type AnalyticsConsent = 'granted' | 'denied';

export const ANALYTICS_CONSENT_STORAGE_KEY = 'festgrid_analytics_consent';

const listeners = new Set<() => void>();
/** Used only while the browser refuses to store the answer (storage blocked): it then holds for this page load. */
let unstored: AnalyticsConsent | null = null;
let choiceRequested = false;

/** False without the PostHog environment variables: then there is nothing to ask about. */
export function isAnalyticsConfigured(): boolean {
  const { key, host, defaults } = getPostHogEnv();
  return Boolean(key && host && defaults);
}

/** The embeddable widget runs on other people's sites: it asks nothing and records nothing. */
export function isAnalyticsBlockedPath(pathname: string): boolean {
  return /^\/(?:[a-z]{2}\/)?widget\//.test(pathname);
}

export function getAnalyticsConsent(): AnalyticsConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    return value === 'granted' || value === 'denied' ? value : unstored;
  } catch {
    return unstored;
  }
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function setAnalyticsConsent(value: AnalyticsConsent): void {
  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, value);
    unstored = null;
  } catch {
    unstored = value;
  }
  choiceRequested = false;
  notify();
}

/** Shows the question again (the signed-out menu entry): a signed-in user has the switch on the Privacy settings page. */
export function requestAnalyticsChoice(): void {
  choiceRequested = true;
  notify();
}

/** Also tells about an answer given in another tab. */
export function subscribeAnalyticsConsent(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === ANALYTICS_CONSENT_STORAGE_KEY || event.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** `undefined` on the server and during hydration: nothing that depends on the answer is drawn there. */
export function useAnalyticsConsent(): AnalyticsConsent | null | undefined {
  return useSyncExternalStore(subscribeAnalyticsConsent, getAnalyticsConsent, () => undefined);
}

export function useAnalyticsChoiceRequested(): boolean {
  return useSyncExternalStore(
    subscribeAnalyticsConsent,
    () => choiceRequested,
    () => false,
  );
}

/** For tests only: the module keeps state between renders. */
export function resetAnalyticsConsentStateForTests(): void {
  unstored = null;
  choiceRequested = false;
  listeners.clear();
}
