/**
 * Prototype parity for `RegistrationContactPreviewDialog` (Story 12.6 Part C): the real dialog against the neobrutalism frames
 * `sheet-phone-message-preview` (+ dark twin) and `sheet-desktop-message-preview` (`design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/`).
 * Scaffolded with `parity:new`, then one builder for the three variants. Fictional data only.
 *
 * The dialog is a Radix portal: the live root is `[data-registration-contact-dialog]`, the prototype root the dialog of `#previewModalOverlay`.
 * Ledgers: `registration-contact-preview-ledgers.ts`; reasons: `registration-sheet-parity-reasons.ts`.
 * Run: pnpm --filter @festgrid/visual-audit parity:report -- registration-contact-preview:phone-preview-light:390x844
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import { REGISTRATION_CONTACT_PREVIEW_LEDGERS } from './registration-contact-preview-ledgers.js';

const FRAMES = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/';
const ENTRY_FILE = 'manifests/client-entries/registration-contact-preview-entry.ts';

function documentTemplate(dark: boolean) {
  return (bodyHtml: string): string =>
    `<!doctype html><html${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div>${bodyHtml}</div></body></html>`;
}

const PROPS = {
  message: 'Halo, saya ingin mendaftar Festival Komedi Contoh 2026. Nama: [Nama], jumlah peserta: [Jumlah]',
  messageLang: 'id',
  openHref: '/go/ro_00000000-0000-4000-8000-000000000001?lang=id',
  title: 'Pratinjau pesan',
  description: 'Pesan berikut akan dibuka di aplikasi WhatsApp Anda. Bagian dalam tanda kurung siku dapat diisi sebelum dikirim.',
  messageLabel: 'Pesan',
  openWhatsAppLabel: 'Buka WhatsApp',
  opensInNewTabLabel: 'membuka tab baru',
  cancelLabel: 'Batal',
  closeLabel: 'Tutup',
};

const TEXT = ['font-size', 'font-weight', 'line-height', 'color'];
const SKIN = ['border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow'];
const PAD = ['padding-top', 'padding-left'];
const REF = '#previewModalOverlay > div';

const ANCHORS: PrototypeParityRule['anchors'] = [
  { name: 'dialog', selector: ':scope', referenceSelector: ':scope', properties: SKIN },
  { name: 'header', selector: ':scope > div:nth-child(1)', referenceSelector: `${REF} > div:nth-child(1)`, properties: [...SKIN, ...PAD, 'justify-content', 'align-items'] },
  { name: 'title', selector: ':scope > div:nth-child(1) h2', referenceSelector: '#previewTitle', measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
  { name: 'close', selector: ':scope > div:nth-child(1) button', referenceSelector: `${REF} > div:nth-child(1) > button`, properties: SKIN },
  { name: 'body', selector: ':scope > div:nth-child(2)', referenceSelector: `${REF} > div:nth-child(2)`, properties: PAD },
  { name: 'description', selector: ':scope > div:nth-child(2) > p', referenceSelector: `${REF} > div:nth-child(2) > p`, measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
  { name: 'message', selector: '[role="group"] > p', referenceSelector: `${REF} > div:nth-child(2) > div:nth-child(2)`, properties: [...SKIN, ...PAD, 'font-size', 'font-weight', 'line-height'] },
  { name: 'placeholder1', selector: '[data-message-placeholder]:nth-of-type(1)', referenceSelector: `${REF} mark:nth-of-type(1)`, measure: 'text', properties: [...SKIN, 'font-family', 'font-size', 'font-weight', 'padding-left', 'border-top-width'] },
  { name: 'cancel', selector: ':scope > div:nth-child(2) > div:last-child > button', referenceSelector: `${REF} > div:nth-child(2) > div:nth-child(3) > button`, properties: [...SKIN, 'font-size', 'font-weight', 'line-height'] },
  { name: 'open', selector: ':scope > div:nth-child(2) > div:last-child > a', referenceSelector: `${REF} > div:nth-child(2) > div:nth-child(3) > a`, properties: [...SKIN, 'font-size', 'font-weight', 'line-height', 'column-gap'] },
];

export interface PreviewVariant {
  id: string;
  frame: string;
  dark: boolean;
  viewport: { width: number; height: number };
}

export const PREVIEW_VARIANTS: PreviewVariant[] = [
  { id: 'phone-preview-light', frame: 'sheet-phone-message-preview', dark: false, viewport: { width: 390, height: 844 } },
  { id: 'phone-preview-dark', frame: 'sheet-phone-message-preview-dark', dark: true, viewport: { width: 390, height: 844 } },
  { id: 'desktop-preview-light', frame: 'sheet-desktop-message-preview', dark: false, viewport: { width: 1280, height: 800 } },
];

export function buildRegistrationContactPreviewEntry(v: PreviewVariant, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = []): ManifestEntry {
  return {
    component: 'RegistrationContactPreviewDialog',
    variant: `prototype-parity-${v.id}`,
    viewport: v.viewport,
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__REGISTRATION_CONTACT_PREVIEW__ = ${JSON.stringify({ props: PROPS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(v.dark),
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: `${FRAMES}${v.frame}.html`,
        referenceRoot: REF,
        liveRoot: '[data-registration-contact-dialog]',
        referenceViewport: v.viewport,
        properties: SKIN,
        tolerancePx: 0.25,
        anchors: ANCHORS,
        acceptedDeviations,
      },
    ],
  };
}

export const previewEntryName = (v: PreviewVariant): string => `registration-contact-preview:${v.id}:${v.viewport.width}x${v.viewport.height}`;
export const registrationContactPreviewEntries = PREVIEW_VARIANTS.map((v) => {
  const entry = buildRegistrationContactPreviewEntry(v, REGISTRATION_CONTACT_PREVIEW_LEDGERS[v.id] ?? []);
  registerManifestEntry(previewEntryName(v), entry);
  return entry;
});
