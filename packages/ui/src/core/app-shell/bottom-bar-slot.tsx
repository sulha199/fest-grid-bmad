'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';

/**
 * Story 12.5b -- the app shell's bottom-bar slot.
 *
 * A page fills the slot with `<BottomBarSlot>`: its children are portalled into a container `AppShell` renders after
 * `<main>`, so the page's own context, handlers and state keep working. While a page claims the slot the shell does not
 * render its tab bar (below `md`); on release the tab bar returns. The shell knows nothing about what fills the slot.
 *
 * Contract for a filler: render in flow (never `fixed`, no `ms-*`/`bottom-*`), with its own height, background, top
 * border and bottom safe-area inset, and `lg:hidden` when it is only for phones. Claim in the same render as the page
 * (so the tab bar does not flash), and render a skeleton of the same height while data loads.
 */
export interface BottomBarSlotContextValue {
  /** The slot container, set by `AppShell`'s callback ref (null until the first commit). */
  slotNode: HTMLElement | null;
  /** Stack of claimant ids; the last one is the only one rendered. */
  claimants: string[];
  claim: (id: string) => void;
  release: (id: string) => void;
}

export const BottomBarSlotContext = React.createContext<BottomBarSlotContextValue | null>(null);

// A layout effect in the browser (claim lands before paint), a plain effect on the server (no hydration warning).
export const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

export function BottomBarSlot({ children }: { children: React.ReactNode }): React.ReactPortal | null {
  const ctx = React.useContext(BottomBarSlotContext);
  const id = React.useId();
  const claim = ctx?.claim;
  const release = ctx?.release;

  useIsomorphicLayoutEffect(() => {
    if (!claim || !release) return;
    claim(id);
    return () => release(id);
  }, [claim, release, id]);

  if (!ctx || !ctx.slotNode) return null;
  if (ctx.claimants[ctx.claimants.length - 1] !== id) return null;
  return createPortal(children, ctx.slotNode);
}
