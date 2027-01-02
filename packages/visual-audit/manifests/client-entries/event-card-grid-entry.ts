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
import { buildDummyDateCardLabel } from '../../../../apps/web/src/features/events/dummy-date-card-label';
import { buildMonthDateCardLabels } from '../../../../apps/web/src/features/events/month-date-card-label';
import en from '../../../../apps/web/locales/en.json';
import id from '../../../../apps/web/locales/id.json';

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
// Story 11.14: the real resolver over the shipped strings, for a state that sets `dummyDate` (no effect on a state that does not).
const dummyMessages = (String(input.props.locale ?? '').startsWith('id') ? id.EventCard : en.EventCard) as Record<string, string>;
const dummyDateLabel = buildDummyDateCardLabel((key, values) => (dummyMessages[key] ?? '').replace('{date}', values?.date ?? ''));
// Story 11.33 part B: the real month-date resolvers over the same strings, for a state that sets `monthDate` (no effect on a state that does not).
const monthLabels = buildMonthDateCardLabels((key, values) => (dummyMessages[key] ?? '').replace('{month}', values?.month ?? ''));
const props = {
  ...input.props,
  onClick: noop,
  onFavoriteToggle: noop,
  labels: { ...(input.props.labels as object), ...monthLabels, dummyDateLabel, nearbyBadge: (km: number) => `${km.toFixed(1)} km` },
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
