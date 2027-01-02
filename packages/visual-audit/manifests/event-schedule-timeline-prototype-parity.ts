/**
 * Prototype parity for EventScheduleTimeline: the real component against `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html`, frame "Timeline Jadwal Acara (detail-mobile)".
 *
 * Registered 2026-12-21. The first red run (104 of 371 values) stopped at the protocol's stale-prototype gate; the owner then decided the open points
 * (screenshot comparisons A/B/prototype): the event place chip only on a card whose stage is somewhere else, a single "Puncak Acara" pill on a not yet started
 * climax row, the pills beside the remind button with the title and the date line at the full card width below. The component was moved to the prototype where
 * no rule or decision said otherwise (heading row wraps, date weight 400, title leading 24 px, place chip gap and padding); every remaining difference is in the ledger
 * below with its basis. Not a ledger entry (anchors do not measure it): the stage pill ("Pendaftaran", "Persiapan") on the non-climax rows exists only live.
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/detail-mobile.html";
const ENTRY_FILE = "manifests/client-entries/event-schedule-timeline-entry.ts";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    // No webfonts in either render (the prototype's Google Fonts request is answered empty): give the live side the same fallbacks (see event-card-compact-prototype-parity.ts).
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:366px">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PLACE = 'Ramayana Ballet Purawisata';
const PROPS: Record<string, unknown> = {
  schedules: [
    { id: 's1', title: 'Periode Pendaftaran', stage: 'registration', eventStartDate: '2026-09-16', eventEndDate: '2026-11-11' },
    { id: 's2', title: 'Technical Meeting', stage: 'preparation', eventStartDate: '2026-11-12', eventEndDate: '2026-11-12', location: 'Taman Budaya Yogyakarta', locationDetails: { coordinates: { lat: -7.8 + 0.0108, lng: 110.36 } } },
    { id: 's3', title: 'Babak Penyisihan Pertama', stage: 'submission', eventStartDate: '2026-11-22', eventEndDate: '2026-11-22' },
    { id: 's4', title: 'Babak Grand Final', stage: 'event', eventStartDate: '2026-12-01', eventEndDate: '2026-12-31' },
  ],
  labels: {
    directionsTrustLine: 'Membuka Google Maps',
    linkOpensNewTabLabel: 'terbuka di tab baru',
    scheduleHeading: 'Tahapan Pelaksanaan',
    schedulePillLabel: 'JADWAL',
    scheduleStatusNow: 'Sedang Berlangsung',
    scheduleStatusUpcoming: 'Mendatang',
    scheduleStatusEnded: 'Selesai',
    scheduleRemindLabel: 'Ingatkan',
    addToCalendarButtonLabel: 'Simpan Pengingat Kalender',
    locationLabel: 'Lokasi',
    defaultScheduleTitle: 'Jadwal',
    stageLabels: { event: 'Puncak Acara', registration: 'Pendaftaran', submission: 'Pengumpulan', announcement: 'Pengumuman', preparation: 'Persiapan' },
  },
  place: PLACE,
  placeCoordinate: { lat: -7.8 + 0.0108, lng: 110.36 },
  hasEventLocation: true,
  location: PLACE,
  viewerTimezone: 'UTC',
  locale: 'id-ID',
};
/** The prototype's date lines, one per schedule. */
const DATE_TEXT = { s1: '16 Sep 2026 - 11 Nov 2026', s2: 'Kamis, 12 Nov 2026', s3: 'Minggu, 22 Nov 2026', s4: '01 Des 2026 - 31 Des 2026' };
/** Mid-registration: the first row is running, the rest are upcoming (as in the frame). */
const NOW_ISO = '2026-10-01T05:00:00Z';

/** Compared on every anchor besides the box. */
const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];
/** Containers hold no text of their own: their font metrics are the page default against the component's, markup of the two roots. */
const CONTAINER_PROPERTIES = [
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'box-shadow',
];

const REF_LIST = ':scope > div.pl-7';
/** `n`th card, node and text pieces on each side. */
const live = (n: number) => `:scope ul > li:nth-child(${n})`;
const ref = (n: number) => `${REF_LIST} > div.relative:nth-child(${n})`;

