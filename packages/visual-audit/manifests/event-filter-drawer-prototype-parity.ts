/**
 * Prototype parity for the discovery header's filter drawer: the real `EventDiscoveryPanel` with the drawer open (phone width) against
 * `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-filter-drawer-open.html` and `grid-filter-category-active.html`
 * (the `#topFloatingHeader` card: yellow bar, search box, Reset button, pastel category chips, coral active badge).
 * Owner decisions 2026-12-22: the categories are pastel chips (all/none or several, with a ring on the chosen ones), the other filters stay buttons in the
 * same neobrutalist style; the badge, the Reset button and the column toast are built; a filter change shows no toast (the prototype has none).
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`. The header itself (drawer closed) is `event-discovery-header-prototype-parity.ts`.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const FRAMES_DIR = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames';
const ENTRY_FILE = 'manifests/client-entries/event-discovery-header-entry.ts';

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:390px;box-sizing:border-box;padding:8px 12px 0">${bodyHtml}</div></body></html>`;
}

/** The prototype's own strings, so text never confounds geometry. */
const PROPS: Record<string, unknown> = {
  query: '',
  searchPlaceholder: 'Cari acara, venue, hadiah, atau penampil...',
  searchClearLabel: 'Hapus pencarian',
  showFiltersLabel: 'Filter',
  headerLabels: {
    filterBarSummary: 'Kategori, tanggal, jarak',
    columnsSwitchToOne: 'Mode 2 Kolom (Klik untuk 1 Kolom)',
    columnsSwitchToTwo: 'Mode 1 Kolom (Klik untuk 2 Kolom)',
    resetFilters: 'Reset',
    activeFilters: (count: number) => `${count} filter aktif`,
  },
  categories: [
    { value: 'ARTS_AND_CULTURE', label: 'Seni & Budaya' },
    { value: 'MUSIC', label: 'Musik & Konser' },
    { value: 'SPORTS_AND_FITNESS', label: 'Kompetisi' },
    { value: 'FOOD_AND_DRINK', label: 'Pameran & Kuliner' },
  ],
};

const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const CHIP = (n: number) => ({
  name: `chip-${n}`,
  selector: `:scope [role="group"] button:nth-of-type(${n})`,
  referenceSelector: `#categoryChips > button:nth-of-type(${n})`,
});

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'drawer', selector: ':scope > div:nth-of-type(2)', referenceSelector: '#filterDrawer', properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'background-color'] },
  { name: 'search-input', selector: ':scope input[type="text"]', referenceSelector: '#searchInput', properties: [...PROPERTIES] },
  { name: 'search-icon', selector: ':scope svg.left-3', referenceSelector: ':scope i.fa-magnifying-glass', properties: ['color'] },
  { name: 'category-label', selector: ':scope [role="group"] > span', referenceSelector: 'span.block.mb-1\\.5', measure: 'text', properties: ['font-size', 'font-weight', 'color', 'text-transform'] },
  { ...CHIP(1), properties: [...PROPERTIES] },
  { ...CHIP(2), properties: [...PROPERTIES] },
  { ...CHIP(3), properties: [...PROPERTIES] },
  { ...CHIP(4), properties: [...PROPERTIES] },
  { ...CHIP(5), properties: [...PROPERTIES] },
];

const ACTIVE_ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'badge', selector: '[data-testid="filter-active-badge"]', referenceSelector: '#filterActiveIndicator', properties: [...PROPERTIES] },
  { name: 'reset', selector: '[data-testid="filter-reset"]', referenceSelector: '#resetFilterBtn', properties: [...PROPERTIES, 'text-transform'] },
];

/** Reasons of the ledgers (every entry pins the live and the prototype value). */
const SUBPX =
  "The prototype's header rows have half-pixel heights (its 11 px summary line is 16.5 px tall; the live summary is 12 px, the text floor, see the header manifest), so everything under the filter bar sits 0.5 to 0.75 px lower there than on live's whole-pixel rows (Who-wins rules 1 and 5).";
const SEARCH44 =
  "Rule: 44 px touch target (frontend-ui.md). A text field cannot carry an invisible hit area like the buttons, so the live search box is 44 px tall against the prototype's 36 px (owner decision 2026-12-22, rule 1).";
const DERIVED =
  "Follows from the taller search box (44 against 36 px, owner decision 2026-12-22): everything under it, and the Reset button centred beside it, sits lower or wider on live; the cause is pinned on the search box (Who-wins rule 5, derived).";
const DRAWERH =
  "The live drawer is taller for three pinned reasons: the search box is 8 px taller (44 against 36 px), the category caption is 11 px (floor) against 10 px, and the live-only Types filter button keeps its own row below the chips (the prototype has no Types filter; owner decision 2026-12-22: the other filters stay as buttons in the same style).";
const SEARCHMARK =
  "Markup: the live search box is a flex input with 44 px of right padding that keeps the clear-search button clear of the text; the prototype's input is inline-block with 12 px of padding and has no clear button (Who-wins rule 4).";
