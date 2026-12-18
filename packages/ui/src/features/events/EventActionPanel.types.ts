import type { ResolvedEventActions } from '@festgrid/domain/events';

/** Which surface renders the panel. Exactly one is visible at a time (the wrapper decides, CSS hides the rest). */
export type EventActionPanelVariant = 'bar' | 'aside' | 'footer' | 'row';

/** Own label type; every key equals its locale key in `EventDetailsPage` (the parity ratchet in `mapper.test.ts`). */
export interface EventActionPanelLabels {
  actionRegionLabel: string;
  actionBarLoadingLabel: string;
  actionFavoriteLabel: string;
  actionCalendarLabel: string;
  actionShareLabel: string;
  addToCalendarButtonLabel: string;
  directionsButtonLabel: string;
  directionsTrustLine: string;
  linkOpensNewTabLabel: string;
  eventEndedLabel: string;
}

export interface EventActionPanelProps {
  variant: EventActionPanelVariant;
  /** From `resolveEventActions` (packages/domain). */
  actions: ResolvedEventActions;
  /** The map URL for Directions (first-party navigation, never a `/go/` link). */
  directionsHref?: string | null;
  favorite: { isFavorited: boolean; count?: number; onToggle: () => void };
  /** Receives the control that was clicked (the primary or the calendar button of the visible variant), so the host can return focus to it. */
  onAddToCalendar?: (trigger: HTMLButtonElement) => void;
  onShare: () => void;
  onDirectionsOpen?: () => void;
  /** Layout fix L3 (AC 18): the LIVE status text above the phone bar's buttons; only the `bar` variant shows it. */
  statusLine?: string | null;
  labels: EventActionPanelLabels;
  className?: string;
}

export interface EventActionPanelSkeletonProps {
  variant: Exclude<EventActionPanelVariant, 'row'>;
  label: string;
  className?: string;
}
