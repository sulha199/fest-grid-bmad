import type { ReactNode } from 'react';

export type ConfirmActionDialogProps = {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  confirmVariant?: 'default' | 'destructive';
  /** Disables the confirm button only (Cancel, Escape and the overlay stay as they are), e.g. until a required box in `children` is ticked. */
  confirmDisabled?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  /** Optional body between the description and the buttons (a checklist, a field). The consumer owns its state. */
  children?: ReactNode;
  className?: string;
};
