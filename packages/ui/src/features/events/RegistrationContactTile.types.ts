import type { RevealedNumberBlockLabels } from './RevealedNumberBlock.types';

export type RegistrationContactOptionType = 'WHATSAPP' | 'PHONE';

/** One option as the descriptor read returns it. No number: `maskedPhone` is the mask and `whatsAppMessage` the server-composed text. */
export type RegistrationContactOption = {
  id: string;
  type: RegistrationContactOptionType;
  /** The descriptor's safe label (closed: "Register" or "Contact"); anything else falls back to the type name. */
  label: string | null;
  maskedPhone: string;
  /** Non-null for a WHATSAPP option. Shown as received; never composed, edited or translated here. */
  whatsAppMessage: string | null;
};

export type RevealResult =
  | { outcome: 'REVEALED'; phoneE164: string }
  | { outcome: 'RATE_LIMITED'; retryAfterSeconds: number | null }
  | { outcome: 'UNAVAILABLE' }
  | { outcome: 'ERROR' };

export type RegistrationContactLabels = RevealedNumberBlockLabels & {
  typeWhatsApp: string;
  typePhone: string;
  numberHidden: string;
  whatsAppAction: string;
  showNumber: string;
  revealing: string;
  retry: string;
  /** The generic line when the wait is unknown. */
  rateLimited: string;
  /** The line with a static wait ("try again in N seconds/minutes/hours"); the caller builds it with ICU. */
  rateLimitedIn: (retryAfterSeconds: number) => string;
  unavailable: string;
  revealError: string;
  previewTitle: string;
  previewDescription: string;
  previewMessageLabel: string;
  openWhatsApp: string;
  opensInNewTab: string;
  cancel: string;
  /** The spoken name of the preview dialog's close button ("Close"). */
  closeDialog: string;
};

export type RegistrationContactTileProps = {
  option: RegistrationContactOption;
  labels: RegistrationContactLabels;
  /** The row's name, chosen by the section from the option's position ("Pendaftaran via WhatsApp", "Kontak 2"); data labels never name a row. */
  title: string;
  /** "Utama" on the first registration contact, else `null`. It also selects the primary look (yellow action, mint icon). */
  mark: string | null;
  /** One request per call. The web hook maps transport and GraphQL errors to `ERROR`. */
  reveal: (optionId: string) => Promise<RevealResult>;
  /** Called once per `REVEALED`; the component never imports analytics. */
  onRevealed: (optionType: RegistrationContactOptionType) => void;
  /** Returns the `/go/{id}?lang=..` address for the Open WhatsApp anchor. The component never builds an outbound URL itself. */
  goHref: (optionId: string) => string;
  isCoarsePointer: boolean;
  onUnavailable: () => void;
  /** Language of the message text (`lang` attribute). */
  messageLang: string;
  className?: string;
};
