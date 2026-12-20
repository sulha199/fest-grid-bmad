/**
 * Prototype parity for the event-detail action bar (phone, below lg): the real `EventActionPanel`
 * (`variant="bar"`, `packages/ui/src/features/events/EventActionPanel.tsx`) against the validated
 * prototype `prototypes/registration-cta/event-detail/bar-states.html`, frame by frame.
 *
 * What is covered: the frames whose states the shipped component implements today
 *   - C1 "Registration closed, event upcoming: calendar is primary"  -> `ADD_TO_CALENDAR` primary
 *   - C3 "Live now with a location: directions is primary"           -> `DIRECTIONS` primary + status line
 * What is NOT covered, on purpose: A1-A6 and B1-B4 (registration / contact primaries, Story 12.5a, not built),
 * C2 (registration not open yet, same), C4 (join online, deferred), C5 (ended: no bar renders, covered by
 * `EventActionPanel.test.tsx`). Add a manifest entry here when the component grows that state.
 *
 * How to read a failure: each finding names the anchor, the property, the live value and the prototype
 * value. Either fix the component, or record the difference in `acceptedDeviations` WITH the owner decision
 * that allows it (a stale or reason-less entry fails). Never widen a tolerance to get green.
 *
 * Both renders use `vendor/tailwind.parity.generated.css`, built from the real `apps/web` Tailwind config
 * and `globals.css`; regenerate it with `pnpm --filter @festgrid/visual-audit build:vendor-parity-tailwind`
 * after adding a class to the component or a prototype to the glob.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { ICON_PAINT_PROPERTIES, LAYOUT_PROPERTIES } from '../src/rules/prototype-parity.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = 'design-artifacts/UX-festgrid-run-1/prototypes/registration-cta/event-detail/bar-states.html';
const ENTRY_FILE = 'manifests/client-entries/event-action-panel-entry.ts';

/** The prototype's own strings (Indonesian), so a text difference never confounds geometry or style. */
const LABELS = {
  actionRegionLabel: 'Aksi acara',
  actionBarLoadingLabel: 'Memuat aksi acara',
  actionFavoriteLabel: 'Simpan ke favorit',
  actionCalendarLabel: 'Tambah ke kalender',
  actionShareLabel: 'Bagikan',
  addToCalendarButtonLabel: 'Tambah ke kalender',
  directionsButtonLabel: 'Petunjuk arah',
  directionsTrustLine: 'Membuka Google Maps',
  linkOpensNewTabLabel: '(terbuka di tab baru)',
  eventEndedLabel: 'Selesai',
};

