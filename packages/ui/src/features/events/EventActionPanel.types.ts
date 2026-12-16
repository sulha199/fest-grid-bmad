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
  labels: EventActionPanelLabels;
  className?: string;
}

export interface EventActionPanelSkeletonProps {
  variant: Exclude<EventActionPanelVariant, 'row'>;
  label: string;
  /**
   * Only for the `aside` variant: the resolved shape of the real card, where it is known. Default `CALENDAR` (the common case: no trust
   * line). `DIRECTIONS` adds the trust line; `ENDED` has the notice and no primary.
   */
  asideShape?: 'CALENDAR' | 'DIRECTIONS' | 'ENDED';
  className?: string;
}
