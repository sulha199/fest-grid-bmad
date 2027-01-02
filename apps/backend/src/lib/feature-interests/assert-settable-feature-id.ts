import { GraphQLError } from 'graphql';
import { isComingSoonFeatureId, type ComingSoonFeatureId } from '@festgrid/shared-types';

/** The id the bells alone own (AD-74 rule 5): `syncScoutNotificationInterest` (Story 16.11) writes it, the general mutation never does. */
const BELL_FEATURE_ID: ComingSoonFeatureId = 'scout_filter_notification';

/**
 * Story 16.5 (AC 3). Throws `BAD_USER_INPUT` for an id that is not on the closed list and for the bell id. The messages are fixed
 * sentences and never repeat the client's string.
 */
export function assertSettableFeatureId(featureId: string): ComingSoonFeatureId {
  if (!isComingSoonFeatureId(featureId)) {
    throw new GraphQLError('Unknown feature.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  if (featureId === BELL_FEATURE_ID) {
    throw new GraphQLError('This feature cannot be set here.', { extensions: { code: 'BAD_USER_INPUT' } });
  }
  return featureId;
}