/** The prototype's frame is 390px wide with a 4px border, so the bar spans 382px. */
const FRAME_INNER_WIDTH_PX = 382;

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style></head>` +
    `<body class="bg-background text-foreground" style="margin:0"><div style="width:${FRAME_INNER_WIDTH_PX}px">${bodyHtml}</div></body></html>`;
}

/** The region of the prototype frame whose caption is exactly `caption` (one frame = one state). */
function referenceRootFor(caption: string): string {
  return `div:has(> div.font-mono:text-is(${JSON.stringify(caption)})) [role="region"]`;
}

export interface FrameSpec {
  id: string;
  caption: string;
  panel: { timeState: 'LIVE' | 'UPCOMING'; hasPlace: boolean; canAddToCalendar: boolean; statusLine?: string };
  /** Anchors beyond the common ones. */
  anchors?: PrototypeParityRule['anchors'];
  acceptedDeviations?: PrototypeParityRule['acceptedDeviations'];
}

/**
 * Layout only, by rule: `EXPERIENCE.md` A-8 says the `registration-cta` prototypes are "not authoritative for colour or
 * markup ... translate their layout, never their classes or markup". So the contract measured here is where each visible
 * element sits and how big it is (box geometry relative to the bar, plus type size), never its colour, shadow, radius
 * or the padding structure of the prototype's own wrapper divs.
 */
/**
 * What an element's own look contributes to where things sit: type size and leading (always), plus, on the primary, the
 * inner padding (it decides how much room the label has before it truncates) and the properties the owner has not ruled on.
 * Shape (radius), weight and shadow are compared but are NOT layout: any difference is recorded as an `open` ledger entry
 * pinned to its values, so it is reported on every run and cannot drift further unnoticed. Colour is compared the same way (A-8: the prototypes
 * are not authoritative for it, so a difference never fails by itself; it is an owner question, and a colour that fails contrast is `accepted` citing A-8).
 */
const PRIMARY_PROPERTIES = [...LAYOUT_PROPERTIES, 'font-weight', 'padding-left', 'padding-right', 'border-top-left-radius', 'box-shadow', 'color', 'background-color'];
const ICON_BUTTON_PROPERTIES = ['border-top-left-radius', 'border-top-width', 'background-color', 'color', 'border-top-color'];

/** An icon's size is the contract; where it sits follows from its button's box and the label (both compared). */
const ICON_SIZE: Array<'width' | 'height'> = ['width', 'height'];

const PRIMARY_LIVE = ':scope > div > .min-w-0.flex-1 > *';
const PRIMARY_REF = ':scope > div > button.flex-1';

const COMMON_ANCHORS: PrototypeParityRule['anchors'] = [
  // The bar's own box (its height is the sum of every inset) and its top border (a removed 1px border moves the content 0.5px).
  { name: 'bar', selector: ':scope', referenceSelector: ':scope', properties: ['border-top-width', 'border-top-color', 'background-color'] },
  // The <p> box includes the prototype's wrapper padding (markup), so only its type size is compared; the visible dot below carries the position.
  { name: 'status-line', selector: ':scope > p', referenceSelector: ':scope > p', compareBox: false, properties: [...LAYOUT_PROPERTIES, 'color'] },
  { name: 'primary', selector: PRIMARY_LIVE, referenceSelector: PRIMARY_REF, properties: PRIMARY_PROPERTIES },
  { name: 'primary-icon', selector: `${PRIMARY_LIVE} svg:first-of-type`, referenceSelector: `${PRIMARY_REF} svg:first-of-type`, compareBox: ICON_SIZE, properties: [...ICON_PAINT_PROPERTIES] },
  { name: 'favorite', selector: '[aria-label="Simpan ke favorit"]', referenceSelector: '[aria-label="Simpan ke favorit"]', properties: ICON_BUTTON_PROPERTIES },
  { name: 'favorite-icon', selector: '[aria-label="Simpan ke favorit"] svg', referenceSelector: '[aria-label="Simpan ke favorit"] svg', compareBox: ICON_SIZE, properties: [...ICON_PAINT_PROPERTIES] },
  { name: 'share', selector: '[aria-label="Bagikan"]', referenceSelector: '[aria-label="Bagikan"]', properties: ICON_BUTTON_PROPERTIES },
  { name: 'share-icon', selector: '[aria-label="Bagikan"] svg', referenceSelector: '[aria-label="Bagikan"] svg', compareBox: ICON_SIZE, properties: [...ICON_PAINT_PROPERTIES] },
];

/**
 * 0.25 px, not the engine's 1 px: the rule pins pixel spacing, and with 1 px a 2 px change of a centred child (it moves 1 px)
 * or the removal of the 1 px top border (it moves 0.5 px) went unseen. Chromium lays both sides out identically (the unmutated
 * control is clean at 0 px), so 0.25 px only absorbs float noise.
 */
const TOLERANCE_PX = 0.25;

/** Exported for the proof spec's negative canaries (never part of the real gate). */
export function buildActionBarParityEntry(frame: FrameSpec): ManifestEntry {
  return {
    component: 'EventActionPanel',
    variant: `bar-prototype-parity-${frame.id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_ACTION_PANEL__ = ${JSON.stringify({ ...frame.panel, labels: LABELS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: referenceRootFor(frame.caption),
        liveRoot: '[role="region"]',
        // `bar-states.html` is a multi-frame page (min-w-[1300px]); render it wide enough to hold the frames.
        referenceViewport: { width: 1400, height: 1000 },
        properties: [...LAYOUT_PROPERTIES],
        tolerancePx: TOLERANCE_PX,
        anchors: [...COMMON_ANCHORS, ...(frame.anchors ?? [])],
        acceptedDeviations: frame.acceptedDeviations ?? [],
      },
    ],
  };
}


// ---- The ledger: every remaining difference from the prototype, with its basis. -------------------------------------

