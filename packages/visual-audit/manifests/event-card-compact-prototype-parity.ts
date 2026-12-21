/**
 * Prototype parity for `EventCardCompact` in its related-events form (`showArrow`): the real component against the related-event card
 * of the owner's neobrutalism prototype, frame `neobrutalism/frames/detail-mobile.html` (section "Acara Lain dari Penyelenggara", 366 px
 * wide: a 390 px phone, `px-3` page padding).
 *
 * Re-pointed on 2026-12-21 (parity per frame): the first draft compared the card with the 2026-09-14 calendar-row prototype, which the
 * owner replaced by this one ("ubah event card compact agar seperti prototype"). Both renders use `vendor/tailwind.parity.generated.css`
 * (`pnpm --filter @festgrid/visual-audit build:vendor-parity-tailwind`). FontAwesome and Google Fonts are not loaded in either render,
 * so the prototype's `<i class="fa-...">` icons have no box and are not anchored; the live icons are measured only where the prototype
 * has a counterpart (the arrow square).
 *
 * To run it: `pnpm --filter @festgrid/visual-audit parity:report -- <COMPACT_ENTRY_NAME> --module=manifests/event-card-compact-prototype-parity.ts`.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html';
const ENTRY_FILE = 'manifests/client-entries/event-card-compact-entry.ts';
/** 390 px phone minus the page's `px-3` (12 px each side). */
const FRAME_WIDTH_PX = 366;

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // The app loads Space Grotesk / JetBrains Mono through `next/font` variables that do not exist here, and an unresolved `var()` makes the whole
    // `font-family` invalid (serif). Both renders have no webfonts (the prototype's Google Fonts request is answered empty), so the prototype
    // falls back to `sans-serif` / `monospace`; the same fallbacks are given to the live side so the text widths are comparable.
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:${FRAME_WIDTH_PX}px">${bodyHtml}</div></body></html>`;
}

/** What the card shows in the prototype frame (its own strings, so text never confounds geometry). */
const PROPS = {
  eventName: 'Festival Komedi Nusantara 2026 - Kategori Umum',
  isMainSchedule: true,
  locationName: 'Ramayana Ballet Purawisata',
  dateBoxMonth: 'Nov',
  dateBoxDay: '22',
  dateBoxTillLabel: '',
  eventStartDate: '2026-01-01',
  locale: 'id',
  timezone: 'UTC',
  showArrow: true,
};

const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const REF_ROW = ':scope > div.flex';
const REF_DATE = `${REF_ROW} > div.w-14`;
const REF_TEXT = `${REF_ROW} > div.flex-grow`;
const REF_ARROW = `${REF_ROW} > div.w-11`;
const LIVE_CONTENT = ':scope button.min-w-0 > span.flex-col';

/**
 * Boxes that hold no text of their own (the card, the date box, the arrow): the inherited `font-size` / `line-height` are the prototype's page
 * default (16/24) against the card's `text-xs`, markup of the two roots and not something a reader sees (Who-wins Q4), so they are not compared.
 * The card's own `display` / `gap` are not either: in the prototype an inner `div.flex` is the row, in the component the card itself is.
 */
const BOX_PROPERTIES = [
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'box-shadow',
];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'card', selector: ':scope', referenceSelector: ':scope', properties: BOX_PROPERTIES },
  { name: 'date-box', selector: '[data-event-card-date-box]', referenceSelector: REF_DATE, properties: [...BOX_PROPERTIES, 'display', 'flex-direction', 'row-gap'] },
  { name: 'date-month', selector: '[data-event-card-date-box-month]', referenceSelector: `${REF_DATE} > span:first-child` },
  { name: 'date-day', selector: '[data-event-card-date-box-day]', referenceSelector: `${REF_DATE} > span:nth-child(2)` },
  { name: 'title', selector: `${LIVE_CONTENT} .line-clamp-2`, referenceSelector: `${REF_TEXT} > h3` },
  // The live clamp span is the prototype's inner span (its `display` differs by markup: `-webkit-box` clamp vs plain block).
  { name: 'place', selector: `${LIVE_CONTENT} .line-clamp-1`, referenceSelector: `${REF_TEXT} > p > span`, properties: PROPERTIES.filter((p) => p !== 'display') },
  { name: 'arrow', selector: '[data-event-card-compact-arrow]', referenceSelector: REF_ARROW, properties: BOX_PROPERTIES },
];

// ---- The ledger: every remaining difference from the prototype, with its basis. -------------------------------------

const SHADOW_FORMAT =
  'Same offset and colour on both sides: the computed value of Tailwind\'s `shadow` lists its two empty ring layers first, the prototype\'s hand-written `box-shadow` does not. ' +
  'Markup of the two sides, not a visible difference (Who-wins rule 4).';
const TEXT_FLOOR =
  'frontend-ui.md text-size floor: no text under 11 px (the prototype\'s month pill is 9 px). The ink pill, its mono caps and its position are the prototype\'s; only the size is raised, ' +
  'and the pill\'s box (x, y, width, height) follows from the size (rule 1, then rule 5).';
const TOKEN_COLOUR =
  'Design tokens (apps/web globals.css): `--secondary` is #FF5A43 written as hsl (rounds to 255, 89, 67), and the month text is `text-background` (cream, inverted in dark mode) ' +
  'where the prototype hard-codes white. Token pair, contrast-checked in token-contrast.test.ts (rule 1).';
