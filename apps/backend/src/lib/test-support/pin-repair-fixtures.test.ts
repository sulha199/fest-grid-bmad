import { eq, inArray, like, sql } from 'drizzle-orm';
import {
  corrections,
  eventPosts,
  events,
  postAccountAssociations,
  posts,
  schedules,
  socialMediaAccountProfiles,
  users,
} from '@festgrid/database';
import type { LocationDetails, LocationResolution } from '@festgrid/shared-types';
import { db } from '../../db/client.js';

/**
 * Test fixtures of Story 11.16 (the two pin-repair definitions and the select-pin-rows reader): made-up accounts, posts, events and
 * schedules on the LOCAL database, all carrying a name prefix and a far-future date so `cleanup()` removes exactly them.
 */
export interface FixtureSchedule {
  key: string;
  start: string;
  location?: string | null;
  keywords?: string[] | null;
  /** The stored pin: the form decides how jsonb is stored (`string` = the application's double-encoded form, `object` = a real object). */
  details?: { value: LocationDetails; form: 'string' | 'object' } | null;
  resolution?: LocationResolution | null;
  /** A pin held only in the coordinate columns (`location_details` stays null); ignored when `details` is given. */
  coordinatesOnly?: { latitude: number; longitude: number };
}

export type FixtureAccountKind = 'organizer' | 'curator' | 'personal' | 'none' | 'awaiting';

export async function createPinFixtures(prefix: string) {
  const unique = prefix.replace(/\W+/g, '-');
  await db.delete(events).where(like(events.eventName, `${prefix}%`));
  await db.delete(posts).where(like(posts.postUrl, `https://${unique}.example.invalid/%`));
  await db.delete(socialMediaAccountProfiles).where(like(socialMediaAccountProfiles.username, `${unique}-%`));
  await db.delete(users).where(like(users.email, `${unique}-%`));
  const [user] = await db.insert(users).values({ email: `${unique}-user@example.com`, name: 'Pin Fixture User' }).returning({ id: users.id });

  const eventIds: string[] = [];
  const postIds: string[] = [];
  const accountIds: string[] = [];
  const scheduleIds = new Map<string, string>();
  const eventIdOf = new Map<string, string>();
  let counter = 0;

  async function account(kind: FixtureAccountKind, defaultLocation?: LocationDetails): Promise<string> {
    counter += 1;
    const types = {
      organizer: { accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' },
      curator: { accountType: 'CURATOR_GUIDE', accountTypeStatus: 'CONFIRMED' },
      personal: { accountType: 'PERSONAL', accountTypeStatus: 'CONFIRMED' },
      none: { accountType: null, accountTypeStatus: null },
      awaiting: { accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'AWAITING_APPROVAL' },
    } as const;
    const [row] = await db
      .insert(socialMediaAccountProfiles)
      .values({
        accountId: `${unique}-${counter}`,
        platform: 'instagram',
        username: `${unique}-${counter}`,
        displayName: 'Pin Fixture',
        ...types[kind],
        ...(defaultLocation ? { defaultLocation } : {}),
      })
      .returning({ id: socialMediaAccountProfiles.id });
    accountIds.push(row.id);
    return row.id;
  }

  async function post(accountId: string): Promise<string> {
    counter += 1;
    const [row] = await db
      .insert(posts)
      .values({ accountId, platform: 'instagram', postUrl: `https://${unique}.example.invalid/${counter}`, publishedAt: new Date('2033-03-01T00:00:00.000Z') })
      .returning({ id: posts.id });
    postIds.push(row.id);
    return row.id;
  }

  async function publisher(postId: string, accountId: string): Promise<void> {
    await db.insert(postAccountAssociations).values({ postId, accountId, role: 'PUBLISHER' });
  }

  async function event(input: {
    key: string;
    name: string;
    location?: string;
    keywords?: string[] | null;
    postId?: string | null;
    deleted?: boolean;
    schedules: FixtureSchedule[];
  }): Promise<string> {
    const [row] = await db
      .insert(events)
      .values({
        eventName: `${prefix}${input.name}`,
        location: input.location ?? 'Location not specified',
        ...(input.keywords ? { locationKeywords: input.keywords } : {}),
        ...(input.postId ? { postId: input.postId, extractionOrdinal: 0 } : {}),
        ...(input.deleted ? { deletedAt: new Date('2033-01-01T00:00:00.000Z') } : {}),
      })
      .returning({ id: events.id });
    eventIds.push(row.id);
    eventIdOf.set(input.key, row.id);
    if (input.postId) await db.insert(eventPosts).values({ eventId: row.id, postId: input.postId, extractionOrdinal: 0 });
    for (const [index, item] of input.schedules.entries()) {
      const coordinates = item.details?.value.coordinates ?? item.coordinatesOnly;
      const [schedule] = await db
        .insert(schedules)
        .values({
          eventId: row.id,
          isMainSchedule: index === 0,
          eventStartDate: item.start,
          title: `${prefix}${item.key}`,
          stage: 'event',
          stageSource: 'rule_v2',
          location: item.location ?? null,
          locationKeywords: item.keywords ?? null,
          locationResolution: item.resolution ?? null,
          ...(item.details?.form === 'string' ? { locationDetails: item.details.value } : {}),
          ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
        })
        .returning({ id: schedules.id });
      scheduleIds.set(item.key, schedule.id);
      if (item.details?.form === 'object') {
        await db.execute(sql`update schedules set location_details = ${JSON.stringify(item.details.value)}::jsonb where id = ${schedule.id}`);
      }
    }
    return row.id;
  }

  // The default body names no place field, so a test that wants protection names one itself.
  async function correction(eventKey: string, proposedData: Record<string, unknown>): Promise<void> {
    await db.insert(corrections).values({
      eventId: eventIdOf.get(eventKey) as string,
      submittedByUserId: user.id,
      status: 'applied',
      source: 'manual',
      proposedData: { eventName: 'x', types: [], categories: [], schedules: [], ...proposedData } as never,
    });
  }

  const idOf = (key: string): string => {
    const id = scheduleIds.get(key);
    if (!id) throw new Error(`no fixture schedule ${key}`);
    return id;
  };

  async function cleanup(): Promise<void> {
    if (eventIds.length) {
      await db.delete(corrections).where(inArray(corrections.eventId, eventIds));
      await db.delete(schedules).where(inArray(schedules.eventId, eventIds));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, eventIds));
      await db.delete(events).where(inArray(events.id, eventIds));
    }
    if (postIds.length) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    if (accountIds.length) await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, accountIds));
    await db.delete(users).where(eq(users.id, user.id));
  }

  return {
    account,
    post,
    publisher,
    event,
    correction,
    idOf,
    scheduleIds,
    eventIdOf,
    allScheduleIds: () => [...scheduleIds.values()],
    isFixtureId: (id: string) => [...scheduleIds.values()].includes(id),
    cleanup,
  };
}

