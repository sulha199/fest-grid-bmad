/**
 * Prototype parity for EventCard (the grid card): the real component against `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-mobile-2col.html`,
 * the first card of the 2-column grid at 390 px (177 px wide: 366 px content minus a 12 px gap, halved). The clock is frozen at 2026-10-01 in the entry so the
 * "happening now" status and the "s.d." date never depend on the day the check runs. No image loads in either render (the prototype's photos are remote, the live card has no poster).
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 */
import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-mobile-2col.html";
const ENTRY_FILE = "manifests/client-entries/event-card-grid-entry.ts";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // No webfonts in either render: the live side gets the same fallbacks as the prototype (see event-card-compact-prototype-parity.ts).
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:177px">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PROPS: Record<string, unknown> = {
  eventName: 'Festival Komedi Nusantara 2026 - Kategori Anak',
  startDate: '2026-09-16',
  endDate: '2026-11-11',
  locale: 'id',
  timezone: 'UTC',
  locationName: 'Ramayana Ballet Purawisata',
  categories: ['ARTS_AND_CULTURE'],
  highlight: 'Total Hadiah Rp 15 Juta',
  distanceKm: 2.4,
  isFavorited: true,
  labels: { statusHappeningNow: 'Berlangsung', tillLabel: 's.d.', favoriteToggle: 'Simpan Acara', categoryLabels: { ARTS_AND_CULTURE: 'Budaya' } },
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
const REF_BODY = ':scope > div:first-child';

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'card', selector: ':scope', referenceSelector: ':scope', properties: CONTAINER_PROPERTIES },
  { name: 'media', selector: ':scope [data-event-card-media]', referenceSelector: `${REF_BODY} > div:nth-child(1)`, properties: [...CONTAINER_PROPERTIES, 'border-bottom-width'] },
  { name: 'category', selector: ':scope [data-event-card-category-pill]', referenceSelector: `${REF_BODY} > div:nth-child(1) > span.absolute` },
  { name: 'favorite', selector: ':scope button[aria-pressed]', referenceSelector: `${REF_BODY} > div:nth-child(1) > button`, properties: [...CONTAINER_PROPERTIES, 'color'] },
  { name: 'status', selector: ':scope [data-event-card-status-badge]', referenceSelector: `${REF_BODY} > div:nth-child(2) > span:first-child` },
  { name: 'meta', selector: ':scope [data-event-card-meta]', referenceSelector: `${REF_BODY} > div:nth-child(2) > span.truncate`, measure: 'text' },
  { name: 'title', selector: ':scope h3', referenceSelector: ':scope h2', measure: 'text' },
  { name: 'venue', selector: ':scope h3 + div', referenceSelector: `${REF_BODY} > div:nth-child(4)` },
  { name: 'footer', selector: ':scope [data-event-card-footer]', referenceSelector: ':scope > div:last-child', properties: [...CONTAINER_PROPERTIES, 'border-top-width'] },
  { name: 'highlight', selector: ':scope [data-event-card-highlight]', referenceSelector: ':scope > div:last-child > div > span', measure: 'text' },
  { name: 'arrow', selector: ':scope [data-event-card-footer] > span[aria-hidden]', referenceSelector: ':scope > div:last-child > button', properties: [...CONTAINER_PROPERTIES, 'color'] },
];

