import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useInfiniteScroll } from './useInfiniteScroll';
import type { UseInfiniteScrollOptions } from './useInfiniteScroll.types';

// Mock IntersectionObserver
let mockObserverInstance: MockIntersectionObserver | null = null;

// Assigned through a helper (not `x = this` in the constructor) to satisfy no-this-alias.
function registerMockObserver(instance: MockIntersectionObserver) {
  mockObserverInstance = instance;
}

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin: string = '';
  readonly scrollMargin: string = '';
  readonly thresholds: ReadonlyArray<number> = [];
  
  constructor(public callback: IntersectionObserverCallback) {
    registerMockObserver(this);
  }
  
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords = vi.fn();
}

describe('useInfiniteScroll', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    mockObserverInstance = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const setup = (options: Partial<UseInfiniteScrollOptions> = {}) => {
    const defaultOptions: UseInfiniteScrollOptions = {
      fetchNextPage: vi.fn(),
      hasNextPage: true,
      isFetchingNextPage: false,
      progressKey: 0,
    };
    return renderHook((opts) => useInfiniteScroll({ ...defaultOptions, ...options, ...opts }), {
      initialProps: {},
    });
  };

  it('triggers fetchNextPage when sentinel intersects', () => {
    const fetchNextPage = vi.fn();
    const { result } = setup({ fetchNextPage });

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    expect(mockObserverInstance?.observe).toHaveBeenCalledWith(element);

    act(() => {
      if (mockObserverInstance) {
        mockObserverInstance.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          mockObserverInstance
        );
      }
    });

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();
  });

  it('does not trigger fetchNextPage when isFetchingNextPage is true', () => {
    const fetchNextPage = vi.fn();
    const { result } = setup({ fetchNextPage, isFetchingNextPage: true });

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    act(() => {
      if (mockObserverInstance) {
        mockObserverInstance.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          mockObserverInstance
        );
      }
    });

    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('disconnects observer when hasNextPage is false', () => {
    const fetchNextPage = vi.fn();
    const { result, rerender } = setup({ fetchNextPage, hasNextPage: true });

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    const initialObserver = mockObserverInstance;
    expect(initialObserver?.observe).toHaveBeenCalled();

    rerender({ hasNextPage: false });

    expect(initialObserver?.disconnect).toHaveBeenCalled();
    // After rerender with hasNextPage: false, a new observer is NOT created
    // wait, our hook has `!node || !hasNextPage` early return
    expect(mockObserverInstance).toBe(initialObserver); // No new observer instance
  });

  it('cleans up observer on unmount', () => {
    const { result, unmount } = setup();

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    const observer = mockObserverInstance;
    unmount();

    expect(observer?.disconnect).toHaveBeenCalled();
  });

  it('cleans up observer and re-attaches on sentinel ref change', () => {
    const { result } = setup();

    const element1 = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element1);
    });

    const observer1 = mockObserverInstance;
    expect(observer1?.observe).toHaveBeenCalledWith(element1);

    const element2 = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element2);
    });

    expect(observer1?.disconnect).toHaveBeenCalled();
    
    const observer2 = mockObserverInstance;
    expect(observer2).not.toBe(observer1);
    expect(observer2?.observe).toHaveBeenCalledWith(element2);
  });

  it('populates error when fetchNextPage rejects and does not throw', async () => {
    const errorMsg = new Error('Fetch failed');
    const fetchNextPage = vi.fn().mockRejectedValue(errorMsg);
    const { result } = setup({ fetchNextPage });

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    await act(async () => {
      if (mockObserverInstance) {
        mockObserverInstance.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          mockObserverInstance
        );
      }
    });

    expect(result.current.error).toBe(errorMsg);
  });

  it('populates error when fetchNextPage throws synchronously', () => {
    const errorMsg = new Error('Sync error');
    const fetchNextPage = vi.fn().mockImplementation(() => {
      throw errorMsg;
    });
    const { result } = setup({ fetchNextPage });

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    act(() => {
      if (mockObserverInstance) {
        mockObserverInstance.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          mockObserverInstance
        );
      }
    });

    expect(result.current.error).toBe(errorMsg);
  });

  it('clears error on next successful trigger', async () => {
    const errorMsg = new Error('Fetch failed');
    let shouldFail = true;
    const fetchNextPage = vi.fn().mockImplementation(() => {
      if (shouldFail) {
        return Promise.reject(errorMsg);
      }
      return Promise.resolve();
    });

    const { result } = setup({ fetchNextPage });

    const element = document.createElement('div');
    act(() => {
      result.current.sentinelRef(element);
    });

    // First trigger - fails
    await act(async () => {
      if (mockObserverInstance) {
        mockObserverInstance.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          mockObserverInstance
        );
      }
    });

    expect(result.current.error).toBe(errorMsg);

    // Second trigger - succeeds
    shouldFail = false;
    await act(async () => {
      if (mockObserverInstance) {
        mockObserverInstance.callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          mockObserverInstance
        );
      }
    });

    expect(result.current.error).toBeNull();
  });

  // Chrome can queue several observations into one callback when the main thread is busy,
  // oldest first, so only the newest one describes the sentinel now.
  it.each([
    { batch: [false, true], calls: 1 },
    { batch: [true, false], calls: 0 },
  ])('uses the newest entry of a batched callback $batch', ({ batch, calls }) => {
    const fetchNextPage = vi.fn();
    const { result } = setup({ fetchNextPage });

    act(() => {
      result.current.sentinelRef(document.createElement('div'));
    });

    act(() => {
      mockObserverInstance?.callback(
        batch.map((isIntersecting) => ({ isIntersecting }) as IntersectionObserverEntry),
        mockObserverInstance as unknown as IntersectionObserver
      );
    });

    expect(fetchNextPage).toHaveBeenCalledTimes(calls);
  });
});

