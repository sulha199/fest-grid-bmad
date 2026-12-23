/**
 * Browser-side entry for the `client-bundle` render of `event-detail-body-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventDetailView`.
 * The manifest's `beforeScript` sets `window.__EVENT_DETAIL_BODY__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventDetailView } from '@festgrid/ui/event-detail-view';

export interface EventDetailViewHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __EVENT_DETAIL_BODY__?: EventDetailViewHarnessInput;
  }
}

const input = window.__EVENT_DETAIL_BODY__;
if (!input) {
  throw new Error('event-detail-body-entry: window.__EVENT_DETAIL_BODY__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;
const props = {
  ...input.props,
  labels: { ...(input.props.labels as object), sourcesCountLabel: (count: number) => `${count} POST`, relatedEventsSeeAllLabel: (count: number) => `${count}` },
  now: new Date('2026-10-01T05:00:00Z'),
  formatScheduleDate: () => '',
  onAddToCalendar: noop,
} as unknown as Parameters<typeof EventDetailView>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(EventDetailView, props));

const flagWhenMounted = (): void => {
  const root = document.getElementById('root');
  if (root && root.firstElementChild) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
