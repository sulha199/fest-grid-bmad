import type { ComingSoonFeatureId } from '@festgrid/shared-types';

export type ComingSoonInterestStatus = 'loading' | 'ready' | 'saving' | 'error';

export interface ComingSoonDialogLabels {
  proBadge: string;
  switchLabel: string;
  switchOn: string;
  switchOff: string;
  hintOn: string;
  hintOff: string;
  error: string;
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
  className?: string;
}
