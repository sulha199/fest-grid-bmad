/**
 * Prototype parity for DiscoveryEmptyState (owner prototype, frame `grid-empty-state`, 2026-12-22): the real component, with a filter active (so the
 * Reset button shows), against `#emptyState` of `design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-empty-state.html`.
 * Every geometry value matches; the recorded differences are paint only (tokens and shadow format).
 * Protocol: `.claude/skills/prototype-parity/SKILL.md`.
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { ICON_PAINT_PROPERTIES } from '../src/rules/prototype-parity.js';
import { getParityCss } from '../src/render.js';

const PROTOTYPE = "design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/grid-empty-state.html";
const ENTRY_FILE = "manifests/client-entries/event-empty-state-entry.ts";
const FRAME_CAPTION = "grid-empty-state, 390 px";

function documentTemplate(bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div style="width:366px">${bodyHtml}</div></body></html>`;
}

/** What the component shows in the prototype frame (the prototype's own strings, so text never confounds geometry). */
const PROPS: Record<string, unknown> = {
  title: 'Acara Tidak Ditemukan',
  message: 'Coba kata kunci lain atau atur ulang kategori filter.',
  resetLabel: 'Reset Filter',
};

/** Compared on every anchor besides the box. Narrow it (`LAYOUT_PROPERTIES`) for a prototype that is not authoritative for colour and markup (A-8). */
const PROPERTIES = [
  'display', 'flex-direction', 'column-gap', 'row-gap',
  'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow',
  'font-size', 'font-weight', 'line-height', 'letter-spacing',
];

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'root', selector: ':scope', referenceSelector: ':scope' },
  { name: 'tile', selector: ':scope > span', referenceSelector: ':scope > div' },
  { name: 'tile-icon', selector: ':scope > span > svg', referenceSelector: ':scope > div > i', compareBox: ['width', 'height'], properties: [...ICON_PAINT_PROPERTIES] },
  { name: 'title', selector: ':scope > h2', referenceSelector: ':scope > h2', measure: 'text' },
  { name: 'message', selector: ':scope > p', referenceSelector: ':scope > p', measure: 'text' },
  { name: 'reset-button', selector: ':scope > button', referenceSelector: ':scope > button' },
];


const SHADOWFMT =
  "Same offset and colour on both sides: the computed value of Tailwind's `shadow` utilities lists two empty ring layers first, the prototype's hand-written `box-shadow` does not. Markup, not a visible difference (Who-wins rule 4).";
const INK =
  "Token: the live icon is painted with the `ink` token (#111111); the prototype's Font Awesome glyph takes the browser default black (#000000). One shade apart, not a visible difference (Who-wins rule 2).";
const MUTED =
  "Token: the live colour is the `muted-foreground` token (#404040); the prototype's neutral grey (#525252) is a hand-written value that is not a token, so the token wins and gives the contrast of small text (Who-wins rule 2).";
const DESTRUCTIVE =
  "Token: the live Reset button is the app's `destructive` red (#D81313) with its foreground (#F8FAFC): white text on it is 5.2:1, where the prototype's hand-written coral #E04A3F with white text is only 4.0:1 (token-contrast ratchet; Who-wins rule 2).";

const LEDGER: NonNullable<PrototypeParityRule['acceptedDeviations']> = [
  { anchor: "root", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: SHADOWFMT },
  { anchor: "tile-icon", property: "fill", live: "rgb(17, 17, 17)", reference: "rgb(0, 0, 0)", reason: INK },
  { anchor: "message", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(82, 82, 82)", reason: MUTED },
  { anchor: "reset-button", property: "background-color", live: "rgb(216, 19, 19)", reference: "rgb(224, 74, 63)", reason: DESTRUCTIVE },
  { anchor: "reset-button", property: "color", live: "rgb(248, 250, 252)", reference: "rgb(255, 255, 255)", reason: DESTRUCTIVE },
  { anchor: "reset-button", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: SHADOWFMT },
];

export function buildEventEmptyStateParityEntry(id: string, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = LEDGER): ManifestEntry {
  return {
    component: "DiscoveryEmptyState",
    variant: `prototype-parity-${id}`,
    viewport: { width: 390, height: 420 },
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__EVENT_EMPTY_STATE__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate,
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: PROTOTYPE,
        referenceRoot: '#emptyState',
        liveRoot: '[data-testid="discovery-empty-state"]',
        referenceViewport: { width: 390, height: 900 },
        properties: PROPERTIES,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const EVENT_EMPTY_STATE_ENTRY_NAME = "discovery-empty-state:prototype-parity-mobile:390x420";
registerManifestEntry(EVENT_EMPTY_STATE_ENTRY_NAME, buildEventEmptyStateParityEntry('mobile'));
