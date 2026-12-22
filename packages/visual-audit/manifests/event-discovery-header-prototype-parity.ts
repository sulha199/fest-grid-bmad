/**
 * Prototype parity for the discovery header: the real `EventDiscoveryPanel` (drawer closed, two columns, phone width) against
 * `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-mobile-2col.html`, the `#topFloatingHeader` card.
 * Owner decisions 2026-12-21: the logo sits in the prototype's coral 40 px tile (no city // year line yet), the column toggle is 40 px and the filter bar
 * 34 px like the prototype, each with an invisible 44 px hit area; the icons are the prototype's solid Font Awesome glyphs (SolidIcon.tsx).
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-mobile-2col.html";
const ENTRY_FILE = "manifests/client-entries/event-discovery-header-entry.ts";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // No webfonts in either render: the live side gets the same fallback chain as the prototype.
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:390px;box-sizing:border-box;padding:8px 12px 0">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PROPS: Record<string, unknown> = {
  query: '',
  searchPlaceholder: 'Cari acara, venue, hadiah, atau penampil...',
  searchClearLabel: 'Hapus pencarian',
  showFiltersLabel: 'Filter',
  headerLabels: {
    filterBarSummary: 'Kategori, tipe, waktu, lokasi',
    columnsSwitchToOne: 'Mode 2 Kolom (Klik untuk 1 Kolom)',
    columnsSwitchToTwo: 'Mode 1 Kolom (Klik untuk 2 Kolom)',
  },
};

/** Compared on every anchor besides the box. Narrow it (`LAYOUT_PROPERTIES`) for a prototype that is not authoritative for colour and markup (A-8). */
const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const CONTAINER_PROPERTIES = [
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'box-shadow',
];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'root', selector: ':scope', referenceSelector: ':scope' },
  { name: 'logo-row', selector: ':scope > div.grid > div:first-child', referenceSelector: ':scope > div:first-child', compareBox: ['y', 'height'] },
  { name: 'logo-tile', selector: ':scope span.bg-secondary', referenceSelector: ':scope a > div:first-child', properties: [...CONTAINER_PROPERTIES] },
  { name: 'toggle-icon', selector: ':scope button[aria-label][title] > svg.md\\:hidden', referenceSelector: '#colToggleIcon', properties: ['color'] },
  { name: 'filter-icon', selector: ':scope [data-testid="filter-drawer-toggle"] > span > svg', referenceSelector: '#filterToggleBtn > div > i:first-child', properties: ['color'] },
  { name: 'filter-chevron', selector: ':scope [data-testid="filter-drawer-toggle"] > svg', referenceSelector: '#filterChevron', properties: ['color'] },
  { name: 'brand', selector: ':scope span.leading-none', referenceSelector: ':scope a span.block', measure: 'text' },
  { name: 'toggle', selector: ':scope button[aria-label][title]', referenceSelector: '#colToggleBtn' },
  { name: 'filter-bar', selector: ':scope [data-testid="filter-drawer-toggle"]', referenceSelector: '#filterToggleBtn' },
  { name: 'filter-label', selector: ':scope [data-testid="filter-drawer-toggle"] span.font-bold', referenceSelector: '#filterToggleBtn span.text-xs', measure: 'text' },
  { name: 'filter-summary', selector: ':scope [data-testid="filter-drawer-toggle"] span.truncate', referenceSelector: '#filterToggleBtn span.truncate', measure: 'text' },
];

/** Reasons of the ledger (every entry pins the live and the prototype value). */
const SHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` / `shadow-sm` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const TOKEN =
  "One unit of one channel: the app's `secondary` token colour (#FF5943) against the prototype's hand-written #FF5A43 (Who-wins rule 4, token rounding).";
const ROWBG =
  "Markup: the prototype paints its logo row white itself; the live row is transparent over the white `bg-card` of the header card, so the pixels are the same (rule 4).";
const ICONBTN =
  "Markup: the prototype's column button carries `font-bold` for a label it does not have (it holds only an icon); the live button has no text (rule 4).";
const BRANDCOPY =
  "Copy and an unbuilt line: the prototype shows its sample name 'AGENDA JOGJA' (122.64 px wide) with a city // year line under it, which lifts the name higher; the live header shows the product name 'FestDaily' alone. Owner decision 2026-12-21: no city // year line until the header knows a city.";
const SUMMARYTEXT =
  "Rule: text-size floor. The prototype's grey summary after 'Filter' is 11 px; the project's floor for small text outside badges is 12 px (frontend-ui.md, text sizes), so the live summary is 12 px. The wider text box and the half pixel of the bar height (34 against 34.5 px) follow from it (rules 1 and 5).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "root", property: "box.height", live: "98px", reference: "98.5px", reason: SUMMARYTEXT },
  { anchor: "root", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "logo-row", property: "background-color", live: "rgba(0, 0, 0, 0)", reference: "rgb(255, 255, 255)", reason: ROWBG },
  { anchor: "logo-tile", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "logo-tile", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "brand", property: "box.y", live: "23px", reference: "14.25px", reason: BRANDCOPY },
  { anchor: "brand", property: "box.width", live: "64.89px", reference: "122.64px", reason: BRANDCOPY },
  { anchor: "toggle", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "toggle", property: "font-weight", live: "400", reference: "700", reason: ICONBTN },
  { anchor: "filter-bar", property: "box.height", live: "34px", reference: "34.5px", reason: SUMMARYTEXT },
  { anchor: "filter-summary", property: "box.y", live: "73px", reference: "74px", reason: SUMMARYTEXT },
  { anchor: "filter-summary", property: "box.width", live: "146.08px", reference: "133.91px", reason: SUMMARYTEXT },
  { anchor: "filter-summary", property: "box.height", live: "14px", reference: "12px", reason: SUMMARYTEXT },
  { anchor: "filter-summary", property: "font-size", live: "12px", reference: "11px", reason: SUMMARYTEXT },
  { anchor: "filter-summary", property: "line-height", live: "16px", reference: "16.5px", reason: SUMMARYTEXT },
];

export function buildEventDiscoveryHeaderParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "EventDiscoveryPanel",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_DISCOVERY_HEADER__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: '#topFloatingHeader > div',
        liveRoot: '[data-testid="discovery-header"]',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_DISCOVERY_HEADER_ENTRY_NAME = 'event-discovery-panel:prototype-parity-mobile-2col-closed:390x300';
export const discoveryHeaderEntry = buildEventDiscoveryHeaderParityEntry('mobile-2col-closed');
registerManifestEntry(EVENT_DISCOVERY_HEADER_ENTRY_NAME, discoveryHeaderEntry);
