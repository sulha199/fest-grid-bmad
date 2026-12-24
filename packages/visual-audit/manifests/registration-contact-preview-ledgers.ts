/**
 * Story 12.6 Part C: the parity ledgers of the message preview dialog family, one per variant, each entry pinned to the live and prototype value it was
 * recorded at. Reasons: `registration-sheet-parity-reasons.ts` (a cited rule or owner decision per entry, or `open`). Generated from `parity:report`, then reviewed by hand.
 */

import type { PrototypeParityRule } from '../src/manifest.js';
import { R } from './registration-sheet-parity-reasons.js';

type Ledger = NonNullable<PrototypeParityRule['acceptedDeviations']>;

export const REGISTRATION_CONTACT_PREVIEW_LEDGERS: Record<string, Ledger> = {
  "phone-preview-light": [
    { anchor: "dialog", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: R.SHADOW },
    { anchor: "close", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: R.SHADOW },
    { anchor: "description", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(17, 17, 17)", reason: R.C_MUTED },
    { anchor: "placeholder1", property: "font-family", live: "\"JetBrains Mono\", monospace, ui-monospace, SFMono-Regular, monospace", reference: "\"JetBrains Mono\", monospace", reason: R.C_FONTSTACK },
    { anchor: "cancel", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: R.SHADOW },
    { anchor: "open", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(92, 225, 166)", reason: R.C_MINT },
    { anchor: "open", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: R.SHADOW },
  ],
  "phone-preview-dark": [
    { anchor: "dialog", property: "color", live: "rgb(246, 244, 224)", reference: "rgb(253, 252, 240)", reason: R.DARKTOKEN },
    { anchor: "dialog", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(237, 235, 212) 4px 4px 0px 0px", reference: "rgb(253, 252, 240) 4px 4px 0px 0px", reason: R.DARKINK },
    { anchor: "close", property: "color", live: "rgb(246, 244, 224)", reference: "rgb(253, 252, 240)", reason: R.DARKTOKEN },
    { anchor: "close", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(237, 235, 212) 2px 2px 0px 0px", reference: "rgb(253, 252, 240) 2px 2px 0px 0px", reason: R.DARKINK },
    { anchor: "description", property: "color", live: "rgb(184, 184, 184)", reference: "rgb(253, 252, 240)", reason: R.C_MUTED },
    { anchor: "message", property: "background-color", live: "rgb(18, 18, 18)", reference: "rgb(36, 36, 36)", reason: R.DARKCHIP },
    { anchor: "message", property: "color", live: "rgb(246, 244, 224)", reference: "rgb(253, 252, 240)", reason: R.DARKTOKEN },
    { anchor: "placeholder1", property: "font-family", live: "\"JetBrains Mono\", monospace, ui-monospace, SFMono-Regular, monospace", reference: "\"JetBrains Mono\", monospace", reason: R.C_FONTSTACK },
    { anchor: "cancel", property: "color", live: "rgb(246, 244, 224)", reference: "rgb(253, 252, 240)", reason: R.DARKTOKEN },
    { anchor: "cancel", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(237, 235, 212) 2px 2px 0px 0px", reference: "rgb(253, 252, 240) 2px 2px 0px 0px", reason: R.DARKINK },
    { anchor: "open", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(92, 225, 166)", reason: R.C_MINT },
    { anchor: "open", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(237, 235, 212) 2px 2px 0px 0px", reference: "rgb(253, 252, 240) 2px 2px 0px 0px", reason: R.DARKINK },
  ],
  "desktop-preview-light": [
    { anchor: "dialog", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 4px 4px 0px 0px", reference: "rgb(17, 17, 17) 4px 4px 0px 0px", reason: R.SHADOW },
    { anchor: "close", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: R.SHADOW },
    { anchor: "description", property: "color", live: "rgb(64, 64, 64)", reference: "rgb(17, 17, 17)", reason: R.C_MUTED },
    { anchor: "placeholder1", property: "font-family", live: "\"JetBrains Mono\", monospace, ui-monospace, SFMono-Regular, monospace", reference: "\"JetBrains Mono\", monospace", reason: R.C_FONTSTACK },
    { anchor: "cancel", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: R.SHADOW },
    { anchor: "open", property: "background-color", live: "rgb(92, 225, 165)", reference: "rgb(92, 225, 166)", reason: R.C_MINT },
    { anchor: "open", property: "box-shadow", live: "rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(17, 17, 17) 2px 2px 0px 0px", reference: "rgb(17, 17, 17) 2px 2px 0px 0px", reason: R.SHADOW },
  ],
};
