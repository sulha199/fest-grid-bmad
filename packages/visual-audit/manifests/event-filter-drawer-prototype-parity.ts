/**
 * Prototype parity for the discovery header's filter drawer (owner prototype v3 "Advanced Filter", 2026-12-22): the real `EventDiscoveryPanel` with the drawer
 * open (phone width) against the frames `grid-filter-drawer-open.html`, `grid-filter-category-active.html`, `grid-filter-category-expanded.html`,
 * `grid-filter-type-expanded.html` (the `#topFloatingHeader` card: yellow bar, search box, Reset button, time toggle, location button, the two accordions,
 * coral active badge) and `grid-filter-location-popup.html` (the location popup: `#locationModal > div`).
 * Owner decisions 2026-12-22: Category and Type are collapsible accordions (one open at a time, the preview shows the chosen items or "All"), the time filter is a
 * three-way toggle, the location filter is a button that opens a popup; the badge, the Reset button and the column toast are built; a filter change shows no toast.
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

/** The prototype's own strings, so text never confounds geometry. Category and type values are the real enums the labels stand for. */
const CATEGORIES = [
  { value: 'ARTS_AND_CULTURE', label: 'Budaya' },
  { value: 'MUSIC', label: 'Musik' },
  { value: 'SPORTS_AND_FITNESS', label: 'Kompetisi' },
  { value: 'FOOD_AND_DRINK', label: 'Pameran' },
  { value: 'CULINARY', label: 'Kuliner' },
  { value: 'TECHNOLOGY', label: 'Teknologi' },
  { value: 'SPORTS', label: 'Olahraga' },
  { value: 'EDUCATION', label: 'Pendidikan' },
  { value: 'FAMILY', label: 'Keluarga' },
  { value: 'CREATIVE', label: 'Kreatif' },
];
const TYPES = [
  { value: 'FESTIVAL', label: 'Festival' },
  { value: 'CONCERT', label: 'Konser' },
  { value: 'COMPETITION', label: 'Lomba' },
  { value: 'SEMINAR', label: 'Seminar' },
  { value: 'WORKSHOP', label: 'Workshop' },
  { value: 'BAZAAR', label: 'Bazar' },
  { value: 'PERFORMANCE', label: 'Pertunjukan' },
  { value: 'TALKSHOW', label: 'Talkshow' },
  { value: 'COMMUNITY', label: 'Komunitas' },
  { value: 'FOLK_PARTY', label: 'Pesta Rakyat' },
];
/** The popup's places (the prototype's six; the radius is the live-only extra). */
const SAVED_LOCATIONS = [
  { id: 'loc-1', name: 'Purawisata', radiusKm: 5 },
  { id: 'loc-2', name: 'Taman Budaya Yogyakarta', radiusKm: 5 },
  { id: 'loc-3', name: 'Stadion Kridosono', radiusKm: 5 },
  { id: 'loc-4', name: 'Titik Nol Kilometer', radiusKm: 5 },
  { id: 'loc-5', name: 'Museum Sonobudoyo', radiusKm: 5 },
  { id: 'loc-6', name: 'Panggung Prambanan', radiusKm: 5 },
];

const PROPS: Record<string, unknown> = {
  query: '',
  searchPlaceholder: 'Cari acara, venue, hadiah, atau penampil...',
  searchClearLabel: 'Hapus pencarian',
  showFiltersLabel: 'Filter',
  headerLabels: {
    filterBarSummary: 'Kategori, tipe, waktu, lokasi',
    columnsSwitchToOne: 'Mode 2 Kolom (Klik untuk 1 Kolom)',
    columnsSwitchToTwo: 'Mode 1 Kolom (Klik untuk 2 Kolom)',
    resetFilters: 'Reset',
    activeFilters: (count: number) => `${count} filter aktif`,
  },
  categories: CATEGORIES,
  types: TYPES,
  isAuthenticated: true,
  savedLocations: SAVED_LOCATIONS,
  temporalFilter: null,
  // Story 18.2 (AC 6): five choices (Any, Today, Tomorrow, Weekend, Date) against the prototype's three. The anchors below pair live chip n
  // with prototype segment n; the differences this creates are listed in the ledgers once they are measured in a browser.
  temporalFilterLabels: {
    anytime: 'Semua', today: 'Hari ini', tomorrow: 'Besok', weekend: 'Akhir pekan', date: 'Tanggal', dateInputLabel: 'Pilih tanggal',
    pastDateNotice: 'Tanggal itu sudah lewat, jadi semua tanggal ditampilkan.', groupLabel: 'Filter acara menurut waktu', caption: 'Waktu',
  },
  temporalTodayISO: '2027-01-02',
};

const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];


/** Live structure: the drawer's wrapper holds the search row and the filter hub (time and location row, then the two accordions). */
const HUB = ':scope > div:nth-of-type(2) > div > div:nth-of-type(2)';
const DRAWER_REF = '#filterDrawer';
const ICON_BOX: Array<'width' | 'height'> = ['width', 'height'];

const ACCORDION = (n: 1 | 2, key: 'category' | 'type'): PrototypeParityRule['anchors'] => {
  const live = `${HUB} > div:nth-of-type(${n + 1})`;
  const ref = `${DRAWER_REF} > div:nth-of-type(${n + 2})`;
  return [
    { name: `${key}-accordion`, selector: live, referenceSelector: ref, properties: [...PROPERTIES] },
    { name: `${key}-header`, selector: `${live} > div:first-child`, referenceSelector: `${ref} > button`, properties: [...PROPERTIES] },
    { name: `${key}-caption`, selector: `${live} > div:first-child > button`, referenceSelector: `${ref} > button > div > span:first-child`, measure: 'text', properties: ['font-size', 'font-weight', 'color', 'text-transform', 'letter-spacing'] },
    { name: `${key}-preview`, selector: `${live} > div:first-child > span`, referenceSelector: `${ref} > button > div > span:nth-of-type(2)`, properties: [...PROPERTIES] },
    { name: `${key}-chevron`, selector: `${live} > div:first-child > svg:last-child`, referenceSelector: `${ref} > button > i`, compareBox: ICON_BOX, properties: ['color'] },
  ];
};