function cardAnchors(n: number, tag: string): PrototypeParityRule['anchors'] {
  return [
    { name: `${tag}-card`, selector: live(n), referenceSelector: `${ref(n)} > div.rounded-lg`, properties: CONTAINER_PROPERTIES },
    { name: `${tag}-node`, selector: `${live(n)} > span.absolute`, referenceSelector: `${ref(n)} > div.absolute`, properties: CONTAINER_PROPERTIES },
    // The first pill of the row: the state badge, or the orange stage pill on the climax row (a not yet started climax shows only that one, as the prototype does).
    { name: `${tag}-badge`, selector: `${live(n)} > div:nth-child(2) > div:first-child > span:first-child`, referenceSelector: `${ref(n)} span.inline-block` },
    { name: `${tag}-title`, selector: `${live(n)} h3`, referenceSelector: `${ref(n)} h3` },
    { name: `${tag}-date`, selector: `${live(n)} p.font-mono`, referenceSelector: `${ref(n)} p.font-mono-brutal:first-of-type` },
    { name: `${tag}-remind`, selector: `${live(n)} button`, referenceSelector: `${ref(n)} button`, properties: [...CONTAINER_PROPERTIES, 'color'] },
  ];
}

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'root', selector: ':scope', referenceSelector: ':scope', properties: [] },
  { name: 'pill', selector: ':scope > div:first-child > div:first-child > span[aria-hidden="true"]', referenceSelector: ':scope > div:first-child h2 > span' },
  { name: 'heading', selector: ':scope h2', referenceSelector: ':scope h2', measure: 'text', properties: [] },
  { name: 'place-chip', selector: ':scope > div:first-child > a:last-child', referenceSelector: ':scope > div:first-child > a' },
  ...cardAnchors(1, 'running'),
  ...cardAnchors(2, 'upcoming'),
  ...cardAnchors(4, 'climax'),
  // The stage's own place (only when it differs from the event's), a chip on its own row below the date.
  { name: 'upcoming-place', selector: `${live(2)} address`, referenceSelector: `${ref(2)} a.inline-flex` },
];

/** Reasons of the ledger (one per kind of difference; every entry pins the live and the prototype value). */
const BADGEBLOCK =
  "Markup: the live pills are flex items of the pill column (blockified, `display: block`); the prototype's are `inline-block` in a text line. Same visible box (rule 4).";
const BADGEPAD =
  "Owner decision 2026-12-21 (\"chip/pill dipadatkan\"): the state and stage pills use `px-1.5 py-px` so they share one line beside the remind button; the prototype's `px-2 py-0.5` made them wrap at 390 px.";
const BADGETEXT =
  "frontend-ui.md text-size floor: no text under 11 px (the prototype's pills are 10 px). The mono caps, border and colours are the prototype's; only the size is raised, and the pill's box follows from it (rule 1, then rule 5).";
const CARDH =
  "Follows from the owner's layout (2026-12-21: pills beside the 44 px remind button, title and date below at full width) and from the 11 px pill text. The cards are taller than the prototype's 110 px; the owner saw the measured heights (about 20 to 25 px above the prototype's per card) in the A/B screenshot comparison and chose this layout.";
const CHIPICON =
  "Owner revision 2026-12-24 (distance `• 1.2 km` beside the place name, in both): the same text on both sides, so the difference below is unchanged by it. Harness: FontAwesome is not loaded in the prototype render, so its pin and arrow `<i>` have no box while their gaps stay; the live pin is a 12 px SVG and there is no trailing arrow (Who-wins rule 4).";
const CHIPMARK =
  "Owner revision 2026-12-24 (distance `• 1.2 km` beside the place name, in both): the same text on both sides, so the difference below is unchanged by it. Markup: the live place chip is a flex row (`w-fit`, 6 px gap, text-[11px] with `leading-normal`); the prototype's is an `inline-flex` link with the same gap and padding. The box differs only by the FontAwesome icons' gaps that the harness cannot draw, and the live pin (rule 4).";
const DATECOLOR =
  "Token: the date text uses the ink `text-foreground` (rgb 17,17,17, 15:1 on the card); the prototype's `neutral-700` (64,64,64) is not a project token. Contrast is higher, weight is the prototype's 400 (rule 4, token).";
const DATEMARK =
  "Markup: the live date line is a flex row with an SVG calendar icon and a 6 px gap; the prototype's is a block line with an inline FontAwesome `<i>` (not loaded in the harness). Same visible line (rule 4).";
const HEADING =
  "Markup: the prototype's `<h2>` contains the pill, the live heading is the text only (a heading's name is its text, PB7 test). Its box starts after the pill and ends at its text, so x, y and width differ; the visible row is the same (rule 4).";
const LAYOUT =
  "Owner decision 2026-12-21 (pill and title compacted, date and place on the full card width; screenshots A/B/prototype): the pills sit beside the remind button, the title and the date line take the full card width below them. The prototype keeps the title and date in the narrow column left of its button. Position and size follow from that and from the 44 px button (rules 2 and 5).";
