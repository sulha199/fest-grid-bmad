import type * as React from 'react';

/** The header colour: `brand` is the yellow `bg-brand` (the same colour in both themes, ink text), `plain` is the card surface. */
export type ResponsiveSheetHeaderTone = 'brand' | 'plain';

export interface ResponsiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The visible title (`Dialog.Title`). Localized by the caller. */
  title: string;
  /** Read by a screen reader, never shown (`Dialog.Description`, sr-only). */
  description: string;
  /** The spoken name of the close button ("Close"). */
  closeLabel: string;
  /** An optional line under the title (Story 12.6 Part B: the "from" price). */
  subtitle?: React.ReactNode;
  /** Story 16.11: an optional control between the title and the close button (the bell of a Scout filter). Absent = nothing is drawn. */
  headerAction?: React.ReactNode;
  headerTone?: ResponsiveSheetHeaderTone;
  /** Radix passes the event: the host decides where focus goes (it should prevent the default). */
  onCloseAutoFocus?: (event: Event) => void;
  /** Radix passes the key event before it closes the sheet: the host may prevent the default to keep the sheet open (a dialog of its own is on top). */
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  /** Story 16.8: an optional row after the body that does not scroll with it (Delete and Save of a form). Absent = nothing is drawn. */
  footer?: React.ReactNode;
  /** The sheet's body, scrolls inside the sheet; the header stays. */
  children: React.ReactNode;
  className?: string;
}
