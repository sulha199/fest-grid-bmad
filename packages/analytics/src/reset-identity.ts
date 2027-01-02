import posthog from 'posthog-js';
import { applyAnalyticsConsent, forgetAnalyticsUser } from './posthog-runtime';

/**
 * Story 17.2: ends the browser's link to the signed-in account. `reset(true)` gives a new anonymous distinct id, a new session id and a new
 * device id, so what a visitor does on a shared device afterwards is not counted as the previous user's.
 *
 * Call it only on sign-out (PostHog documents that calling it at any other time splits sessions). Never throws: a client that was never
 * initialised (environment variables missing) must not break the rest of the sign-out.
 */
export function resetPostHogIdentity(): void {
  if (typeof window === 'undefined') {
    return;
  }
  forgetAnalyticsUser();
  try {
    posthog.reset(true);
    applyAnalyticsConsent();
  } catch (e) {
    console.warn('PostHog reset failed:', e);
  }
}
