import type { ReactNode } from 'react';

/**
 * Props for the AppHeader component.
 */
export interface AppHeaderProps {
  /**
   * The custom bottom part of the card, drawn full width under the brand row (a tab row, a search box, a back row).
   * A block draws its own top rule and padding (`border-t-2 border-ink px-3.5 py-2.5`). The card clips overflow, so a
   * dropdown inside must be portaled (the Radix primitives are), and a tall block must scroll inside itself.
   */
  children?: ReactNode;
  /**
   * Items of the brand row's own two-column grid (brand | trailing), for a control that sits beside the brand on a phone
   * and on the bar from `lg` (the discovery column toggle and filter bar). One full-width block uses `col-span-2`.
   */
  bar?: ReactNode;
  /** Keeps the header still while something of it is open (the discovery filter drawer). */
  nudgeDisabled?: boolean;
  /** Draws the card over the app chrome (AD-33 `Overlay-sticky`): set while the card holds an open panel tall enough to reach the tab bar. */
  aboveChrome?: boolean;
  /** `data-testid` of the card. Default `app-header`. */
  testId?: string;
  /** Horizontal margin only, for a page block without side padding (`mx-4 sm:mx-8`). Never restyle the card. */
  className?: string;
}
