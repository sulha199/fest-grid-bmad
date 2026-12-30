import { beforeEach, expect, test, vi } from 'vitest';
import posthog from 'posthog-js';

// Review round 2 (B5.2): the replay block class of Story 12.10 part B must reach `posthog.init` THROUGH the provider. Inlining the options again in
// the provider (and dropping `buildPostHogInitOptions`) would keep the pure-function test green; this one renders the provider itself.
let optedOut = false;
vi.mock('posthog-js', () => ({
  default: {
    init: vi.fn(),
    identify: vi.fn(),
    reset: vi.fn(),
    opt_out_capturing: vi.fn(() => (optedOut = true)),
    opt_in_capturing: vi.fn(() => (optedOut = false)),
    has_opted_out_capturing: vi.fn(() => optedOut),
    startSessionRecording: vi.fn(),
    stopSessionRecording: vi.fn(),
  },
}));
vi.mock('posthog-js/react', () => ({ PostHogProvider: ({ children }: { children: unknown }) => children }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
  useLayoutEffect: (effect: () => void) => effect(),
}));

import { PostHogProvider } from './posthog-provider';
import { ANALYTICS_CONSENT_STORAGE_KEY, resetAnalyticsConsentStateForTests, setAnalyticsConsent } from './analytics-consent';
import { resetPostHogRuntimeForTests, setAnalyticsUserId } from './posthog-runtime';
import { resetPostHogIdentity } from './reset-identity';

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_fixture_key');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', 'https://posthog.example.test');
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_DEFAULTS', '2026-05-30');
  window.localStorage.clear();
  window.history.pushState({}, '', '/en');
  optedOut = false;
  resetAnalyticsConsentStateForTests();
  resetPostHogRuntimeForTests();
});

const mount = () => PostHogProvider({ children: null });

test('nothing is started before the visitor answered', () => {
  mount();
  expect(posthog.init).not.toHaveBeenCalled();
});

test('a stored yes starts PostHog with the replay block class `ph-no-capture`', () => {
  window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'granted');
  mount();
  expect(posthog.init).toHaveBeenCalledTimes(1);
  const [key, options] = vi.mocked(posthog.init).mock.calls[0];
  expect(key).toBe('phc_fixture_key');
  expect(options).toMatchObject({ api_host: 'https://posthog.example.test', session_recording: { blockClass: 'ph-no-capture' } });
});

test('a yes given on the page starts it and links the account that was already signed in', () => {
  mount();
  setAnalyticsUserId('user-1');
  setAnalyticsConsent('granted');
  expect(posthog.init).toHaveBeenCalledTimes(1);
  expect(posthog.identify).toHaveBeenCalledWith('user-1');
});

test('a no never starts it and removes what an earlier visit left', () => {
  window.localStorage.setItem('ph_phc_fixture_key_posthog', '{}');
  document.cookie = 'ph_phc_fixture_key_posthog=1; path=/';
  mount();
  setAnalyticsConsent('denied');
  expect(posthog.init).not.toHaveBeenCalled();
  expect(window.localStorage.getItem('ph_phc_fixture_key_posthog')).toBeNull();
  expect(document.cookie).not.toContain('ph_phc_fixture_key_posthog');
});

test('a no after a yes stops the recording and the capture, a sign-out keeps it, a later yes resumes without a second init', () => {
  window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'granted');
  mount();
  setAnalyticsConsent('denied');
  expect(posthog.stopSessionRecording).toHaveBeenCalled();
  expect(posthog.opt_out_capturing).toHaveBeenCalledTimes(1);
  const { before_send } = vi.mocked(posthog.init).mock.calls[0][1] as unknown as { before_send: (event: object) => object | null };
  expect(before_send({ event: 'x' })).toBeNull();

  resetPostHogIdentity();
  expect(posthog.opt_out_capturing).toHaveBeenCalledTimes(2);

  setAnalyticsConsent('granted');
  expect(posthog.init).toHaveBeenCalledTimes(1);
  expect(posthog.opt_in_capturing).toHaveBeenCalled();
  expect(before_send({ event: 'x' })).toEqual({ event: 'x' });
});

test('the widget records nothing, even after a yes on the site', () => {
  window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'granted');
  window.history.pushState({}, '', '/id/widget/abc');
  mount();
  expect(posthog.init).not.toHaveBeenCalled();
});

test('without the environment the provider does not initialise PostHog', () => {
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, 'granted');
  mount();
  expect(posthog.init).not.toHaveBeenCalled();
});
