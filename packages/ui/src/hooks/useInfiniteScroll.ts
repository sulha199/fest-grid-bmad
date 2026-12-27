"use client"

import { useEffect, useState, useCallback, useRef } from 'react';
import type { UseInfiniteScrollOptions, UseInfiniteScrollResult } from './useInfiniteScroll.types';

/**
 * A reusable infinite scroll hook that attaches an IntersectionObserver to a sentinel element.
 *
 * The observer only reports changes, so a sentinel that stays in range after a load would never ask again. When
 * `progressKey` has changed and nothing is in flight, the hook observes the sentinel again to get its current state.
 * A failed or empty load leaves the key unchanged, so it does not make the hook ask again by itself.
 * 
 * @param options - Configuration options for the hook.
 * @returns An object containing a callback ref to attach to the sentinel element, and any error from fetching.
 * 
 * @example
 * ```tsx
 * const { fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery(...);
 * const { sentinelRef, error } = useInfiniteScroll({
 *   fetchNextPage,
 *   hasNextPage,
 *   isFetchingNextPage,
 *   progressKey: items.length,
 * });
 * 
 * return (
 *   <div>
 *     {items.map(item => <Item key={item.id} data={item} />)}
 *     <div ref={sentinelRef}>
 *       {isFetchingNextPage && <Spinner />}
 *     </div>
 *     {error && <div>Failed to load more.</div>}
 *   </div>
 * );
 * ```
 */
export function useInfiniteScroll({
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
  progressKey,
  rootMargin = '200px',
  threshold = 0,
}: UseInfiniteScrollOptions): UseInfiniteScrollResult {
  const [node, setNode] = useState<Element | null>(null);
  const [error, setError] = useState<unknown | null>(null);

  const fetchNextPageRef = useRef(fetchNextPage);
  const isFetchingNextPageRef = useRef(isFetchingNextPage);

  useEffect(() => {
    fetchNextPageRef.current = fetchNextPage;
    isFetchingNextPageRef.current = isFetchingNextPage;
  }, [fetchNextPage, isFetchingNextPage]);

  const observerRef = useRef<IntersectionObserver | null>(null);
  const checkedProgressKeyRef = useRef(progressKey);

  // We use a callback ref so that we immediately know when the underlying DOM node changes.
  const sentinelRef = useCallback((element: Element | null) => {
    setNode(element);
  }, []);

  useEffect(() => {
    if (!node || !hasNextPage) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry.isIntersecting && !isFetchingNextPageRef.current) {
          setError(null);
          try {
            const result = fetchNextPageRef.current();
            if (result instanceof Promise) {
              result.catch((err) => {
                setError(err);
              });
            }
          } catch (err) {
            setError(err);
          }
        }
      },
      {
        rootMargin,
        threshold,
      }
    );

    observer.observe(node);
    observerRef.current = observer;

    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [node, hasNextPage, rootMargin, threshold]);

  useEffect(() => {
    if (isFetchingNextPage || checkedProgressKeyRef.current === progressKey) {
      return;
    }
    checkedProgressKeyRef.current = progressKey;
    // Observing again makes the observer report the current state once, against the layout the new items produced.
    if (node && observerRef.current) {
      observerRef.current.unobserve(node);
      observerRef.current.observe(node);
    }
  }, [progressKey, isFetchingNextPage, node]);

  return { sentinelRef, error };
}
