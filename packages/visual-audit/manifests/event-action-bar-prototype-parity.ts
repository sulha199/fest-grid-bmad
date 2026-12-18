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
import { LAYOUT_PROPERTIES } from '../src/rules/prototype-parity.js';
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
const COMMON_ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'bar', selector: ':scope', referenceSelector: ':scope', properties: [] },
  // The <p> box includes the prototype's wrapper padding (markup), so only its type size is compared; the visible dot below carries the position.
  { name: 'status-line', selector: ':scope > p', referenceSelector: ':scope > p', compareBox: false },
  { name: 'primary', selector: ':scope > div > .min-w-0.flex-1 > *', referenceSelector: ':scope > div > button.flex-1' },
  // An icon-only button has no text, so only its box is compared.
  { name: 'favorite', selector: '[aria-label="Simpan ke favorit"]', referenceSelector: '[aria-label="Simpan ke favorit"]', properties: [] },
  { name: 'share', selector: '[aria-label="Bagikan"]', referenceSelector: '[aria-label="Bagikan"]', properties: [] },
];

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

/**
 * Open: nobody has decided it. Searched Story 12.5 and decisions/p-12-5.md on 2026-12-18 and found no record of the bar
 * using a 12 px side inset and a 4 px gap (`px-3`, `gap-1` in `EventActionPanel.tsx`) against the prototype's 16 px and 8 px
 * (`px-4`, `gap-2`). The owner either asks for the prototype's spacing or accepts the component's; until then it stays listed.
 */
const OPEN_SIDE_INSET =
  'OPEN since 2026-12-18, undecided: the component\'s bar has a 12 px side inset and a 4 px gap, the prototype 16 px and 8 px. ' +
  'No owner decision found in Story 12.5 or decisions/p-12-5.md.';

type Deviations = NonNullable<PrototypeParityRule['acceptedDeviations']>;

/** The horizontal differences both frames share (inset 12 vs 16 px, gap 4 vs 8 px): primary shifts and narrows, icons shift. */
const OPEN_HORIZONTAL: Deviations = [
  { anchor: 'primary', property: 'box.x', status: 'open', reason: OPEN_SIDE_INSET },
  { anchor: 'primary', property: 'box.width', status: 'open', reason: OPEN_SIDE_INSET },
  { anchor: 'favorite', property: 'box.x', status: 'open', reason: OPEN_SIDE_INSET },
  { anchor: 'share', property: 'box.x', status: 'open', reason: OPEN_SIDE_INSET },
];

export const C1_CAPTION = 'C1. Registration closed, event upcoming: calendar is primary';
export const C3_CAPTION = 'C3. Live now with a location: directions is primary';

export const C1_FRAME: FrameSpec = {
  id: 'c1-calendar-primary',
  caption: C1_CAPTION,
  panel: { timeState: 'UPCOMING', hasPlace: false, canAddToCalendar: true },
  acceptedDeviations: [
    // The prototype frame carries a "Pendaftaran ditutup" line the shipped bar does not: it pushes everything below it down 26 px.
    { anchor: 'status-line', property: '(element)', reason: BASIS_LIVE_LINE_ONLY },
    { anchor: 'bar', property: 'box.height', reason: BASIS_LIVE_LINE_ONLY },
    { anchor: 'primary', property: 'box.y', reason: BASIS_LIVE_LINE_ONLY },
    { anchor: 'favorite', property: 'box.y', reason: BASIS_LIVE_LINE_ONLY },
    { anchor: 'share', property: 'box.y', reason: BASIS_LIVE_LINE_ONLY },
    ...OPEN_HORIZONTAL,
  ],
};

export const C3_FRAME: FrameSpec = {
  id: 'c3-directions-primary-live',
  caption: C3_CAPTION,
  panel: { timeState: 'LIVE', hasPlace: true, canAddToCalendar: false, statusLine: 'Sedang berlangsung · s/d 12 Des' },
  // The live dot is the one visible element of the status line whose box is not markup padding.
  acceptedDeviations: [
    { anchor: 'primary', property: 'line-height', reason: BASIS_G2_OPTION_A },
    ...OPEN_HORIZONTAL,
    { anchor: 'status-dot', property: 'box.x', status: 'open', reason: OPEN_SIDE_INSET },
  ],
  anchors: [{ name: 'status-dot', selector: ':scope > p > span[aria-hidden="true"]', referenceSelector: ':scope > p > span.rounded-full', properties: [] }],
};

export const c1Entry: ManifestEntry = buildActionBarParityEntry(C1_FRAME);
export const c3Entry: ManifestEntry = buildActionBarParityEntry(C3_FRAME);

export const C1_ENTRY_NAME = 'event-action-panel:bar-prototype-parity-c1-calendar-primary:390x300';
export const C3_ENTRY_NAME = 'event-action-panel:bar-prototype-parity-c3-directions-primary-live:390x300';

registerManifestEntry(C1_ENTRY_NAME, c1Entry);
registerManifestEntry(C3_ENTRY_NAME, c3Entry);
