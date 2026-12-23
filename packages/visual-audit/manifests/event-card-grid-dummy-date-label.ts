/**
 * Story 11.14: the short dummy-date label on the grid card's mono line, measured in a real browser at the three card widths the owner named
 * (2026-12-23): 175 px (a 390 px phone, 2 columns), 160 px (360 px) and 140 px (320 px). No prototype frame shows this state, so the placement the owner
 * confirmed is the contract and the checks are in `manifests-proof.spec.ts` ("grid card dummy-date label"): no horizontal overflow of the card, the label
 * whole at 175 px, the label before the distance, only the distance cut by the ellipsis. One entry per card width; each mounts every stage in EN and ID with a distance
 * (the widest case) and without one. Fictional data.
 */
import { registerManifestEntry, type ManifestEntry } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import type { DummyDateLabelCase } from './client-entries/event-card-grid-dummy-date-entry.js';

export const DUMMY_DATE_CARD_WIDTHS = [140, 160, 175] as const;

/** Every stage in both languages, with a two-digit day and a long distance (the widest line), plus one without a distance. */
export const DUMMY_DATE_CASES: DummyDateLabelCase[] = [
  ...(['en', 'id'] as const).flatMap((lang) =>
    (['registration', 'announcement', 'preparation', 'submission'] as const).map((stage) => ({ lang, stage, day: '2026-11-30', distanceKm: 12.3 })),
  ),
  { lang: 'id', stage: 'announcement', day: '2026-10-17', distanceKm: null },
];

function documentTemplate(width: number) {
  return (bodyHtml: string): string =>
    `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}.dummy-case{width:${width}px;margin-bottom:8px}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0">${bodyHtml}</body></html>`;
}

export function dummyDateEntryName(width: number): string {
  return `event-card-grid:dummy-date-label:${width}px`;
}

export function buildDummyDateLabelEntry(width: number): ManifestEntry {
  return {
    component: 'EventCard',
    variant: `dummy-date-label-${width}`,
    viewport: { width: 390, height: 600 },
    renderScope: 'multi-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: 'manifests/client-entries/event-card-grid-dummy-date-entry.ts',
      beforeScript: `window.__DUMMY_DATE_CASES__ = ${JSON.stringify(DUMMY_DATE_CASES)};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(width),
    },
    // The measurements are asserted by the proof spec (no existing rule kind measures a text run against its clip box).
    rules: [],
  };
}

for (const width of DUMMY_DATE_CARD_WIDTHS) registerManifestEntry(dummyDateEntryName(width), buildDummyDateLabelEntry(width));
