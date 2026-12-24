/**
 * Prototype parity for `RegistrationSheet` (Story 12.6 Part A, the phone family): the real component against the neobrutalism frames
 * `sheet-phone-options`, `-two-options`, `-four-options`, `-states` and the dark twins (`design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/`).
 * Scaffolded with `parity:new` (the `sheet-phone-options` frame), then one builder for the variants of the same panel.
 *
 * The sheet is a Radix portal: the live root is `[data-responsive-sheet]`, the prototype root `#sheetPanel`. Fictional data only.
 * Every difference is recorded in the variant's ledger (`registration-sheet-phone-ledgers.ts`), reasons in `registration-sheet-parity-reasons.ts`.
 * Run: pnpm --filter @festgrid/visual-audit parity:report -- registration-sheet:phone-options-light:390x844
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import { REGISTRATION_SHEET_PHONE_LEDGERS } from './registration-sheet-phone-ledgers.js';

const FRAMES = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/';
const ENTRY_FILE = 'manifests/client-entries/registration-sheet-phone-options-entry.ts';

function documentTemplate(dark: boolean) {
  return (bodyHtml: string): string =>
    `<!doctype html><html${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div>${bodyHtml}</div></body></html>`;
}

/** Story 12.6 Part B: the sheet header's "Mulai dari" line, fictional price (the frames draw "Mulai dari Rp 25.000"). */
const FROM_PRICE_TEXT = 'Mulai dari Rp 25.000';

const LABELS = {
  registrationSheetTitle: 'Pilih pendaftaran',
  registrationSheetDescription: 'Pilih salah satu pendaftaran.',
  registrationSheetClose: 'Tutup',
  registrationSheetLoadingLabel: 'Memuat pilihan pendaftaran...',
};

type RowKind = 'open' | 'caution' | 'closed' | 'lowconf';
interface RowSpec { kind: RowKind; title: string }

const BASE = { actionLabel: 'Daftar', linkOpensNewTabLabel: '(terbuka di tab baru)', lowConfidence: null, closedText: 'Pendaftaran ditutup' };
function rowProps(spec: RowSpec, n: number): Record<string, unknown> {
  const optionId = `ro_00000000-0000-4000-8000-00000000000${n}`;
  const common = { ...BASE, optionId, title: spec.title, chip: { text: 's.d. 11 Nov', tone: 'open' }, hostText: 'daftar.contoh.id', caution: null, closed: false };
  switch (spec.kind) {
    case 'open': return common;
    case 'lowconf': return { ...common, lowConfidence: { markText: 'Dibaca dari gambar, mohon dicek', postHref: 'https://sumber.contoh.example/p/1', postLinkLabel: 'Lihat postingan asli' } };
    case 'caution': return { ...common, hostText: 'bit.ly', caution: { kind: 'SHORTENER', label: 'Membuka halaman lain lewat bit.ly' } };
    case 'closed': return { ...common, chip: { text: 'Ditutup', tone: 'closed' }, closed: true, actionLabel: 'Tetap buka tautan' };
  }
}

/** Compared on every anchor besides the box. The row and the sheet are laid out by flex gap live and by `space-y` in the prototype (markup, Who-wins rule 4): skin only. */
const TEXT = ['font-size', 'font-weight', 'line-height', 'color'];
const SKIN = ['border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow'];
const PAD = ['padding-top', 'padding-left'];

