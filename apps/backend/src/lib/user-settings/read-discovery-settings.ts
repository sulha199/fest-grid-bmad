import { eq } from 'drizzle-orm';
import { userSettings } from '@festgrid/database';
import { db } from '../../db/client.js';

/**
 * Story 15.2 (AD-68: the default also holds with no settings row): the value of the two Personalized Discovery settings for a user who has
 * no `user_settings` row. Since Story 17.1 personalization is opt-in, so its default is FALSE; the history switch stays true. The column defaults
 * of `user_settings.personalization_enabled` and `keep_view_history` mirror it (a test pins that they agree), so a user who never opened settings
 * reads the same as one whose row was created.
 */
export const DISCOVERY_SETTINGS_DEFAULTS = { personalizationEnabled: false, keepViewHistory: true } as const;

export type DiscoverySettings = { personalizationEnabled: boolean; keepViewHistory: boolean };

/**
 * The one reader of the two Personalized Discovery flags. One `SELECT` of the two columns; it never creates a row (a read must not grow
 * `user_settings`: the row-count ratchet, AD-68). Story 15.5: the optional `executor` is a transaction, so the bucket writer reads the flag on the
 * connection it already holds (the API's `db` is one connection: a read through `db` inside an open transaction would wait for it forever). Stories 15.3, 15.4, 15.5 and 15.10 read the flags through it and write no default of their own.
 */
export async function readDiscoverySettings(userId: string, executor: Pick<typeof db, 'select'> = db): Promise<DiscoverySettings> {
  const [row] = await executor
    .select({ personalizationEnabled: userSettings.personalizationEnabled, keepViewHistory: userSettings.keepViewHistory })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  return row ?? { ...DISCOVERY_SETTINGS_DEFAULTS };
}
