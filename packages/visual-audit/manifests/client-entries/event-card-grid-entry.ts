/**
 * Browser-side entry for the `client-bundle` render of `event-card-grid-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventCard`.
 * The manifest's `beforeScript` sets `window.__EVENT_CARD_GRID__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 * The card reads `new Date()` for its status and its date line, so the clock is frozen at 2026-10-01 05:00 UTC before the first render.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventCard } from '@festgrid/ui/event-card';

export interface EventCardHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __EVENT_CARD_GRID__?: EventCardHarnessInput;
  }
}

const input = window.__EVENT_CARD_GRID__;
if (!input) {
  throw new Error('event-card-grid-entry: window.__EVENT_CARD_GRID__ was not set by the manifest beforeScript');
}

// Freeze the clock (a "happening now" card must stay so on every day the check runs).
const FIXED_NOW = Date.UTC(2026, 9, 1, 5, 0, 0);
const RealDate = Date;
class FrozenDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(FIXED_NOW);
    else super(...(args as ConstructorParameters<typeof Date>));
  }
  static now(): number {
    return FIXED_NOW;
  }
}
globalThis.Date = FrozenDate as unknown as DateConstructor;

const noop = (): void => undefined;
const props = {
  ...input.props,
  onClick: noop,
  onFavoriteToggle: noop,
  labels: { ...(input.props.labels as object), nearbyBadge: (km: number) => `${km.toFixed(1)} km` },
} as unknown as Parameters<typeof EventCard>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(EventCard, props));

const flagWhenMounted = (): void => {
  const root = document.getElementById('root');
  if (root && root.firstElementChild) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
