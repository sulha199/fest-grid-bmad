/**
 * Prototype parity for the contact sheet (Story 12.6 Part C): the real `RegistrationContactSection` with its sheet open against the neobrutalism
 * frames `sheet-phone-contacts` (+ dark twin) and `sheet-desktop-contacts` (`design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/`).
 * Scaffolded with `parity:new`, then one builder for the three variants. Fictional data only: masked numbers that cannot be real.
 *
 * The sheet is a Radix portal: the live root is `[data-responsive-sheet]`, the prototype root `#sheetPanel`. The ledgers are in
 * `registration-contact-sheet-ledgers.ts`, the reasons in `registration-sheet-parity-reasons.ts` (a cited rule or owner decision per entry, or `open`).
 * Run: pnpm --filter @festgrid/visual-audit parity:report -- registration-contact-sheet:phone-contacts-light:390x844
 */

import { registerManifestEntry, type ManifestEntry, type PrototypeParityRule } from '../src/manifest.js';
import { getParityCss } from '../src/render.js';
import { REGISTRATION_CONTACT_SHEET_LEDGERS } from './registration-contact-sheet-ledgers.js';

const FRAMES = 'design-artifacts/UX-festgrid-run-1/prototypes/neobrutalism/frames/';
const ENTRY_FILE = 'manifests/client-entries/registration-contact-sheet-entry.ts';

function documentTemplate(dark: boolean) {
  return (bodyHtml: string): string =>
    `<!doctype html><html${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"><style>${getParityCss()}</style>` +
    `<style>:root{--font-space-grotesk:sans-serif;--font-jetbrains-mono:'JetBrains Mono',monospace}</style></head>` +
    `<body class="bg-background text-foreground font-sans" style="margin:0"><div>${bodyHtml}</div></body></html>`;
}

export const CONTACT_LABELS: Record<string, string> = {
  sectionHeading: 'Hubungi penyelenggara',
  contactsButton: 'Kontak ({count})',
  sheetSubtitle: '{count} kontak tersedia',
  sheetDescription: 'Kontak telepon dan WhatsApp penyelenggara.',
  sheetClose: 'Tutup',
  closeDialog: 'Tutup',
  primaryMark: 'Utama',
  primaryWhatsApp: 'Pendaftaran via WhatsApp',
  primaryPhone: 'Pendaftaran via telepon',
  numbered: 'Kontak {n}',
  trustLine: 'Nomor dari postingan publik penyelenggara. Dihapus dari FestDaily paling lambat 30 hari setelah acara.',
  typeWhatsApp: 'WhatsApp',
  typePhone: 'Telepon',
  numberHidden: 'Nomor disembunyikan',
  whatsAppAction: 'Kirim pesan WhatsApp',
  showNumber: 'Tampilkan nomor',
  revealing: 'Memuat nomor...',
  retry: 'Coba lagi',
  rateLimited: 'Terlalu banyak permintaan.',
  rateLimitedIn: 'Terlalu banyak permintaan. Coba lagi dalam {count} detik.',
  unavailable: 'Kontak ini sudah tidak tersedia.',
  revealError: 'Nomor tidak bisa dimuat. Coba lagi.',
  invalidNumber: 'Nomor tidak bisa dimuat. Coba lagi.',
  phoneNumberLabel: 'Nomor telepon',
  copyNumber: 'Salin nomor',
  copied: 'Nomor tersalin',
  copyFailed: 'Tidak bisa menyalin.',
  callAction: 'Telepon',
  hideNumber: 'Sembunyikan nomor',
  previewTitle: 'Pratinjau pesan',
  previewDescription: 'Pesan berikut akan dibuka di aplikasi WhatsApp Anda.',
  previewMessageLabel: 'Pesan',
  openWhatsApp: 'Buka WhatsApp',
  opensInNewTab: 'membuka tab baru',
  cancel: 'Batal',
};

