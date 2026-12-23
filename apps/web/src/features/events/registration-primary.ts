import { classifyDestinationHost, pickPrimaryRegistrationOption, type DestinationKind } from "@festgrid/domain/events";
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

export type RegistrationOptionsRead = GetRegistrationContactOptionsQuery["registrationOptions"];

/**
 * The primary `LINK` option by the pure rule of `packages/domain` (the read's order is not meaningful), or `null` when there is none.
 * Only this option is shown until Story 12.6 adds the sheet (owner, 2026-12-23).
 */
export function selectRegisterPrimary(options: RegistrationOptionsRead): RegisterPrimaryOption | null {
  const picked = pickPrimaryRegistrationOption(
    options.map((o) => ({ id: o.id, type: o.type, label: o.label ?? null, destinationHost: o.destinationHost ?? null, lowConfidence: o.lowConfidence })),
  );
  if (!picked) return null;
  return { optionId: picked.id, host: picked.destinationHost, kind: classifyDestinationHost(picked.destinationHost), lowConfidence: picked.lowConfidence };
}
