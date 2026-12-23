/**
 * Prototype parity for the page body of EventDetailView: the About card, the hashtag row and the "Informasi & Berkas" tiles of the real component against
 * `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html` (the whole `<main>`). The title block, schedule and sources have their own
 * entries; here only the blocks that live inside EventDetailView are anchored.
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 */
import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html";
const ENTRY_FILE = "manifests/client-entries/event-detail-body-entry.ts";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // No webfonts in either render: the live side gets the same fallbacks as the prototype (see event-card-compact-prototype-parity.ts).
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}` +
    // The prototype's <main> is 390 wide with px-3 and pt-24: give the live root the same box so the boxes are comparable.
    `#root{box-sizing:border-box;padding:96px 12px 0}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:390px">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PROPS: Record<string, unknown> = {
  eventName: 'Festival Komedi Nusantara 2026 - Kategori Anak',
  description: 'Lomba komedi kategori anak (usia 10-16 tahun) dalam rangka penyelenggaraan Festival Komedi Nusantara 2026. Acara ini bertujuan melestarikan seni komedi tradisional kepada generasi muda.',
  hashtags: ['Seni&Budaya', 'Keluarga&Anak', 'Kompetisi', 'Festival'],
  links: [
    { id: 'l1', label: 'Kontak Info', host: null },
    { id: 'l2', label: 'Panduan', host: null },
    { id: 'l3', label: 'Denah Lokasi', host: null },
    { id: 'l4', label: 'Brosur PDF', host: null },
  ],
  schedules: [],
  location: 'Yogyakarta',
  hasEventLocation: true,
  categories: [{ label: 'Kompetisi Budaya', value: 'kompetisi-budaya' }],
  locale: 'id-ID',
  labels: {
    aboutHeading: 'Tentang Acara',
    informationHeading: 'Informasi & Berkas',
    hashtagsListAriaLabel: 'Tagar',
    categoriesAndTypesAriaLabel: 'Kategori dan jenis',
    linkOpensNewTabLabel: 'membuka tab baru',
    linkFallbackLabel: 'Tautan acara',
    scheduleHeading: 'Tahapan Pelaksanaan',
    noSchedulesLabel: '',
    sourcesHeading: 'Postingan Instagram Terkait',
  },
};

/** Compared on every anchor besides the box. Narrow it (`LAYOUT_PROPERTIES`) for a prototype that is not authoritative for colour and markup (A-8). */
const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const ABOUT = ':scope article > section:first-of-type > div';
const REF_ABOUT = ':scope div.p-5.rounded-lg';
const INFO = ':scope article > section:has(> ul)';
const REF_INFO = ':scope div.mb-8';
const CONTAINER_PROPERTIES = [
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'box-shadow',
];

function tileAnchors(n: number): PrototypeParityRule['anchors'] {
  return [
    { name: `tile${n}`, selector: `${INFO} ul > li:nth-child(${n}) > a`, referenceSelector: `${REF_INFO} div.grid > a:nth-child(${n})`, properties: [...CONTAINER_PROPERTIES, 'display', 'column-gap', 'color'] },
    { name: `tile${n}-icon`, selector: `${INFO} ul > li:nth-child(${n}) > a > span:first-child`, referenceSelector: `${REF_INFO} div.grid > a:nth-child(${n}) > div`, properties: CONTAINER_PROPERTIES },
    { name: `tile${n}-label`, selector: `${INFO} ul > li:nth-child(${n}) > a > span:nth-child(2)`, referenceSelector: `${REF_INFO} div.grid > a:nth-child(${n}) > span`, measure: 'text' },
  ];
}

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'root', selector: ':scope', referenceSelector: ':scope', properties: [] },
  { name: 'about-card', selector: ABOUT, referenceSelector: REF_ABOUT, properties: CONTAINER_PROPERTIES },
  { name: 'about-dot', selector: `${ABOUT} h2 > span`, referenceSelector: `${REF_ABOUT} > div > span.rounded-full`, properties: CONTAINER_PROPERTIES },
  { name: 'about-heading', selector: `${ABOUT} h2`, referenceSelector: `${REF_ABOUT} > div > span.font-mono-brutal`, measure: 'text' },
  { name: 'about-text', selector: `${ABOUT} p`, referenceSelector: `${REF_ABOUT} > p`, measure: 'text' },
  { name: 'hashtag1', selector: ':scope article ul[aria-label="Tagar"] li:nth-child(1) > span', referenceSelector: ':scope div.mt-3\\.5 > span:nth-child(1)' },
  { name: 'hashtag4', selector: ':scope article ul[aria-label="Tagar"] li:nth-child(4) > span', referenceSelector: ':scope div.mt-3\\.5 > span:nth-child(4)' },
  { name: 'info-dot', selector: `${INFO} h2 > span`, referenceSelector: `${REF_INFO} h3 > span`, properties: CONTAINER_PROPERTIES },
  { name: 'info-heading', selector: `${INFO} h2`, referenceSelector: `${REF_INFO} h3`, measure: 'text' },
  ...tileAnchors(1),
  ...tileAnchors(4),
];

/** Reasons of the ledger (every entry pins the live and the prototype value). */
const SHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const TOKEN =
  "One unit of one channel: the app's `secondary` token colour against the prototype's hand-written #ff5a43 (Who-wins rule 4, token rounding).";
