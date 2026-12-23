/**
 * Prototype parity for the event-detail action bar against the OWNER prototype (neobrutalism frame `detail-mobile`,
 * `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html`, the fixed bar at the bottom),
 * the real `EventActionPanel` (`variant="bar"`). The older `event-action-bar-prototype-parity.ts` compares the same
 * component to the `registration-cta` prototype; this one is the neobrutalism look the owner asked for on 2026-12-20.
 *
 * It replaced the registration-cta C3 frame (stacked bar, old prototype) on 2026-12-21: owner decision "Satu baris seperti prototype".
 * Run:
 *   pnpm --filter @festgrid/visual-audit parity:report -- event-action-panel:bar-neobrutalism-mobile-live-row:390x300
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html';
const ENTRY_FILE = 'manifests/client-entries/event-action-panel-entry.ts';

/** The prototype's own strings (Indonesian), so a text difference never confounds geometry or style. */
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

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:390px">${bodyHtml}</div></body></html>`;
}

const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'bar', selector: ':scope', referenceSelector: ':scope', properties: ['border-top-width', 'background-color', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom'] },
  { name: 'status', selector: ':scope > p', referenceSelector: ':scope > div > div:first-child > span:last-child', compareBox: ['x', 'y', 'height'], properties: ['font-size', 'font-weight', 'line-height', 'color', 'column-gap'] },
  { name: 'status-dot', selector: ':scope > p > span[aria-hidden="true"]', referenceSelector: ':scope > div > div:first-child > span:last-child > span:first-child', properties: ['background-color', 'border-top-width', 'border-top-left-radius'] },
  { name: 'status-text', selector: ':scope > p > span:last-child', referenceSelector: ':scope > div > div:first-child > span:last-child', measure: 'text', compareBox: ['y', 'height'], properties: [] },
  { name: 'primary', selector: ':scope a[target]', referenceSelector: '#bottomCtaBtn', properties: [...PROPERTIES, 'letter-spacing', 'text-transform'] },
  { name: 'primary-label', selector: ':scope a[target] > span:first-child', referenceSelector: '#bottomCtaBtn', measure: 'text', compareBox: ['y', 'height'], properties: [] },
  { name: 'primary-icon', selector: ':scope a[target] > svg', referenceSelector: '#bottomCtaBtn > i', compareBox: ['width', 'height'], properties: ['color'] },
];

/** Reasons of the ledger (every entry pins the live and the prototype value). */
const TOKEN =
  'The bar fill is the theme token --cta-bar (#902218, apps/web globals.css, owner decision 2026-12-20), the prototype hard-codes #8F261E: a 4-6 unit channel difference, the token wins (Who-wins table, rule 2).';
const CAPTION =
  'The prototype stacks a small "STATUS PENDAFTARAN" caption above the status line, which pushes the line 7.5 px down. The caption belongs to the Register bar (Story 12.5a, `RegistrationStatusBlock`, built at 12 px); this Directions entry has no registration, so ' +
  'the live bar shows the status line alone, vertically centred (owner decision 2026-12-21, one row like the prototype).';
const COPY =
  'The prototype primary reads "DAFTAR SEKARANG" with an arrow-right, the live primary is the Directions CTA "PETUNJUK ARAH" (Story 12.5 AC 18, the LIVE state): a shorter label, so the button is narrower and starts further right. ' +
  'Derived from the copy; the root causes (padding, font, weight, case) are pinned.';
const SHADOW =
  'Same hard 4px 4px ink shadow on both sides; the live computed value only lists the two empty ring layers of Tailwind\'s box-shadow variables before it. A format difference, not a visual one.';
const ICON =
  'The live primary ends in the external-link glyph (Font Awesome solid, 12 px tall, 12 px wide: it opens Google Maps in a new tab), the prototype in arrow-right (10.81 px wide). Same 12 px size, different glyph, by purpose.';

export const ACTION_BAR_NEO_LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: 'bar', property: 'background-color', live: 'rgb(144, 34, 24)', reference: 'rgb(143, 38, 30)', reason: TOKEN },
  { anchor: 'status', property: 'box.y', live: '28px', reference: '35.5px', reason: CAPTION },
  { anchor: 'status-dot', property: 'box.y', live: '31px', reference: '38.5px', reason: CAPTION },
  { anchor: 'status-text', property: 'box.y', live: '29px', reference: '36.5px', reason: CAPTION },
  { anchor: 'primary', property: 'box.x', live: '203.86px', reference: '186.23px', reason: COPY },
  { anchor: 'primary', property: 'box.width', live: '170.14px', reference: '187.77px', reason: COPY },
  { anchor: 'primary', property: 'box-shadow', live: 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px', reference: 'rgb(17, 17, 17) 4px 4px 0px 0px', reason: SHADOW },
  { anchor: 'primary-icon', property: 'box.width', live: '12px', reference: '10.81px', reason: ICON },
];

