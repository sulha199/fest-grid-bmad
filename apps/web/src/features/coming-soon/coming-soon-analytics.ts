import { capturePostHogEvent } from '@festgrid/analytics';
import { COMING_SOON_INTEREST_SCORES, type ComingSoonFeatureId, type ComingSoonSurface, type FeatureInterestChange } from '@festgrid/shared-types';

export interface ComingSoonAnalyticsInput {
  featureId: ComingSoonFeatureId;
  surface: ComingSoonSurface;
}

/** The one place that calls `capturePostHogEvent` for the popup (AD-5). Every event has exactly these three properties and nothing else. */
function send(event: keyof typeof COMING_SOON_INTEREST_SCORES, { featureId, surface }: ComingSoonAnalyticsInput): void {
  capturePostHogEvent(event, { featureId, surface, interestScore: COMING_SOON_INTEREST_SCORES[event] });
}

/** Once per opening of the popup. */
export function trackComingSoonOpened(input: ComingSoonAnalyticsInput): void {
  send('coming_soon_opened', input);
}

/**
 * Tracking follows the stored entry, not the tap (AD-74 rule 3): `CREATED` is a subscription, `REMOVED` an unsubscription,
 * `UNCHANGED` sends nothing. The bell of Story 16.11 calls this too, for a restored or deleted filter.
 */
export function trackComingSoonChange(change: FeatureInterestChange, input: ComingSoonAnalyticsInput): void {
  if (change === 'CREATED') send('coming_soon_subscribed', input);
  else if (change === 'REMOVED') send('coming_soon_unsubscribed', input);
}
