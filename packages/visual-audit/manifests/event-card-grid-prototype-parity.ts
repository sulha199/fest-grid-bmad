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
    // No webfonts in either render: the live side gets the same fallback chain as the prototype (`'JetBrains Mono', monospace`; a bare `monospace` makes Chrome pick another face, 2 px taller text boxes). See event-card-compact-prototype-parity.ts.
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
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
  highlightKind: 'PRIZE',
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
  { name: 'venue-icon', selector: ':scope [data-event-card-venue-icon]', referenceSelector: `${REF_BODY} > div:nth-child(4) > i`, properties: ['color'] },
  { name: 'footer', selector: ':scope [data-event-card-footer]', referenceSelector: ':scope > div:last-child', properties: [...CONTAINER_PROPERTIES, 'border-top-width'] },
  { name: 'highlight-icon', selector: ':scope [data-event-card-highlight-icon]', referenceSelector: ':scope > div:last-child > div > i', properties: ['color'] },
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
const TITLEPAD =
  "Markup: the live `<h3>` carries the 10 px side padding and 4 px bottom padding itself, the prototype puts them on a wrapper div around its `<h2>`. Same visible inset (rule 4).";
const PINCOLOR =
  "Token: the venue pin and the footer icon are `text-destructive` (#D81313); the prototype's #E04A3F is kept as an icon colour only and never a per-screen hex (frontend-ui.md, theme tokens). Same hue family, the shape is now the prototype's solid location-dot.";
const FAVPAD =
  "Markup: the live square gets its 28 px from 6 px padding and a 2 px border around the 12 px heart (owner decision 2026-12-21: the prototype's 28 px, over the 44 px standard; an invisible `after:` square keeps a 44 px hit area); the prototype's box is a 28 px flex box without padding (rule 4).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "favorite", property: "padding-top", live: "6px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "padding-right", live: "6px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "padding-bottom", live: "6px", reference: "0px", reason: FAVPAD },
  { anchor: "favorite", property: "padding-left", live: "6px", reference: "0px", reason: FAVPAD },
  { anchor: "card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "media", property: "background-color", live: "rgb(243, 241, 226)", reference: "rgb(17, 17, 17)", reason: NOIMAGE },
  { anchor: "category", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 158, 199)", reason: TOKEN },
  { anchor: "category", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "favorite", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "favorite", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "status", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "title", property: "padding-right", live: "10px", reference: "0px", reason: TITLEPAD },
  { anchor: "title", property: "padding-bottom", live: "4px", reference: "0px", reason: TITLEPAD },
  { anchor: "title", property: "padding-left", live: "10px", reference: "0px", reason: TITLEPAD },
  { anchor: "highlight-icon", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: PINCOLOR },
  { anchor: "venue-icon", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: PINCOLOR },
];

