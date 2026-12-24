/**
 * Prototype parity for the "Pilih pendaftaran (N)" call to action of the bar (Story 12.6 Part A): the real `EventActionPanel` (`variant="bar"`,
 * a registration with three options) against the neobrutalism frames `sheet-phone-bar` and `sheet-phone-bar-dark`
 * (`design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/`, the fixed bar `#phoneBottomBar`). It reuses the harness entry of
 * `event-action-bar-neobrutalism-prototype-parity.ts` (the same component), so no second entry file was scaffolded for this family.
 * Run: pnpm --filter @festgrid/visual-audit parity:report -- event-action-panel:registration-sheet-bar-light:390x300
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import { REGISTRATION_SHEET_BAR_LEDGERS } from './registration-sheet-bar-ledgers.js';

const FRAMES = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/';
const ENTRY_FILE = 'manifests/client-entries/event-action-panel-entry.ts';

const LABELS = {
  actionRegionLabel: 'Aksi acara',
  actionBarLoadingLabel: 'Memuat aksi acara',
  actionFavoriteLabel: 'Simpan ke favorit',
  actionCalendarLabel: 'Tambah ke kalender',
  actionShareLabel: 'Bagikan',
  addToCalendarButtonLabel: 'Tambah ke kalender',
  directionsButtonLabel: 'Petunjuk arah',
  directionsTrustLine: 'Membuka Google Maps',
  linkOpensNewTabLabel: '(terbuka di tab baru)',
  eventEndedLabel: 'Selesai',
};

/** Three fictional options; the bar shows only the count button (no host, caution or low-confidence line, Story 12.6 default). */
const REGISTRATION = {
  optionCount: 3,
  optionsButtonLabel: 'Pilih pendaftaran (3)',
  optionId: 'ro_00000000-0000-4000-8000-000000000001',
  buttonLabel: 'Daftar Sekarang',
  hostText: 'Membuka daftar.contoh.id',
  caution: null,
  lowConfidence: null,
  status: null,
};

function documentTemplate(dark: boolean, width: number) {
  return (bodyHtml: string): string =>
    `<!doctype html><html${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:${width}px">${bodyHtml}</div></body></html>`;
}

const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'bar', selector: ':scope', referenceSelector: ':scope', properties: ['border-top-width', 'background-color', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom'] },
  { name: 'status', selector: ':scope [data-no-status-on-the-bar]', referenceSelector: ':scope > div:first-child', properties: [] },
  { name: 'primary', selector: ':scope [data-registration-options-trigger]', referenceSelector: ':scope > button', properties: [...PROPERTIES, 'text-transform'] },
  { name: 'primary-label', selector: ':scope [data-registration-options-trigger] > span', referenceSelector: ':scope > button', measure: 'text', compareBox: ['y', 'height'], properties: [] },
  { name: 'primary-icon', selector: ':scope [data-registration-options-trigger] > svg', referenceSelector: ':scope > button > svg', compareBox: ['width', 'height'], properties: ['color'] },
];

export interface BarVariant {
  id: string;
  frame: string;
  dark: boolean;
  /** The popup's bar: the dialog is 512 px wide (`max-w-lg`), the page is 1280 px and the bar is shown with `lg:flex` (it overrides `lg:hidden`). */
  popup?: boolean;
}
export const BAR_VARIANTS: BarVariant[] = [
  { id: 'registration-sheet-bar-light', frame: 'sheet-phone-bar', dark: false },
  { id: 'registration-sheet-bar-dark', frame: 'sheet-phone-bar-dark', dark: true },
  { id: 'registration-sheet-popup-bar-light', frame: 'sheet-popup', dark: false, popup: true },
];

export function buildRegistrationSheetBarEntry(v: BarVariant, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = []): ManifestEntry {
  return {
    component: 'EventActionPanel',
    variant: v.id,
    viewport: v.popup ? { width: 1280, height: 800 } : { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_ACTION_PANEL__ = ${JSON.stringify({ timeState: 'UPCOMING', hasPlace: true, canAddToCalendar: true, registration: REGISTRATION, labels: LABELS, ...(v.popup ? { className: 'lg:flex' } : {}) })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(v.dark, v.popup ? 508 : 390),
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: `${FRAMES}${v.frame}.html`,
        referenceRoot: v.popup ? '#eventPopupOverlay > div > div:last-child' : '#phoneBottomBar',
        liveRoot: '[role="region"]',
        referenceViewport: v.popup ? { width: 1280, height: 800 } : { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const barEntryName = (v: BarVariant): string => `event-action-panel:${v.id}:${v.popup ? '1280x800' : '390x300'}`;
export const registrationSheetBarEntries = BAR_VARIANTS.map((v) => {
  const entry = buildRegistrationSheetBarEntry(v, REGISTRATION_SHEET_BAR_LEDGERS[v.id] ?? []);
  registerManifestEntry(barEntryName(v), entry);
  return entry;
});
