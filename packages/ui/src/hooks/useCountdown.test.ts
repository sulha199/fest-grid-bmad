import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts at the given seconds and ticks down once a second', () => {
    const { result } = renderHook(() => useCountdown(5));
    expect(result.current).toBe(5);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(4);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current).toBe(2);
  });

  it('never goes below zero', () => {
    const { result } = renderHook(() => useCountdown(2));
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(result.current).toBe(0);
  });

  it('a sleeping tab shows the true remaining time at once on visibilitychange and pageshow', () => {
    const { result } = renderHook(() => useCountdown(100));
    act(() => {
      vi.setSystemTime(new Date('2026-12-21T10:01:00Z'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(40);
    act(() => {
      vi.setSystemTime(new Date('2026-12-21T10:05:00Z'));
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(result.current).toBe(0);
  });

  it('null means no countdown', () => {
    const { result } = renderHook(() => useCountdown(null));
    expect(result.current).toBeNull();
  });

  it('shows the initial seconds on the server render (SSR-safe)', () => {
    function Probe() {
      return createElement('span', null, String(useCountdown(7)));
    }
    expect(renderToString(createElement(Probe))).toContain('>7<');
  });

  it('cleans its timer and listeners on unmount', () => {
    const removeDoc = vi.spyOn(document, 'removeEventListener');
    const removeWin = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useCountdown(5));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(removeDoc).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(removeWin).toHaveBeenCalledWith('pageshow', expect.any(Function));
  });
});

describe('useCountdown with a non-finite wait (review round 2)', () => {
  it.each([NaN, Infinity, -Infinity])('treats %s as unknown (null), never "NaN" and never an endless timer', (value) => {
    const { result } = renderHook(() => useCountdown(value));
    expect(result.current).toBeNull();
  });
});
