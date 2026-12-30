import { eq, inArray, or } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { insertEventWithPrimaryPost } from '../events/set-event-primary-post.js';
import { refreshEventDerivedFields } from '../events/refresh-event-derived-fields.js';
import { eventGroups, eventMerges, events, posts, schedules, socialMediaAccountProfiles, users } from '@festgrid/database';

/**
 * Story 13.1: fictional fixtures for the event-group tests (accounts, posts, events with one `day` schedule row and a settled country) and
 * the clean-up the row-count ratchet needs. Fictional names only: the repository is public.
 */
export interface GroupFixtureEvent {
  name: string;
  accountIndex?: number;
  date?: string;
  endDate?: string | null;
  place?: string;
  countryCode?: string | null;
  resolution?: string | null;
  coreName?: string | null;
  activityType?: string | null;
  detailLevel?: 'full' | 'stub';
  organizerName?: string | null;
  createdAt?: Date;
}

export async function createGroupFixtures(label: string, accountCount = 2) {
  const suffix = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const profiles: Array<typeof socialMediaAccountProfiles.$inferSelect> = [];
  for (let i = 0; i < accountCount; i++) {
    const [profile] = await db
      .insert(socialMediaAccountProfiles)
      .values({ accountId: `grp-acc-${i}-${suffix}`, platform: 'instagram', displayName: `Group Fixture ${i}`, username: `grp_fixture_${i}_${suffix}` })
      .returning();
    profiles.push(profile);
  }
  const [moderator] = await db.insert(users).values({ email: `grp-mod-${suffix}@example.com`, name: 'Group Moderator', role: 'moderator' }).returning();
  const eventIds: string[] = [];
  const postIds: string[] = [];
  let ordinal = 0;

  async function createEvent(input: GroupFixtureEvent) {
    const account = profiles[input.accountIndex ?? 0];
    ordinal += 1;
    const [post] = await db
      .insert(posts)
      .values({ accountId: account.id, platform: 'instagram', postUrl: `https://instagram.com/p/grp-${suffix}-${ordinal}`, publishedAt: new Date('2026-01-01T00:00:00Z') })
      .returning();
    postIds.push(post.id);
    // The events.postId write ratchet allows the AD-30 helper only, so the primary post goes in through it.
    const event = await insertEventWithPrimaryPost(db, {
        eventName: input.name,
        location: input.place ?? 'Stadion Rama',
        postId: post.id,
        extractionOrdinal: 0,
        coreEventName: input.coreName === undefined ? input.name : input.coreName,
        activityType: input.activityType ?? 'NONE',
        detailLevel: input.detailLevel ?? 'full',
        organizerName: input.organizerName ?? null,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    });
    if (!event) throw new Error('fixture event not inserted');
    eventIds.push(event.id);
    const date = input.date ?? '2026-06-10';
    await db.insert(schedules).values({
      eventId: event.id,
      eventStartDate: date,
      eventEndDate: input.endDate === undefined ? date : input.endDate,
      location: input.place ?? 'Stadion Rama',
      locationDetails: input.countryCode === null ? null : ({ coordinates: { lat: 1, lng: 1 }, countryCode: input.countryCode ?? 'ID' } as never),
      locationResolution: (input.resolution === undefined ? 'kw1' : input.resolution) as never,
    });
    await refreshEventDerivedFields(db, event.id);
    return event;
  }

  async function cleanup() {
    const merges = await db.select({ id: eventMerges.id }).from(eventMerges).where(or(inArray(eventMerges.winnerEventId, eventIds), inArray(eventMerges.loserEventId, eventIds)));
    if (merges.length) await db.delete(eventMerges).where(inArray(eventMerges.id, merges.map((m) => m.id)));
    // A group is found through its members, its anchor or the moderator who reviewed it (a dissolved group has no members left). Deleting a
    // group sets its members' group_id to NULL (foreign key), so no event is written here.
    const memberGroups = eventIds.length ? await db.select({ id: events.groupId }).from(events).where(inArray(events.id, eventIds)) : [];
    const groupIds = memberGroups.map((row) => row.id).filter((id): id is string => id !== null);
    if (groupIds.length) await db.delete(eventGroups).where(inArray(eventGroups.id, groupIds));
    await db.delete(eventGroups).where(eq(eventGroups.reviewedByUserId, moderator.id));
    if (eventIds.length) await db.delete(eventGroups).where(inArray(eventGroups.anchorEventId, eventIds));
    if (eventIds.length) await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
    if (eventIds.length) await db.delete(events).where(inArray(events.id, eventIds));
    if (postIds.length) await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(users).where(eq(users.id, moderator.id));
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, profiles.map((p) => p.id)));
  }

  return { profiles, moderator, createEvent, cleanup, eventIds };
}
