import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import posthog from 'posthog-js';

// No react-dom in this package (and no new dependency for a test): React is replaced by a tiny harness, the way posthog-provider.test.tsx
// does it. `render()` calls the hook like a render pass; effects run at once and their cleanup is kept for `unmount()`.
vi.mock('posthog-js', () => ({ default: { onFeatureFlags: vi.fn(), getFeatureFlag: vi.fn() } }));
const harness = vi.hoisted(() => ({ state: undefined as unknown, cleanup: undefined as undefined | (() => void), pending: [] as Array<() => void> }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [
    harness.state === undefined ? (harness.state = initial) : harness.state,
    (next: unknown) => {
      harness.state = next;
    },
  ],
  useEffect: (effect: () => undefined | (() => void)) => {
    harness.pending.push(() => {
      harness.cleanup = effect();
    });
  },
}));

import { useFeatureFlagVariant } from './use-feature-flag-variant';

const KEY = 'discovery-personalization';
let fire: (() => void) | undefined;
const unsubscribe = vi.fn();

function renderHook(key: string, options: { timeoutMs: number; enabled?: boolean }) {
  harness.state = undefined;
  harness.cleanup = undefined;
  harness.pending = [];
  const read = () => {
    harness.pending = [];
    return useFeatureFlagVariant(key, options);
  };
  const setEnabled = (enabled: boolean) => {
    options = { ...options, enabled };
    read();
    harness.cleanup?.();
    harness.pending.forEach((run) => run());
  };
  read();
  harness.pending.forEach((run) => run()); // mount: effects run once
  return {
    result: {
      get current() {
        return read();
      },
    },
    unmount: () => harness.cleanup?.(),
    setEnabled,
  };
}
const act = (fn: () => void) => fn();

beforeEach(() => {
  vi.useFakeTimers();
  fire = undefined;
  unsubscribe.mockClear();
  vi.mocked(posthog.onFeatureFlags).mockClear();
  vi.mocked(posthog.onFeatureFlags).mockImplementation(((cb: () => void) => {
    fire = cb;
    return unsubscribe;
  }) as never);
  vi.mocked(posthog.getFeatureFlag).mockReset();
});
afterEach(() => vi.useRealTimers());

describe('useFeatureFlagVariant (Story 15.7 AC 12)', () => {
  it('does not reuse the answer of an earlier enabling: sign-out, then sign-in starts unsettled (review round 3)', () => {
    vi.mocked(posthog.getFeatureFlag).mockReturnValue('control');
    const { result, setEnabled } = renderHook(KEY, { timeoutMs: 1000, enabled: true });
    act(() => fire!());
    expect(result.current).toEqual({ settled: true, variant: 'control' });
    setEnabled(false);
    expect(result.current).toEqual({ settled: true, variant: null });
    setEnabled(true);
    expect(result.current).toEqual({ settled: false, variant: null });
  });

  it('is unsettled until the flags load or the timeout passes', () => {
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    expect(result.current).toEqual({ settled: false, variant: null });
  });

  it.each(['control', 'test'])('settles with the %s variant when the flags load', (variant) => {
    vi.mocked(posthog.getFeatureFlag).mockReturnValue(variant);
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    act(() => fire!());
    expect(result.current).toEqual({ settled: true, variant });
    expect(posthog.getFeatureFlag).toHaveBeenCalledWith(KEY);
  });

  it('settles with null when the flag does not exist (or is not a variant name)', () => {
    vi.mocked(posthog.getFeatureFlag).mockReturnValue(undefined);
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    act(() => fire!());
    expect(result.current).toEqual({ settled: true, variant: null });
  });

  it('settles with null after timeoutMs when the flags never load', () => {
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    act(() => vi.advanceTimersByTime(999));
    expect(result.current.settled).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toEqual({ settled: true, variant: null });
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('keeps the answer frozen when the flags load after the timeout', () => {
    vi.mocked(posthog.getFeatureFlag).mockReturnValue('test');
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    act(() => vi.advanceTimersByTime(1000));
    act(() => fire?.());
    expect(result.current).toEqual({ settled: true, variant: null });
  });

  it('settles with null after the timeout when the SDK throws (not initialised)', () => {
    vi.mocked(posthog.onFeatureFlags).mockImplementation(() => {
      throw new Error('not initialised');
    });
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    expect(result.current.settled).toBe(false);
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toEqual({ settled: true, variant: null });
  });

  it('settles at once when the SDK calls back during subscription (flags already loaded)', () => {
    vi.mocked(posthog.getFeatureFlag).mockReturnValue('control');
    vi.mocked(posthog.onFeatureFlags).mockImplementation(((cb: () => void) => {
      cb();
      return unsubscribe;
    }) as never);
    const { result } = renderHook(KEY, { timeoutMs: 1000 });
    expect(result.current).toEqual({ settled: true, variant: 'control' });
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('with enabled false it never subscribes and does not make the caller wait', () => {
    const { result } = renderHook(KEY, { timeoutMs: 1000, enabled: false });
    expect(result.current).toEqual({ settled: true, variant: null });
    expect(posthog.onFeatureFlags).not.toHaveBeenCalled();
  });

  it('unsubscribes on unmount', () => {
    const { unmount } = renderHook(KEY, { timeoutMs: 1000 });
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
