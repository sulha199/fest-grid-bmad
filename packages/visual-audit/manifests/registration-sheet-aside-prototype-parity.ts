/**
 * Prototype parity for the side card's "Pilih pendaftaran (N)" call to action (Story 12.6 Part A): the real `EventActionPanel` (`variant="aside"`,
 * a registration with three options) against the card `aside > div` of the neobrutalism frames `sheet-desktop-dialog` and `-dark` at 1280 px
 * (`design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/`; the sheet is open over it in that frame, the card is still in the DOM).
 * It reuses the harness entry of the action panel (the same component). Run:
 *   pnpm --filter @festgrid/visual-audit parity:report -- event-action-panel:registration-sheet-aside-light:1280x800
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import { REGISTRATION_SHEET_ASIDE_LEDGERS } from './registration-sheet-aside-ledgers.js';

const FRAMES = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/';
const ENTRY_FILE = 'manifests/client-entries/event-action-panel-entry.ts';

const LABELS = {
  actionRegionLabel: 'Aksi acara',
  actionBarLoadingLabel: 'Memuat aksi acara',
  actionFavoriteLabel: 'Favorit',
  actionCalendarLabel: 'Kalender',
  actionShareLabel: 'Bagikan',
  addToCalendarButtonLabel: 'Tambah ke kalender',
  directionsButtonLabel: 'Petunjuk arah',
  directionsTrustLine: 'Membuka Google Maps',
  linkOpensNewTabLabel: '(terbuka di tab baru)',
  eventEndedLabel: 'Selesai',
};

const REGISTRATION = {
  optionCount: 3,
  optionsButtonLabel: 'Pilih pendaftaran (3)',
  optionId: 'ro_00000000-0000-4000-8000-000000000001',
  buttonLabel: 'Daftar Sekarang',
  hostText: 'Membuka daftar.contoh.id',
  caution: null,
  lowConfidence: null,
  status: { caption: 'Status pendaftaran', text: 'Terbuka s.d. 11 Nov' },
};

/** Story 12.6 Part B: the card's "Mulai dari" line, fictional price (the frame draws "Mulai dari Rp 25.000"). */
const FROM_PRICE_TEXT = 'Mulai dari Rp 25.000';

function documentTemplate(dark: boolean) {
  return (bodyHtml: string): string =>
    `<!doctype html><html${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:352px">${bodyHtml}</div></body></html>`;
}

const SKIN = ['border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow'];
const PRIMARY = [...SKIN, 'padding-top', 'padding-left', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform', 'column-gap'];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'card', selector: ':scope', referenceSelector: ':scope', properties: [...SKIN, 'padding-top', 'padding-left'] },
  { name: 'status-caption', selector: ':scope [data-registration-status-block] p:first-child', referenceSelector: ':scope > div:first-child > span', measure: 'text', compareBox: ['height'], properties: ['font-size', 'font-weight', 'text-transform', 'letter-spacing'] },
  { name: 'status-text', selector: ':scope [data-registration-status-block] p + p > span:last-child', referenceSelector: ':scope > div:first-child > div', measure: 'text', compareBox: ['height'], properties: ['font-size', 'font-weight'] },
  { name: 'from-price', selector: ':scope [data-from-price]', referenceSelector: ':scope > div:first-child > p', measure: 'text', compareBox: ['y', 'height'], properties: ['font-size', 'font-weight', 'line-height', 'color'] },
  { name: 'primary', selector: ':scope [data-registration-options-trigger]', referenceSelector: ':scope > button', compareBox: ['x', 'width', 'height'], properties: PRIMARY },
  { name: 'primary-icon', selector: ':scope [data-registration-options-trigger] > svg', referenceSelector: ':scope > button > svg', compareBox: ['width', 'height'], properties: ['color'] },
  { name: 'secondary1', selector: ':scope > div:last-child > div:first-child button', referenceSelector: ':scope > div:last-child > button:nth-child(1)', compareBox: ['height'], properties: SKIN },
  { name: 'secondary2', selector: ':scope > div:last-child > button:nth-of-type(1)', referenceSelector: ':scope > div:last-child > button:nth-child(2)', compareBox: ['height'], properties: SKIN },
  { name: 'secondary3', selector: ':scope > div:last-child > button:nth-of-type(2)', referenceSelector: ':scope > div:last-child > button:nth-child(3)', properties: [] },
];

export interface AsideVariant { id: string; frame: string; dark: boolean }
export const ASIDE_VARIANTS: AsideVariant[] = [
  { id: 'registration-sheet-aside-light', frame: 'sheet-desktop-dialog', dark: false },
  { id: 'registration-sheet-aside-dark', frame: 'sheet-desktop-dialog-dark', dark: true },
];

export function buildRegistrationSheetAsideEntry(v: AsideVariant, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = []): ManifestEntry {
  return {
    component: 'EventActionPanel',
    variant: v.id,
    viewport: { width: 1280, height: 800 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_ACTION_PANEL__ = ${JSON.stringify({ variant: 'aside', timeState: 'UPCOMING', hasPlace: true, canAddToCalendar: true, registration: REGISTRATION, fromPriceText: FROM_PRICE_TEXT, labels: LABELS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(v.dark),
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: `${FRAMES}${v.frame}.html`,
        referenceRoot: 'aside > div',
        liveRoot: '[role="region"]',
        referenceViewport: { width: 1280, height: 800 },
        properties: SKIN,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const asideEntryName = (v: AsideVariant): string => `event-action-panel:${v.id}:1280x800`;
export const registrationSheetAsideEntries = ASIDE_VARIANTS.map((v) => {
  const entry = buildRegistrationSheetAsideEntry(v, REGISTRATION_SHEET_ASIDE_LEDGERS[v.id] ?? []);
  registerManifestEntry(asideEntryName(v), entry);
  return entry;
});
