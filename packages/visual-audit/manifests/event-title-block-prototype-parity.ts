/**
 * Prototype parity for EventTitleBlock: the real component against `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html`, the title block (badge row, `<h1>`).
 *
 * Registered 2026-12-21. Owner decision of the same day ("Ikuti prototype penuh"): the badge row (category and type tiles, then the place as a white ink-bordered chip) sits above the title; rule Z7 (plain-text place) is withdrawn for the detail page.
 * The category tile took the prototype's tilt (`rotate-1`) and its letter-spacing; the hashtag row and the registration status chip are not part of this component.
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html";
const ENTRY_FILE = "manifests/client-entries/event-title-block-entry.ts";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // No webfonts in either render: the live side gets the same fallbacks as the prototype (see event-card-compact-prototype-parity.ts).
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:366px">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PROPS: Record<string, unknown> = {
  eventName: 'Festival Komedi Nusantara 2026 - Kategori Anak',
  place: 'Yogyakarta',
  categories: [{ label: 'Kompetisi Budaya', value: 'kompetisi-budaya' }],
  types: [],
  categoriesAndTypesAriaLabel: 'Kategori dan jenis',
  placeLabels: { mapTrustLabel: 'Membuka Google Maps', newTabLabel: 'terbuka di tab baru' },
};

/** Compared on every anchor besides the box. Narrow it (`LAYOUT_PROPERTIES`) for a prototype that is not authoritative for colour and markup (A-8). */
const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'root', selector: ':scope', referenceSelector: ':scope', properties: [] },
  // The place: live a map link chip with a pin (owner 2026-12-23; was a plain text line, decision Z7), the prototype a white chip.
  { name: 'place', selector: ':scope a', referenceSelector: ':scope > div:first-child span.bg-white' },
  { name: 'title', selector: ':scope h1', referenceSelector: ':scope h1' },
  // The category tile: live under the title, the prototype above it.
  { name: 'category', selector: ':scope ul li span', referenceSelector: ':scope span.bg-\\[\\#ff9ec7\\]' },
];

/** Reasons of the ledger (every entry pins the live and the prototype value). */
const SHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow-sm` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const TOKEN =
  "One unit of one channel: the app's `pastel-pink` token against the prototype's hand-written #ff9ec7 (Who-wins rule 4, token rounding).";
const BLOCKIFY =
  "Markup: the live tile is an inline-block span inside a list item; the prototype's is a flex item of the badge row (blockified). Same visible box (rule 4).";
const SUBPX =
  "Sub-pixel (0.36 px) on the rotated bounding box of a tile with identical classes, text and fallback font; the rotation (rotate-1, as the prototype) widens the measured box and the two roots lay the text out at a different x (rule 4).";
const ROOTH =
  "Markup: the prototype's frame includes the hashtag row under the title; in the app that row belongs to the page body (EventDetailView), not to EventTitleBlock. Hashtags are compared in their own frame; the status chip row (Epic 12) is not built (rule 5).";
const PLACEMARK =
  "Markup: the live place chip is an `inline-flex` paragraph with a 4 px gap and an SVG pin; the prototype's is a block span with an inline FontAwesome icon (not loaded in the harness). Same visible chip (rule 4).";
const STATUSROW =
  "Derived: the prototype's badge row starts with the registration status chip (Epic 12, not built), which pushes the place chip to a second row and moves the category tile right; without it the tile and the place chip share the first row, so the title starts higher (rule 5).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "root", property: "box.height", live: "106.5px", reference: "211.5px", reason: ROOTH },
  { anchor: "place", property: "box.x", live: "137.97px", reference: "0px", reason: STATUSROW },
  { anchor: "title", property: "box.y", live: "40.5px", reference: "76.5px", reason: STATUSROW },
  { anchor: "category", property: "box.width", live: "130.45px", reference: "130.09px", reason: SUBPX },
  { anchor: "category", property: "display", live: "inline-block", reference: "block", reason: BLOCKIFY },
  { anchor: "category", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 158, 199)", reason: TOKEN },
  { anchor: "category", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "place", property: "box.y", live: "0.25px", reference: "36.5px", reason: STATUSROW },
  { anchor: "place", property: "display", live: "flex", reference: "block", reason: PLACEMARK },
  { anchor: "place", property: "column-gap", live: "4px", reference: "normal", reason: PLACEMARK },
  { anchor: "place", property: "row-gap", live: "4px", reference: "normal", reason: PLACEMARK },
  { anchor: "category", property: "box.x", live: "-0.24px", reference: "169.51px", reason: STATUSROW },
];

export function buildEventTitleBlockParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "EventTitleBlock",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_TITLE_BLOCK__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: 'div.mb-6:has(> h1)',
        liveRoot: '#root > header',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_TITLE_BLOCK_ENTRY_NAME = 'event-title-block:prototype-parity-detail-mobile:390x300';
export const titleBlockEntry = buildEventTitleBlockParityEntry('detail-mobile');
registerManifestEntry(EVENT_TITLE_BLOCK_ENTRY_NAME, titleBlockEntry);
