/**
 * Prototype parity for EventSourcePosts: the real component against `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html`, section "Postingan Instagram Terkait".
 *
 * Draft 2026-12-21; owner decisions of the same day: one compact row per post like the prototype (avatar tile with the "IG" tag, name and badge, date; the poster button and the
 * link square at the right), the thumbnail is the account's profile picture with the platform tag. Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 * Not built (no data on the live side): the caption snippet line and the per-post topic label ("Info Teknis"); the prototype's expanded embed is not compared (hidden by default there too).
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html";
const ENTRY_FILE = "manifests/client-entries/event-source-posts-entry.ts";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // No webfonts in either render: the live side gets the same fallbacks as the prototype (see event-card-compact-prototype-parity.ts).
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:366px">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PROPS: Record<string, unknown> = {
  sourcePosts: [
    {
      postId: 'p1', isPrimary: true, postedAt: '2026-10-27T05:00:00Z', originalPostUrl: 'https://instagram.com/p/example-1',
      account: { accountId: 'a1', platform: 'instagram', username: 'akun_kreatif_contoh', displayName: '@akun_kreatif_contoh', profileImageUrl: null },
      coauthors: [],
    },
    {
      postId: 'p2', isPrimary: false, postedAt: '2026-11-02T05:00:00Z', originalPostUrl: 'https://instagram.com/p/example-2',
      account: { accountId: 'a2', platform: 'instagram', username: 'akun_wisata_contoh', displayName: '@akun_wisata_contoh', profileImageUrl: null },
      coauthors: [],
    },
  ],
  // Owner revision 2026-12-24: the hashtag chips sit under the header, above the first card (the prototype's own four tags).
  hashtags: ['Seni&Budaya', 'Keluarga&Anak', 'Kompetisi', 'Festival'],
  media: { eventName: 'Festival Komedi Nusantara 2026' },
  labels: {
    sourcesHeading: 'Postingan Instagram Terkait',
    sourcePostsPrimaryLabel: 'Poster Utama',
    viewPosterButton: 'Lihat Poster',
    hidePosterButton: 'Sembunyikan Poster',
    viewOriginalPostLabel: 'Buka di Instagram (Tab Baru)',
    viewSourceLabel: 'Buka sumber',
    publishedLabel: 'Diposting',
    today: 'Hari ini', tomorrow: 'Besok', yesterday: 'Kemarin',
    coauthorsListAriaLabel: 'Kolaborator',
    hashtagsListAriaLabel: 'Tagar',
  },
  locale: 'id-ID',
};

/** Compared on every anchor besides the box. Narrow it (`LAYOUT_PROPERTIES`) for a prototype that is not authoritative for colour and markup (A-8). */
const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const REF_LIST = ':scope > div.space-y-3\\.5';
const live = (n: number) => `:scope ol > li:nth-child(${n})`;
const ref = (n: number) => `${REF_LIST} > div:nth-child(${n})`;
/** The prototype's visible header row of a card (the hidden expandable embed below repeats the name, badge and buttons). */
const refHead = (n: number) => `${ref(n)} > div:first-child`;
const CONTAINER_PROPERTIES = [
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'box-shadow',
];

