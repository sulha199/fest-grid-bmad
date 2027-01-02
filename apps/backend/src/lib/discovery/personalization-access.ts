import { isDiscoveryPersonalizationOn } from '../../env.js';
import { readDiscoverySettings } from '../user-settings/read-discovery-settings.js';

/**
 * Story 15.5 (AD-69 rule 1, contracts 2.6): is personalization on for this user? The server switch first (no statement when it is off),
 * then the user's own setting through the one reader of the two flags.
 */
export async function isPersonalizationOnFor(userId: string): Promise<boolean> {
  if (!isDiscoveryPersonalizationOn()) return false;
  const settings = await readDiscoverySettings(userId);
  return settings.personalizationEnabled;
}
