import type { ReactNode, Ref } from 'react';

export type RegistrationContactPreviewDialogProps = {
  /** Ref to the dialog's own content element (the tile scopes its focus moves to it, never to a `[role="dialog"]` query). */
  contentRef?: Ref<HTMLDivElement>;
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
  /** The spoken name of the 44 px close button in the yellow header. */
  closeLabel: string;
  /** Optional reveal controls (fine pointer only): the secondary "Show number", notices and the revealed block. */
  children?: ReactNode;
};