/** Accepted: the owner decided it. The text names the record, so the entry can be checked. */
const BASIS_LIVE_LINE_ONLY =
  'Story 12.5 AC 18 (owner answer Q2 "LIVE line only", 2026-12-16): the phone bar has a status line for a LIVE event only; ' +
  'the registration-closed / closing-date line of this frame is Story 12.5a (listed under "Stays out" in the story).';
const BASIS_G2_OPTION_A =
  'Owner answer G2 = option A (2026-12-16, decisions/p-12-5.md, "Answers G1 and G2"): the Directions trust line is the second line ' +
  'inside the 44 px primary, so the primary text is 16 px leading, not the prototype\'s single 20 px line.';

const OPEN_SINCE = 'since 2026-12-18 (the gate was tightened and found it)';
const BASIS_PRIMARY_PADDING =
  `Undecided ${OPEN_SINCE}: the live primary has px-4 (16 px) inside the 44 px control, the prototype px-3 (12 px). It narrows the room the label has before it truncates.`;
const BASIS_COLOUR =
  `Undecided ${OPEN_SINCE}: colour is compared but the prototype is not authoritative for it (EXPERIENCE.md A-8: it predates the contrast change, tokens and a11y rules win). ` +
  'Live bar is a solid background, the prototype is bg-background/95 with backdrop-blur; its favorite and share buttons are filled (bg-background), live ones are transparent; ' +
  'the live status dot is bg-current (emerald-700), the prototype\'s is the bg-success token.';
const BASIS_LABEL_DERIVED =
  `Derived from the open differences above (bold label is wider, 20 px vs 16 px icon, the live-only external-link icon in C3), ${OPEN_SINCE}. ` +
  'Not pinned: a glyph box depends on the installed font; the root causes are pinned.';

/** Accepted: the global neobrutalist theme (owner, 2026-12-20) is newer than this registration-cta prototype, so the shipped value wins (Who-wins table, rule 2). */
const BASIS_THEME =
  'Owner decision 2026-12-20: the neobrutalist theme is applied globally (prototypes/neobrutalism/, tokens in apps/web globals.css, Button primitive). ' +
  'It is newer than this registration-cta prototype (A-8: not authoritative for colour or markup), so the themed Button wins: yellow brand fill with ink text, ' +
  'rounded-md, semibold, 2px ink border and a hard 2px offset shadow.';

/** Accepted: the owner asked for the phone bar to take the style and layout of the neobrutalism event-detail prototype (2026-12-20). */
const BASIS_NEO_BAR =
  'Owner decision 2026-12-20 ("terapkan style dan layout", detail page stage 1): the action bar takes the style of prototypes/neobrutalism/event-detail-timeline.html, ' +
  'which is newer than this registration-cta prototype (A-8: not authoritative for colour or markup): dark coral bar (--cta-bar) with a 2px ink top border, ' +
  'white icon buttons with a 2px ink border, a mono uppercase white status line with a yellow 8px dot.';
const BASIS_NEO_BORDER_SHIFT =
  `${BASIS_NEO_BAR} The 2px top border (the prototype's was 1px) moves everything below it, and grows the bar, by 1px.`;
const BASIS_NEO_LINE_AND_BORDER =
  `${BASIS_LIVE_LINE_ONLY} Together with the 2px neobrutalist top border (the prototype's was 1px, Owner decision 2026-12-20): 26px line minus 1px = 25px.`;
const BASIS_NEO_G2_AND_BORDER =
  `${BASIS_G2_OPTION_A} Together with the 2px neobrutalist top border (Owner decision 2026-12-20): 6px, minus the 1px border = 5px.`;
const BASIS_NEO_LABEL =
  'Owner decision 2026-12-20: the primary label is bold uppercase with letter spacing and its icon is 20px (prototypes/neobrutalism/event-detail-timeline.html), so the label box is wider and starts elsewhere. ' +
  'Not pinned: a glyph box depends on the installed font; the root causes (weight, case, icon size) are pinned.';

/** An undecided difference, pinned to the values it was found at: a further change of either value is a finding again. */
function open(anchor: string, property: string, live: string, reference: string, reason: string): NonNullable<FrameSpec['acceptedDeviations']>[number] {
  return { anchor, property, status: 'open', live, reference, reason };
}
// Tailwind's `shadow-sm` / `shadow-md` are the theme's hard offset shadows now (tailwind.config.ts), on both sides.
const SHADOW_LIVE = 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px';
const SHADOW_PROTOTYPE = 'rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px';

