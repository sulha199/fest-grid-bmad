import { eq } from 'drizzle-orm';
import { userSettings } from '@festgrid/database';
import { db } from '../../db/client.js';

/**
 * Story 15.2 (AD-68: "default true, also with no settings row"): the value of the two Personalized Discovery settings for a user who has
 * no `user_settings` row. The column defaults of `user_settings.personalization_enabled` and `keep_view_history` mirror it (a test pins
 * that they agree), so a user who never opened settings reads the same as one whose row was created.
 */
export const DISCOVERY_SETTINGS_DEFAULTS = { personalizationEnabled: true, keepViewHistory: true } as const;

export type DiscoverySettings = { personalizationEnabled: boolean; keepViewHistory: boolean };

/**
 * The one reader of the two Personalized Discovery flags. One `SELECT` of the two columns; it never creates a row (a read must not grow
 * `user_settings`: the row-count ratchet, AD-68). Stories 15.3, 15.4, 15.5 and 15.10 read the flags through it and write no default of their own.
 */
export async function readDiscoverySettings(userId: string): Promise<DiscoverySettings> {
  const [row] = await db
    .select({ personalizationEnabled: userSettings.personalizationEnabled, keepViewHistory: userSettings.keepViewHistory })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return row ?? { ...DISCOVERY_SETTINGS_DEFAULTS };
}
