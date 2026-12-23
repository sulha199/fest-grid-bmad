"use client";

import * as React from 'react';
import { SolidIcon, FACE_MEH_ICON } from './SolidIcon';
import { BUTTON_PRESS_CLASS } from '../../core/ui/button';

/**
 * The discovery panel provides its "reset every filter" action here while a filter is active (and `null` otherwise), so the empty state of
 * the list, which a page builds on its own, can offer the reset button without the page wiring it.
 */
const DiscoveryResetContext = React.createContext<(() => void) | null>(null);
export const DiscoveryResetProvider = DiscoveryResetContext.Provider;

export interface DiscoveryEmptyStateProps {
  /** Heading ("No events found"). */
  title: string;
  /** The hint under it. */
  message: string;
  /** The reset button's text; the button shows only while the panel offers a reset (a filter is active). */
  resetLabel?: string;
}

/** Owner prototype (frame `grid-empty-state`, 2026-12-22): a white card with a yellow tile and a face, a heading, a hint and the coral reset button. */
export function DiscoveryEmptyState({ title, message, resetLabel }: DiscoveryEmptyStateProps) {
  const reset = React.useContext(DiscoveryResetContext);
  return (
    <div data-testid="discovery-empty-state" className="my-8 rounded-lg border-2 border-ink bg-card p-8 text-center shadow">
      <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-md border-2 border-ink bg-brand text-brand-foreground">
        <SolidIcon aria-hidden="true" className="text-xl" icon={FACE_MEH_ICON} />
      </span>
      <h2 className="text-base font-bold text-foreground">{title}</h2>
      <p className="mb-4 mt-1 text-xs text-muted-foreground">{message}</p>
      {reset && resetLabel && (
        <button
          type="button"
          onClick={reset}
          className={`rounded-md bg-destructive px-4 py-2 text-xs font-bold uppercase text-destructive-foreground ${BUTTON_PRESS_CLASS}`}
        >
          {resetLabel}
        </button>
      )}
    </div>
  );
}
