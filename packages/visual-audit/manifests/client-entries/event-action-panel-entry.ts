/**
 * Browser-side entry for the `client-bundle` render of `event-action-bar-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventActionPanel`
 * (variant `bar`) with the real `resolveEventActions` table, so the state under test is the one
 * production computes, not a hand-typed copy.
 *
 * The manifest's `beforeScript` sets `window.__EVENT_ACTION_PANEL__` (which state, which labels).
 * Labels are passed in the prototype's own language, so a text difference never confounds a
 * geometry or style comparison. `data-ready` is set on `<body>` once the panel is in the DOM.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventActionPanel } from '@festgrid/ui/event-action-panel';
import { resolveEventActions, type EventActionTimeState } from '@festgrid/domain/events';

export interface EventActionPanelHarnessInput {
  timeState: EventActionTimeState;
  hasPlace: boolean;
  canAddToCalendar: boolean;
  statusLine?: string | null;
  favoriteCount?: number;
  isFavorited?: boolean;
  /** Story 12.5a: the Register state (fictional data), `variant` defaults to `bar`. */
  registration?: React.ComponentProps<typeof EventActionPanel>['registration'];
  registrationPending?: boolean;
  /** Story 12.6 Part B: the "Mulai dari" line (fictional price). */
  fromPriceText?: string | null;
  variant?: 'bar' | 'aside';
  /** The modal mounts the bar with `lg:flex` (it overrides the bar's `lg:hidden`). */
  className?: string;
  labels: {
    actionRegionLabel: string;
    actionBarLoadingLabel: string;
    actionFavoriteLabel: string;
    actionCalendarLabel: string;
    actionShareLabel: string;
    addToCalendarButtonLabel: string;
    directionsButtonLabel: string;
    directionsTrustLine: string;
    linkOpensNewTabLabel: string;
    eventEndedLabel: string;
    registerLoadingLabel?: string;
  };
}

declare global {
  interface Window {
    __EVENT_ACTION_PANEL__?: EventActionPanelHarnessInput;
  }
}

const input = window.__EVENT_ACTION_PANEL__;
if (!input) {
  throw new Error('event-action-panel-entry: window.__EVENT_ACTION_PANEL__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;

createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(EventActionPanel, {
    variant: input.variant ?? 'bar',
    className: input.className,
    actions: resolveEventActions({ timeState: input.timeState, hasPlace: input.hasPlace, canAddToCalendar: input.canAddToCalendar, hasRegisterOption: !!input.registration }),
    directionsHref: input.hasPlace ? 'https://www.google.com/maps/search/?api=1&query=Hall' : null,
    favorite: { isFavorited: input.isFavorited ?? false, count: input.favoriteCount, onToggle: noop },
    onAddToCalendar: noop,
    onShare: noop,
    statusLine: input.statusLine ?? null,
    registration: input.registration ?? null,
    // Story 12.6: a registration with two or more options renders the "Choose registration (N)" button, which needs the opener.
    onOpenRegistrationSheet: noop,
    registrationPending: input.registrationPending ?? false,
    fromPriceText: input.fromPriceText ?? null,
    labels: { registerLoadingLabel: 'Memuat pendaftaran', ...input.labels },
  })
);

// React 19 commits the first render asynchronously; wait for the region, then flag readiness.
const flagWhenMounted = (): void => {
  if (document.querySelector('[role="region"]')) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
