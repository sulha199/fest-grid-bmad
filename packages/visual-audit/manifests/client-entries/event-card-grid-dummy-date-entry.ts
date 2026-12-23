/**
 * Browser-side entry of `event-card-grid-dummy-date-label.ts` (Story 11.14). Mounts the REAL `EventCard` once per case, stacked, with the REAL
 * resolver (`buildDummyDateCardLabel`) over the shipped EN and ID strings, so the labels measured are the labels users read.
 * The clock is frozen at 2026-10-01 05:00 UTC (the label stays through its last day, so every case is active).
 * Fictional data only.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventCard } from '@festgrid/ui/event-card';
import { buildDummyDateCardLabel } from '../../../../apps/web/src/features/events/dummy-date-card-label';
import en from '../../../../apps/web/locales/en.json';
import id from '../../../../apps/web/locales/id.json';

export interface DummyDateLabelCase {
  lang: 'en' | 'id';
  stage: string;
  /** `YYYY-MM-DD` day the label prints. */
  day: string;
  distanceKm: number | null;
}

declare global {
  interface Window {
    __DUMMY_DATE_CASES__?: DummyDateLabelCase[];
  }
}

const cases = window.__DUMMY_DATE_CASES__;
if (!cases) throw new Error('event-card-grid-dummy-date-entry: window.__DUMMY_DATE_CASES__ was not set by the manifest beforeScript');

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

const MESSAGES = { en: en.EventCard as Record<string, string>, id: id.EventCard as Record<string, string> };
const resolverFor = (lang: 'en' | 'id') =>
  buildDummyDateCardLabel((key, values) => (MESSAGES[lang][key] ?? '').replace('{date}', values?.date ?? ''));

const cards = cases.map((c, index) =>
  React.createElement(
    'div',
    { key: index, 'data-case': String(index), className: 'dummy-case' },
    React.createElement(EventCard, {
      eventName: 'Fictional Fest',
      startDate: '2026-12-25',
      endDate: '2026-12-26',
      locale: c.lang === 'en' ? 'en-US' : 'id-ID',
      timezone: 'UTC',
      locationName: 'Fictional Hall',
      categories: ['MUSIC'],
      highlight: 'Fictional prize',
      distanceKm: c.distanceKm,
      dummyDate: { stage: c.stage, day: c.day, lastDay: c.day },
      labels: {
        dummyDateLabel: resolverFor(c.lang),
        statusUpcoming: MESSAGES[c.lang].statusUpcoming,
        nearbyBadge: (km: number) => `${km.toFixed(1)} km`,
        categoryLabels: { MUSIC: 'Music' },
      },
      onClick: () => undefined,
    }),
  ),
);

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(React.Fragment, null, ...cards));

const flagWhenMounted = (): void => {
  if (document.querySelectorAll('[data-case] article').length === cases.length) {
    document.body.setAttribute('data-ready', '');
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