export function buildActionBarNeobrutalismParityEntry(
  id: string,
  acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = ACTION_BAR_NEO_LEDGER,
  extraAnchors: PrototypeParityRule['anchors'] = [],
): ManifestEntry {
  return {
    component: 'EventActionPanel',
    variant: `bar-neobrutalism-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_ACTION_PANEL__ = ${JSON.stringify({ timeState: 'LIVE', hasPlace: true, canAddToCalendar: false, statusLine: 'Terbuka s.d. 11 Nov', labels: LABELS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: 'div.fixed.bottom-0.inset-x-0',
        liveRoot: '[role="region"]',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: [...ANCHORS, ...extraAnchors],
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_ACTION_BAR_NEO_ENTRY_NAME = 'event-action-panel:bar-neobrutalism-mobile-live-row:390x300';
export const actionBarNeobrutalismEntry = buildActionBarNeobrutalismParityEntry('mobile-live-row');
registerManifestEntry(EVENT_ACTION_BAR_NEO_ENTRY_NAME, actionBarNeobrutalismEntry);

/**
 * Story 12.5a: the Register state against the same prototype bar. The owner's decision of 2026-12-23 (after the screenshots of the real app)
 * replaced the prototype's one row (status left, button right) with a stacked bar: a full-width two-line button (the label, then the host) and
 * the calendar control, no registration status on the bar. So the layout differs by decision; what is compared is the bar's skin and the
 * call to action's skin (fill, border, radius, shadow, font).
 */
const REGISTRATION = {
  optionId: 'ro_00000000-0000-4000-8000-000000000001',
  buttonLabel: 'Daftar Sekarang',
  hostText: 'Membuka tiket.contoh.example',
  caution: null,
  lowConfidence: null,
  status: null,
};

const REGISTER_ANCHORS: PrototypeParityRule['anchors'] = [
  ANCHORS[0]!,
  { name: 'primary', selector: ':scope a[target]', referenceSelector: '#bottomCtaBtn', properties: [...PROPERTIES, 'text-transform'] },
  { name: 'primary-label', selector: ':scope a[target] > span:first-child > span', referenceSelector: '#bottomCtaBtn', measure: 'text', compareBox: ['height'], properties: [] },
  { name: 'primary-icon', selector: ':scope a[target] > span:first-child > svg', referenceSelector: '#bottomCtaBtn > i', compareBox: ['width', 'height'], properties: ['color'] },
];

const STACKED =
  'Owner decision 2026-12-23 (Story 12.5a, after the screenshots of the real app): the one row of the prototype does not fit a phone with the status and the host, so the Register bar is stacked: a full-width two-line button (label, host 4 px below) beside the calendar control, at least 44 px tall, no status on the bar.';
const STACKED_PAD =
  'The stacked bar keeps the 10 px top and bottom padding of the app\'s stacked bar (Story 12.5), so the two-line button grows the bar only to 72 px (owner decision 2026-12-23, stacked bar).';
const REGISTER_ICON =
  'The live button ends in the external-link glyph (it opens in a new tab), the prototype in arrow-right: same 12 px size, different glyph, by purpose.';

export const ACTION_BAR_REGISTER_LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: 'bar', property: 'box.height', live: '72px', reference: '70px', reason: STACKED },
  { anchor: 'bar', property: 'background-color', live: 'rgb(144, 34, 24)', reference: 'rgb(143, 38, 30)', reason: TOKEN },
  { anchor: 'bar', property: 'padding-top', live: '10px', reference: '14px', reason: STACKED_PAD },
  { anchor: 'bar', property: 'padding-bottom', live: '10px', reference: '14px', reason: STACKED_PAD },
  { anchor: 'primary', property: 'box.x', live: '16px', reference: '186.23px', reason: STACKED },
  { anchor: 'primary', property: 'box.y', live: '12px', reference: '16px', reason: STACKED },
  { anchor: 'primary', property: 'box.width', live: '306px', reference: '187.77px', reason: STACKED },
  { anchor: 'primary', property: 'box.height', live: '50px', reference: '40px', reason: STACKED },
  { anchor: 'primary', property: 'display', live: 'inline-flex', reference: 'flex', reason: STACKED },
  { anchor: 'primary', property: 'flex-direction', live: 'column', reference: 'row', reason: STACKED },
  { anchor: 'primary', property: 'column-gap', live: '4px', reference: '8px', reason: STACKED },
  { anchor: 'primary', property: 'row-gap', live: '4px', reference: '8px', reason: STACKED },
  { anchor: 'primary', property: 'padding-top', live: '8px', reference: '10px', reason: STACKED },
  { anchor: 'primary', property: 'padding-bottom', live: '8px', reference: '10px', reason: STACKED },
  { anchor: 'primary', property: 'box-shadow', live: 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px', reference: 'rgb(17, 17, 17) 4px 4px 0px 0px', reason: SHADOW },
  { anchor: 'primary-icon', property: 'box.width', live: '12px', reference: '10.81px', reason: REGISTER_ICON },
];

export const EVENT_ACTION_BAR_REGISTER_ENTRY_NAME = 'event-action-panel:bar-neobrutalism-mobile-register:390x300';
export const actionBarRegisterEntry: ManifestEntry = (() => {
  const entry = buildActionBarNeobrutalismParityEntry('mobile-register', ACTION_BAR_REGISTER_LEDGER);
  return {
    ...entry,
    render: {
      ...(entry.render as Extract<ManifestEntry['render'], { kind: 'client-bundle' }>),
      beforeScript: `window.__EVENT_ACTION_PANEL__ = ${JSON.stringify({ timeState: 'UPCOMING', hasPlace: true, canAddToCalendar: true, registration: REGISTRATION, labels: LABELS })};`,
    },
    rules: entry.rules.map((r) => (r.kind === 'prototype-parity' ? { ...r, anchors: REGISTER_ANCHORS } : r)),
  };
})();
registerManifestEntry(EVENT_ACTION_BAR_REGISTER_ENTRY_NAME, actionBarRegisterEntry);