const ROOTH =
  "Markup: the prototype's `<main>` also holds the title block, the schedule, the sources and the related events; the live root here holds only the blocks of this entry (the schedule and sources have no data in this render). Compared in their own entries (rule 5).";
const TEXTCOLOR =
  "Token: the About text uses the ink `text-foreground` (rgb 17,17,17); the prototype's neutral-800 (38,38,38) is not a project token. Contrast is higher (rule 4, token).";
const PREWRAP =
  "Markup: the live About text is `whitespace-pre-wrap` (the stored description keeps its line breaks); the prototype's paragraph collapses white space, so its widest line box is about 4 px different. Same words and wrap (rule 4).";
const HEADFLEX =
  "Markup: the live heading is a flex row (dot and text as items, 8 px gap); the prototype's label is a block span next to a separate dot. Same visible row (rule 4).";
const BLOCKIFY =
  "Markup: the live hashtag is an inline-block span inside a list item; the prototype's is a flex item of the tag row (blockified). Same visible box (rule 4).";
const SUBPX =
  "Sub-pixel text metrics (under 0.5 px wide, 1 px high) of the glyph box of the same mono fallback font: the live heading is a flex row, so its text box rounds differently (rule 4).";
const TITLEROW =
  "Derived: the hashtags follow the title block. The prototype's badge row is taller (the registration status chip, Epic 12, not built, pushes the place chip to a second row, see the title block entry), so the tags start lower (rule 5).";
const DERIVEDY =
  "Derived: everything below the hashtags moves by 26 px = the 34 px of the prototype's taller badge row (status chip, Epic 12, not built) minus the 8 px that the live hashtag rows are taller (12 px row gap, so a clickable tag's 44 px hit area does not overlap its neighbours; the prototype's gap is 6 px) (rule 5).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "root", property: "box.height", live: "705.5px", reference: "1826.5px", reason: ROOTH },
  { anchor: "about-card", property: "box.y", live: "305.5px", reference: "331.5px", reason: DERIVEDY },
  { anchor: "about-card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "about-dot", property: "box.y", live: "330.75px", reference: "356.75px", reason: DERIVEDY },
  { anchor: "about-dot", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "about-heading", property: "box.y", live: "328.5px", reference: "354.5px", reason: DERIVEDY },
  { anchor: "about-heading", property: "box.width", live: "93.25px", reference: "92.95px", reason: SUBPX },
  { anchor: "about-heading", property: "box.height", live: "13px", reference: "14px", reason: SUBPX },
  { anchor: "about-heading", property: "display", live: "flex", reference: "block", reason: HEADFLEX },
  { anchor: "about-heading", property: "column-gap", live: "8px", reference: "normal", reason: HEADFLEX },
  { anchor: "about-heading", property: "row-gap", live: "8px", reference: "normal", reason: HEADFLEX },
  { anchor: "about-text", property: "box.y", live: "357px", reference: "383px", reason: DERIVEDY },
  { anchor: "about-text", property: "box.width", live: "310.53px", reference: "306.64px", reason: PREWRAP },
  { anchor: "about-text", property: "color", live: "rgb(17, 17, 17)", reference: "rgb(38, 38, 38)", reason: TEXTCOLOR },
  { anchor: "hashtag1", property: "box.y", live: "218.5px", reference: "252.5px", reason: TITLEROW },
  { anchor: "hashtag1", property: "box.width", live: "103.48px", reference: "103.2px", reason: SUBPX },
  { anchor: "hashtag1", property: "display", live: "inline-block", reference: "block", reason: BLOCKIFY },
  { anchor: "hashtag4", property: "box.y", live: "257px", reference: "283px", reason: TITLEROW },
  { anchor: "hashtag4", property: "display", live: "inline-block", reference: "block", reason: BLOCKIFY },
  { anchor: "info-dot", property: "box.y", live: "495.25px", reference: "521.25px", reason: DERIVEDY },
  { anchor: "info-dot", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "info-heading", property: "box.y", live: "492px", reference: "518px", reason: DERIVEDY },
  { anchor: "info-heading", property: "box.width", live: "129.11px", reference: "128.7px", reason: SUBPX },
  { anchor: "info-heading", property: "box.height", live: "13px", reference: "14px", reason: SUBPX },
  { anchor: "tile1", property: "box.y", live: "519.5px", reference: "545.5px", reason: DERIVEDY },
  { anchor: "tile1", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "tile1-icon", property: "box.y", live: "533.5px", reference: "559.5px", reason: DERIVEDY },
  { anchor: "tile1-label", property: "box.y", live: "540.5px", reference: "566.5px", reason: DERIVEDY },
  { anchor: "tile4", property: "box.y", live: "585.5px", reference: "611.5px", reason: DERIVEDY },
  { anchor: "tile4", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "tile4-icon", property: "box.y", live: "599.5px", reference: "625.5px", reason: DERIVEDY },
  { anchor: "tile4-label", property: "box.y", live: "606.5px", reference: "632.5px", reason: DERIVEDY },
];

export function buildEventDetailBodyParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "EventDetailView",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_DETAIL_BODY__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: 'main',
        liveRoot: '#root',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_DETAIL_BODY_ENTRY_NAME = 'event-detail-body:prototype-parity-detail-mobile:390x300';
export const detailBodyEntry = buildEventDetailBodyParityEntry('detail-mobile');
registerManifestEntry(EVENT_DETAIL_BODY_ENTRY_NAME, detailBodyEntry);
