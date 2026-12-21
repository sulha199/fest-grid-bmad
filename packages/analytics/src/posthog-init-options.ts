import type { PostHogEnv } from './env';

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
  };
}
