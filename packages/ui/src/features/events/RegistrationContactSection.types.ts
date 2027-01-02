import type {
  RegistrationContactLabels,
  RegistrationContactOption,
  RegistrationContactOptionType,
  RevealResult,
} from './RegistrationContactTile.types';

/** The tile's labels plus what the section and its sheet say (Story 12.6 Part C). */
export type RegistrationContactSectionLabels = RegistrationContactLabels & {
  sectionHeading: string;
  /** "Contacts (N)": the button that opens the sheet. */
  contactsButton: (count: number) => string;
  /** The line under the sheet title: "N contacts available". */
  sheetSubtitle: (count: number) => string;
  /** Read by a screen reader only (the sheet's description). */
  sheetDescription: string;
  /** The spoken name of the sheet's close button. */
  sheetClose: string;
  /** "Main": on the first registration contact. */
  primaryMark: string;
  primaryWhatsApp: string;
  primaryPhone: string;
  /** "Contact {n}": the name of every other row. */
  numbered: (n: number) => string;
  /** The trust line under the rows: where the numbers come from and how long they stay. */
  trustLine: string;
};

export type RegistrationContactSectionProps = {
  options: RegistrationContactOption[];
  labels: RegistrationContactSectionLabels;
  reveal: (optionId: string) => Promise<RevealResult>;
  onRevealed: (optionType: RegistrationContactOptionType) => void;
  goHref: (optionId: string) => string;
  isCoarsePointer: boolean;
  onUnavailable: () => void;
  messageLang: string;
};