/** Reasons of the ledger (every entry pins the live and the prototype value). */
const SHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` / `shadow-sm` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const TOKEN =
  "One unit of one channel: the app's pastel / `secondary` token colour against the prototype's hand-written hex (Who-wins rule 4, token rounding).";
const NOIMAGE =
  "Harness: neither render loads a photo (the prototype's are remote, the live card has no poster here). Behind a missing image the live card shows its cream `bg-muted` placeholder, the prototype its ink backdrop; with a real poster both are covered (rule 4).";
const SMALLTEXT =
  "Rule A-9 (frontend-ui.md, owner decision 2026-11-28): small text of a grid card is 10 px below 145 px and 12 px from there; this card is 177 px wide, so 12 px. The prototype's 9 and 10 px are under the 11 / 12 px floor. Boxes follow from the text size (rule 1, then rule 5).";
const TITLESIZE =
  "OPEN, owner decision needed: the card title is 14 px (`text-sm`, Story 0.45 / AD-27 container-query step, 16 px from 200 px); the prototype's is 12 px at two columns. No later decision covers the title size. Following the prototype makes a 2-column card shorter (about 7 px per title line pair).";
const TITLEPAD =
  "Markup: the live `<h3>` carries the 10 px side padding and 4 px bottom padding itself, the prototype puts them on a wrapper div around its `<h2>`. Same visible inset (rule 4).";
const FAVINK =
  "Rule: contrast. The saved heart is ink on the coral fill (11:1, token-contrast.test.ts); the prototype's white on #ff5a43 is 3.2:1, under 4.5:1 (Who-wins rule 1).";
const FAVTARGET =
  "OPEN, owner decision needed: the favorite square is 40 px (24 px icon and 8 px padding, as shipped with the neobrutalist card 2026-12-20); the prototype's is 28 px and the project's touch-target standard is 44 px. Which size wins is the owner's call.";
const FAVPAD =
  "Markup: the live square gets its size from 8 px padding around the 24 px heart icon; the prototype's 28 px box has no padding and centres a 12 px icon. The size itself is the open question on the box width and height (rule 4).";
const ARROWTOKEN =
  "Token: the footer arrow is `text-background` (cream, rgb 253,252,240) on the ink chip; the prototype's is pure white. Contrast stays above 15:1 (rule 4, token).";
const DERIVED =
  "Derived: positions and the card height follow from the 12 px text, the 14 px title and the larger favorite square recorded above (rule 5).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "card", property: "box.height", live: "304.25px", reference: "292.75px", reason: DERIVED },
  { anchor: "card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "media", property: "background-color", live: "rgb(243, 241, 226)", reference: "rgb(17, 17, 17)", reason: NOIMAGE },
  { anchor: "category", property: "box.width", live: "65.95px", reference: "54.48px", reason: SMALLTEXT },
  { anchor: "category", property: "box.height", live: "26.26px", reference: "23.36px", reason: SMALLTEXT },
  { anchor: "category", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 158, 199)", reason: TOKEN },
  { anchor: "category", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "category", property: "font-size", live: "12px", reference: "9px", reason: SMALLTEXT },
  { anchor: "category", property: "line-height", live: "16px", reference: "13.5px", reason: SMALLTEXT },
  { anchor: "favorite", property: "box.x", live: "127px", reference: "139px", reason: DERIVED },
  { anchor: "favorite", property: "box.width", status: 'open', live: "40px", reference: "28px", reason: FAVTARGET },
  { anchor: "favorite", property: "box.height", status: 'open', live: "40px", reference: "28px", reason: FAVTARGET },
  { anchor: "favorite", property: "padding-top", live: "8px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "padding-right", live: "8px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "padding-bottom", live: "8px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "padding-left", live: "8px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "favorite", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "favorite", property: "color", live: "rgb(17, 17, 17)", reference: "rgb(255, 255, 255)", reason: FAVINK },
  { anchor: "status", property: "box.width", live: "109.89px", reference: "89.77px", reason: SMALLTEXT },
  { anchor: "status", property: "box.height", live: "25.91px", reference: "23.06px", reason: SMALLTEXT },
  { anchor: "status", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "status", property: "font-size", live: "12px", reference: "9px", reason: SMALLTEXT },
  { anchor: "status", property: "line-height", live: "16px", reference: "13.5px", reason: SMALLTEXT },
  { anchor: "meta", property: "box.y", live: "172.75px", reference: "169.25px", reason: DERIVED },
  { anchor: "meta", property: "box.width", live: "144.5px", reference: "108.02px", reason: SMALLTEXT },
  { anchor: "meta", property: "box.height", live: "14px", reference: "12px", reason: SMALLTEXT },
  { anchor: "meta", property: "font-size", live: "12px", reference: "9px", reason: SMALLTEXT },
  { anchor: "meta", property: "line-height", live: "16px", reference: "13.5px", reason: SMALLTEXT },
  { anchor: "title", property: "box.y", live: "192.75px", reference: "187.75px", reason: DERIVED },
  { anchor: "title", property: "box.width", live: "112.06px", reference: "148.06px", reason: SMALLTEXT },
  { anchor: "title", property: "box.height", live: "54.5px", reference: "47px", reason: SMALLTEXT },
  { anchor: "title", property: "padding-right", live: "10px", reference: "0px", reason: TITLEPAD },
  { anchor: "title", property: "padding-bottom", live: "4px", reference: "0px", reason: TITLEPAD },
  { anchor: "title", property: "padding-left", live: "10px", reference: "0px", reason: TITLEPAD },
  { anchor: "title", property: "font-size", status: 'open', live: "14px", reference: "12px", reason: TITLESIZE },
  { anchor: "title", property: "line-height", status: 'open', live: "19.25px", reference: "16.5px", reason: TITLESIZE },
  { anchor: "venue", property: "box.y", live: "234.25px", reference: "223.75px", reason: DERIVED },
  { anchor: "venue", property: "box.height", live: "26px", reference: "25px", reason: SMALLTEXT },
  { anchor: "venue", property: "font-size", live: "12px", reference: "10px", reason: SMALLTEXT },
  { anchor: "venue", property: "line-height", live: "16px", reference: "15px", reason: SMALLTEXT },
  { anchor: "footer", property: "box.y", live: "260.25px", reference: "248.75px", reason: DERIVED },
  { anchor: "highlight", property: "box.x", live: "12px", reference: "29.25px", reason: DERIVED },
  { anchor: "highlight", property: "box.y", live: "275.25px", reference: "265.25px", reason: DERIVED },
  { anchor: "highlight", property: "box.width", live: "135.14px", reference: "112.63px", reason: SMALLTEXT },
  { anchor: "highlight", property: "box.height", live: "14px", reference: "11px", reason: SMALLTEXT },
  { anchor: "highlight", property: "font-size", live: "12px", reference: "10px", reason: SMALLTEXT },
  { anchor: "highlight", property: "line-height", live: "16px", reference: "15px", reason: SMALLTEXT },
  { anchor: "arrow", property: "box.y", live: "270.25px", reference: "258.75px", reason: DERIVED },
  { anchor: "arrow", property: "color", live: "rgb(253, 252, 240)", reference: "rgb(255, 255, 255)", reason: ARROWTOKEN },
];

export function buildEventCardGridParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "EventCard",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_CARD_GRID__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: '#eventGrid > article:first-child',
        liveRoot: '#root > article',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_CARD_GRID_ENTRY_NAME = 'event-card-grid:prototype-parity-mobile-2col:390x300';
export const gridCardEntry = buildEventCardGridParityEntry('mobile-2col');
registerManifestEntry(EVENT_CARD_GRID_ENTRY_NAME, gridCardEntry);
