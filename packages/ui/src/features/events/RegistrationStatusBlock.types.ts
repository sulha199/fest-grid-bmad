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
  /** `bar`: on the dark coral bar, left of the button; `aside`: under the button of the side card; `sheet`: a row of the sheet of options
   *  (Story 12.6, owner 2026-12-24): the low-confidence line only, as the frame's dashed box, the mark at the start and the link at the end. */
  variant: 'bar' | 'aside' | 'sheet';
  status: RegistrationStatusText | null;
  hostText: string | null;
  caution: DestinationCautionProps | null;
  lowConfidence: RegistrationLowConfidence | null;
  /** Story 12.6 Part B: the side card's "Mulai dari Rp X" line, drawn after the status text inside the block (the frame's order). `aside` only. */
  fromPriceText?: string | null;
  className?: string;
}
