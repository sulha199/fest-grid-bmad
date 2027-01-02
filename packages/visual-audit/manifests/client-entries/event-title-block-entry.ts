/**
 * Browser-side entry for the `client-bundle` render of `event-title-block-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventTitleBlock`.
 * The manifest's `beforeScript` sets `window.__EVENT_TITLE_BLOCK__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { ViewerCoordinateProvider } from '@festgrid/ui/viewer-coordinate';
import { EventTitleBlock } from '@festgrid/ui/event-title-block';

export interface EventTitleBlockHarnessInput {
  props: Record<string, unknown>;
  /** The viewer's position (owner request 2026-12-24: the place pills show a distance when both it and the place coordinate are known). Omitted: unknown. */
  viewer?: { latitude: number; longitude: number } | null;
}

declare global {
  interface Window {
    __EVENT_TITLE_BLOCK__?: EventTitleBlockHarnessInput;
  }
}

const input = window.__EVENT_TITLE_BLOCK__;
if (!input) {
  throw new Error('event-title-block-entry: window.__EVENT_TITLE_BLOCK__ was not set by the manifest beforeScript');
}

const props = {
  ...input.props,
} as unknown as Parameters<typeof EventTitleBlock>[0];

createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(ViewerCoordinateProvider, { coordinate: input.viewer ?? null, children: React.createElement(EventTitleBlock, props) }),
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