export function buildEventCardGridParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER, props: Record<string, unknown> = PROPS): ManifestEntry {
  return {
    component: "EventCard",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_CARD_GRID__ = ${JSON.stringify({ props })};`,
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

// Story 11.14: the dummy-date label state. No prototype frame shows it (owner, 2026-12-23: the placement is the contract), so this entry renders the SAME frame with the
// flagged props and records, as accepted, the differences that are the state itself: the label text on the meta line (the label replaces the date part) and the pill word.
// `startDate`/`endDate` stay as in the frame so the plain date line is not what the line shows.
const DUMMY_DATE_PROPS: Record<string, unknown> = {
  ...PROPS,
  dummyDate: { stage: 'registration', day: '2026-11-11', lastDay: '2026-11-11' },
  labels: { ...(PROPS.labels as object), statusUpcoming: 'Akan Datang' },
};
const DUMMYPILL =
  "Live-only state (owner decision 2026-12-23, Story 11.14, `EVENT-CARD-DESIGN.md` decision 5): no prototype frame shows a flagged dummy date. While the label shows, the status pill says 'Akan Datang' in the neutral `default` variant (white, no countdown), not the frame's yellow 'Berlangsung', so its box and fill differ from the frame. Accepted by the owner's decision; no new colour pair.";
const DUMMYMETA =
  "Live-only state (owner decision 2026-12-23, Story 11.14, `EVENT-CARD-DESIGN.md` decision 5): no prototype frame shows a flagged dummy date. The label 'Daftar s/d 11 Nov' replaces the date part of the mono line, so the text run is wider than the frame's 's.d. 11 Nov'. The line is cut by the CSS ellipsis like today, the distance first. Accepted by the owner's placement; never a widened tolerance.";
export const DUMMY_DATE_LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  ...LEDGER,
  { anchor: "status", property: "box.width", status: 'accepted', live: "79.77px", reference: "89.77px", reason: DUMMYPILL },
  { anchor: "status", property: "background-color", status: 'accepted', live: "rgb(255, 255, 255)", reference: "rgb(255, 222, 89)", reason: DUMMYPILL },
  { anchor: "meta", property: "box.width", status: 'accepted', live: "140.41px", reference: "108.02px", reason: DUMMYMETA },
];
export const EVENT_CARD_GRID_DUMMY_ENTRY_NAME = 'event-card-grid:prototype-parity-mobile-2col-dummy-date:390x300';
export const gridCardDummyDateEntry = buildEventCardGridParityEntry('mobile-2col-dummy-date', DUMMY_DATE_LEDGER, DUMMY_DATE_PROPS);
registerManifestEntry(EVENT_CARD_GRID_DUMMY_ENTRY_NAME, gridCardDummyDateEntry);

// Story 11.33 part B (AC B5): the month-date state. No prototype frame shows it, so this entry renders the SAME frame with a `month` row (two months after the frozen clock of
// 2026-10-01: December, so the pill says "Akan Datang") and records, as accepted, the differences that are the state itself. The ledger values below are the measured ones.
const MONTH_DATE_PROPS: Record<string, unknown> = {
  ...PROPS,
  monthDate: { stage: 'event', month: '2026-12-01', lastDay: '2026-12-31' },
  labels: { ...(PROPS.labels as object), statusUpcoming: 'Akan Datang', statusThisMonth: 'Bulan ini', statusEnded: 'Berakhir' },
};
const MONTHPILL =
  "Live-only state (owner decision 2026-12-24, Story 11.33 part B, Q-f): no prototype frame shows a month-only date. Before its month the status pill says 'Akan Datang' in the neutral `default` variant (white, no countdown), not the frame's yellow 'Berlangsung', so its box and fill differ from the frame. Accepted by the owner's decision; no new colour pair.";
const MONTHMETA =
  "Live-only state (Story 11.33 part B, AC B1, owner decision 2026-12-24): no prototype frame shows a month-only date. The line 'Des 2026 · tgl menyusul' replaces the date part of the mono line and the distance follows it, so the text run is wider than the frame's 's.d. 11 Nov'. The line is cut by the CSS ellipsis like today (width measured in the browser at 175, 160 and 140 px by 'grid card month-date line'); never a widened tolerance.";
export const MONTH_DATE_LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  ...LEDGER,
  { anchor: "status", property: "box.width", status: 'accepted', live: "79.77px", reference: "89.77px", reason: MONTHPILL },
  { anchor: "status", property: "background-color", status: 'accepted', live: "rgb(255, 255, 255)", reference: "rgb(255, 222, 89)", reason: MONTHPILL },
  { anchor: "meta", property: "box.width", status: 'accepted', live: "172.81px", reference: "108.02px", reason: MONTHMETA },
];
export const EVENT_CARD_GRID_MONTH_ENTRY_NAME = 'event-card-grid:prototype-parity-mobile-2col-month-date:390x300';
export const gridCardMonthDateEntry = buildEventCardGridParityEntry('mobile-2col-month-date', MONTH_DATE_LEDGER, MONTH_DATE_PROPS);
registerManifestEntry(EVENT_CARD_GRID_MONTH_ENTRY_NAME, gridCardMonthDateEntry);