const CHIPS = (n: 1 | 2, key: 'category' | 'type', count: number): PrototypeParityRule['anchors'] =>
  Array.from({ length: count }, (_, i) => ({
    name: `${key}-chip-${i + 1}`,
    selector: `${HUB} > div:nth-of-type(${n + 1}) > div:nth-of-type(2) button:nth-of-type(${i + 1})`,
    referenceSelector: `#${key}Chips > button:nth-of-type(${i + 1})`,
    properties: [...PROPERTIES],
  }));

const SEGMENT = (n: number) => ({
  name: `time-segment-${n}`,
  selector: `:scope [role="radiogroup"] > button:nth-of-type(${n})`,
  referenceSelector: `${DRAWER_REF} .grid-cols-3 > button:nth-of-type(${n})`,
  properties: [...PROPERTIES],
});

/** The always-present rows: drawer, search box, time toggle, location button. */
const BASE_ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'drawer', selector: ':scope > div:nth-of-type(2)', referenceSelector: DRAWER_REF, properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'border-top-width', 'background-color'] },
  { name: 'search-input', selector: ':scope input[type="text"]', referenceSelector: '#searchInput', properties: [...PROPERTIES] },
  { name: 'search-icon', selector: ':scope svg.left-3', referenceSelector: ':scope i.fa-magnifying-glass', properties: ['color'] },
  { name: 'time-caption', selector: `${HUB} > div:nth-of-type(1) > div:nth-of-type(1) > span`, referenceSelector: `${DRAWER_REF} > div:nth-of-type(2) > div:nth-of-type(1) > span`, measure: 'text', properties: ['font-size', 'font-weight', 'color', 'text-transform'] },
  { name: 'time-group', selector: ':scope [role="radiogroup"]', referenceSelector: `${DRAWER_REF} .grid-cols-3`, properties: [...PROPERTIES] },
  SEGMENT(1),
  SEGMENT(2),
  SEGMENT(3),
  { name: 'location-caption', selector: `${HUB} > div:nth-of-type(1) > div:nth-of-type(2) > span`, referenceSelector: `${DRAWER_REF} > div:nth-of-type(2) > div:nth-of-type(2) > span`, measure: 'text', properties: ['font-size', 'font-weight', 'color', 'text-transform'] },
  { name: 'location-button', selector: '[data-testid="location-filter-trigger"]', referenceSelector: `${DRAWER_REF} button[onclick="openLocationModal()"]`, properties: [...PROPERTIES] },
  { name: 'location-pin', selector: '[data-testid="location-filter-trigger"] > span > svg', referenceSelector: `${DRAWER_REF} button[onclick="openLocationModal()"] i.fa-location-dot`, compareBox: ICON_BOX, properties: ['color'] },
  { name: 'location-text', selector: '[data-testid="location-filter-trigger"] > span > span', referenceSelector: '#selectedLocationLabel', measure: 'text', properties: ['font-size', 'font-weight', 'color'] },
  { name: 'location-chevron', selector: '[data-testid="location-filter-trigger"] > svg', referenceSelector: `${DRAWER_REF} button[onclick="openLocationModal()"] i.fa-chevron-right`, compareBox: ICON_BOX, properties: ['color'] },
  ...ACCORDION(1, 'category'),
  ...ACCORDION(2, 'type'),
];

const ACTIVE_ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'badge', selector: '[data-testid="filter-active-badge"]', referenceSelector: '#filterActiveIndicator', properties: [...PROPERTIES] },
  { name: 'reset', selector: '[data-testid="filter-reset"]', referenceSelector: '#resetFilterBtn', properties: [...PROPERTIES, 'text-transform'] },
];

const POPUP_ROW = (n: number) => ({
  name: `popup-row-${n}`,
  selector: `:scope [role="radiogroup"] > button:nth-of-type(${n})`,
  referenceSelector: `#locationOptionsList > button:nth-of-type(${n})`,
  properties: [...PROPERTIES],
});

/** The location popup: title bar, the six places and "everywhere", footer. (Live adds a row for the device position, the radius slider and a status line.) */
const POPUP_ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'popup', selector: ':scope', referenceSelector: ':scope', properties: [...PROPERTIES] },
  { name: 'popup-title-bar', selector: ':scope > div:nth-of-type(1)', referenceSelector: ':scope > div:nth-of-type(1)', properties: [...PROPERTIES] },
  { name: 'popup-title', selector: ':scope > div:nth-of-type(1) > h2', referenceSelector: ':scope > div:nth-of-type(1) > h3', properties: [...PROPERTIES] },
  { name: 'popup-title-pin', selector: ':scope > div:nth-of-type(1) > h2 > svg', referenceSelector: ':scope > div:nth-of-type(1) > h3 > i', compareBox: ICON_BOX, properties: ['color'] },
  { name: 'popup-close', selector: ':scope > div:nth-of-type(1) > button', referenceSelector: ':scope > div:nth-of-type(1) > button', properties: [...PROPERTIES] },
  { name: 'popup-list', selector: ':scope > div:nth-of-type(2)', referenceSelector: '#locationOptionsList', properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'background-color', 'row-gap'] },
  POPUP_ROW(1),
  POPUP_ROW(2),
  POPUP_ROW(3),
  POPUP_ROW(7),
  { name: 'popup-row-1-title', selector: ':scope [role="radiogroup"] > button:nth-of-type(1) > span > span:first-child', referenceSelector: '#locationOptionsList > button:nth-of-type(1) > div > span:first-child', measure: 'text', properties: ['font-size', 'font-weight', 'color'] },
  { name: 'popup-row-1-sub', selector: ':scope [role="radiogroup"] > button:nth-of-type(1) > span > span:last-child', referenceSelector: '#locationOptionsList > button:nth-of-type(1) > div > span:last-child', measure: 'text', properties: ['font-size', 'font-weight', 'color'] },
  { name: 'popup-row-2-title', selector: ':scope [role="radiogroup"] > button:nth-of-type(2) > span > span:first-child', referenceSelector: '#locationOptionsList > button:nth-of-type(2) > div > span:first-child', measure: 'text', properties: ['font-size', 'font-weight', 'color'] },
  { name: 'popup-row-2-check', selector: ':scope [role="radiogroup"] > button:nth-of-type(2) > svg', referenceSelector: '#locationOptionsList > button:nth-of-type(2) > i', compareBox: ICON_BOX, properties: ['color'] },
  { name: 'popup-row-1-circle', selector: ':scope [role="radiogroup"] > button:nth-of-type(1) > span:last-child', referenceSelector: '#locationOptionsList > button:nth-of-type(1) > i', compareBox: ICON_BOX, properties: [] },
  { name: 'popup-footer', selector: ':scope > div:last-child', referenceSelector: ':scope > div:last-child', properties: [...PROPERTIES] },
  { name: 'popup-reset', selector: ':scope > div:last-child > button:nth-of-type(1)', referenceSelector: ':scope > div:last-child > button:nth-of-type(1)', properties: [...PROPERTIES] },
  { name: 'popup-close-button', selector: ':scope > div:last-child > button:nth-of-type(2)', referenceSelector: ':scope > div:last-child > button:nth-of-type(2)', properties: [...PROPERTIES] },
];

