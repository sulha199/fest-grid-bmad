import type { DestinationCautionProps } from './DestinationCaution';
import type { RegistrationLowConfidence } from './RegistrationStatusBlock.types';

/** The one chip of a row: the event's registration window (the same on every row). `tone` is never the only signal: the text says it too. */
export interface RegistrationOptionChip {
  text: string;
  tone: 'open' | 'closed';
}

/**
 * Story 12.6 Part A: one registration option as finished strings (no `next-intl`, no descriptor field names). `optionId` is the opaque public
 * id: the `/go/{id}` address is built inside the row, never passed in (AD-57).
 */
export interface RegistrationOptionRowProps {
  optionId: string;
  /** The option's own safe label, else the localized fallback ("Option 2"); built by the caller. */
  title: string;
  chip: RegistrationOptionChip | null;
  /** "Opens {host}", or null when the option has no host (no host line then). */
  hostText: string | null;
  /** The caution of a shortener or link hub, shown besides the host line. */
  caution: DestinationCautionProps | null;
  lowConfidence: RegistrationLowConfidence | null;
  /** The event's registration window is closed: the row is dimmed with `closedText`, the link stays (owner answer 2026-12-23). */
  closed: boolean;
  closedText: string;
  /** "Register", or for a closed row "Open link anyway" (the caller picks). Also the start of the anchor's accessible name (WCAG 2.5.3). */
  actionLabel: string;
  linkOpensNewTabLabel: string;
}
