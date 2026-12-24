/**
 * Browser-side entry for the `client-bundle` render of `registration-contact-preview-prototype-parity.ts` (Story 12.6 Part C).
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `RegistrationContactPreviewDialog`, open.
 * The manifest's `beforeScript` sets `window.__REGISTRATION_CONTACT_PREVIEW__` (plain data). Fictional data only.
 * The dialog is a Radix portal: readiness is the portal's content.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { RegistrationContactPreviewDialog } from '@festgrid/ui/features/events/RegistrationContactPreviewDialog';

export interface RegistrationContactPreviewHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __REGISTRATION_CONTACT_PREVIEW__?: RegistrationContactPreviewHarnessInput;
  }
}

const input = window.__REGISTRATION_CONTACT_PREVIEW__;
if (!input) {
  throw new Error('registration-contact-preview-entry: window.__REGISTRATION_CONTACT_PREVIEW__ was not set by the manifest beforeScript');
}

const props = {
  ...input.props,
  open: true,
  onOpenChange: (): void => undefined,
  trigger: React.createElement('button', { type: 'button' }, 'Kirim pesan WhatsApp'),
} as unknown as Parameters<typeof RegistrationContactPreviewDialog>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(RegistrationContactPreviewDialog, props));

// A dialog that never mounts must not hang the run until the harness timeout: after this many frames the page says so.
const MAX_FRAMES = 600;
let frames = 0;
const flagWhenMounted = (): void => {
  frames += 1;
  if (frames > MAX_FRAMES) {
    document.body.setAttribute('data-ready-error', 'the preview dialog did not mount');
    document.body.setAttribute('data-ready', '');
    return;
  }
  if (document.querySelector('[data-registration-contact-dialog] p[lang]')) {
    // Radix focuses the first control on open; the frames have no focus state, so the harness drops the ring before measuring.
    requestAnimationFrame(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      document.body.setAttribute('data-ready', '');
    });
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