function cardAnchors(n: number, tag: string): PrototypeParityRule['anchors'] {
  return [
    { name: `${tag}-card`, selector: live(n), referenceSelector: ref(n), properties: CONTAINER_PROPERTIES },
    { name: `${tag}-avatar`, selector: `${live(n)} span.relative`, referenceSelector: `${refHead(n)} div.relative`, properties: CONTAINER_PROPERTIES },
    { name: `${tag}-tag`, selector: `${live(n)} span.relative > span`, referenceSelector: `${refHead(n)} div.relative > div` },
    { name: `${tag}-name`, selector: `${live(n)} span.font-bold.text-foreground`, referenceSelector: `${refHead(n)} span.truncate`, measure: 'text' },
    { name: `${tag}-date`, selector: `${live(n)} span.text-muted-foreground`, referenceSelector: `${refHead(n)} span.block`, measure: 'text' },
    { name: `${tag}-poster`, selector: `${live(n)} button`, referenceSelector: `${refHead(n)} button`, properties: [...CONTAINER_PROPERTIES, 'color'] },
    { name: `${tag}-link`, selector: `${live(n)} a`, referenceSelector: `${refHead(n)} a`, properties: [...CONTAINER_PROPERTIES, 'color'] },
  ];
}

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'root', selector: ':scope', referenceSelector: ':scope', properties: ['padding-top', 'border-top-width'] },
  { name: 'heading-tile', selector: ':scope h2 > span', referenceSelector: ':scope h2 > span', properties: CONTAINER_PROPERTIES },
  { name: 'heading', selector: ':scope h2', referenceSelector: ':scope h2', measure: 'text', properties: [] },
  { name: 'count', selector: ':scope > div:first-child > span', referenceSelector: ':scope > div:first-child > span' },
  // Owner revision 2026-12-24: the hashtag row moved here from under the title.
  { name: 'hashtags', selector: ':scope ul[aria-label="Tagar"]', referenceSelector: ':scope > div.mb-3\\.5', properties: ['display', 'column-gap', 'row-gap'] },
  { name: 'hashtag1', selector: ':scope ul[aria-label="Tagar"] li:nth-child(1) > span', referenceSelector: ':scope > div.mb-3\\.5 > span:nth-child(1)' },
  { name: 'hashtag4', selector: ':scope ul[aria-label="Tagar"] li:nth-child(4) > span', referenceSelector: ':scope > div.mb-3\\.5 > span:nth-child(4)' },
  { name: 'primary-badge', selector: `${live(1)} span.bg-brand`, referenceSelector: `${refHead(1)} span.bg-\\[\\#ffde59\\]` },
  ...cardAnchors(1, 'first'),
  ...cardAnchors(2, 'second'),
];

/** Reasons of the ledger (one per kind of difference; every entry pins the live and the prototype value). */
const SHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup of the two sides, not a visible difference (Who-wins rule 4).";
const TOKEN =
  "One unit of one channel: the app's `secondary` token colour against the prototype's hand-written hex (Who-wins rule 4, token rounding).";
const HEADING =
  "Markup: the prototype's `<h2>` is text-xs with a 16 px line box and holds the icon tile; the live heading is the label text only (a heading's name is its text, PB7 test), so its box is the 14 px glyph line at a 1 px different y. The visible row is the same (rule 4).";
const CARDPAD =
  "Markup: the live card (`li`) carries the 14 px padding itself, the prototype puts it on the inner header row of an `overflow-hidden` card (the expandable embed below needs the bare edge). Same visible inset (rule 4).";
const TAGTEXT =
  "frontend-ui.md text-size floor: no text under 11 px (the prototype's IG tag on the thumbnail is 8 px). Position, mono bold and corner are the prototype's; the tag's box follows from the larger text (rule 1, then rule 5).";
const TAGCOLOR =
  "Rule: contrast. White on the prototype's #e04a3f is 4.0:1, under the 4.5:1 minimum for 11 px text; the live tag uses red-700 (6.5:1 with white) (Who-wins rule 1).";
const BADGETEXT =
  "frontend-ui.md text-size floor: the prototype's 'Poster Utama' badge is 9 px; the live badge is 11 px with a 16 px line, so its box is larger. Colours, border and mono caps are the prototype's (rule 1, then rule 5).";
const DATECOLOR =
  "Token: the date uses `text-muted-foreground` (rgb 64,64,64, 9:1 on the card); the prototype's neutral-500 (115,115,115) is not a project token and is only 4.7:1. Contrast is higher (rule 4, token).";
const DATETEXT =
  "frontend-ui.md text-size floor: the prototype's date is 10 px with a 15 px line; the live date is 11 px with a 16 px line (rule 1).";
const DATEFMT =
  "Data format: the live date comes from `formatShortEventDateTime`, which leaves the year out inside the current year ('27 OKT'); the prototype's text is the fixed string '27 OKT 2026'. The font, case and colour are compared on their own rows.";
const TARGET =
  "Rule: 44 px touch target (owner decision 2026-12-18, rule 1): the poster button and the link square are 44 px high (the prototype's are 28 and 32 px). The poster button is the prototype's yellow pill with the image and chevron icons; its word is the accessible name on phones. Width, padding and position follow (rule 1, then rule 5).";
const ONLYPRIMARY =
  "Decision (Story 11.25, AD-16 Rule 7): only the primary source row expands to the poster; non-primary posts show the link only. The prototype's second row repeats the poster button (rule 2).";
