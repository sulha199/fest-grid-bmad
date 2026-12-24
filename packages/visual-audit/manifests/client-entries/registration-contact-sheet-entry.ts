/**
 * Browser-side entry for the `client-bundle` render of `registration-contact-sheet-prototype-parity.ts` (Story 12.6 Part C).
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `RegistrationContactSection` and presses its
 * "Kontak (N)" button, so the sheet is opened the way a visitor opens it. Fictional data only (masked numbers that cannot be real).
 * The manifest's `beforeScript` sets `window.__REGISTRATION_CONTACT_SHEET__` (plain data); the label functions are built here.
 *
 * The sheet is a Radix portal: it mounts into `document.body`, so readiness is the portal's content.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { RegistrationContactSection } from '@festgrid/ui/features/events/RegistrationContactSection';

export interface RegistrationContactSheetHarnessInput {
  options: unknown[];
  /** Plain strings and `{count}` / `{n}` templates; the entry turns the templates into the label functions. */
  labels: Record<string, string>;
  /** Also press the first row's WhatsApp action, so the message preview dialog (with its own "Show number") is open when the page is ready. */
  openPreview?: boolean;
}

declare global {
  interface Window {
    __REGISTRATION_CONTACT_SHEET__?: RegistrationContactSheetHarnessInput;
  }
}

const input = window.__REGISTRATION_CONTACT_SHEET__;
if (!input) {
  throw new Error('registration-contact-sheet-entry: window.__REGISTRATION_CONTACT_SHEET__ was not set by the manifest beforeScript');
}

const fill = (template: string, key: string) => (value: number) => template.replace(`{${key}}`, String(value));
const { contactsButton, sheetSubtitle, numbered, rateLimitedIn, ...plain } = input.labels;
const labels = {
  ...plain,
  contactsButton: fill(contactsButton, 'count'),
  sheetSubtitle: fill(sheetSubtitle, 'count'),
  numbered: fill(numbered, 'n'),
  rateLimitedIn: fill(rateLimitedIn, 'count'),
};

const props = {
  options: input.options,
  labels,
  reveal: async () => ({ outcome: 'ERROR' }),
  onRevealed: (): void => undefined,
  goHref: (id: string) => `/go/${id}?lang=id`,
  isCoarsePointer: false,
  onUnavailable: (): void => undefined,
  messageLang: 'id',
} as unknown as Parameters<typeof RegistrationContactSection>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(RegistrationContactSection, props));

// A sheet that never mounts must not hang the run until the harness timeout: after this many frames the page says so.
const MAX_FRAMES = 600;
let frames = 0;
let pressed = false;
let previewPressed = false;
const flagWhenMounted = (): void => {
  frames += 1;
  if (frames > MAX_FRAMES) {
    document.body.setAttribute('data-ready-error', 'the contact sheet did not mount');
    document.body.setAttribute('data-ready', '');
    return;
  }
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
  if (trigger && !pressed) {
    pressed = true;
    trigger.click();
  }
  if (input.openPreview) {
    // The preview dialog replaces the sheet's own readiness: wait for its reveal control, press the WhatsApp action once the rows are there.
    if (!previewPressed) {
      const action = [...document.querySelectorAll<HTMLButtonElement>('[data-responsive-sheet] [data-sheet-body] li button')].find(
        (b) => b.textContent === input.labels.whatsAppAction,
      );
      if (action) {
        previewPressed = true;
        action.click();
      }
    }
    if (document.querySelector('[data-registration-contact-dialog] [data-reveal-origin="dialog"]')) {
      requestAnimationFrame(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        document.body.setAttribute('data-ready', '');
      });
    } else {
      requestAnimationFrame(flagWhenMounted);
    }
    return;
  }
  if (document.querySelector('[data-responsive-sheet] [data-sheet-body] li')) {
    // Radix focuses the close button on open; the frames have no focus state, so the harness drops the ring before measuring.
    requestAnimationFrame(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      document.body.setAttribute('data-ready', '');
    });
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