/** The undecided differences both frames share (the same buttons in both). Each frame adds its derived label entries. */
const THEME_DECIDED: NonNullable<FrameSpec['acceptedDeviations']> = [
  { anchor: 'primary', property: 'border-top-left-radius', live: '6px', reference: '12px', reason: BASIS_THEME },
  { anchor: 'primary', property: 'box-shadow', live: SHADOW_LIVE, reference: SHADOW_PROTOTYPE, reason: BASIS_THEME },
  { anchor: 'primary', property: 'color', live: 'rgb(17, 17, 17)', reference: 'rgb(253, 252, 240)', reason: BASIS_THEME },
  { anchor: 'primary', property: 'background-color', live: 'rgb(255, 222, 89)', reference: 'rgb(17, 17, 17)', reason: BASIS_THEME },
  { anchor: 'primary-icon', property: 'stroke', live: 'rgb(17, 17, 17)', reference: 'rgb(253, 252, 240)', reason: BASIS_THEME },
  { anchor: 'favorite', property: 'border-top-left-radius', live: '6px', reference: '12px', reason: BASIS_THEME },
  { anchor: 'share', property: 'border-top-left-radius', live: '6px', reference: '12px', reason: BASIS_THEME },
];
const INK = 'rgb(17, 17, 17)';
const PROTOTYPE_BORDER = 'rgb(211, 210, 197)';
/** The bar's neobrutalist look, shared by both frames (Owner decision 2026-12-20). */
const BAR_THEME_DECIDED: NonNullable<FrameSpec['acceptedDeviations']> = [
  { anchor: 'bar', property: 'border-top-width', live: '2px', reference: '1px', reason: BASIS_NEO_BAR },
  { anchor: 'bar', property: 'border-top-color', live: INK, reference: PROTOTYPE_BORDER, reason: BASIS_NEO_BAR },
  { anchor: 'bar', property: 'background-color', live: 'rgb(144, 34, 24)', reference: 'rgba(253, 252, 240, 0.95)', reason: BASIS_NEO_BAR },
  ...(['favorite', 'share'] as const).flatMap((anchor) => [
    { anchor, property: 'border-top-width', live: '2px', reference: '1px', reason: BASIS_NEO_BAR },
    { anchor, property: 'border-top-color', live: INK, reference: PROTOTYPE_BORDER, reason: BASIS_NEO_BAR },
    { anchor, property: 'background-color', live: 'rgb(255, 255, 255)', reference: 'rgb(253, 252, 240)', reason: BASIS_NEO_BAR },
  ]),
];
const OPEN_BOTH_FRAMES: NonNullable<FrameSpec['acceptedDeviations']> = [
  ...THEME_DECIDED,
  open('primary', 'padding-left', '16px', '12px', BASIS_PRIMARY_PADDING),
  open('primary', 'padding-right', '16px', '12px', BASIS_PRIMARY_PADDING),
  ...BAR_THEME_DECIDED,
];

export const C1_CAPTION = 'C1. Registration closed, event upcoming: calendar is primary';
export const C3_CAPTION = 'C3. Live now with a location: directions is primary';

export const C1_FRAME: FrameSpec = {
  id: 'c1-calendar-primary',
  caption: C1_CAPTION,
  panel: { timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: true },
  // The live label is a bare text node of the Button, the prototype's is a span: compare the glyph box.
  anchors: [{ name: 'primary-label', selector: PRIMARY_LIVE, referenceSelector: PRIMARY_REF, measure: 'text', properties: [] }],
  acceptedDeviations: [
    // The prototype frame carries a "Pendaftaran ditutup" line the shipped bar does not: it pushes everything below it down 26 px.
    { anchor: 'status-line', property: '(element)', live: 'missing', reference: 'present', reason: BASIS_LIVE_LINE_ONLY },
    { anchor: 'bar', property: 'box.height', live: '66px', reference: '91px', reason: BASIS_NEO_LINE_AND_BORDER },
    { anchor: 'primary', property: 'box.y', live: '12px', reference: '37px', reason: BASIS_NEO_LINE_AND_BORDER },
    { anchor: 'favorite', property: 'box.y', live: '12px', reference: '37px', reason: BASIS_NEO_LINE_AND_BORDER },
    { anchor: 'share', property: 'box.y', live: '12px', reference: '37px', reason: BASIS_NEO_LINE_AND_BORDER },
    { anchor: 'primary-label', property: 'box.y', live: '26px', reference: '51px', reason: BASIS_NEO_LINE_AND_BORDER },
    { anchor: 'primary-label', property: 'box.x', reason: BASIS_NEO_LABEL },
    { anchor: 'primary-label', property: 'box.width', reason: BASIS_NEO_LABEL },
    ...OPEN_BOTH_FRAMES,
  ],
};

