/**
 * Browser-side entry for the `client-bundle` render of `registration-sheet-phone-options-prototype-parity.ts`.
 * Bundled by esbuild (`src/render.ts`), never imported by Node. Mounts the REAL `RegistrationSheet`.
 * The manifest's `beforeScript` sets `window.__REGISTRATION_SHEET_PHONE_OPTIONS__` (props that are plain data); callbacks and anything
 * that must be relative to "now" are made here so the state stays true on every day the check runs.
 *
 * The sheet is a Radix portal: it mounts into `document.body`, not into `#root`, so readiness is the portal's content.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { RegistrationSheet } from '@festgrid/ui/features/events/RegistrationSheet';

export interface RegistrationSheetHarnessInput {
  props: Record<string, unknown>;
}

declare global {
  interface Window {
    __REGISTRATION_SHEET_PHONE_OPTIONS__?: RegistrationSheetHarnessInput;
  }
}

const input = window.__REGISTRATION_SHEET_PHONE_OPTIONS__;
if (!input) {
  throw new Error('registration-sheet-phone-options-entry: window.__REGISTRATION_SHEET_PHONE_OPTIONS__ was not set by the manifest beforeScript');
}

const noop = (): void => undefined;
const props = {
  ...input.props,
  open: true,
  onOpenChange: noop,
} as unknown as Parameters<typeof RegistrationSheet>[0];

createRoot(document.getElementById('root') as HTMLElement).render(React.createElement(RegistrationSheet, props));

// A sheet that never mounts (a render error, no rows) must not hang the run until the harness timeout: after this many frames the page says so.
const MAX_FRAMES = 600;
let frames = 0;
const flagWhenMounted = (): void => {
  frames += 1;
  if (frames > MAX_FRAMES) {
    document.body.setAttribute('data-ready-error', 'the sheet did not mount');
    document.body.setAttribute('data-ready', '');
    return;
  }
  if (document.querySelector('[data-responsive-sheet] [data-sheet-body] > *')) {
    // Radix focuses the close button on open (focus trap, by design); the prototype frame has no focus state, so the harness
    // drops the focus ring before measuring (the gate does not cover focus states).
    requestAnimationFrame(() => {
      (document.activeElement as HTMLElement | null)?.blur();
      document.body.setAttribute('data-ready', '');
    });
  } else {
    requestAnimationFrame(flagWhenMounted);
  }
};
flagWhenMounted();