/** A made-up place: coordinates are the only thing a test reads. */
export function place(latitude: number, longitude: number, extra: Partial<LocationDetails> = {}): LocationDetails {
  return { coordinates: { latitude, longitude }, provider: 'GEOAPIFY', ...extra };
}

/**
 * An executor whose reads of the deciding account (a select naming `defaultLocation`) run a REAL failing query (division by zero) on the
 * transaction, also inside the nested transactions (savepoints) the reader opens: what a real database error does. Everything else passes through.
 */
export function failingAccountReads<T extends object>(tx: T): T {
  const chain = (target: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> }): unknown => {
    const thenable: unknown = new Proxy(function chainTarget() {}, {
      get(_target, prop) {
        if (prop === 'then') return (resolve: (value: unknown) => void, reject: (error: unknown) => void) => target.execute(sql`select 1 / 0`).then(resolve, reject);
        return () => thenable;
      },
    });
    return thenable;
  };
  return new Proxy(tx, {
    get(target, prop, receiver) {
      if (prop === 'select') {
        return (columns: Record<string, unknown>) =>
          columns && 'defaultLocation' in columns ? chain(target as never) : (target as never as { select: (c: unknown) => unknown }).select(columns);
      }
      if (prop === 'transaction') {
        return (work: (nested: unknown) => Promise<unknown>) => (target as never as { transaction: (w: (n: unknown) => Promise<unknown>) => Promise<unknown> }).transaction((nested) => work(failingAccountReads(nested as object)));
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}