export const C3_FRAME: FrameSpec = {
  id: 'c3-directions-primary-live',
  caption: C3_CAPTION,
  panel: { timeState: 'LIVE', hasPlace: true, canAddToCalendar: false, statusLine: 'Sedang berlangsung · s/d 12 Des' },
  // The live dot is the one visible element of the status line whose box is not markup padding.
  acceptedDeviations: [
    { anchor: 'primary', property: 'line-height', live: '16px', reference: '20px', reason: BASIS_G2_OPTION_A },
    { anchor: 'bar', property: 'box.height', live: '92px', reference: '91px', reason: BASIS_NEO_BORDER_SHIFT },
    { anchor: 'primary', property: 'box.y', live: '38px', reference: '37px', reason: BASIS_NEO_BORDER_SHIFT },
    { anchor: 'favorite', property: 'box.y', live: '38px', reference: '37px', reason: BASIS_NEO_BORDER_SHIFT },
    { anchor: 'share', property: 'box.y', live: '38px', reference: '37px', reason: BASIS_NEO_BORDER_SHIFT },
    { anchor: 'status-line', property: 'color', live: 'rgb(255, 255, 255)', reference: 'rgb(4, 120, 87)', reason: BASIS_NEO_BAR },
    { anchor: 'status-dot', property: 'box.width', live: '8px', reference: '6px', reason: BASIS_NEO_BAR },
    { anchor: 'status-dot', property: 'box.height', live: '8px', reference: '6px', reason: BASIS_NEO_BAR },
    { anchor: 'status-dot', property: 'background-color', live: 'rgb(255, 222, 89)', reference: 'rgb(11, 131, 91)', reason: BASIS_NEO_BAR },
    { anchor: 'status-text', property: 'box.x', live: '30px', reference: '28px', reason: BASIS_NEO_BAR },
    { anchor: 'status-text', property: 'box.y', live: '13px', reference: '12px', reason: BASIS_NEO_BAR },
    { anchor: 'status-text', property: 'box.width', reason: BASIS_NEO_LABEL },
    { anchor: 'primary-label', property: 'box.y', live: '44px', reference: '49px', reason: BASIS_NEO_G2_AND_BORDER },
    { anchor: 'primary-label', property: 'box.width', reason: BASIS_NEO_LABEL },
    { anchor: 'primary-label', property: 'box.height', live: '16px', reference: '20px', reason: BASIS_G2_OPTION_A },
    ...OPEN_BOTH_FRAMES,
    // The live-only external-link icon beside the label moves it left; a glyph box depends on the installed font, so not pinned.
    { anchor: 'primary-label', property: 'box.x', status: 'open', reason: BASIS_LABEL_DERIVED },
  ],
  anchors: [
    { name: 'status-dot', selector: ':scope > p > span[aria-hidden="true"]', referenceSelector: ':scope > p > span.rounded-full', properties: ['background-color'] },
    // Bare text on the prototype side, a span on the live side: compare where the glyphs sit.
    { name: 'status-text', selector: ':scope > p', referenceSelector: ':scope > p', measure: 'text', properties: [] },
    { name: 'primary-label', selector: `${PRIMARY_LIVE} span.min-w-0.truncate`, referenceSelector: `${PRIMARY_REF} span.truncate`, properties: [] },
  ],
};

export const c1Entry: ManifestEntry = buildActionBarParityEntry(C1_FRAME);
export const c3Entry: ManifestEntry = buildActionBarParityEntry(C3_FRAME);

export const C1_ENTRY_NAME = 'event-action-panel:bar-prototype-parity-c1-calendar-primary:390x300';
export const C3_ENTRY_NAME = 'event-action-panel:bar-prototype-parity-c3-directions-primary-live:390x300';

registerManifestEntry(C1_ENTRY_NAME, c1Entry);
registerManifestEntry(C3_ENTRY_NAME, c3Entry);
