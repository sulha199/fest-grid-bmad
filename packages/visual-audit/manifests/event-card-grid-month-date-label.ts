/**
 * Story 11.33 part B (AC B5): the month-date line on the grid card's mono line ("Mei 2027 · tgl menyusul"), measured in a real browser at the card widths of
 * Story 11.14: 175 px (a 390 px phone, 2 columns), 160 px (360 px) and 140 px (320 px). No prototype frame shows this state, so the checks are in
 * `manifests-proof.spec.ts` ("grid card month-date line"): no horizontal overflow of the card, and the month and year are never the part that is cut
 * (the marker "tgl menyusul" goes first). One entry per card width; each mounts every stage in EN and ID, with and without a distance, and the August
 * case (the longest month names). Fictional data.
 */
import { registerManifestEntry, type ManifestEntry } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import type { MonthDateLabelCase } from './client-entries/event-card-grid-month-date-entry.js';

export const MONTH_DATE_CARD_WIDTHS = [140, 160, 175] as const;

/** Every stage in both languages with a long distance (the widest line), the plain `event` stage, the August case and one line without a distance. */
export const MONTH_DATE_CASES: MonthDateLabelCase[] = [
  ...(['en', 'id'] as const).flatMap((lang) =>
    (['event', 'registration', 'announcement', 'preparation', 'submission'] as const).map((stage) => ({
      lang, stage, month: '2027-05-01', lastDay: '2027-05-31', distanceKm: 12.3,
    })),
  ),
  { lang: 'id', stage: 'announcement', month: '2027-08-01', lastDay: '2027-08-31', distanceKm: 12.3 },
  { lang: 'en', stage: 'announcement', month: '2027-08-01', lastDay: '2027-08-31', distanceKm: null },
  { lang: 'id', stage: 'announcement', month: '2027-05-01', lastDay: '2027-05-31', distanceKm: null },
];

function documentTemplate(width: number) {
  return (bodyHtml: string): string =>
    `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}.month-case{width:${width}px;margin-bottom:8px}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0">${bodyHtml}</body></html>`;
}

export function monthDateEntryName(width: number): string {
  return `event-card-grid:month-date-line:${width}px`;
}

export function buildMonthDateLabelEntry(width: number): ManifestEntry {
  return {
    component: 'EventCard',
    variant: `month-date-line-${width}`,
    viewport: { width: 390, height: 600 },
    renderScope: 'multi-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: 'manifests/client-entries/event-card-grid-month-date-entry.ts',
      beforeScript: `window.__MONTH_DATE_CASES__ = ${JSON.stringify(MONTH_DATE_CASES)};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(width),
    },
    // The measurements are asserted by the proof spec (no existing rule kind measures a text run against its clip box).
    rules: [],
  };
}

for (const width of MONTH_DATE_CARD_WIDTHS) registerManifestEntry(monthDateEntryName(width), buildMonthDateLabelEntry(width));
