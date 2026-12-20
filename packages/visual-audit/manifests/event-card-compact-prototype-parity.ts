/**
 * Prototype parity for the mobile calendar row card (`EventCardCompact`, no-image fallback, 326 px frame): the real component
 * against `prototypes/event-card-calendar-row/thumbnail-fallback.html`, narrow frame.
 *
 * This is the SECOND use of the prototype fast path (`.claude/skills/prototype-parity/references/protocol.md`). Unlike the registration-cta
 * prototypes, this one is validated against a source PNG and was NOT declared non-authoritative for colour (A-8 is about
 * `registration-cta/`), so colour and shape are compared along with layout. It is dated 2026-09-14, and the component has changed
 * since (user feedback of 2026-09-27, tokens in `event-card-media-tokens.ts`): the first run's differences are therefore a mix of
 * real drift and a stale prototype. That distinction is the owner's, so every difference is recorded `open`, pinned.
 *
 * STATUS: DRAFT, NOT REGISTERED (not in `manifests/index.ts`). The first red run (2026-12-18) found 64 differences in 252 compared
 * values (25 %), in the date box, the badges and the favorite control. Those live in `EventCardMediaPrimitives.tsx` (16 importers,
 * tier 3) and `event-card-media-tokens.ts` (tier 4), which the prototype fast path may not change by itself, and the prototype
 * (2026-09-14) predates the shipped sizing (12 px badges, `text-3xl` day, `min-w-11` favorite). The owner has to say which wins
 * before this entry gets a ledger and is registered. To run it meanwhile: `pnpm --filter @festgrid/visual-audit parity:report -- <COMPACT_ENTRY_NAME> --module=manifests/event-card-compact-prototype-parity.ts`.
 *
 * Both renders use `vendor/tailwind.parity.generated.css` (`pnpm --filter @festgrid/visual-audit build:vendor-parity-tailwind`).
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import { ICON_PAINT_PROPERTIES } from '../src/rules/prototype-parity.js';

const PROTOTYPE = 'design-artifacts/UX-festgrid-run-1/prototypes/event-card-calendar-row/thumbnail-fallback.html';
const ENTRY_FILE = 'manifests/client-entries/event-card-compact-entry.ts';
const FRAME_WIDTH_PX = 326;
const FRAME_CAPTION = '326px -- narrow mobile (390px viewport)';

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style></head>` +
    `<body class="bg-background text-foreground" style="margin:0"><div style="width:${FRAME_WIDTH_PX}px">${bodyHtml}</div></body></html>`;
}

/** What the card shows in the prototype frame (its own strings, so text never confounds geometry). */
const PROPS = {
  eventName: 'AI Tech Summit 2026: International Edition',
  isMainSchedule: true,
  locationName: 'Blue Note Lounge',
  dateBoxMonth: 'Oct',
  dateBoxDay: '12',
  dateBoxTillLabel: 'TILL',
  eventStartDate: '2026-01-01',
  statusLabels: { statusHappeningNow: 'Now' },
  distanceKm: 4.1,
  nearbyBadgeThreshold: 8,
  favoriteCount: 1200,
  // The prototype draws the heart filled (a favorited card); the live default is the outline heart.
  isFavorited: true,
  favoriteToggleLabel: 'Favorite',
  locale: 'en',
  timezone: 'UTC',
};

const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const LIVE_CONTENT = ':scope > button.min-w-0 > span.flex-col';
const REF_CONTENT = ':scope > div.flex-1';
const LIVE_DATE = '[data-event-card-date-box]';
const REF_DATE = ':scope > div.bg-slate-800';
const LIVE_FAV = ':scope > button[aria-pressed]';
const REF_FAV = ':scope > button.w-20';

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'card', selector: ':scope', referenceSelector: ':scope' },
  { name: 'date-box', selector: LIVE_DATE, referenceSelector: REF_DATE },
  { name: 'till-tag', selector: `${LIVE_DATE} > span:first-child`, referenceSelector: `${REF_DATE} > span:first-child` },
  { name: 'date-month', selector: '[data-event-card-date-box-month]', referenceSelector: `${REF_DATE} > span:nth-child(2)` },
  { name: 'date-day', selector: '[data-event-card-date-box-day]', referenceSelector: `${REF_DATE} > span:nth-child(3)` },
  { name: 'title', selector: `${LIVE_CONTENT} .line-clamp-2`, referenceSelector: `${REF_CONTENT} > div:nth-child(1)` },
  { name: 'venue', selector: `${LIVE_CONTENT} .line-clamp-1`, referenceSelector: `${REF_CONTENT} > div:nth-child(2)` },
  { name: 'status-badge', selector: '[data-event-card-status-badge]', referenceSelector: `${REF_CONTENT} .bg-emerald-600` },
  { name: 'nearby-badge', selector: '[data-event-card-nearby-badge]', referenceSelector: `${REF_CONTENT} .bg-secondary` },
  { name: 'favorite', selector: LIVE_FAV, referenceSelector: REF_FAV },
  { name: 'favorite-icon', selector: `${LIVE_FAV} svg`, referenceSelector: `${REF_FAV} svg`, properties: [...PROPERTIES, ...ICON_PAINT_PROPERTIES] },
  { name: 'favorite-count', selector: `${LIVE_FAV} > span`, referenceSelector: `${REF_FAV} > span` },
];

export function buildCompactParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = []): ManifestEntry {
  return {
    component: 'EventCardCompact',
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 300 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_CARD_COMPACT__ = ${JSON.stringify({ happeningNow: true, props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: `div:has(> span.font-mono:text-is(${JSON.stringify(FRAME_CAPTION)})) > div.flex`,
        liveRoot: '[data-testid="event-card-compact"]',
        referenceViewport: { width: 900, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const COMPACT_ENTRY_NAME = 'event-card-compact:prototype-parity-narrow-326-fallback:390x300';
// Deliberately not registered, see STATUS above: a registered entry that is red by design is a trap for `test:manifests`.
export function registerCompactParityDraft(): void {
  registerManifestEntry(COMPACT_ENTRY_NAME, buildCompactParityEntry('narrow-326-fallback'));
}