/** Reasons of the ledgers (every entry pins the live and the prototype value). */
const SUBPX =
  "The prototype's header rows have half-pixel heights (its 11 px summary line is 16.5 px tall; the live summary is 12 px, the text floor, see the header manifest), so everything under the filter bar sits 0.5 px lower or higher there than on live's whole-pixel rows (Who-wins rules 1 and 5).";
const SEARCH44 =
  "Rule: 44 px touch target (frontend-ui.md). A text field cannot carry an invisible hit area like the buttons, so the live search box is 44 px tall against the prototype's 36 px (owner decision 2026-12-22, rule 1).";
const DERIVED =
  "Follows from the taller rows above it (the 44 px search box, time toggle, location button and accordion headers against 36, 28, 32 and 37 px in the prototype, rule 1): everything under them sits lower on live, and a wider or narrower box follows from its neighbours; the causes are pinned on those rows (Who-wins rule 5, derived).";
const DRAWERH =
  "The live drawer is taller by the sum of the pinned row differences: the search box (+8 px), the time toggle (+16 px), the location button (+12 px) and each accordion header (+7 px) are held to the 44 px touch-target rule, and the captions and previews are at the 11 px text floor (rules 1 and 5, frontend-ui.md).";
const SEARCHMARK =
  "Markup: the live search box is a flex input with 44 px of right padding that keeps the clear-search button clear of the text; the prototype's input is inline-block with 12 px of padding and has no clear button (Who-wins rule 4).";
const MUTED =
  "Token: the live colour is the `muted-foreground` token (#404040); the prototype's neutral greys (#737373, #525252) are hand-written values that are not tokens, so the token wins and gives the contrast of small text (Who-wins rule 2).";
const CAPTION11 =
  "Rule: text-size floor. The prototype's captions and second lines are 10 px mono; the project's floor for caps captions and badge-like text is 11 px (frontend-ui.md), so the live text is 11 px and its box is a little wider and 1 px taller (rules 1 and 5).";
const SHADOWFMT =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` utilities lists two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const PASTEL =
  "One unit of one channel: the app's pastel token colour against the prototype's hand-written hex (Who-wins rule 4, token rounding).";
const CHIPHASH =
  "Owner decision for the live filter (2026-12-22, kept in v3): every category chip carries its pastel, picked from the category as on the grid card's pill, so a category has one colour in the card and the filter. The prototype names four pastels and leaves the rest white; its own cards show no pill for them (rule 1, consistency).";
const TOUCH44 =
  "Rule: 44 px touch target (frontend-ui.md). The live segment, button, accordion header or popup button is at least 44 px tall (the owner prototype's rows are 28 to 37 px); a row cannot carry an invisible hit area without overlapping its neighbours, so the row itself is 44 px (owner decision 2026-12-22, rule 1).";
const PREVIEW11 =
  "Rule: text-size floor. The prototype's collapsed-preview chip is 10 px mono; the project's floor for badge-like text is 11 px (frontend-ui.md), so the live chip is 11 px and its box is a little wider and taller (rules 1 and 5).";
const ICONRED =
  "Token: the live pin, check and badge colour is the app's `destructive` red (#D81313): white text on it is 5.2:1 and the icon on white 5.2:1, where the prototype's hand-written coral #E04A3F is only 4.0:1 (token-contrast ratchet; Who-wins rule 2).";
const BADGEFLOOR =
  "Rule: text-size floor. The prototype's badge number is 10 px mono; the project's floor for badge text is 11 px (frontend-ui.md), so the live badge is 11 px and its box is a little wider and taller (rules 1 and 5).";
const RESETFLOOR =
  "Rule: text-size floor. The prototype's Reset text is 11 px mono; the floor for small text outside badges is 12 px (frontend-ui.md), so the live button is 12 px, a little wider, and its line box is 0.5 px shorter (rules 1 and 5).";
const POPH =
  "The popup is 12 px taller on live: each of the seven shared rows is 1.5 px taller (its second line is 11 px against 10 px, the floor), the footer buttons are 44 px against 32 px, and the live-only row for the device position, the radius slider and the status line sit inside the same scrolling list (rules 1 and 5, owner prototype has none).";
const ROW11 =
  "Rule: text-size floor. The row's second line is 11 px mono on live against 10 px in the prototype (the floor for caps captions, frontend-ui.md), which makes the whole row 1.5 px taller (rules 1 and 5).";
const POPSHADOW =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` lists two empty ring layers first, the prototype's hand-written 4 px offset box-shadow does not. Markup, not a visible difference (Who-wins rule 4).";
const RADIOW =
  "The live second line is live data (radius or hint, 11 px floor) rather than the prototype's static address line, which is wider; the width follows its text (rules 1 and 5).";