const MESSAGE = 'Halo, saya ingin mendaftar Festival Komedi Contoh 2026. Nama: [Nama], jumlah peserta: [Jumlah]';
export const CONTACT_OPTIONS = [
  { id: 'ro_00000000-0000-4000-8000-000000000001', type: 'WHATSAPP', label: 'Register', maskedPhone: '+62 8** **** 12', whatsAppMessage: MESSAGE },
  { id: 'ro_00000000-0000-4000-8000-000000000002', type: 'WHATSAPP', label: 'Contact', maskedPhone: '+62 8** **** 34', whatsAppMessage: MESSAGE },
  { id: 'ro_00000000-0000-4000-8000-000000000003', type: 'WHATSAPP', label: 'Contact', maskedPhone: '+62 8** **** 56', whatsAppMessage: MESSAGE },
];

// A phone-only row (no WhatsApp message): the frames have none, so its main "Show number" button is held to the 13 px WhatsApp main button of row 1
// (owner 2026-12-24, slice review of C6). The third row of this fixture is that row; rows 1 and 2 stay as in the frames.
const PHONE_ONLY_OPTIONS = [
  CONTACT_OPTIONS[0],
  CONTACT_OPTIONS[1],
  { id: 'ro_00000000-0000-4000-8000-000000000003', type: 'PHONE', label: 'Contact', maskedPhone: '+62 8** **** 56', whatsAppMessage: null },
];

const TEXT = ['font-size', 'font-weight', 'line-height', 'color'];
const SKIN = ['border-top-width', 'border-top-left-radius', 'background-color', 'color', 'box-shadow'];
const PAD = ['padding-top', 'padding-left'];

