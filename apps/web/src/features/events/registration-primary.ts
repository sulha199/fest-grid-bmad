import { classifyDestinationHost, orderRegistrationOptions, type DestinationKind } from "@festgrid/domain/events";
import type { GetRegistrationContactOptionsQuery } from "@/generated/graphql";

/**
 * Story 12.5a: the one registration option the bar and the side card offer, in the names `packages/ui` uses (no descriptor field name leaves
 * this file, see `registration-options.read.ratchet.test.ts`). It never holds a URL or a number: `optionId` is the opaque public id the
 * `/go/{id}` anchor is built from, `host` is the destination host to show.
 */
export interface RegisterPrimaryOption {
  optionId: string;
  host: string | null;
  /** `SHORTENER` or `LINK_HUB` hide their target (the caution text names the host); `DIRECT` is "not known to hide it". */
  kind: DestinationKind;
  lowConfidence: boolean;
}

/** Story 12.6: one row of the sheet, in the same names. `title` is the option's own label (the caller falls back to "Option {n}" when null). */
export interface RegisterSheetOption extends RegisterPrimaryOption {
  title: string | null;
}

export type RegistrationOptionsRead = GetRegistrationContactOptionsQuery["registrationOptions"];

/**
 * Story 12.6: every `LINK` option in the one order of `packages/domain` (`orderRegistrationOptions`: the first is the primary), in the names
 * `packages/ui` uses. No URL, no number and no raw descriptor leaves here; `title` is a label the API already served for display.
 */
export function selectRegisterOptions(options: RegistrationOptionsRead): RegisterSheetOption[] {
  return orderRegistrationOptions(
    options.map((o) => ({ id: o.id, type: o.type, label: o.label ?? null, destinationHost: o.destinationHost ?? null, lowConfidence: o.lowConfidence })),
  ).map((o) => ({
    optionId: o.id,
    title: o.label && o.label.trim() !== '' ? o.label.trim() : null,
    host: o.destinationHost,
    kind: classifyDestinationHost(o.destinationHost),
    lowConfidence: o.lowConfidence,
  }));
}

/**
 * The primary `LINK` option, or `null` when there is none: the first of `selectRegisterOptions`, so the bar's single Register button and the
 * sheet's first row can never disagree (one ordering path). With exactly one `LINK` option it is the one option the bar shows (Story 12.5a).
 */
export function selectRegisterPrimary(options: RegistrationOptionsRead): RegisterPrimaryOption | null {
  const first = selectRegisterOptions(options)[0];
  return first ? { optionId: first.optionId, host: first.host, kind: first.kind, lowConfidence: first.lowConfidence } : null;
}
