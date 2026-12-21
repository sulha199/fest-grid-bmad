import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCoarsePointer } from './useCoarsePointer';

function mockMatchMedia(matches: boolean) {
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const removeEventListener = vi.fn((_: string, cb: (e: { matches: boolean }) => void) => listeners.delete(cb));
  const query = vi.fn((q: string) => ({
    matches,
    media: q,
    addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => listeners.add(cb),
    removeEventListener,
  }));
  window.matchMedia = query as unknown as typeof window.matchMedia;
  return { listeners, removeEventListener, query };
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
    const { listeners, removeEventListener } = mockMatchMedia(false);
    const { result, unmount } = renderHook(() => useCoarsePointer());
    expect(result.current).toBe(false);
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