// The observer only reports changes; a fresh `observe` reports the current state once. This fake does both.
describe('useInfiniteScroll re-check after a load (FIND-261227-h3j)', () => {
  let inRange = true;
  let deliver: (isIntersecting: boolean) => void;

  beforeEach(() => {
    inRange = true;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private observed = false;
        constructor(private cb: IntersectionObserverCallback) {
          deliver = (isIntersecting) =>
            this.cb([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        observe() {
          this.observed = true;
          queueMicrotask(() => {
            if (this.observed) deliver(inRange);
          });
        }
        unobserve() {
          this.observed = false;
        }
        disconnect() {
          this.observed = false;
        }
      }
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const flush = () => act(async () => {});

  async function mount(fetchNextPage: UseInfiniteScrollOptions['fetchNextPage'], hasNextPage = true) {
    const base: UseInfiniteScrollOptions = { fetchNextPage, hasNextPage, isFetchingNextPage: false, progressKey: 10 };
    const view = renderHook((opts: Partial<UseInfiniteScrollOptions>) => useInfiniteScroll({ ...base, ...opts }), {
      initialProps: {},
    });
    act(() => view.result.current.sentinelRef(document.createElement('div')));
    await flush();
    return view;
  }

  /** One fetch as the caller renders it: in flight, then settled with `progressKey`. */
  async function settle(view: Awaited<ReturnType<typeof mount>>, progressKey: number) {
    view.rerender({ isFetchingNextPage: true });
    await flush();
    view.rerender({ isFetchingNextPage: false, progressKey });
    await flush();
  }

  it('loads again after a finished fetch while the sentinel stays in range', async () => {
    const fetchNextPage = vi.fn();
    const view = await mount(fetchNextPage);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    await settle(view, 20);
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it('loads after an intersection that was dropped because a fetch was in flight', async () => {
    inRange = false;
    const fetchNextPage = vi.fn();
    const view = await mount(fetchNextPage);
    view.rerender({ isFetchingNextPage: true });
    inRange = true;
    act(() => deliver(true));
    expect(fetchNextPage).not.toHaveBeenCalled();

    view.rerender({ isFetchingNextPage: false, progressKey: 20 });
    await flush();
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it('loads again after progress that never changed the fetching flag (a local reveal)', async () => {
    const fetchNextPage = vi.fn();
    const view = await mount(fetchNextPage);

    view.rerender({ progressKey: 20 });
    await flush();
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it('loads only one page when that page pushes the sentinel out of range', async () => {
    const fetchNextPage = vi.fn();
    const view = await mount(fetchNextPage);

    inRange = false;
    await settle(view, 20);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['resolves with isError', () => Promise.resolve({ isError: true })],
    ['rejects', () => Promise.reject(new Error('Fetch failed'))],
    ['returns nothing', () => undefined],
  ])('does not retry by itself after a load that %s', async (_name, impl) => {
    const fetchNextPage = vi.fn(impl);
    const view = await mount(fetchNextPage);

    await settle(view, 10);
    await settle(view, 10);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);

    // Leaving the range and coming back still asks again, as before.
    act(() => deliver(false));
    await act(async () => deliver(true));
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it('does nothing when hasNextPage is false', async () => {
    const fetchNextPage = vi.fn();
    const view = await mount(fetchNextPage, false);

    await settle(view, 20);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });
});
