import type { ReactNode } from 'react';

export type RegistrationContactPreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The "Message on WhatsApp" button (rendered as the Radix trigger so focus returns to it). */
  trigger: ReactNode;
  /** The message exactly as the API returned it. */
  message: string;
  messageLang: string;
  /** `/go/{id}?lang=..`: a plain anchor, never a wa.me address. */
  openHref: string;
  title: string;
  description: string;
  messageLabel: string;
  openWhatsAppLabel: string;
  opensInNewTabLabel: string;
  cancelLabel: string;
  /** Optional reveal controls (fine pointer only): the secondary "Show number", notices and the revealed block. */
  children?: ReactNode;
};
