/**
 * Browser-side entry for the `client-bundle` render of `event-schedule-timeline-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `EventScheduleTimeline`.
 * The manifest's `beforeScript` sets `window.__EVENT_SCHEDULE_TIMELINE__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 * `nowIso` becomes the `now` Date and the date line is the prototype's own text per schedule (`dateText`), so the result never depends on the day it runs.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { ViewerCoordinateProvider } from '@festgrid/ui/viewer-coordinate';
import { EventScheduleTimeline } from '@festgrid/ui/event-schedule-timeline';

export interface EventScheduleTimelineHarnessInput {
  props: Record<string, unknown>;
  /** The viewer's position (owner request 2026-12-24: the place pills show a distance when both it and the place coordinate are known). Omitted: unknown. */
  viewer?: { latitude: number; longitude: number } | null;
  nowIso: string;
  /** The date line shown for each schedule id (the prototype's own wording). */
  dateText: Record<string, string>;
}

declare global {
  interface Window {
    __EVENT_SCHEDULE_TIMELINE__?: EventScheduleTimelineHarnessInput;
  }
}

const input = window.__EVENT_SCHEDULE_TIMELINE__;
if (!input) {
  throw new Error('event-schedule-timeline-entry: window.__EVENT_SCHEDULE_TIMELINE__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;
const props = {
  ...input.props,
  now: new Date(input.nowIso),
  formatScheduleDate: (schedule: { id: string }) => input.dateText[schedule.id] ?? '',
  onAddToCalendar: noop,
} as unknown as Parameters<typeof EventScheduleTimeline>[0];

createRoot(document.getElementById('root') as HTMLElement).render(
  React.createElement(ViewerCoordinateProvider, { coordinate: input.viewer ?? null, children: React.createElement(EventScheduleTimeline, props) }),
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