const MUTED =
  "Token: the live colour is the `muted-foreground` token (#404040); the prototype's neutral-500 (#737373) is a hand-written grey that is not a token, so the token wins (Who-wins rule 2).";
const LABEL11 =
  "Rule: text-size floor. The prototype's category caption is 10 px mono; the project's floor for caps captions is 11 px (frontend-ui.md), so the live caption is 11 px, and its box is wider and 1 px taller (rules 1 and 5).";
const SHADOWFMT =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow-sm` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const PASTEL =
  "One unit of one channel: the app's pastel token colour against the prototype's hand-written hex (Who-wins rule 4, token rounding).";
const RING =
  "The prototype adds `ring-2 ring-black scale-105` to the chosen chip, but its own hand-written `box-shadow` rule wins over the ring (same property), so there only the 5 % growth shows. Live keeps the ink ring next to the growth so the chosen state is not shown by size alone (rule 1, frontend-ui.md: no state by one signal).";
const BADGETOKEN =
  "Token: the badge and Reset fill is the app's `destructive` colour (#D81313): white text on it is 5.2:1, on the prototype's hand-written #E04A3F only 4.0:1, below the 4.5:1 that small text needs. The prototype's coral red stays an icon colour (token-contrast ratchet; Who-wins rule 2).";
const BADGEFLOOR =
  "Rule: text-size floor. The prototype's badge number is 10 px mono; the project's floor for badge text is 11 px (frontend-ui.md), so the live badge is 11 px and its box is a little wider and taller; its position follows (rules 1 and 5).";
const RESETFLOOR =
  "Rule: text-size floor. The prototype's Reset text is 11 px mono; the floor for small text outside badges is 12 px (frontend-ui.md), so the live button is 12 px, a little wider, and its line box is 0.5 px shorter (rules 1 and 5).";

const LEDGER_OPEN: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "drawer", property: "box.y", live: "96px", reference: "96.5px", reason: SUBPX },
  { anchor: "drawer", property: "box.height", live: "192.5px", reference: "131px", reason: DRAWERH },
  { anchor: "search-input", property: "box.y", live: "112px", reference: "112.5px", reason: SUBPX },
  { anchor: "search-input", property: "box.height", live: "44px", reference: "36px", reason: SEARCH44 },
  { anchor: "search-input", property: "display", live: "flex", reference: "inline-block", reason: SEARCHMARK },
  { anchor: "search-input", property: "padding-right", live: "44px", reference: "12px", reason: SEARCHMARK },
  { anchor: "search-icon", property: "box.y", live: "128px", reference: "124.5px", reason: DERIVED },
  { anchor: "search-icon", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "category-label", property: "box.y", live: "169px", reference: "161.5px", reason: DERIVED },
  { anchor: "category-label", property: "box.width", live: "92.41px", reference: "84px", reason: LABEL11 },
  { anchor: "category-label", property: "box.height", live: "14px", reference: "13px", reason: LABEL11 },
  { anchor: "category-label", property: "font-size", live: "11px", reference: "10px", reason: LABEL11 },
  { anchor: "category-label", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "chip-1", property: "box.y", live: "190.5px", reference: "181.5px", reason: DERIVED },
  { anchor: "chip-1", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-2", property: "box.y", live: "190.5px", reference: "181.5px", reason: DERIVED },
  { anchor: "chip-2", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 158, 199)", reason: PASTEL },
  { anchor: "chip-2", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-3", property: "box.y", live: "190.5px", reference: "181.5px", reason: DERIVED },
  { anchor: "chip-3", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-4", property: "box.y", live: "190.5px", reference: "181.5px", reason: DERIVED },
  { anchor: "chip-4", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-5", property: "box.y", live: "190.5px", reference: "181.5px", reason: DERIVED },
  { anchor: "chip-5", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(92, 225, 166)", reason: PASTEL },
  { anchor: "chip-5", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
];

const LEDGER_ACTIVE: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "drawer", property: "box.y", live: "96px", reference: "96.5px", reason: SUBPX },
  { anchor: "drawer", property: "box.height", live: "192.5px", reference: "131.5px", reason: DRAWERH },
  { anchor: "search-input", property: "box.y", live: "112px", reference: "112.75px", reason: SUBPX },
  { anchor: "search-input", property: "box.width", live: "261.98px", reference: "265px", reason: DERIVED },
  { anchor: "search-input", property: "box.height", live: "44px", reference: "36px", reason: SEARCH44 },
  { anchor: "search-input", property: "display", live: "flex", reference: "inline-block", reason: SEARCHMARK },
  { anchor: "search-input", property: "padding-right", live: "44px", reference: "12px", reason: SEARCHMARK },
  { anchor: "search-icon", property: "box.y", live: "128px", reference: "124.75px", reason: DERIVED },
  { anchor: "search-icon", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "category-label", property: "box.y", live: "169px", reference: "162px", reason: DERIVED },
  { anchor: "category-label", property: "box.width", live: "92.41px", reference: "84px", reason: LABEL11 },
  { anchor: "category-label", property: "box.height", live: "14px", reference: "13px", reason: LABEL11 },
  { anchor: "category-label", property: "font-size", live: "11px", reference: "10px", reason: LABEL11 },
  { anchor: "category-label", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "chip-1", property: "box.y", live: "190.5px", reference: "182px", reason: DERIVED },
  { anchor: "chip-1", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-2", property: "box.y", live: "190.5px", reference: "182px", reason: DERIVED },
  { anchor: "chip-2", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 158, 199)", reason: PASTEL },
  { anchor: "chip-2", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-3", property: "box.y", live: "189.8px", reference: "181.3px", reason: DERIVED },
  { anchor: "chip-3", property: "box-shadow", live: "rgb(255, 255, 255) 0px 0px 0px 0px, rgb(17, 17, 17) 0px 0px 0px 2px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: RING },
  { anchor: "chip-4", property: "box.y", live: "190.5px", reference: "182px", reason: DERIVED },
  { anchor: "chip-4", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "chip-5", property: "box.y", live: "190.5px", reference: "182px", reason: DERIVED },
  { anchor: "chip-5", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(92, 225, 166)", reason: PASTEL },
  { anchor: "chip-5", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "badge", property: "box.x", live: "204.77px", reference: "194.48px", reason: BADGEFLOOR },
  { anchor: "badge", property: "box.y", live: "72.13px", reference: "73px", reason: BADGEFLOOR },
  { anchor: "badge", property: "box.width", live: "20.61px", reference: "20px", reason: BADGEFLOOR },
  { anchor: "badge", property: "box.height", live: "15.75px", reference: "14.5px", reason: BADGEFLOOR },
  { anchor: "badge", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: BADGETOKEN },
  { anchor: "badge", property: "font-size", live: "11px", reference: "10px", reason: BADGEFLOOR },
  { anchor: "badge", property: "line-height", live: "13.75px", reference: "12.5px", reason: BADGEFLOOR },
  { anchor: "reset", property: "box.x", live: "285.98px", reference: "289px", reason: RESETFLOOR },
  { anchor: "reset", property: "box.y", live: "116px", reference: "112.5px", reason: DERIVED },
  { anchor: "reset", property: "box.width", live: "64.02px", reference: "61px", reason: RESETFLOOR },
  { anchor: "reset", property: "box.height", live: "36px", reference: "36.5px", reason: RESETFLOOR },
  { anchor: "reset", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: BADGETOKEN },
  { anchor: "reset", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "reset", property: "font-size", live: "12px", reference: "11px", reason: RESETFLOOR },
  { anchor: "reset", property: "line-height", live: "16px", reference: "16.5px", reason: RESETFLOOR },
];

export interface DrawerFrame {
  id: string;
  prototype: string;
  searchParams: string;
  anchors: PrototypeParityRule['anchors'];
  acceptedDeviations?: PrototypeParityRule['acceptedDeviations'];
}

export const DRAWER_OPEN_FRAME: DrawerFrame = { id: 'mobile-drawer-open', prototype: `${FRAMES_DIR}/grid-filter-drawer-open.html`, searchParams: '', anchors: [], acceptedDeviations: LEDGER_OPEN };
export const CATEGORY_ACTIVE_FRAME: DrawerFrame = { id: 'mobile-category-active', prototype: `${FRAMES_DIR}/grid-filter-category-active.html`, searchParams: 'categories=MUSIC', anchors: ACTIVE_ANCHORS, acceptedDeviations: LEDGER_ACTIVE };

export function buildFilterDrawerParityEntry(frame: DrawerFrame): ManifestEntry {
  return {
    component: 'EventDiscoveryPanel',
    variant: `prototype-parity-${frame.id}`,
    viewport: { width: 390, height: 900 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_DISCOVERY_HEADER__ = ${JSON.stringify({ props: PROPS, searchParams: frame.searchParams, openDrawer: true })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: frame.prototype,
        referenceRoot: '#topFloatingHeader > div',
        liveRoot: '[data-testid="discovery-header"]',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: [...ANCHORS, ...frame.anchors],
        acceptedDeviations: frame.acceptedDeviations ?? [],
      },
    ],
  };
}

export const FILTER_DRAWER_OPEN_ENTRY_NAME = 'event-discovery-panel:prototype-parity-mobile-drawer-open:390x900';
export const FILTER_CATEGORY_ACTIVE_ENTRY_NAME = 'event-discovery-panel:prototype-parity-mobile-category-active:390x900';
export const filterDrawerOpenEntry = buildFilterDrawerParityEntry(DRAWER_OPEN_FRAME);
export const filterCategoryActiveEntry = buildFilterDrawerParityEntry(CATEGORY_ACTIVE_FRAME);
registerManifestEntry(FILTER_DRAWER_OPEN_ENTRY_NAME, filterDrawerOpenEntry);
registerManifestEntry(FILTER_CATEGORY_ACTIVE_ENTRY_NAME, filterCategoryActiveEntry);
