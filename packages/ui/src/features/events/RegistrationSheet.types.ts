import type { RegistrationOptionRowProps } from './RegistrationOptionRow.types';

/** Own label type; every key equals its locale key in `EventDetailsPage` (the parity ratchet in `mapper.test.ts`). */
export interface RegistrationSheetLabels {
  registrationSheetTitle: string;
  registrationSheetDescription: string;
  registrationSheetClose: string;
  registrationSheetLoadingLabel: string;
}

export interface RegistrationSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The host decides where focus goes when the sheet closes (it should prevent the default). */
  onCloseAutoFocus?: (event: Event) => void;
  /** The options are still being read: three skeleton rows of the size of a row. */
  loading?: boolean;
  /** Already ordered by the caller (the domain ordering rule, packages/domain). */
  rows: readonly RegistrationOptionRowProps[];
  /** Story 12.6 Part B: "From Rp 50,000" (the API's `fromPrice`, formatted by the caller); shown under the title. Null or absent: no line. */
  fromPriceText?: string | null;
  labels: RegistrationSheetLabels;
}
