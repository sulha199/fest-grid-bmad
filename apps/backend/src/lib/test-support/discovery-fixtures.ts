import { inArray } from 'drizzle-orm';
import { events, schedules, users, userSettings, discoveryBuckets } from '@festgrid/database';
import { db } from '../../db/client.js';

/**
 * Test fixtures of Story 15.5 (far-future dates, fictional names, every row deleted by the test that made it: the row-count ratchet).
 * `now` of these tests is 2036-03-10 05:00Z, which is 12:00 on 2036-03-10 in Asia/Jakarta.
 */
export const FIXTURE_NOW = new Date('2036-03-10T05:00:00.000Z');

export class DiscoveryFixtures {
  readonly userIds: string[] = [];
  readonly eventIds: string[] = [];

  /**
   * Story 17.1 (AD-68): personalization is off by default, also with no settings row. Most Discovery tests need a user whose switch is ON, so by
   * default this writes the `user_settings` row directly through the database (a fixture, not the API; it cascades with the user). Pass
   * `{ settings: 'none' }` for a user with no settings row (reads off), or write the row yourself after it.
   */
  async user(label: string, options: { settings?: 'on' | 'none' } = {}): Promise<string> {
    const [row] = await db.insert(users).values({ email: `d155-${label}-${Math.random()}@example.com`, name: label, role: 'user' }).returning();
    this.userIds.push(row.id);
    if (options.settings !== 'none') await db.insert(userSettings).values({ userId: row.id, personalizationEnabled: true });
    return row.id;
  }

  async event(name: string, start: string, extra: { categories?: string[]; types?: string[]; end?: string; createdAt?: Date } = {}): Promise<string> {
    const [row] = await db.insert(events).values({
      eventName: `d155 ${name}`,
      location: 'Test City',
      categories: extra.categories ?? [],
      types: extra.types ?? [],
      ...(extra.createdAt ? { createdAt: extra.createdAt } : {}),
    }).returning();
    await db.insert(schedules).values({ eventId: row.id, eventStartDate: start, eventEndDate: extra.end ?? null });
    this.eventIds.push(row.id);
    return row.id;
  }

  async cleanup(): Promise<void> {
    if (this.userIds.length > 0) await db.delete(discoveryBuckets).where(inArray(discoveryBuckets.userId, this.userIds));
    if (this.eventIds.length > 0) await db.delete(events).where(inArray(events.id, this.eventIds));
    if (this.userIds.length > 0) await db.delete(users).where(inArray(users.id, this.userIds));
  }
}
