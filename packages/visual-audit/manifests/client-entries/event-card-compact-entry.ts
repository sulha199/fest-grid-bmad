/**
 * Browser-side entry for the `client-bundle` render of `event-card-compact-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventCardCompact`
 * (the mobile calendar row card). The manifest's `beforeScript` sets `window.__EVENT_CARD_COMPACT__`
 * (the props that are plain data); the callbacks and the dates relative to "now" are made here, so a
 * "happening now" status stays true on every day the check runs.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventCardCompact } from '@festgrid/ui/event-card-compact';

export interface EventCardCompactHarnessInput {
  props: Record<string, unknown>;
  /** Make the schedule run from yesterday to tomorrow (UTC) so the status badge is "happening now". */
  happeningNow?: boolean;
  /** Pass a favorite-toggle callback (the calendar row has one; the related-events card does not). */
  withFavoriteToggle?: boolean;
}

declare global {
  interface Window {
    __EVENT_CARD_COMPACT__?: EventCardCompactHarnessInput;
  }
}

const input = window.__EVENT_CARD_COMPACT__;
if (!input) {
  throw new Error('event-card-compact-entry: window.__EVENT_CARD_COMPACT__ was not set by the manifest beforeScript');
}

const day = (offset: number): string => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const noop = (): void => undefined;
const props = {
  ...(input.happeningNow ? { eventStartDate: day(-1), eventEndDate: day(1) } : {}),
  ...input.props,
  onClick: noop,
  // The favorite control only when the frame has one (the related-events list passes none, so the card shows no heart).
  ...(input.withFavoriteToggle ? { onFavoriteToggle: noop } : {}),
  nearbyBadgeLabel: (km: number) => `${km.toFixed(1)} km`,
} as unknown as Parameters<typeof EventCardCompact>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(EventCardCompact, props));

const flagWhenMounted = (): void => {
  if (document.querySelector('[data-testid="event-card-compact"]')) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