const DATE_BOX_TOP =
  'Owner feedback 2026-09-27 (calendar list row, EventCardMediaPrimitives.tsx): the date box keeps its own height at the top of the row (`self-start`) and does not stretch or centre when siblings grow; ' +
  'the prototype centres it in a row that is only as tall as its title. It is the shipped behaviour of the calendar row and the prototype does not override it for the related list (rule 2).';
const STATUS_ROW =
  'Undecided since 2026-12-21: the compact card shows the status badge (Story 1.i1j AC2: "Upcoming", "Now", ...) as the last line of its text column; the prototype\'s related card has none. ' +
  'It makes the live card 26 px taller. Asked to the owner: drop the badge from the related list, or keep it. The arrow\'s y follows (it is centred in the row).';
const NO_ICON_IN_PROTOTYPE =
  'Harness: FontAwesome is not loaded in the prototype render, so its pin `<i>` has no box and the text starts at the gap; the live pin is a 12 px SVG (Who-wins rule 4). The place text is 3 px further right here only.';

const FONT_STACK =
  'Same typeface on both sides: the app\'s Space Grotesk / JetBrains Mono come from `next/font` variables and the prototype\'s from Google Fonts; neither webfont loads in this harness, so both render the generic fallback ' +
  '(`sans-serif` / `monospace`). Only the written stack differs: the app\'s ends with `ui-sans-serif, system-ui` / `ui-monospace, SFMono-Regular` (apps/web/tailwind.config.ts), the prototype\'s with the bare generic family.';

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: 'date-month', property: 'font-family', live: 'monospace, ui-monospace, SFMono-Regular, monospace', reference: '"JetBrains Mono", monospace', reason: FONT_STACK },
  { anchor: 'date-day', property: 'font-family', live: 'monospace, ui-monospace, SFMono-Regular, monospace', reference: '"JetBrains Mono", monospace', reason: FONT_STACK },
  { anchor: 'title', property: 'font-family', live: 'sans-serif, ui-sans-serif, system-ui, sans-serif', reference: '"Space Grotesk", sans-serif', reason: FONT_STACK },
  { anchor: 'place', property: 'font-family', live: 'monospace, ui-monospace, SFMono-Regular, monospace', reference: '"JetBrains Mono", monospace', reason: FONT_STACK },
  { anchor: 'card', property: 'box.height', status: 'open', live: '116.5px', reference: '90.5px', reason: STATUS_ROW },
  { anchor: 'arrow', property: 'box.y', status: 'open', live: '36.25px', reference: '23.25px', reason: STATUS_ROW },
  { anchor: 'date-box', property: 'box.y', live: '16px', reference: '17.25px', reason: DATE_BOX_TOP },
  { anchor: 'card', property: 'box-shadow', live: 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px', reference: 'rgb(17, 17, 17) 4px 4px 0px 0px', reason: SHADOW_FORMAT },
  { anchor: 'date-box', property: 'box-shadow', live: 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px', reference: 'rgb(17, 17, 17) 2px 2px 0px 0px', reason: SHADOW_FORMAT },
  { anchor: 'arrow', property: 'box-shadow', live: 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px', reference: 'rgb(17, 17, 17) 2px 2px 0px 0px', reason: SHADOW_FORMAT },
  { anchor: 'date-box', property: 'background-color', live: 'rgb(255, 89, 67)', reference: 'rgb(255, 90, 67)', reason: TOKEN_COLOUR },
  { anchor: 'date-month', property: 'color', live: 'rgb(253, 252, 240)', reference: 'rgb(255, 255, 255)', reason: TOKEN_COLOUR },
  { anchor: 'date-month', property: 'font-size', live: '11px', reference: '9px', reason: TEXT_FLOOR },
  { anchor: 'date-month', property: 'line-height', live: '11px', reference: '9px', reason: TEXT_FLOOR },
  { anchor: 'date-month', property: 'box.width', live: '33.53px', reference: '29.56px', reason: TEXT_FLOOR },
  { anchor: 'date-month', property: 'box.height', live: '15px', reference: '13px', reason: TEXT_FLOOR },
  { anchor: 'date-month', property: 'box.x', live: '27.23px', reference: '29.22px', reason: TEXT_FLOOR },
  { anchor: 'date-month', property: 'box.y', live: '25.5px', reference: '27.75px', reason: TEXT_FLOOR },
  { anchor: 'place', property: 'box.x', live: '104px', reference: '101px', reason: NO_ICON_IN_PROTOTYPE },
  { anchor: 'place', property: 'box.width', live: '187.84px', reference: '187.2px', reason: NO_ICON_IN_PROTOTYPE },
];

export function buildCompactParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: 'EventCardCompact',
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_CARD_COMPACT__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: 'section:has(> h2:text-is("Acara Lain dari Penyelenggara")) > a',
        liveRoot: '[data-testid="event-card-compact"]',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const COMPACT_ENTRY_NAME = 'event-card-compact:prototype-parity-related-366:390x300';
export const compactRelatedEntry: ManifestEntry = buildCompactParityEntry('related-366');
// Registered since 2026-12-21: green with a ledger (14 accepted, 2 open, each with its basis).
registerManifestEntry(COMPACT_ENTRY_NAME, compactRelatedEntry);