const PILL_INHERIT =
  "Inherited in the prototype: its pill sits INSIDE the `<h2>` and takes the heading's `tracking-wider` and 20 px line-height. The live pill is outside the heading, so the heading's text stays exactly the heading label (tests and tools read it). Box size follows from the two (rule 4).";
const PILL_INK =
  "Rule: contrast. The coral fill takes ink text (`text-secondary-foreground`, 11:1 in token-contrast.test.ts); the prototype's white on #ff5a43 is 3.2:1, under the 4.5:1 minimum (Who-wins rule 1).";
const REMIND =
  "Rule: 44 px touch target (owner decision 2026-12-18, rule 1): the button is 44 px high with its word visible at every width (the prototype's is 28 x 40 px with the word hidden on phones). Its width, height, padding and position follow (rule 1, then rule 5).";
const ROWWRAP =
  "Derived from the heading row above (live heading is shorter than the prototype's, which holds the pill) and from the 11 px text floor; both rows wrap the place chip under the heading at 390 px (rule 5).";
const SHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` lists its two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup of the two sides, not a visible difference (Who-wins rule 4).";
const TOKEN =
  "One unit of one channel: the app's `secondary` / token colour against the prototype's hand-written hex (Who-wins rule 4, token rounding).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "root", property: "box.height", live: "671px", reference: "602.5px", reason: CARDH },
  { anchor: "pill", property: "box.width", live: "60.57px", reference: "64.75px", reason: PILL_INHERIT },
  { anchor: "pill", property: "box.height", live: "26.57px", reference: "30.21px", reason: PILL_INHERIT },
  { anchor: "pill", property: "background-color", live: "rgb(255, 89, 67)", reference: "rgb(255, 90, 67)", reason: TOKEN },
  { anchor: "pill", property: "color", live: "rgb(17, 17, 17)", reference: "rgb(255, 255, 255)", reason: PILL_INK },
  { anchor: "pill", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "pill", property: "line-height", live: "16.5px", reference: "20px", reason: PILL_INHERIT },
  { anchor: "pill", property: "letter-spacing", live: "normal", reference: "0.7px", reason: PILL_INHERIT },
  { anchor: "heading", property: "box.x", live: "67.75px", reference: "9.77px", reason: HEADING },
  { anchor: "heading", property: "box.y", live: "4.25px", reference: "6px", reason: HEADING },
  { anchor: "heading", property: "box.width", live: "190.91px", reference: "252.95px", reason: HEADING },
  { anchor: "place-chip", property: "box.y", live: "32.5px", reference: "36px", reason: ROWWRAP },
  { anchor: "place-chip", property: "box.width", live: "258.31px", reference: "271.31px", reason: CHIPICON },
  { anchor: "place-chip", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "running-card", property: "box.y", live: "72.5px", reference: "80px", reason: LAYOUT },
  { anchor: "running-card", property: "box.height", live: "140px", reference: "111px", reason: CARDH },
  { anchor: "running-card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "running-node", property: "box.x", live: "2px", reference: "0px", reason: LAYOUT },
  { anchor: "running-node", property: "box.y", live: "88.5px", reference: "94px", reason: LAYOUT },
  { anchor: "running-node", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "running-badge", property: "box.y", live: "89.32px", reference: "98.78px", reason: LAYOUT },
  { anchor: "running-badge", property: "box.width", live: "135.58px", reference: "140.38px", reason: BADGETEXT },
  { anchor: "running-badge", property: "box.height", live: "24.36px", reference: "25.44px", reason: BADGETEXT },
  { anchor: "running-badge", property: "display", live: "block", reference: "inline-block", reason: BADGEBLOCK },
  { anchor: "running-badge", property: "padding-top", live: "1px", reference: "2px", reason: BADGEPAD },
  { anchor: "running-badge", property: "padding-right", live: "6px", reference: "8px", reason: BADGEPAD },
  { anchor: "running-badge", property: "padding-bottom", live: "1px", reference: "2px", reason: BADGEPAD },
  { anchor: "running-badge", property: "padding-left", live: "6px", reference: "8px", reason: BADGEPAD },
  { anchor: "running-badge", property: "font-size", live: "11px", reference: "10px", reason: BADGETEXT },
  { anchor: "running-badge", property: "line-height", live: "16px", reference: "15px", reason: BADGETEXT },
  { anchor: "running-title", property: "box.y", live: "150.5px", reference: "129px", reason: LAYOUT },
  { anchor: "running-title", property: "box.width", live: "302px", reference: "201.7px", reason: LAYOUT },
  { anchor: "running-date", property: "box.y", live: "178.5px", reference: "157px", reason: LAYOUT },
  { anchor: "running-date", property: "box.width", live: "302px", reference: "201.7px", reason: LAYOUT },
  { anchor: "running-date", property: "display", live: "flex", reference: "block", reason: DATEMARK },
  { anchor: "running-date", property: "column-gap", live: "6px", reference: "normal", reason: DATEMARK },
  { anchor: "running-date", property: "row-gap", live: "6px", reference: "normal", reason: DATEMARK },
  { anchor: "running-remind", property: "box.x", live: "248.66px", reference: "308px", reason: REMIND },
  { anchor: "running-remind", property: "box.y", live: "86.5px", reference: "98px", reason: REMIND },
  { anchor: "running-remind", property: "box.width", live: "99.34px", reference: "40px", reason: REMIND },
  { anchor: "running-remind", property: "box.height", live: "44px", reference: "28px", reason: REMIND },
  { anchor: "running-remind", property: "padding-top", live: "0px", reference: "6px", reason: REMIND },
  { anchor: "running-remind", property: "padding-bottom", live: "0px", reference: "6px", reason: REMIND },
  { anchor: "running-remind", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "upcoming-card", property: "box.y", live: "228.5px", reference: "207px", reason: LAYOUT },
  { anchor: "upcoming-card", property: "box.height", live: "158.5px", reference: "141.25px", reason: CARDH },
  { anchor: "upcoming-card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "upcoming-node", property: "box.x", live: "2px", reference: "0px", reason: LAYOUT },
  { anchor: "upcoming-node", property: "box.y", live: "244.5px", reference: "221px", reason: LAYOUT },
  { anchor: "upcoming-badge", property: "box.y", live: "246.5px", reference: "227px", reason: LAYOUT },
  { anchor: "upcoming-badge", property: "box.width", live: "75.61px", reference: "74px", reason: BADGETEXT },
  { anchor: "upcoming-badge", property: "box.height", live: "22px", reference: "23px", reason: BADGETEXT },
  { anchor: "upcoming-badge", property: "display", live: "block", reference: "inline-block", reason: BADGEBLOCK },
  { anchor: "upcoming-badge", property: "padding-top", live: "1px", reference: "2px", reason: BADGEPAD },
  { anchor: "upcoming-badge", property: "padding-right", live: "6px", reference: "8px", reason: BADGEPAD },
  { anchor: "upcoming-badge", property: "padding-bottom", live: "1px", reference: "2px", reason: BADGEPAD },
  { anchor: "upcoming-badge", property: "padding-left", live: "6px", reference: "8px", reason: BADGEPAD },
  { anchor: "upcoming-badge", property: "font-size", live: "11px", reference: "10px", reason: BADGETEXT },
  { anchor: "upcoming-badge", property: "line-height", live: "16px", reference: "15px", reason: BADGETEXT },
  { anchor: "upcoming-title", property: "box.y", live: "292.5px", reference: "256px", reason: LAYOUT },
  { anchor: "upcoming-title", property: "box.width", live: "302px", reference: "235.39px", reason: LAYOUT },
  { anchor: "upcoming-date", property: "box.y", live: "320.5px", reference: "284px", reason: LAYOUT },
  { anchor: "upcoming-date", property: "box.width", live: "302px", reference: "235.39px", reason: LAYOUT },
  { anchor: "upcoming-date", property: "display", live: "flex", reference: "block", reason: DATEMARK },
  { anchor: "upcoming-date", property: "column-gap", live: "6px", reference: "normal", reason: DATEMARK },
  { anchor: "upcoming-date", property: "row-gap", live: "6px", reference: "normal", reason: DATEMARK },
  { anchor: "upcoming-date", property: "color", live: "rgb(17, 17, 17)", reference: "rgb(64, 64, 64)", reason: DATECOLOR },
  { anchor: "upcoming-remind", property: "box.x", live: "248.66px", reference: "308px", reason: REMIND },
  { anchor: "upcoming-remind", property: "box.y", live: "242.5px", reference: "225px", reason: REMIND },
  { anchor: "upcoming-remind", property: "box.width", live: "99.34px", reference: "40px", reason: REMIND },
  { anchor: "upcoming-remind", property: "box.height", live: "44px", reference: "28px", reason: REMIND },
  { anchor: "upcoming-remind", property: "padding-top", live: "0px", reference: "6px", reason: REMIND },
  { anchor: "upcoming-remind", property: "padding-bottom", live: "0px", reference: "6px", reason: REMIND },
  { anchor: "upcoming-remind", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "climax-card", property: "box.y", live: "545px", reference: "491.5px", reason: LAYOUT },
  { anchor: "climax-card", property: "box.height", live: "126px", reference: "111px", reason: CARDH },
  { anchor: "climax-card", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOW },
  { anchor: "climax-node", property: "box.x", live: "2px", reference: "0px", reason: LAYOUT },
  { anchor: "climax-node", property: "box.y", live: "561px", reference: "505.5px", reason: LAYOUT },
  { anchor: "climax-node", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "climax-badge", property: "box.y", live: "562.17px", reference: "510.59px", reason: LAYOUT },
  { anchor: "climax-badge", property: "box.width", live: "95.85px", reference: "104.42px", reason: BADGETEXT },
  { anchor: "climax-badge", property: "box.height", live: "23.66px", reference: "24.81px", reason: BADGETEXT },
  { anchor: "climax-badge", property: "display", live: "block", reference: "inline-block", reason: BADGEBLOCK },
  { anchor: "climax-badge", property: "padding-top", live: "1px", reference: "2px", reason: BADGEPAD },
  { anchor: "climax-badge", property: "padding-right", live: "6px", reference: "8px", reason: BADGEPAD },
  { anchor: "climax-badge", property: "padding-bottom", live: "1px", reference: "2px", reason: BADGEPAD },
  { anchor: "climax-badge", property: "padding-left", live: "6px", reference: "8px", reason: BADGEPAD },
  { anchor: "climax-badge", property: "font-size", live: "11px", reference: "10px", reason: BADGETEXT },
  { anchor: "climax-badge", property: "line-height", live: "16px", reference: "15px", reason: BADGETEXT },
  { anchor: "climax-title", property: "box.y", live: "609px", reference: "540.5px", reason: LAYOUT },
  { anchor: "climax-title", property: "box.width", live: "302px", reference: "201.7px", reason: LAYOUT },
  { anchor: "climax-date", property: "box.y", live: "637px", reference: "568.5px", reason: LAYOUT },
  { anchor: "climax-date", property: "box.width", live: "302px", reference: "201.7px", reason: LAYOUT },
  { anchor: "climax-date", property: "display", live: "flex", reference: "block", reason: DATEMARK },
  { anchor: "climax-date", property: "column-gap", live: "6px", reference: "normal", reason: DATEMARK },
  { anchor: "climax-date", property: "row-gap", live: "6px", reference: "normal", reason: DATEMARK },
  { anchor: "climax-remind", property: "box.x", live: "248.66px", reference: "308px", reason: REMIND },
  { anchor: "climax-remind", property: "box.y", live: "559px", reference: "509.5px", reason: REMIND },
  { anchor: "climax-remind", property: "box.width", live: "99.34px", reference: "40px", reason: REMIND },
  { anchor: "climax-remind", property: "box.height", live: "44px", reference: "28px", reason: REMIND },
  { anchor: "climax-remind", property: "padding-top", live: "0px", reference: "6px", reason: REMIND },
  { anchor: "climax-remind", property: "padding-bottom", live: "0px", reference: "6px", reason: REMIND },
  { anchor: "climax-remind", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOW },
  { anchor: "upcoming-place", property: "box.y", live: "346.5px", reference: "308px", reason: LAYOUT },
  { anchor: "upcoming-place", property: "box.width", live: "244.89px", reference: "235.39px", reason: CHIPMARK },
  { anchor: "upcoming-place", property: "display", live: "flex", reference: "inline-flex", reason: CHIPMARK },
];

export function buildEventScheduleTimelineParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "EventScheduleTimeline",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_SCHEDULE_TIMELINE__ = ${JSON.stringify({ props: PROPS, nowIso: NOW_ISO, dateText: DATE_TEXT, viewer: { latitude: -7.8, longitude: 110.36 } })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        // The one `section.mb-10` of the frame without the source-posts top rule: the timeline.
        referenceRoot: 'section.mb-10:not(.border-t-2)',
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

export const TIMELINE_ENTRY_NAME = 'event-schedule-timeline:prototype-parity-detail-mobile:390x300';
export const timelineEntry = buildEventScheduleTimelineParityEntry('detail-mobile');
registerManifestEntry(TIMELINE_ENTRY_NAME, timelineEntry);
