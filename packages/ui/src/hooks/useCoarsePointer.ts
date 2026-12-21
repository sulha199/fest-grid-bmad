import { useEffect, useState } from 'react';

const QUERY = '(pointer: coarse)';

/**
 * `matchMedia('(pointer: coarse)')` (Story 12.10 part B, owner answer 2). SSR-safe: false on the server and for the first client render,
 * updated after mount and on `change`. A laptop with a touch screen has a fine primary pointer.
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(QUERY);
    setCoarse(mql.matches);
    const onChange = (event: MediaQueryListEvent) => setCoarse(event.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return coarse;
}
