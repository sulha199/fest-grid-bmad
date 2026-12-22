import { beforeEach, expect, test, vi } from 'vitest';
import posthog from 'posthog-js';

// Review round 2 (B5.2): the replay block class of Story 12.10 part B must reach `posthog.init` THROUGH the provider. Inlining the options again in
// the provider (and dropping `buildPostHogInitOptions`) would keep the pure-function test green; this one calls the provider itself.
vi.mock('posthog-js', () => ({ default: { init: vi.fn() } }));
vi.mock('posthog-js/react', () => ({ PostHogProvider: ({ children }: { children: unknown }) => children }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
  useState: (initial: unknown) => [initial, vi.fn()],
}));

import { PostHogProvider } from './posthog-provider';

beforeEach(() => {
  vi.mocked(posthog.init).mockClear();
  vi.unstubAllEnvs();
});

test('the provider passes the replay block class `ph-no-capture` to posthog.init', () => {
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_fixture_key');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', 'https://posthog.example.test');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEFAULTS', '2026-05-30');
  PostHogProvider({ children: null });
  expect(posthog.init).toHaveBeenCalledTimes(1);
  const [key, options] = vi.mocked(posthog.init).mock.calls[0];
  expect(key).toBe('phc_fixture_key');
  expect(options).toMatchObject({ api_host: 'https://posthog.example.test', session_recording: { blockClass: 'ph-no-capture' } });
});

test('without the environment the provider does not initialise PostHog', () => {
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  PostHogProvider({ children: null });
  expect(posthog.init).not.toHaveBeenCalled();
});
