import type { DestinationCautionProps } from './DestinationCaution';

/** The registration status text (Story 12.5a). `caption` is "Registration status"; null for the LIVE fallback, which has no caption. */
export interface RegistrationStatusText {
  caption: string | null;
  text: string;
}

/** An option read from an image: the mark text (never colour alone) and the link to the original post. */
export interface RegistrationLowConfidence {
  markText: string;
  /** The address of the original post (the Sources row's address); null: the mark shows without a link. */
  postHref: string | null;
  postLinkLabel: string;
}

export interface RegistrationStatusBlockProps {
  /** `bar`: on the dark coral bar, left of the button; `aside`: under the button of the side card. */
  variant: 'bar' | 'aside';
  status: RegistrationStatusText | null;
  hostText: string | null;
  caution: DestinationCautionProps | null;
  lowConfidence: RegistrationLowConfidence | null;
  className?: string;
}
