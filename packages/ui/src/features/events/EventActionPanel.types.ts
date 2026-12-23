import type { ResolvedEventActions } from '@festgrid/domain/events';
import type { DestinationCautionProps } from './DestinationCaution';
import type { RegistrationLowConfidence, RegistrationStatusText } from './RegistrationStatusBlock.types';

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
  /** Story 12.5a: the localized label of the pending Register skeleton (`registerLoadingLabel`). */
  registerLoadingLabel: string;
}

/**
 * Story 12.5a: the Register call to action, as finished strings (no `next-intl`, no descriptor field names here). `optionId` is the opaque
 * public id; the `/go/{id}` address is built inside `EventActionRegisterPrimary`, never passed in.
 */
export interface EventActionRegistration {
  optionId: string;
  /** The button text from the domain's per-type map (never the option's own label). */
  buttonLabel: string;
  /** "Opens {host}", or null when the option has no host. Also part of the anchor's accessible name. */
  hostText: string | null;
  /** The caution text for a shortener or link hub; replaces `hostText` where the host is shown. */
  caution: DestinationCautionProps | null;
  /** The mark and the link to the original post of an option read from an image. */
  lowConfidence: RegistrationLowConfidence | null;
  /** The status text left of the button (registration first, else the LIVE text without a caption); null: no status line. */
  status: RegistrationStatusText | null;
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
  /** Story 12.5a: the Register primary (set when `actions.primary` is `REGISTER`). */
  registration?: EventActionRegistration | null;
  /** Story 12.5a: the options are still being read: the primary slot is a skeleton (bar and side card). */
  registrationPending?: boolean;
  labels: EventActionPanelLabels;
  className?: string;
}

export interface EventActionPanelSkeletonProps {
  variant: Exclude<EventActionPanelVariant, 'row'>;
  label: string;
  className?: string;
}
