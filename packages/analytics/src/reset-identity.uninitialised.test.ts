import { afterEach, expect, test, vi } from 'vitest';
import { resetPostHogIdentity } from './reset-identity';

// No mock of `posthog-js` here: the real module, never initialised (the case when the environment variables are missing).
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('against the real, uninitialised posthog-js the helper does not throw (a caught SDK error would only warn)', () => {
  vi.stubGlobal('window', {});
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(() => resetPostHogIdentity()).not.toThrow();
});
