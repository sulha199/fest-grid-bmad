import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCoarsePointer } from './useCoarsePointer';

function mockMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const removeEventListener = vi.fn((_: string, cb: (e: { matches: boolean }) => void) => listeners.delete(cb));
  const query = vi.fn((q: string) => ({
    get matches() {
      return matches;
    },
    media: q,
    addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => listeners.add(cb),
    removeEventListener,
  }));
  window.matchMedia = query as unknown as typeof window.matchMedia;
  return { listeners, removeEventListener, query, setMatches: (value: boolean) => (matches = value) };
}

afterEach(() => vi.restoreAllMocks());

describe('useCoarsePointer', () => {
  it('asks for exactly (pointer: coarse) and reports the match after mount', () => {
    const { query } = mockMatchMedia(true);
    const { result } = renderHook(() => useCoarsePointer());
    expect(query).toHaveBeenCalledWith('(pointer: coarse)');
    expect(result.current).toBe(true);
  });

  it('is false for a fine pointer, follows change events and cleans its listener', () => {
    const { listeners, removeEventListener, setMatches } = mockMatchMedia(false);
    const { result, unmount } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);
    setMatches(true);
    act(() => listeners.forEach((cb) => cb({ matches: true })));
    expect(result.current).toBe(true);
    unmount();
    expect(removeEventListener).toHaveBeenCalled();
  });

  it('is false when matchMedia does not exist', () => {
    // @ts-expect-error simulate an old environment
    window.matchMedia = undefined;
    const { result } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);
  });
});

describe('useCoarsePointer (review round 2)', () => {
  it('reads the real value in the first client render (no frame with a fine pointer on a touch device)', () => {
    mockMatchMedia(true);
    const seen: boolean[] = [];
    renderHook(() => {
      const value = useCoarsePointer();
      seen.push(value);
      return value;
    });
    expect(seen[0]).toBe(true);
  });

  it('falls back to addListener / removeListener where addEventListener does not exist', () => {
    const listeners = new Set<() => void>();
    const removeListener = vi.fn((cb: () => void) => listeners.delete(cb));
    let matches = false;
    window.matchMedia = vi.fn(() => ({ get matches() { return matches; }, addListener: (cb: () => void) => listeners.add(cb), removeListener })) as unknown as typeof window.matchMedia;
    const { result, unmount } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);
    matches = true;
    act(() => listeners.forEach((cb) => cb()));
    expect(result.current).toBe(true);
    unmount();
    expect(removeListener).toHaveBeenCalled();
  });
});
