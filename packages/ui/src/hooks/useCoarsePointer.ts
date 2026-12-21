import { useSyncExternalStore } from 'react';

const QUERY = '(pointer: coarse)';

/**
 * `matchMedia('(pointer: coarse)')` (Story 12.10 part B, owner answer 2). SSR-safe: false on the server, the real value on the first client
 * commit, and updated on `change`. A laptop with a touch screen has a fine primary pointer.
 */
export function useCoarsePointer(): boolean {
  // `useSyncExternalStore`: the server snapshot is `false`, and on the client the real value is read in the same commit that hydrates (no frame with
  // the wrong control on a touch device), then follows `change`. Older Safari has only `addListener`.
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

function getSnapshot(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY).matches : false;
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined;
  const mql = window.matchMedia(QUERY);
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }
  mql.addListener(onChange);
  return () => mql.removeListener(onChange);
}
