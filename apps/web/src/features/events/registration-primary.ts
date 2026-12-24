import { classifyDestinationHost, orderRegistrationOptions, pickPrimaryRegistrationOption, type DestinationKind } from "@festgrid/domain/events";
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
    title: o.label === '' ? null : o.label,
    host: o.destinationHost,
    kind: classifyDestinationHost(o.destinationHost),
    lowConfidence: o.lowConfidence,
  }));
}

/**
 * The primary `LINK` option by the pure rule of `packages/domain` (the read's order is not meaningful), or `null` when there is none.
 * It is the one option the bar shows when there is exactly one (Story 12.5a); with two or more the sheet lists them all (Story 12.6).
 */
export function selectRegisterPrimary(options: RegistrationOptionsRead): RegisterPrimaryOption | null {
  const picked = pickPrimaryRegistrationOption(
    options.map((o) => ({ id: o.id, type: o.type, label: o.label ?? null, destinationHost: o.destinationHost ?? null, lowConfidence: o.lowConfidence })),
  );
  if (!picked) return null;
  return { optionId: picked.id, host: picked.destinationHost, kind: classifyDestinationHost(picked.destinationHost), lowConfidence: picked.lowConfidence };
}