function rowAnchors(n: number): PrototypeParityRule['anchors'] {
  const live = `[data-sheet-body] ul > li:nth-child(${n}) > div`;
  const ref = `#sheetBody > div > div:nth-child(${n})`;
  const out: PrototypeParityRule['anchors'] = [
    { name: `row${n}`, selector: live, referenceSelector: ref, properties: [...SKIN, ...PAD] },
    { name: `row${n}-icon`, selector: `${live} > div:nth-child(1) > div > span`, referenceSelector: `${ref} > div:nth-child(1) > div > span`, properties: SKIN },
    { name: `row${n}-title`, selector: `${live} h3`, referenceSelector: `${ref} h3`, measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
    { name: `row${n}-mask`, selector: `${live} h3 + p`, referenceSelector: `${ref} h3 + p`, compareBox: ['y', 'height'], properties: [...TEXT, 'font-family'] },
    { name: `row${n}-whatsapp`, selector: `${live} > div:nth-child(2) > button:nth-child(1)`, referenceSelector: `${ref} > div:nth-child(2) > button:nth-child(1)`, properties: [...SKIN, 'font-size', 'font-weight', 'line-height'] },
    { name: `row${n}-second`, selector: `${live} > div:nth-child(2) > div > button`, referenceSelector: `${ref} > div:nth-child(2) > button:nth-child(2)`, properties: [...SKIN, 'font-size', 'font-weight', 'line-height'] },
  ];
  if (n === 1) out.push({ name: 'row1-mark', selector: `${live} > div:nth-child(1) > span`, referenceSelector: `${ref} > div:nth-child(1) > span`, properties: [...SKIN, 'font-size', 'font-weight', 'line-height', ...PAD] });
  return out;
}

function phoneOnlyRowAnchors(n: number): PrototypeParityRule['anchors'] {
  const live = `[data-sheet-body] ul > li:nth-child(${n}) > div`;
  const ref = `#sheetBody > div > div:nth-child(${n})`;
  return [
    { name: `row${n}`, selector: live, referenceSelector: ref, properties: [...SKIN, ...PAD] },
    { name: `row${n}-title`, selector: `${live} h3`, referenceSelector: `${ref} h3`, measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
    { name: `row${n}-mask`, selector: `${live} h3 + p`, referenceSelector: `${ref} h3 + p`, compareBox: ['y', 'height'], properties: [...TEXT, 'font-family'] },
    {
      name: `row${n}-phone-main`,
      selector: `${live} > div:nth-child(2) button`,
      referenceSelector: '#sheetBody > div > div:nth-child(1) > div:nth-child(2) > button:nth-child(1)',
      compareBox: ['height'],
      properties: [...SKIN, 'font-size', 'font-weight', 'line-height'],
    },
  ];
}

const SHELL: PrototypeParityRule['anchors'] = [
  { name: 'sheet', selector: ':scope', referenceSelector: ':scope', properties: SKIN },
  { name: 'handle', selector: '[data-sheet-handle]', referenceSelector: '#sheetDragHandle', properties: ['background-color', 'padding-top', 'padding-bottom'] },
  { name: 'handle-bar', selector: '[data-sheet-handle] > div', referenceSelector: '#sheetDragHandle > div', properties: ['background-color', 'border-top-left-radius'] },
  { name: 'header', selector: '[data-sheet-header]', referenceSelector: '#sheetDragHandle + div', properties: [...SKIN, ...PAD, 'justify-content', 'align-items'] },
  { name: 'title', selector: '[data-sheet-header] h2', referenceSelector: '#sheetTitle', measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
  { name: 'subtitle', selector: '[data-sheet-header] .font-mono', referenceSelector: '#sheetSubtitle', measure: 'text', compareBox: ['y', 'height'], properties: [...TEXT, 'font-family'] },
  { name: 'close', selector: '[data-sheet-header] button', referenceSelector: '#sheetDragHandle + div > button', properties: SKIN },
  { name: 'body', selector: '[data-sheet-body]', referenceSelector: '#sheetBody', properties: PAD },
  { name: 'trust', selector: '[data-sheet-body] > div > p', referenceSelector: '#sheetBody > div > p', measure: 'text', compareBox: ['y', 'height'], properties: TEXT },
];

export interface ContactSheetVariant {
  id: string;
  frame: string;
  dark: boolean;
  viewport: { width: number; height: number };
  layout?: 'bottom' | 'dialog';
  /** The third row is a phone-only row (see `PHONE_ONLY_OPTIONS`). */
  phoneOnly?: boolean;
}

export const CONTACT_SHEET_VARIANTS: ContactSheetVariant[] = [
  { id: 'phone-contacts-light', frame: 'sheet-phone-contacts', dark: false, viewport: { width: 390, height: 844 } },
  { id: 'phone-contacts-dark', frame: 'sheet-phone-contacts-dark', dark: true, viewport: { width: 390, height: 844 } },
  { id: 'phone-only-light', frame: 'sheet-phone-contacts', dark: false, viewport: { width: 390, height: 844 }, phoneOnly: true },
  { id: 'desktop-contacts-light', frame: 'sheet-desktop-contacts', dark: false, viewport: { width: 1280, height: 800 }, layout: 'dialog' },
];

export function buildRegistrationContactSheetEntry(v: ContactSheetVariant, acceptedDeviations: PrototypeParityRule['acceptedDeviations'] = []): ManifestEntry {
  const shell = v.layout === 'dialog' ? SHELL.filter((a) => !a.name.startsWith('handle')) : SHELL;
  return {
    component: 'RegistrationContactSection',
    variant: `prototype-parity-${v.id}`,
    viewport: v.viewport,
    renderScope: 'single-instance',
    mode: 'rule',
    render: {
      kind: 'client-bundle',
      entryFile: ENTRY_FILE,
      beforeScript: `window.__REGISTRATION_CONTACT_SHEET__ = ${JSON.stringify({ options: v.phoneOnly ? PHONE_ONLY_OPTIONS : CONTACT_OPTIONS, labels: CONTACT_LABELS })};`,
      waitForSelector: 'body[data-ready]',
      documentTemplate: documentTemplate(v.dark),
    },
    rules: [
      {
        kind: 'prototype-parity',
        prototypeHtmlPath: `${FRAMES}${v.frame}.html`,
        referenceRoot: '#sheetPanel',
        liveRoot: '[data-responsive-sheet]',
        referenceViewport: v.viewport,
        properties: SKIN,
        tolerancePx: 0.25,
        anchors: [...shell, ...[1, 2].flatMap(rowAnchors), ...(v.phoneOnly ? phoneOnlyRowAnchors(3) : rowAnchors(3))],
        acceptedDeviations,
      },
    ],
  };
}

export const contactSheetEntryName = (v: ContactSheetVariant): string => `registration-contact-sheet:${v.id}:${v.viewport.width}x${v.viewport.height}`;
export const registrationContactSheetEntries = CONTACT_SHEET_VARIANTS.map((v) => {
  const entry = buildRegistrationContactSheetEntry(v, REGISTRATION_CONTACT_SHEET_LEDGERS[v.id] ?? []);
  registerManifestEntry(contactSheetEntryName(v), entry);
  return entry;
});