const LEDGER_ACTIVE: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "drawer", property: "box.y", live: "96px", reference: "96.5px", reason: SUBPX },
  { anchor: "drawer", property: "box.height", live: "349px", reference: "302.5px", reason: DRAWERH },
  { anchor: "search-input", property: "box.y", live: "112px", reference: "112.75px", reason: SUBPX },
  { anchor: "search-input", property: "box.width", live: "261.98px", reference: "265px", reason: DERIVED },
  { anchor: "search-input", property: "box.height", live: "44px", reference: "36px", reason: SEARCH44 },
  { anchor: "search-input", property: "display", live: "flex", reference: "inline-block", reason: SEARCHMARK },
  { anchor: "search-input", property: "padding-right", live: "44px", reference: "12px", reason: SEARCHMARK },
  { anchor: "search-icon", property: "box.y", live: "128px", reference: "124.75px", reason: DERIVED },
  { anchor: "search-icon", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-caption", property: "box.y", live: "169px", reference: "164px", reason: DERIVED },
  { anchor: "time-caption", property: "box.width", live: "33px", reference: "30px", reason: CAPTION11 },
  { anchor: "time-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "time-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "time-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-group", property: "box.y", live: "188.5px", reference: "182px", reason: DERIVED },
  { anchor: "time-group", property: "box.height", live: "48px", reference: "32px", reason: TOUCH44 },
  { anchor: "time-group", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "time-segment-1", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-1", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-2", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-2", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-3", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-3", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "location-caption", property: "box.y", live: "247.5px", reference: "225px", reason: DERIVED },
  { anchor: "location-caption", property: "box.width", live: "39.61px", reference: "36px", reason: CAPTION11 },
  { anchor: "location-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "location-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "location-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "location-button", property: "box.y", live: "267px", reference: "243px", reason: DERIVED },
  { anchor: "location-button", property: "box.height", live: "44px", reference: "32px", reason: TOUCH44 },
  { anchor: "location-button", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "location-pin", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "location-text", property: "box.y", live: "282px", reference: "252px", reason: DERIVED },
  { anchor: "location-chevron", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-accordion", property: "box.y", live: "323px", reference: "289px", reason: DERIVED },
  { anchor: "category-accordion", property: "box.height", live: "48px", reference: "41px", reason: TOUCH44 },
  { anchor: "category-header", property: "box.y", live: "325px", reference: "291px", reason: DERIVED },
  { anchor: "category-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "category-caption", property: "box.y", live: "339.75px", reference: "303px", reason: DERIVED },
  { anchor: "category-caption", property: "box.width", live: "52.81px", reference: "48px", reason: CAPTION11 },
  { anchor: "category-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "category-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "category-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-preview", property: "box.x", live: "90.81px", reference: "86px", reason: DERIVED },
  { anchor: "category-preview", property: "box.y", live: "335.75px", reference: "299px", reason: DERIVED },
  { anchor: "category-preview", property: "box.width", live: "71px", reference: "68px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "type-accordion", property: "box.y", live: "383px", reference: "344px", reason: DERIVED },
  { anchor: "type-accordion", property: "box.height", live: "48px", reference: "41px", reason: TOUCH44 },
  { anchor: "type-header", property: "box.y", live: "385px", reference: "346px", reason: DERIVED },
  { anchor: "type-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "type-caption", property: "box.y", live: "399.75px", reference: "358px", reason: DERIVED },
  { anchor: "type-caption", property: "box.width", live: "26.41px", reference: "24px", reason: CAPTION11 },
  { anchor: "type-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "type-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "type-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "type-preview", property: "box.x", live: "64.41px", reference: "62px", reason: DERIVED },
  { anchor: "type-preview", property: "box.y", live: "395.75px", reference: "354px", reason: DERIVED },
  { anchor: "type-preview", property: "box.width", live: "51px", reference: "48px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "badge", property: "box.x", live: "227.42px", reference: "215.25px", reason: DERIVED },
  { anchor: "badge", property: "box.y", live: "72.13px", reference: "73px", reason: DERIVED },
  { anchor: "badge", property: "box.width", live: "20.61px", reference: "20px", reason: BADGEFLOOR },
  { anchor: "badge", property: "box.height", live: "15.75px", reference: "14.5px", reason: BADGEFLOOR },
  { anchor: "badge", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "badge", property: "font-size", live: "11px", reference: "10px", reason: BADGEFLOOR },
  { anchor: "badge", property: "line-height", live: "13.75px", reference: "12.5px", reason: BADGEFLOOR },
  { anchor: "reset", property: "box.x", live: "285.98px", reference: "289px", reason: DERIVED },
  { anchor: "reset", property: "box.y", live: "116px", reference: "112.5px", reason: DERIVED },
  { anchor: "reset", property: "box.width", live: "64.02px", reference: "61px", reason: RESETFLOOR },
  { anchor: "reset", property: "box.height", live: "36px", reference: "36.5px", reason: RESETFLOOR },
  { anchor: "reset", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "reset", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "reset", property: "font-size", live: "12px", reference: "11px", reason: RESETFLOOR },
  { anchor: "reset", property: "line-height", live: "16px", reference: "16.5px", reason: RESETFLOOR },
];

const LEDGER_CATEGORY_EXPANDED: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "drawer", property: "box.y", live: "96px", reference: "96.5px", reason: SUBPX },
  { anchor: "drawer", property: "box.height", live: "503px", reference: "456.5px", reason: DRAWERH },
  { anchor: "search-input", property: "box.y", live: "112px", reference: "112.75px", reason: SUBPX },
  { anchor: "search-input", property: "box.width", live: "261.98px", reference: "265px", reason: DERIVED },
  { anchor: "search-input", property: "box.height", live: "44px", reference: "36px", reason: SEARCH44 },
  { anchor: "search-input", property: "display", live: "flex", reference: "inline-block", reason: SEARCHMARK },
  { anchor: "search-input", property: "padding-right", live: "44px", reference: "12px", reason: SEARCHMARK },
  { anchor: "search-icon", property: "box.y", live: "128px", reference: "124.75px", reason: DERIVED },
  { anchor: "search-icon", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-caption", property: "box.y", live: "169px", reference: "164px", reason: DERIVED },
  { anchor: "time-caption", property: "box.width", live: "33px", reference: "30px", reason: CAPTION11 },
  { anchor: "time-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "time-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "time-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-group", property: "box.y", live: "188.5px", reference: "182px", reason: DERIVED },
  { anchor: "time-group", property: "box.height", live: "48px", reference: "32px", reason: TOUCH44 },
  { anchor: "time-group", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "time-segment-1", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-1", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-2", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-2", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-3", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-3", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "location-caption", property: "box.y", live: "247.5px", reference: "225px", reason: DERIVED },
  { anchor: "location-caption", property: "box.width", live: "39.61px", reference: "36px", reason: CAPTION11 },
  { anchor: "location-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "location-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "location-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "location-button", property: "box.y", live: "267px", reference: "243px", reason: DERIVED },
  { anchor: "location-button", property: "box.height", live: "44px", reference: "32px", reason: TOUCH44 },
  { anchor: "location-button", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "location-pin", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "location-text", property: "box.y", live: "282px", reference: "252px", reason: DERIVED },
  { anchor: "location-chevron", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-accordion", property: "box.y", live: "323px", reference: "289px", reason: DERIVED },
  { anchor: "category-accordion", property: "box.height", live: "202px", reference: "195px", reason: TOUCH44 },
  { anchor: "category-header", property: "box.y", live: "325px", reference: "291px", reason: DERIVED },
  { anchor: "category-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "category-caption", property: "box.y", live: "339.75px", reference: "303px", reason: DERIVED },
  { anchor: "category-caption", property: "box.width", live: "52.81px", reference: "48px", reason: CAPTION11 },
  { anchor: "category-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "category-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "category-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-preview", property: "box.x", live: "90.81px", reference: "86px", reason: DERIVED },
  { anchor: "category-preview", property: "box.y", live: "335.75px", reference: "299px", reason: DERIVED },
  { anchor: "category-preview", property: "box.width", live: "71px", reference: "68px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "type-accordion", property: "box.y", live: "537px", reference: "498px", reason: DERIVED },
  { anchor: "type-accordion", property: "box.height", live: "48px", reference: "41px", reason: TOUCH44 },
  { anchor: "type-header", property: "box.y", live: "539px", reference: "500px", reason: DERIVED },
  { anchor: "type-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "type-caption", property: "box.y", live: "553.75px", reference: "512px", reason: DERIVED },
  { anchor: "type-caption", property: "box.width", live: "26.41px", reference: "24px", reason: CAPTION11 },
  { anchor: "type-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "type-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "type-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "type-preview", property: "box.x", live: "64.41px", reference: "62px", reason: DERIVED },
  { anchor: "type-preview", property: "box.y", live: "549.75px", reference: "508px", reason: DERIVED },
  { anchor: "type-preview", property: "box.width", live: "51px", reference: "48px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "badge", property: "box.x", live: "227.42px", reference: "215.25px", reason: DERIVED },
  { anchor: "badge", property: "box.y", live: "72.13px", reference: "73px", reason: DERIVED },
  { anchor: "badge", property: "box.width", live: "20.61px", reference: "20px", reason: BADGEFLOOR },
  { anchor: "badge", property: "box.height", live: "15.75px", reference: "14.5px", reason: BADGEFLOOR },
  { anchor: "badge", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "badge", property: "font-size", live: "11px", reference: "10px", reason: BADGEFLOOR },
  { anchor: "badge", property: "line-height", live: "13.75px", reference: "12.5px", reason: BADGEFLOOR },
  { anchor: "reset", property: "box.x", live: "285.98px", reference: "289px", reason: DERIVED },
  { anchor: "reset", property: "box.y", live: "116px", reference: "112.5px", reason: DERIVED },
  { anchor: "reset", property: "box.width", live: "64.02px", reference: "61px", reason: RESETFLOOR },
  { anchor: "reset", property: "box.height", live: "36px", reference: "36.5px", reason: RESETFLOOR },
  { anchor: "reset", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "reset", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "reset", property: "font-size", live: "12px", reference: "11px", reason: RESETFLOOR },
  { anchor: "reset", property: "line-height", live: "16px", reference: "16.5px", reason: RESETFLOOR },
  { anchor: "category-chip-1", property: "box.y", live: "381px", reference: "340px", reason: DERIVED },
  { anchor: "category-chip-2", property: "box.y", live: "381px", reference: "340px", reason: DERIVED },
  { anchor: "category-chip-2", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 158, 199)", reason: PASTEL },
  { anchor: "category-chip-3", property: "box.y", live: "381px", reference: "340px", reason: DERIVED },
  { anchor: "category-chip-4", property: "box.y", live: "381px", reference: "340px", reason: DERIVED },
  { anchor: "category-chip-5", property: "box.y", live: "415.5px", reference: "374.5px", reason: DERIVED },
  { anchor: "category-chip-5", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(92, 225, 166)", reason: PASTEL },
  { anchor: "category-chip-6", property: "box.y", live: "415.5px", reference: "374.5px", reason: DERIVED },
  { anchor: "category-chip-6", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(255, 255, 255)", reason: CHIPHASH },
  { anchor: "category-chip-7", property: "box.y", live: "415.5px", reference: "374.5px", reason: DERIVED },
  { anchor: "category-chip-7", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 255, 255)", reason: CHIPHASH },
  { anchor: "category-chip-8", property: "box.y", live: "450px", reference: "409px", reason: DERIVED },
  { anchor: "category-chip-8", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(255, 255, 255)", reason: CHIPHASH },
  { anchor: "category-chip-9", property: "box.y", live: "450px", reference: "409px", reason: DERIVED },
  { anchor: "category-chip-9", property: "background-color", live: "rgb(255, 158, 198)", reference: "rgb(255, 255, 255)", reason: CHIPHASH },
  { anchor: "category-chip-10", property: "box.y", live: "450px", reference: "409px", reason: DERIVED },
  { anchor: "category-chip-10", property: "background-color", live: "rgb(255, 190, 92)", reference: "rgb(255, 255, 255)", reason: CHIPHASH },
  { anchor: "category-chip-11", property: "box.y", live: "484.5px", reference: "443.5px", reason: DERIVED },
  { anchor: "category-chip-11", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(255, 255, 255)", reason: CHIPHASH },
];

const LEDGER_OPEN: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "drawer", property: "box.y", live: "96px", reference: "96.5px", reason: SUBPX },
  { anchor: "drawer", property: "box.height", live: "349px", reference: "302px", reason: DRAWERH },
  { anchor: "search-input", property: "box.y", live: "112px", reference: "112.5px", reason: SUBPX },
  { anchor: "search-input", property: "box.height", live: "44px", reference: "36px", reason: SEARCH44 },
  { anchor: "search-input", property: "display", live: "flex", reference: "inline-block", reason: SEARCHMARK },
  { anchor: "search-input", property: "padding-right", live: "44px", reference: "12px", reason: SEARCHMARK },
  { anchor: "search-icon", property: "box.y", live: "128px", reference: "124.5px", reason: DERIVED },
  { anchor: "search-icon", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-caption", property: "box.y", live: "169px", reference: "163.5px", reason: DERIVED },
  { anchor: "time-caption", property: "box.width", live: "33px", reference: "30px", reason: CAPTION11 },
  { anchor: "time-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "time-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "time-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-group", property: "box.y", live: "188.5px", reference: "181.5px", reason: DERIVED },
  { anchor: "time-group", property: "box.height", live: "48px", reference: "32px", reason: TOUCH44 },
  { anchor: "time-group", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "time-segment-1", property: "box.y", live: "190.5px", reference: "183.5px", reason: DERIVED },
  { anchor: "time-segment-1", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-2", property: "box.y", live: "190.5px", reference: "183.5px", reason: DERIVED },
  { anchor: "time-segment-2", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-3", property: "box.y", live: "190.5px", reference: "183.5px", reason: DERIVED },
  { anchor: "time-segment-3", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "location-caption", property: "box.y", live: "247.5px", reference: "224.5px", reason: DERIVED },
  { anchor: "location-caption", property: "box.width", live: "39.61px", reference: "36px", reason: CAPTION11 },
  { anchor: "location-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "location-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "location-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "location-button", property: "box.y", live: "267px", reference: "242.5px", reason: DERIVED },
  { anchor: "location-button", property: "box.height", live: "44px", reference: "32px", reason: TOUCH44 },
  { anchor: "location-button", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "location-pin", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "location-text", property: "box.y", live: "282px", reference: "251.5px", reason: DERIVED },
  { anchor: "location-chevron", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-accordion", property: "box.y", live: "323px", reference: "288.5px", reason: DERIVED },
  { anchor: "category-accordion", property: "box.height", live: "48px", reference: "41px", reason: TOUCH44 },
  { anchor: "category-header", property: "box.y", live: "325px", reference: "290.5px", reason: DERIVED },
  { anchor: "category-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "category-caption", property: "box.y", live: "339.75px", reference: "302.5px", reason: DERIVED },
  { anchor: "category-caption", property: "box.width", live: "52.81px", reference: "48px", reason: CAPTION11 },
  { anchor: "category-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "category-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "category-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-preview", property: "box.x", live: "90.81px", reference: "86px", reason: DERIVED },
  { anchor: "category-preview", property: "box.y", live: "335.75px", reference: "298.5px", reason: DERIVED },
  { anchor: "category-preview", property: "box.width", live: "51px", reference: "48px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "type-accordion", property: "box.y", live: "383px", reference: "343.5px", reason: DERIVED },
  { anchor: "type-accordion", property: "box.height", live: "48px", reference: "41px", reason: TOUCH44 },
  { anchor: "type-header", property: "box.y", live: "385px", reference: "345.5px", reason: DERIVED },
  { anchor: "type-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "type-caption", property: "box.y", live: "399.75px", reference: "357.5px", reason: DERIVED },
  { anchor: "type-caption", property: "box.width", live: "26.41px", reference: "24px", reason: CAPTION11 },
  { anchor: "type-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "type-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "type-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "type-preview", property: "box.x", live: "64.41px", reference: "62px", reason: DERIVED },
  { anchor: "type-preview", property: "box.y", live: "395.75px", reference: "353.5px", reason: DERIVED },
  { anchor: "type-preview", property: "box.width", live: "51px", reference: "48px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
];

const LEDGER_POPUP: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "popup", property: "box.height", live: "412px", reference: "400px", reason: POPH },
  { anchor: "popup", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: POPSHADOW },
  { anchor: "popup-title-pin", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "popup-row-1", property: "box.height", live: "56.5px", reference: "55px", reason: ROW11 },
  { anchor: "popup-row-1", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "popup-row-2", property: "box.y", live: "134.5px", reference: "133px", reason: ROW11 },
  { anchor: "popup-row-2", property: "box.height", live: "56.5px", reference: "55px", reason: ROW11 },
  { anchor: "popup-row-2", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "popup-row-3", property: "box.y", live: "199px", reference: "196px", reason: ROW11 },
  { anchor: "popup-row-3", property: "box.height", live: "56.5px", reference: "55px", reason: ROW11 },
  { anchor: "popup-row-3", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "popup-row-7", property: "box.y", live: "457px", reference: "448px", reason: ROW11 },
  { anchor: "popup-row-7", property: "box.height", live: "56.5px", reference: "55px", reason: ROW11 },
  { anchor: "popup-row-7", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "popup-row-1-sub", property: "box.width", live: "125.41px", reference: "114px", reason: RADIOW },
  { anchor: "popup-row-1-sub", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "popup-row-1-sub", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "popup-row-1-sub", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "popup-row-2-title", property: "box.y", live: "147.5px", reference: "146px", reason: ROW11 },
  { anchor: "popup-row-2-check", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "popup-footer", property: "box.height", live: "66px", reference: "54px", reason: TOUCH44 },
  { anchor: "popup-reset", property: "box.height", live: "44px", reference: "32px", reason: TOUCH44 },
  { anchor: "popup-close-button", property: "box.height", live: "44px", reference: "32px", reason: TOUCH44 },
];

const LEDGER_TYPE_EXPANDED: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "drawer", property: "box.y", live: "96px", reference: "96.5px", reason: SUBPX },
  { anchor: "drawer", property: "box.height", live: "503px", reference: "456.5px", reason: DRAWERH },
  { anchor: "search-input", property: "box.y", live: "112px", reference: "112.75px", reason: SUBPX },
  { anchor: "search-input", property: "box.width", live: "261.98px", reference: "265px", reason: DERIVED },
  { anchor: "search-input", property: "box.height", live: "44px", reference: "36px", reason: SEARCH44 },
  { anchor: "search-input", property: "display", live: "flex", reference: "inline-block", reason: SEARCHMARK },
  { anchor: "search-input", property: "padding-right", live: "44px", reference: "12px", reason: SEARCHMARK },
  { anchor: "search-icon", property: "box.y", live: "128px", reference: "124.75px", reason: DERIVED },
  { anchor: "search-icon", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-caption", property: "box.y", live: "169px", reference: "164px", reason: DERIVED },
  { anchor: "time-caption", property: "box.width", live: "33px", reference: "30px", reason: CAPTION11 },
  { anchor: "time-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "time-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "time-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "time-group", property: "box.y", live: "188.5px", reference: "182px", reason: DERIVED },
  { anchor: "time-group", property: "box.height", live: "48px", reference: "32px", reason: TOUCH44 },
  { anchor: "time-group", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "time-segment-1", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-1", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-2", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-2", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "time-segment-3", property: "box.y", live: "190.5px", reference: "184px", reason: DERIVED },
  { anchor: "time-segment-3", property: "box.height", live: "44px", reference: "28px", reason: TOUCH44 },
  { anchor: "location-caption", property: "box.y", live: "247.5px", reference: "225px", reason: DERIVED },
  { anchor: "location-caption", property: "box.width", live: "39.61px", reference: "36px", reason: CAPTION11 },
  { anchor: "location-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "location-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "location-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(115, 115, 115)", reason: MUTED },
  { anchor: "location-button", property: "box.y", live: "267px", reference: "243px", reason: DERIVED },
  { anchor: "location-button", property: "box.height", live: "44px", reference: "32px", reason: TOUCH44 },
  { anchor: "location-button", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "location-pin", property: "color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "location-text", property: "box.y", live: "282px", reference: "252px", reason: DERIVED },
  { anchor: "location-chevron", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-accordion", property: "box.y", live: "323px", reference: "289px", reason: DERIVED },
  { anchor: "category-accordion", property: "box.height", live: "48px", reference: "41px", reason: TOUCH44 },
  { anchor: "category-header", property: "box.y", live: "325px", reference: "291px", reason: DERIVED },
  { anchor: "category-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "category-caption", property: "box.y", live: "339.75px", reference: "303px", reason: DERIVED },
  { anchor: "category-caption", property: "box.width", live: "52.81px", reference: "48px", reason: CAPTION11 },
  { anchor: "category-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "category-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "category-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "category-preview", property: "box.x", live: "90.81px", reference: "86px", reason: DERIVED },
  { anchor: "category-preview", property: "box.y", live: "335.75px", reference: "299px", reason: DERIVED },
  { anchor: "category-preview", property: "box.width", live: "51px", reference: "48px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "category-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "type-accordion", property: "box.y", live: "383px", reference: "344px", reason: DERIVED },
  { anchor: "type-accordion", property: "box.height", live: "202px", reference: "195px", reason: TOUCH44 },
  { anchor: "type-header", property: "box.y", live: "385px", reference: "346px", reason: DERIVED },
  { anchor: "type-header", property: "box.height", live: "44px", reference: "37px", reason: TOUCH44 },
  { anchor: "type-caption", property: "box.y", live: "399.75px", reference: "358px", reason: DERIVED },
  { anchor: "type-caption", property: "box.width", live: "26.41px", reference: "24px", reason: CAPTION11 },
  { anchor: "type-caption", property: "box.height", live: "14px", reference: "13px", reason: CAPTION11 },
  { anchor: "type-caption", property: "font-size", live: "11px", reference: "10px", reason: CAPTION11 },
  { anchor: "type-caption", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "type-preview", property: "box.x", live: "64.41px", reference: "62px", reason: DERIVED },
  { anchor: "type-preview", property: "box.y", live: "395.75px", reference: "354px", reason: DERIVED },
  { anchor: "type-preview", property: "box.width", live: "77.61px", reference: "74px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "box.height", live: "22.5px", reference: "21px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "font-size", live: "11px", reference: "10px", reason: PREVIEW11 },
  { anchor: "type-preview", property: "line-height", live: "16.5px", reference: "15px", reason: PREVIEW11 },
  { anchor: "badge", property: "box.x", live: "227.42px", reference: "215.25px", reason: DERIVED },
  { anchor: "badge", property: "box.y", live: "72.13px", reference: "73px", reason: DERIVED },
  { anchor: "badge", property: "box.width", live: "20.61px", reference: "20px", reason: BADGEFLOOR },
  { anchor: "badge", property: "box.height", live: "15.75px", reference: "14.5px", reason: BADGEFLOOR },
  { anchor: "badge", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "badge", property: "font-size", live: "11px", reference: "10px", reason: BADGEFLOOR },
  { anchor: "badge", property: "line-height", live: "13.75px", reference: "12.5px", reason: BADGEFLOOR },
  { anchor: "reset", property: "box.x", live: "285.98px", reference: "289px", reason: DERIVED },
  { anchor: "reset", property: "box.y", live: "116px", reference: "112.5px", reason: DERIVED },
  { anchor: "reset", property: "box.width", live: "64.02px", reference: "61px", reason: RESETFLOOR },
  { anchor: "reset", property: "box.height", live: "36px", reference: "36.5px", reason: RESETFLOOR },
  { anchor: "reset", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: ICONRED },
  { anchor: "reset", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
  { anchor: "reset", property: "font-size", live: "12px", reference: "11px", reason: RESETFLOOR },
  { anchor: "reset", property: "line-height", live: "16px", reference: "16.5px", reason: RESETFLOOR },
  { anchor: "type-chip-1", property: "box.y", live: "441px", reference: "395px", reason: DERIVED },
  { anchor: "type-chip-2", property: "box.y", live: "441px", reference: "395px", reason: DERIVED },
  { anchor: "type-chip-3", property: "box.y", live: "441px", reference: "395px", reason: DERIVED },
  { anchor: "type-chip-4", property: "box.y", live: "441px", reference: "395px", reason: DERIVED },
  { anchor: "type-chip-5", property: "box.y", live: "475.5px", reference: "429.5px", reason: DERIVED },
  { anchor: "type-chip-6", property: "box.y", live: "475.5px", reference: "429.5px", reason: DERIVED },
  { anchor: "type-chip-7", property: "box.y", live: "475.5px", reference: "429.5px", reason: DERIVED },
  { anchor: "type-chip-8", property: "box.y", live: "510px", reference: "464px", reason: DERIVED },
  { anchor: "type-chip-9", property: "box.y", live: "510px", reference: "464px", reason: DERIVED },
  { anchor: "type-chip-10", property: "box.y", live: "510px", reference: "464px", reason: DERIVED },
  { anchor: "type-chip-11", property: "box.y", live: "544.5px", reference: "498.5px", reason: DERIVED },
];

export interface DrawerFrame {
  id: string;
  prototype: string;
  searchParams: string;
  /** Extra props over PROPS (a frame brings its own temporal choice or location). */
  props?: Record<string, unknown>;
  openAccordion?: 'category' | 'type';
  openLocationPopup?: boolean;
  liveRoot?: string;
  referenceRoot?: string;
  anchors: PrototypeParityRule['anchors'];
  acceptedDeviations?: PrototypeParityRule['acceptedDeviations'];
}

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
      beforeScript: `window.__EVENT_DISCOVERY_HEADER__ = ${JSON.stringify({ props: { ...PROPS, ...(frame.props ?? {}) }, searchParams: frame.searchParams, openDrawer: true, openAccordion: frame.openAccordion, openLocationPopup: frame.openLocationPopup })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: frame.prototype,
        referenceRoot: frame.referenceRoot ?? '#topFloatingHeader > div',
        liveRoot: frame.liveRoot ?? '[data-testid="discovery-header"]',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: frame.anchors,
        acceptedDeviations: frame.acceptedDeviations ?? [],
      },
    ],
  };
}

export const FILTER_DRAWER_FRAMES: DrawerFrame[] = [
  { id: 'mobile-drawer-open', prototype: `${FRAMES_DIR}/grid-filter-drawer-open.html`, searchParams: '', anchors: BASE_ANCHORS, acceptedDeviations: LEDGER_OPEN },
  { id: 'mobile-category-active', prototype: `${FRAMES_DIR}/grid-filter-category-active.html`, searchParams: 'categories=MUSIC', props: { temporalFilter: 'TODAY' }, anchors: [...BASE_ANCHORS, ...ACTIVE_ANCHORS], acceptedDeviations: LEDGER_ACTIVE },
  { id: 'mobile-category-expanded', prototype: `${FRAMES_DIR}/grid-filter-category-expanded.html`, searchParams: 'categories=MUSIC', openAccordion: 'category', anchors: [...BASE_ANCHORS, ...ACTIVE_ANCHORS, ...CHIPS(1, 'category', 11)], acceptedDeviations: LEDGER_CATEGORY_EXPANDED },
  { id: 'mobile-type-expanded', prototype: `${FRAMES_DIR}/grid-filter-type-expanded.html`, searchParams: 'types=CONCERT', openAccordion: 'type', anchors: [...BASE_ANCHORS, ...ACTIVE_ANCHORS, ...CHIPS(2, 'type', 11)], acceptedDeviations: LEDGER_TYPE_EXPANDED },
  { id: 'mobile-location-popup', prototype: `${FRAMES_DIR}/grid-filter-location-popup.html`, searchParams: '', props: { selectedValue: 'loc-1' }, openLocationPopup: true, liveRoot: '[data-testid="location-filter-dialog"]', referenceRoot: '#locationModal > div', anchors: POPUP_ANCHORS, acceptedDeviations: LEDGER_POPUP },
];

export const filterDrawerEntryName = (frame: DrawerFrame): string => `event-discovery-panel:prototype-parity-${frame.id}:390x900`;
export const filterDrawerEntries = FILTER_DRAWER_FRAMES.map((frame) => ({ name: filterDrawerEntryName(frame), entry: buildFilterDrawerParityEntry(frame) }));
for (const { name, entry } of filterDrawerEntries) registerManifestEntry(name, entry);