const DERIVED =
  "Derived: positions and heights follow from the differences recorded above (no caption line in the live row because no data feeds it, 44 px buttons, 11 px text, one year-less date) and from the card order; no property of its own differs (rule 5).";

const HASHROW =
  "Owner revision 2026-12-24 (hashtags under the Sources header). Derived: the live row gap is 12 px, the prototype's 6 px (a clickable tag has a 44 px hit area that must not overlap its neighbour), so the wrapped tags sit lower and the row is taller (rule 5).";
const HASHSUBPX =
  "Sub-pixel (0.28 px) on a tag with identical classes and text; the two roots lay the text out at a different x (rule 4).";
const HASHBLOCK =
  "Markup: the live tag is an inline-block span inside a list item; the prototype's is a flex item of the tag row (blockified). Same visible box (rule 4).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "hashtags", property: "box.y", live: "64.5px", reference: "66.5px", reason: DERIVED },
  { anchor: "hashtags", property: "box.height", live: "65px", reference: "55px", reason: HASHROW },
  { anchor: "hashtags", property: "row-gap", live: "12px", reference: "6px", reason: HASHROW },
  { anchor: "hashtag1", property: "box.width", live: "103.48px", reference: "103.2px", reason: HASHSUBPX },
  { anchor: "hashtag1", property: "display", live: "inline-block", reference: "block", reason: HASHBLOCK },
  { anchor: "hashtag4", property: "box.y", live: "105px", reference: "97px", reason: HASHROW },
  { anchor: "hashtag4", property: "display", live: "inline-block", reference: "block", reason: HASHBLOCK },
  { anchor: "root", property: "box.height", live: "331.5px", reference: "366.5px", reason: DERIVED },
  { anchor: "heading", property: "box.y", live: "31.25px", reference: "30.25px", reason: HEADING },
  { anchor: "heading", property: "box.width", live: "211.27px", reference: "210.61px", reason: HEADING },
  { anchor: "heading", property: "box.height", live: "14px", reference: "16px", reason: HEADING },
  { anchor: "count", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "count", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "primary-badge", property: "box.y", live: "181.5px", reference: "173.5px", reason: DERIVED },
  { anchor: "primary-badge", property: "box.width", live: "93.48px", reference: "78.81px", reason: BADGETEXT },
  { anchor: "primary-badge", property: "box.height", live: "22px", reference: "19.5px", reason: BADGETEXT },
  { anchor: "primary-badge", property: "font-size", live: "11px", reference: "9px", reason: BADGETEXT },
  { anchor: "primary-badge", property: "line-height", live: "16px", reference: "13.5px", reason: BADGETEXT },
  { anchor: "first-card", property: "box.y", live: "143.5px", reference: "135.5px", reason: DERIVED },
  { anchor: "first-card", property: "box.height", live: "94px", reference: "108.5px", reason: DERIVED },
  { anchor: "first-card", property: "padding-top", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "first-card", property: "padding-right", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "first-card", property: "padding-bottom", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "first-card", property: "padding-left", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "first-card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "first-avatar", property: "box.y", live: "166.5px", reference: "165.75px", reason: DERIVED },
  { anchor: "first-tag", property: "box.x", live: "40.75px", reference: "44.39px", reason: DERIVED },
  { anchor: "first-tag", property: "box.y", live: "196.5px", reference: "199.75px", reason: DERIVED },
  { anchor: "first-tag", property: "box.width", live: "21.25px", reference: "17.61px", reason: TAGTEXT },
  { anchor: "first-tag", property: "box.height", live: "16px", reference: "12px", reason: TAGTEXT },
  { anchor: "first-tag", property: "background-color", live: "rgb(185, 28, 28)", reference: "rgb(224, 74, 63)", reason: TAGCOLOR },
  { anchor: "first-tag", property: "font-size", live: "11px", reference: "8px", reason: TAGTEXT },
  { anchor: "first-tag", property: "line-height", live: "16px", reference: "12px", reason: TAGTEXT },
  { anchor: "first-name", property: "box.y", live: "160.5px", reference: "152.5px", reason: DERIVED },
  { anchor: "first-date", property: "box.y", live: "206.5px", reference: "214px", reason: DERIVED },
  { anchor: "first-date", property: "box.width", live: "39.75px", reference: "66px", reason: DATEFMT },
  { anchor: "first-date", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: DATECOLOR },
  { anchor: "first-date", property: "font-size", live: "11px", reference: "10px", reason: DATETEXT },
  { anchor: "first-date", property: "line-height", live: "16px", reference: "15px", reason: DATETEXT },
  { anchor: "first-poster", property: "box.x", live: "232px", reference: "254px", reason: DERIVED },
  { anchor: "first-poster", property: "box.y", live: "168.5px", reference: "175.75px", reason: DERIVED },
  { anchor: "first-poster", property: "box.width", live: "66px", reference: "56px", reason: TARGET },
  { anchor: "first-poster", property: "box.height", live: "44px", reference: "28px", reason: TARGET },
  { anchor: "first-poster", property: "padding-top", live: "0px", reference: "6px", reason: TARGET },
  { anchor: "first-poster", property: "padding-bottom", live: "0px", reference: "6px", reason: TARGET },
  { anchor: "first-poster", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "first-link", property: "box.x", live: "306px", reference: "318px", reason: DERIVED },
  { anchor: "first-link", property: "box.y", live: "168.5px", reference: "173.75px", reason: DERIVED },
  { anchor: "first-link", property: "box.width", live: "44px", reference: "32px", reason: TARGET },
  { anchor: "first-link", property: "box.height", live: "44px", reference: "32px", reason: TARGET },
  { anchor: "first-link", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "second-card", property: "box.y", live: "251.5px", reference: "258px", reason: DERIVED },
  { anchor: "second-card", property: "box.height", live: "80px", reference: "108.5px", reason: DERIVED },
  { anchor: "second-card", property: "padding-top", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "second-card", property: "padding-right", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "second-card", property: "padding-bottom", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "second-card", property: "padding-left", live: "14px", reference: "0px", reason: CARDPAD },
  { anchor: "second-card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "second-avatar", property: "box.y", live: "267.5px", reference: "288.25px", reason: DERIVED },
  { anchor: "second-tag", property: "box.x", live: "40.75px", reference: "44.39px", reason: DERIVED },
  { anchor: "second-tag", property: "box.y", live: "297.5px", reference: "322.25px", reason: DERIVED },
  { anchor: "second-tag", property: "box.width", live: "21.25px", reference: "17.61px", reason: TAGTEXT },
  { anchor: "second-tag", property: "box.height", live: "16px", reference: "12px", reason: TAGTEXT },
  { anchor: "second-tag", property: "background-color", live: "rgb(185, 28, 28)", reference: "rgb(224, 74, 63)", reason: TAGCOLOR },
  { anchor: "second-tag", property: "font-size", live: "11px", reference: "8px", reason: TAGTEXT },
  { anchor: "second-tag", property: "line-height", live: "16px", reference: "12px", reason: TAGTEXT },
  { anchor: "second-name", property: "box.y", live: "275.5px", reference: "275px", reason: DERIVED },
  { anchor: "second-date", property: "box.y", live: "293.5px", reference: "336.5px", reason: DERIVED },
  { anchor: "second-date", property: "box.width", live: "33.13px", reference: "66px", reason: DATEFMT },
  { anchor: "second-date", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: DATECOLOR },
  { anchor: "second-date", property: "font-size", live: "11px", reference: "10px", reason: DATETEXT },
  { anchor: "second-date", property: "line-height", live: "16px", reference: "15px", reason: DATETEXT },
  { anchor: "second-poster", property: "(element)", live: "missing", reference: "present", reason: ONLYPRIMARY },
  { anchor: "second-link", property: "box.x", live: "306px", reference: "318px", reason: DERIVED },
  { anchor: "second-link", property: "box.y", live: "269.5px", reference: "296.25px", reason: DERIVED },
  { anchor: "second-link", property: "box.width", live: "44px", reference: "32px", reason: TARGET },
  { anchor: "second-link", property: "box.height", live: "44px", reference: "32px", reason: TARGET },
  { anchor: "second-link", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
];

export function buildEventSourcePostsParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "EventSourcePosts",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_SOURCE_POSTS__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: 'section.border-t-2.pt-6.mb-10',
        liveRoot: '#root > section',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_SOURCE_POSTS_ENTRY_NAME = 'event-source-posts:prototype-parity-detail-mobile:390x300';
export const sourcePostsEntry = buildEventSourcePostsParityEntry('detail-mobile');
registerManifestEntry(EVENT_SOURCE_POSTS_ENTRY_NAME, sourcePostsEntry);
