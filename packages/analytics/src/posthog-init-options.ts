import type { PostHogEnv } from './env';
import { getAnalyticsConsent } from './analytics-consent';

/**
 * The options passed to `posthog.init`, in one pure function so a test can pin them.
 * Story 12.10 part B (readiness G1-10, owner answer 8): an explicit session-replay block class, so a library default change cannot unmask a
 * revealed phone number. The element that shows a number carries `ph-no-capture`.
 */
export function buildPostHogInitOptions(host: string, defaults: NonNullable<PostHogEnv['defaults']>) {
  return {
    api_host: host,
    defaults,
    person_profiles: 'identified_only' as const, // or 'always' to create profiles for anonymous users as well
    capture_pageview: false, // Disable automatic pageview capture, as we capture manually
    capture_pageleave: true,
    session_recording: { blockClass: 'ph-no-capture' },
    // A "no" given after PostHog started (FIND-261227-9k2): opting out also removes what it stored, and nothing leaves the browser even if a
    // later `reset()` forgets the opt-out.
    opt_out_persistence_by_default: true,
    before_send: <T>(event: T): T | null => (getAnalyticsConsent() === 'granted' ? event : null),
  };
}
