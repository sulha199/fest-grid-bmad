import type * as React from 'react';
import type { ComingSoonFeatureId } from '@festgrid/shared-types';

/** `loadError`: the stored list could not be read (the value is unknown, the switch stays off-limits). `error`: a save failed. */
export type ComingSoonInterestStatus = 'loading' | 'ready' | 'saving' | 'error' | 'loadError';

export interface ComingSoonDialogLabels {
  proBadge: string;
  switchLabel: string;
  switchOn: string;
  switchOff: string;
  hintOn: string;
  hintOff: string;
  error: string;
  /** Shown when the stored list could not be read (`interestStatus` `loadError`). */
  loadError: string;
  close: string;
}

/**
 * Props of the shared coming-soon popup (contracts 8.4, AD-74). Presentational: texts, state and callbacks come in.
 * `featureId` is required, so a popup without a feature is a type error.
 */
export interface ComingSoonDialogProps {
  featureId: ComingSoonFeatureId;
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description: string;
  showProBadge?: boolean;
  /** What the server holds. The switch never shows anything else (no optimistic flip). */
  interested: boolean;
  interestStatus: ComingSoonInterestStatus;
  onInterestedChange(next: boolean): void;
  labels: ComingSoonDialogLabels;
  /** The element to give focus back to on close. The wrapper passes the one that had focus when the popup was asked for, before any sign-in. */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
  className?: string;
}