function rowAnchors(n: number, spec: RowSpec): PrototypeParityRule['anchors'] {
  const live = `[data-sheet-body] li:nth-child(${n})`;
  const ref = `#sheetBody > div:nth-child(${n})`;
  const anchors: PrototypeParityRule['anchors'] = [
    { name: `row${n}`, selector: live, referenceSelector: ref, properties: [...SKIN, ...PAD] },
    { name: `row${n}-title`, selector: `${live} h3`, referenceSelector: `${ref} h3`, measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
    // Price and eligibility chips: the prototype draws them, the API serves neither (owner answer 2026-12-23).
    { name: `row${n}-price`, selector: `${live} [data-chip-price]`, referenceSelector: `${ref} > div:nth-child(2) > span:nth-child(1)`, properties: [] },
    { name: `row${n}-eligibility`, selector: `${live} [data-chip-eligibility]`, referenceSelector: `${ref} > div:nth-child(2) > span:nth-child(2)`, properties: [] },
    { name: `row${n}-deadline`, selector: `${live} [data-chip]`, referenceSelector: `${ref} > div:nth-child(2) > span:nth-child(3)`, compareBox: ['height'], properties: [...SKIN, 'padding-left', 'font-size', 'font-weight', 'line-height'] },
    { name: `row${n}-host`, selector: `${live} > p`, referenceSelector: `${ref} > p`, compareBox: ['y', 'height'], properties: TEXT },
    { name: `row${n}-action`, selector: `${live} > a`, referenceSelector: `${ref} > :is(a, div):last-child`, properties: [...SKIN, ...PAD, 'font-size', 'font-weight', 'line-height', 'column-gap'] },
  ];
  if (spec.kind === 'caution') {
    anchors.push({ name: `row${n}-caution`, selector: `${live} > div:nth-child(4)`, referenceSelector: `${ref} > div:nth-child(4)`, properties: [...SKIN, ...PAD] });
    // The text sits in a child on the live side (`DestinationCaution`), on the wrapper itself in the prototype.
    anchors.push({ name: `row${n}-caution-text`, selector: `${live} > div:nth-child(4) > span > span`, referenceSelector: `${ref} > div:nth-child(4) > span`, measure: 'text', compareBox: ['height'], properties: TEXT });
  }
  if (spec.kind === 'closed') anchors.push({ name: `row${n}-closed-text`, selector: `${live} > div > span.font-semibold`, referenceSelector: `${ref} [data-not-in-frame]`, properties: [] });
  if (spec.kind === 'lowconf') {
    anchors.push({ name: `row${n}-lowconf`, selector: `${live} [data-registration-lowconf-box]`, referenceSelector: `${ref} > div:nth-child(4)`, compareBox: ['height'], properties: [...SKIN, ...PAD] });
    anchors.push({ name: `row${n}-lowconf-link`, selector: `${live} > [data-registration-status-block] a`, referenceSelector: `${ref} > div:nth-child(4) a`, measure: 'text', compareBox: ['height'], properties: [...TEXT, 'text-decoration-line', 'font-weight'] });
  }
  return anchors;
}

const SHELL: PrototypeParityRule['anchors'] = [
  { name: 'sheet', selector: ':scope', referenceSelector: ':scope', properties: ['border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow'] },
  { name: 'handle', selector: '[data-sheet-handle]', referenceSelector: '#sheetDragHandle', properties: ['background-color', 'padding-top', 'padding-bottom'] },
  { name: 'handle-bar', selector: '[data-sheet-handle] > div', referenceSelector: '#sheetDragHandle > div', properties: ['background-color', 'border-top-left-radius'] },
  { name: 'header', selector: '[data-sheet-header]', referenceSelector: '#sheetDragHandle + div', properties: [...SKIN, ...PAD, 'justify-content', 'align-items'] },
  { name: 'title', selector: '[data-sheet-header] h2', referenceSelector: '#sheetTitle', measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
  { name: 'subtitle', selector: '[data-sheet-header] [data-from-price]', referenceSelector: '#sheetSubtitle', measure: 'text', compareBox: ['y', 'height'], properties: [...TEXT, 'font-family'] },
  { name: 'close', selector: '[data-sheet-header] button', referenceSelector: '#sheetDragHandle + div > button', properties: SKIN },
  { name: 'body', selector: '[data-sheet-body]', referenceSelector: '#sheetBody', properties: PAD },
];

function loadingAnchors(): PrototypeParityRule['anchors'] {
  const out: PrototypeParityRule['anchors'] = [
    { name: 'loading-caption', selector: '[role="status"] > p', referenceSelector: '#sheetBody > div.space-y-3 > p', measure: 'text', compareBox: ['height'], properties: TEXT.concat(['letter-spacing', 'text-transform']) },
  ];
  for (const k of [1, 2, 3]) {
    const live = `[role="status"] li:nth-child(${k})`;
    const ref = `#sheetBody > div.space-y-3 > div:nth-child(${k + 1})`;
    out.push(
      { name: `skeleton${k}`, selector: live, referenceSelector: ref, compareBox: ['width', 'height'], properties: [...SKIN, ...PAD] },
      { name: `skeleton${k}-title`, selector: `${live} > div:nth-child(1)`, referenceSelector: `${ref} > div:nth-child(1)`, compareBox: ['width', 'height'], properties: ['background-color', 'border-top-left-radius'] },
      { name: `skeleton${k}-chip`, selector: `${live} > div:nth-child(2) > div:nth-child(1)`, referenceSelector: `${ref} > div:nth-child(2) > div:nth-child(1)`, compareBox: ['width', 'height'], properties: ['background-color'] },
      { name: `skeleton${k}-chip2`, selector: `${live} > div:nth-child(2) > div:nth-child(2)`, referenceSelector: `${ref} > div:nth-child(2) > div:nth-child(2)`, compareBox: ['width', 'height'], properties: [] },
      { name: `skeleton${k}-host`, selector: `${live} > div:nth-child(3)`, referenceSelector: `${ref} > div:nth-child(3)`, compareBox: ['width', 'height'], properties: ['background-color'] },
      { name: `skeleton${k}-action`, selector: `${live} > div:nth-child(4)`, referenceSelector: `${ref} > div:nth-child(4)`, compareBox: ['width', 'height'], properties: ['background-color', 'border-top-left-radius'] },
    );
  }
  return out;
}

export interface PhoneVariant {
  id: string;
  frame: string;
  dark: boolean;
  rows: RowSpec[];
  loading?: boolean;
  /** Default 390 x 844 (a phone). The desktop dialog is 1280 x 800, the tablet bottom sheet 768 x 1024. */
  viewport?: { width: number; height: number };
  /** `dialog` (from 1024 px): the 480 px centred dialog has no drag handle. */
  layout?: 'bottom' | 'dialog';
}

const OPEN = (title: string): RowSpec => ({ kind: 'open', title });
export const PHONE_VARIANTS: PhoneVariant[] = [
  { id: 'phone-options-light', frame: 'sheet-phone-options', dark: false, rows: [OPEN('Umum'), { kind: 'caution', title: 'Pendaftaran cepat' }, { kind: 'closed', title: 'Rombongan' }] },
  { id: 'phone-options-dark', frame: 'sheet-phone-options-dark', dark: true, rows: [OPEN('Umum'), { kind: 'caution', title: 'Pendaftaran cepat' }, { kind: 'closed', title: 'Rombongan' }] },
  { id: 'phone-two-options-light', frame: 'sheet-phone-two-options', dark: false, rows: [OPEN('Umum'), OPEN('Pelajar')] },
  { id: 'phone-four-options-light', frame: 'sheet-phone-four-options', dark: false, rows: [OPEN('Umum'), OPEN('Pelajar'), { kind: 'caution', title: 'Pendaftaran cepat' }, { kind: 'closed', title: 'Rombongan' }] },
  { id: 'phone-states-lowconf-light', frame: 'sheet-phone-states', dark: false, rows: [{ kind: 'lowconf', title: 'Pendaftaran online' }] },
  { id: 'phone-states-lowconf-dark', frame: 'sheet-phone-states-dark', dark: true, rows: [{ kind: 'lowconf', title: 'Pendaftaran online' }] },
  { id: 'phone-states-loading-light', frame: 'sheet-phone-states', dark: false, rows: [], loading: true },
  { id: 'tablet-options-light', frame: 'sheet-tablet-options', dark: false, viewport: { width: 768, height: 1024 }, rows: [OPEN('Umum'), { kind: 'caution', title: 'Pendaftaran cepat' }, { kind: 'closed', title: 'Rombongan' }] },
  { id: 'desktop-dialog-light', frame: 'sheet-desktop-dialog', dark: false, viewport: { width: 1280, height: 800 }, layout: 'dialog', rows: [OPEN('Umum'), { kind: 'caution', title: 'Pendaftaran cepat' }, { kind: 'closed', title: 'Rombongan' }] },
  { id: 'desktop-dialog-dark', frame: 'sheet-desktop-dialog-dark', dark: true, viewport: { width: 1280, height: 800 }, layout: 'dialog', rows: [OPEN('Umum'), { kind: 'caution', title: 'Pendaftaran cepat' }, { kind: 'closed', title: 'Rombongan' }] },
  { id: 'phone-states-loading-dark', frame: 'sheet-phone-states-dark', dark: true, rows: [], loading: true },
];

export function buildRegistrationSheetPhoneEntry(v: PhoneVariant, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = []): ManifestEntry {
  const props = { labels: LABELS, fromPriceText: FROM_PRICE_TEXT, loading: v.loading ?? false, rows: v.rows.map((spec, i) => rowProps(spec, i + 1)) };
  const shell = v.layout === 'dialog' ? SHELL.filter((a) => !a.name.startsWith('handle')) : SHELL;
  const anchors = v.loading ? [...shell, ...loadingAnchors()] : [...shell, ...v.rows.flatMap((spec, i) => rowAnchors(i + 1, spec))];
  const viewport = v.viewport ?? { width: 390, height: 844 };
  return {
    component: 'RegistrationSheet',
    variant: `prototype-parity-${v.id}`,
    viewport,
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__REGISTRATION_SHEET_PHONE_OPTIONS__ = ${JSON.stringify({ props })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(v.dark),
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: `${FRAMES}${v.frame}.html`,
        referenceRoot: '#sheetPanel',
        liveRoot: '[data-responsive-sheet]',
        referenceViewport: viewport,
        properties: SKIN,
        tolerancePx: 0.25,
        anchors,
        acceptedDeviations,
      },
    ],
  };
}

export const phoneEntryName = (v: PhoneVariant): string => `registration-sheet:${v.id}:${(v.viewport ?? { width: 390, height: 844 }).width}x${(v.viewport ?? { width: 390, height: 844 }).height}`;
export const registrationSheetPhoneEntries = PHONE_VARIANTS.map((v) => {
  const entry = buildRegistrationSheetPhoneEntry(v, REGISTRATION_SHEET_PHONE_LEDGERS[v.id] ?? []);
  registerManifestEntry(phoneEntryName(v), entry);
  return entry;
});
