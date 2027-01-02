import { afterEach, describe, expect, test, vi } from 'vitest';
import posthog from 'posthog-js';
import { resetPostHogIdentity } from './reset-identity';

vi.mock('posthog-js', () => ({
  default: {
    reset: vi.fn(),
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(posthog.reset).mockReset();
});

describe('resetPostHogIdentity', () => {
  test('calls posthog.reset(true) once when a window exists (new device id too)', () => {
    vi.stubGlobal('window', {});
    resetPostHogIdentity();
    expect(posthog.reset).toHaveBeenCalledTimes(1);
    expect(posthog.reset).toHaveBeenCalledWith(true);
  });

  test('does nothing on the server (no window)', () => {
    vi.stubGlobal('window', undefined);
    resetPostHogIdentity();
    expect(posthog.reset).not.toHaveBeenCalled();
  });

  test('never throws: an SDK error is caught and logged with console.warn', () => {
    vi.stubGlobal('window', {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const boom = new Error('sdk down');
    vi.mocked(posthog.reset).mockImplementation(() => {
      throw boom;
    });
    expect(() => resetPostHogIdentity()).not.toThrow();
    expect(warn).toHaveBeenCalledWith('PostHog reset failed:', boom);
  });
});
