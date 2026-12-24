/**
 * Browser-side entry for the `client-bundle` render of `event-empty-state-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `DiscoveryEmptyState`.
 * The manifest's `beforeScript` sets `window.__EVENT_EMPTY_STATE__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { DiscoveryEmptyState, DiscoveryResetProvider } from '@festgrid/ui/discovery-empty-state';

export interface DiscoveryEmptyStateHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __EVENT_EMPTY_STATE__?: DiscoveryEmptyStateHarnessInput;
  }
}

const input = window.__EVENT_EMPTY_STATE__;
if (!input) {
  throw new Error('event-empty-state-entry: window.__EVENT_EMPTY_STATE__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;
const props = {
  ...input.props,
} as unknown as Parameters<typeof DiscoveryEmptyState>[0];

// The reset button shows only while the panel offers a reset (a filter is active), which is the state of the prototype frame.
createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(DiscoveryResetProvider, { value: noop }, React.createElement(DiscoveryEmptyState, props)),
);

const flagWhenMounted = (): void => {
  const root = document.getElementById('root');
  if (root && root.firstElementChild) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
