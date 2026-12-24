/**
 * Browser-side entry of `event-card-grid-month-date-label.ts` (Story 11.33 part B). Mounts the REAL `EventCard` once per case, stacked, with the REAL
 * resolver (`buildMonthDateCardLabels`) over the shipped EN and ID strings, so the lines measured are the lines users read.
 * The clock is frozen at 2027-03-01 05:00 UTC (before every case month, so the pill reads "Upcoming"). Fictional data only.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { EventCard } from '@festgrid/ui/event-card';
import { buildMonthDateCardLabels } from '../../../../apps/web/src/features/events/month-date-card-label';
import en from '../../../../apps/web/locales/en.json';
import id from '../../../../apps/web/locales/id.json';

export interface MonthDateLabelCase {
  lang: 'en' | 'id';
  stage: string;
  /** First day of the month the label prints, `YYYY-MM-01`. */
  month: string;
  /** Last day of that month, `YYYY-MM-DD`. */
  lastDay: string;
  distanceKm: number | null;
}

declare global {
  interface Window {
    __MONTH_DATE_CASES__?: MonthDateLabelCase[];
  }
}

const cases = window.__MONTH_DATE_CASES__;
if (!cases) throw new Error('event-card-grid-month-date-entry: window.__MONTH_DATE_CASES__ was not set by the manifest beforeScript');

const FIXED_NOW = Date.UTC(2027, 2, 1, 5, 0, 0);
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
  buildMonthDateCardLabels((key, values) => (MESSAGES[lang][key] ?? '').replace('{month}', values?.month ?? ''));

const cards = cases.map((c, index) =>
  React.createElement(
    'div',
    { key: index, 'data-case': String(index), className: 'month-case' },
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
      monthDate: { stage: c.stage, month: c.month, lastDay: c.lastDay },
      labels: {
        ...resolverFor(c.lang),
        statusUpcoming: MESSAGES[c.lang].statusUpcoming,
        statusThisMonth: MESSAGES[c.lang].statusThisMonth,
        statusEnded: MESSAGES[c.lang].statusEnded,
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
