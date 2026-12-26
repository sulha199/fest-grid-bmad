import test, { mock } from 'node:test';
import * as assert from 'node:assert';
import crypto from 'node:crypto';
import { createSchema, createYoga } from 'graphql-yoga';
import { GraphQLError } from 'graphql';
import { resolvers, setEventsAuthProbe, eventsAuthProbe } from './resolvers.js';
import * as fs from 'fs';
import * as path from 'path';
import { db, enableQueryDebug, resetExecutedQueryCount, getExecutedQueryCount, setSqlCaptureSink } from '../db/client.js';
import { users, events, schedules, userLocations, userSettings, posts, socialMediaAccountProfiles, reports, favorites, calendarAdditions, unprocessedScraperPayloads, instagramOembedCache, accountVotes, postAccountAssociations, eventPosts, eventSlugAliases, subscriptions } from '@festgrid/database';
import { eq, inArray, count, sql } from 'drizzle-orm';
import { ENDED_CASE_FIXTURES, buildEventsQueryCondition, resolveTodayISO } from '@festgrid/domain/events';
import { healPostPlatformIdentity, reslugLegacyEvents } from '../lib/events/backfill-legacy-event-slugs-support.js';

// read the generated schema for the yoga server
const schemaDir = path.resolve(process.cwd(), 'src/schema');
const files = fs.readdirSync(schemaDir).filter(f => f.endsWith('.graphql'));
const typeDefs = files.map(f => fs.readFileSync(path.join(schemaDir, f), 'utf8')).join('\n');

const schema = createSchema({
  typeDefs: `
    ${typeDefs}
    type Query {
      health: Boolean
    }
  `,
  resolvers: resolvers as any
});

let mockUser: any = null;
// Story 0.i5d Task 3: lets tests pin the `events` resolver's `now` deterministically
// (only honored by resolvers.ts when NODE_ENV === 'test') so the TODAY temporal-filter's
// `!ended` boundary can be asserted against the shared `ended-cases` fixture.
let mockNow: Date | null = null;

const yoga = createYoga({
  schema,
  context: () => ({
    user: mockUser,
    now: mockNow ?? undefined,
  }) as any,
});

test('events resolver integration via Yoga', async (t) => {
  await t.test('events - default sort by soonest upcoming', async () => {
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        query: `
          query {
            events(limit: 5) {
              items {
                id
                eventName
              }
              totalCount
              hasMore
            }
          }
        `
      })
    });
    
    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    assert.ok(result.data.events.items, 'should return items');
    assert.strictEqual(typeof result.data.events.totalCount, 'number', 'should return total count');
    assert.strictEqual(typeof result.data.events.hasMore, 'boolean', 'should return hasMore');
  });

  await t.test('events - filtering by type', async () => {
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        query: `
          query {
            events(query: { field: "types", operator: "contains", value: "MUSIC" }, limit: 10) {
              items {
                id
                types
              }
            }
          }
        `
      })
    });
    
    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    assert.ok(Array.isArray(result.data.events.items), 'should return array');
  });

  await t.test('events - default sort uses next-upcoming schedule date (Story 2.7)', async (t) => {
    const createdEventIds: string[] = [];

    async function createEventWithSchedule(opts: {
      eventName: string;
      mainStartDate: string;
      mainEndDate?: string | null;
      upcomingStartDate?: string;
      upcomingEndDate?: string | null;
    }) {
      const [event] = await db.insert(events).values({
        eventName: opts.eventName,
        location: 'Test City',
      }).returning();
      createdEventIds.push(event.id);
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: opts.mainStartDate,
        eventEndDate: opts.mainEndDate ?? null,
        isMainSchedule: true,
      });
      if (opts.upcomingStartDate) {
        await db.insert(schedules).values({
          eventId: event.id,
          eventStartDate: opts.upcomingStartDate,
          eventEndDate: opts.upcomingEndDate ?? null,
          isMainSchedule: false,
        });
      }
      return event;
    }

    // Event A: main schedule far away, but a sooner next-upcoming (non-main) schedule.
    const eventA = await createEventWithSchedule({
      eventName: '2.7 sort - next-upcoming sooner',
      mainStartDate: '2030-08-20',
      upcomingStartDate: '2030-08-02',
      upcomingEndDate: '2030-08-03',
    });
    // Event B: only a main schedule, later than A's next-upcoming schedule.
    const eventB = await createEventWithSchedule({
      eventName: '2.7 sort - main-only later',
      mainStartDate: '2030-08-05',
    });

    t.after(async () => {
      await db.delete(events).where(inArray(events.id, createdEventIds));
    });

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(limit: 1000) {
              items { id eventName }
            }
          }
        `,
      }),
    });

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    const items = result.data.events.items as { id: string; eventName: string }[];
    const ids = items.map((i) => i.id);
    assert.ok(ids.indexOf(eventA.id) !== -1, 'event A should be present');
    assert.ok(ids.indexOf(eventB.id) !== -1, 'event B should be present');
    // A's next-upcoming schedule (2030-08-02) must sort before B's main (2030-08-05),
    // even though A's main schedule (2030-08-20) is later than B's.
    assert.ok(
      ids.indexOf(eventA.id) < ids.indexOf(eventB.id),
      'event with sooner next-upcoming schedule should sort first'
    );
  });

  await t.test('events - same-date upcoming tie between two schedules with different times resolves to that date for sort (Story 2.7)', async (t) => {
    const createdEventIds: string[] = [];

    // One event carries two upcoming schedules on the SAME date with different
    // times; a second event's upcoming schedule is strictly later. The tie must
    // resolve without error and the event must sort by its shared upcoming date.
    const [tieEvent] = await db.insert(events).values({
      eventName: '2.7 sort - same-date tie',
      location: 'Test City',
    }).returning();
    createdEventIds.push(tieEvent.id);
    await db.insert(schedules).values([
      {
        eventId: tieEvent.id,
        eventStartDate: '2030-08-10',
        eventStartTime: '18:00:00',
        eventEndDate: '2030-08-10',
        isMainSchedule: true,
      },
      {
        eventId: tieEvent.id,
        eventStartDate: '2030-08-10',
        eventStartTime: '09:00:00',
        eventEndDate: '2030-08-10',
        isMainSchedule: false,
      },
    ]);

    const [lateEvent] = await db.insert(events).values({
      eventName: '2.7 sort - same-date tie, later',
      location: 'Test City',
    }).returning();
    createdEventIds.push(lateEvent.id);
    await db.insert(schedules).values({
      eventId: lateEvent.id,
      eventStartDate: '2030-08-20',
      eventEndDate: '2030-08-20',
      isMainSchedule: true,
    });

    t.after(async () => {
      await db.delete(events).where(inArray(events.id, createdEventIds));
    });

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(limit: 1000) {
              items { id eventName }
            }
          }
        `,
      }),
    });

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    const items = result.data.events.items as { id: string; eventName: string }[];
    const ids = items.map((i) => i.id);
    assert.ok(ids.indexOf(tieEvent.id) !== -1, 'tie event should be present');
    assert.ok(ids.indexOf(lateEvent.id) !== -1, 'later event should be present');
    assert.ok(
      ids.indexOf(tieEvent.id) < ids.indexOf(lateEvent.id),
      'event whose upcoming schedule is on the same-date tie (2030-08-10) should sort before the later event (2030-08-20)'
    );
  });

  await t.test('events - nothing upcoming and no main-flagged schedule falls back to earliest-start date for sort (Story 2.7)', async (t) => {
    const createdEventIds: string[] = [];

    // Helper: UTC date string n days from today.
    const daysFromToday = (n: number): string => {
      const d = new Date();
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const day = d.getUTCDate();
      const target = new Date(Date.UTC(y, m, day));
      target.setUTCDate(target.getUTCDate() + n);
      return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(target.getUTCDate()).padStart(2, '0')}`;
    };

    // Both events have ONLY past schedules (no upcoming), and NONE is
    // main-flagged. The anonymous default (N=0, no grace window) would hide
    // both outright, which would test visibility rather than the thing this
    // test actually targets: given they ARE visible, which schedule date do
    // they sort by. So authenticate as a user with a deliberately larger
    // custom hidePastEventsAfterDays (AC2) to keep both visible regardless of
    // whatever the anonymous default happens to be, and isolate the
    // sort-fallback assertion. Previously the SQL COALESCE fell through to
    // NULL here (arbitrary order); it must now fall back to the earliest-start
    // schedule date across all schedules.
    const [sortFallbackUser] = await db.insert(users).values({
      email: `sort-fallback-${Math.random()}@example.com`,
      name: 'Sort Fallback Test User',
      role: 'user',
    }).returning();

    const [earlierEvent] = await db.insert(events).values({
      eventName: '2.7 fallback - earlier earliest-start',
      location: 'Test City',
    }).returning();
    createdEventIds.push(earlierEvent.id);
    await db.insert(schedules).values([
      { eventId: earlierEvent.id, eventStartDate: daysFromToday(-9), eventEndDate: daysFromToday(-8), isMainSchedule: false },
      { eventId: earlierEvent.id, eventStartDate: daysFromToday(-6), eventEndDate: daysFromToday(-5), isMainSchedule: false },
    ]);

    const [laterEvent] = await db.insert(events).values({
      eventName: '2.7 fallback - later earliest-start',
      location: 'Test City',
    }).returning();
    createdEventIds.push(laterEvent.id);
    await db.insert(schedules).values({
      eventId: laterEvent.id,
      eventStartDate: daysFromToday(-3),
      eventEndDate: daysFromToday(-2),
      isMainSchedule: false,
    });

    t.after(async () => {
      await db.delete(events).where(inArray(events.id, createdEventIds));
      await db.delete(userSettings).where(eq(userSettings.userId, sortFallbackUser.id));
      await db.delete(users).where(eq(users.id, sortFallbackUser.id));
    });

    mockUser = { userId: sortFallbackUser.id, role: sortFallbackUser.role };
    await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            updateUserSettings(input: { hidePastEventsAfterDays: 14 }) {
              hidePastEventsAfterDays
            }
          }
        `,
      }),
    });

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(limit: 1000) {
              items { id eventName }
            }
          }
        `,
      }),
    });
    mockUser = null;

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    const items = result.data.events.items as { id: string; eventName: string }[];
    const ids = items.map((i) => i.id);
    assert.ok(ids.indexOf(earlierEvent.id) !== -1, 'earlier event should be present');
    assert.ok(ids.indexOf(laterEvent.id) !== -1, 'later event should be present');
    assert.ok(
      ids.indexOf(earlierEvent.id) < ids.indexOf(laterEvent.id),
      'event with an earlier earliest-start date should sort before one whose earliest past schedule is later'
    );
  });

  await t.test('events - scheduleDateRange overlaps filtering (Story 1.3h)', async (t) => {
    const createdEventIds: string[] = [];

    async function createEventWithSchedule(opts: {
      eventName: string;
      types?: string[];
      categories?: string[];
      scheduleStartDate: string;
      scheduleEndDate?: string | null;
      isMainSchedule?: boolean;
    }) {
      const [event] = await db.insert(events).values({
        eventName: opts.eventName,
        location: 'Test City',
        types: opts.types ?? null,
        categories: opts.categories ?? null,
      }).returning();
      createdEventIds.push(event.id);
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: opts.scheduleStartDate,
        eventEndDate: opts.scheduleEndDate ?? null,
        isMainSchedule: opts.isMainSchedule ?? true,
      });
      return event;
    }

    // AC6 boundary cases, all evaluated against range [2030-08-01, 2030-08-07]
    const insideEvent = await createEventWithSchedule({
      eventName: '1.3h test - fully inside range',
      scheduleStartDate: '2030-08-02',
      scheduleEndDate: '2030-08-03',
    });
    const spanningEvent = await createEventWithSchedule({
      eventName: '1.3h test - spans/contains range',
      scheduleStartDate: '2030-07-25',
      scheduleEndDate: '2030-08-15',
    });
    const startEdgeEvent = await createEventWithSchedule({
      eventName: '1.3h test - overlaps start edge only',
      scheduleStartDate: '2030-07-28',
      scheduleEndDate: '2030-08-02',
    });
    const endEdgeEvent = await createEventWithSchedule({
      eventName: '1.3h test - overlaps end edge only',
      scheduleStartDate: '2030-08-05',
      scheduleEndDate: '2030-08-10',
    });
    const outsideEvent = await createEventWithSchedule({
      eventName: '1.3h test - entirely outside range',
      scheduleStartDate: '2030-09-01',
      scheduleEndDate: '2030-09-05',
    });
    const singleDayEvent = await createEventWithSchedule({
      eventName: '1.3h test - single-day (null end date)',
      scheduleStartDate: '2030-08-04',
      scheduleEndDate: null,
    });
    const subScheduleOnlyEvent = await createEventWithSchedule({
      eventName: '1.3h test - main schedule outside range',
      scheduleStartDate: '2030-09-10',
      scheduleEndDate: '2030-09-12',
      isMainSchedule: true,
    });
    await db.insert(schedules).values({
      eventId: subScheduleOnlyEvent.id,
      eventStartDate: '2030-08-06',
      eventEndDate: '2030-08-06',
      isMainSchedule: false,
    });
    const compositionEvent = await createEventWithSchedule({
      eventName: '1.3h test - composition with types',
      types: ['MUSIC'],
      scheduleStartDate: '2030-08-02',
      scheduleEndDate: '2030-08-03',
    });
    const compositionMismatchEvent = await createEventWithSchedule({
      eventName: '1.3h test - composition mismatch (wrong type)',
      types: ['ARTS'],
      scheduleStartDate: '2030-08-02',
      scheduleEndDate: '2030-08-03',
    });

    t.after(async () => {
      await db.delete(events).where(inArray(events.id, createdEventIds));
    });

    const overlapsCondition = {
      field: 'scheduleDateRange',
      operator: 'overlaps',
      value: { from: '2030-08-01', to: '2030-08-07' },
    };

    async function queryOverlaps(query: unknown) {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query Events($query: EventQueryConditionInput) {
              events(query: $query, limit: 1000) {
                items { id }
              }
            }
          `,
          variables: { query },
        }),
      });
      const result = await response.json();
      assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
      return new Set<string>(result.data.events.items.map((i: { id: string }) => i.id));
    }

    await t.test('matches boundary cases per AC6', async () => {
      const ids = await queryOverlaps(overlapsCondition);
      assert.ok(ids.has(insideEvent.id), 'fully-inside schedule should match');
      assert.ok(ids.has(spanningEvent.id), 'spanning schedule should match');
      assert.ok(ids.has(startEdgeEvent.id), 'start-edge-only overlap should match');
      assert.ok(ids.has(endEdgeEvent.id), 'end-edge-only overlap should match');
      assert.ok(!ids.has(outsideEvent.id), 'entirely-outside schedule should NOT match');
      assert.ok(ids.has(singleDayEvent.id), 'single-day (null end date) schedule should match');
    });

    await t.test('matches events whose only matching schedule is a sub-schedule', async () => {
      const ids = await queryOverlaps(overlapsCondition);
      assert.ok(
        ids.has(subScheduleOnlyEvent.id),
        'event with an out-of-range main schedule but an in-range sub-schedule should match (proves EXISTS-against-full-table, not mainSchedulesOnly)'
      );
    });

    await t.test('composes correctly with an existing types condition via and (AC4)', async () => {
      const ids = await queryOverlaps({
        operator: 'and',
        conditions: [
          overlapsCondition,
          { field: 'types', operator: 'contains', value: 'MUSIC' },
        ],
      });
      assert.ok(ids.has(compositionEvent.id), 'matching date range AND matching type should match');
      assert.ok(!ids.has(compositionMismatchEvent.id), 'matching date range but non-matching type should NOT match');
    });

    await t.test('composes correctly with itself across independent or-ed conditions (AC4)', async () => {
      const secondWeekEvent = await createEventWithSchedule({
        eventName: '1.3h test - second independent week',
        scheduleStartDate: '2030-09-15',
        scheduleEndDate: '2030-09-16',
      });
      createdEventIds.push(secondWeekEvent.id);

      const ids = await queryOverlaps({
        operator: 'or',
        conditions: [
          overlapsCondition,
          {
            field: 'scheduleDateRange',
            operator: 'overlaps',
            value: { from: '2030-09-14', to: '2030-09-18' },
          },
        ],
      });
      assert.ok(ids.has(insideEvent.id), 'first scheduleDateRange condition should still match independently');
      assert.ok(ids.has(secondWeekEvent.id), 'second, independent scheduleDateRange condition should match');
      assert.ok(!ids.has(outsideEvent.id), 'event matching neither condition should NOT match');
    });
  });

  await t.test('events - temporalFilter TODAY/UPCOMING (Story 0.i5d, AC2/AC3/AC5)', async (t) => {
    const createdEventIds: string[] = [];

    async function createEventWithSchedule(opts: {
      eventName: string;
      scheduleStartDate: string;
      scheduleStartTime?: string | null;
      scheduleEndDate?: string | null;
      scheduleEndTime?: string | null;
      /** Story 11.22: the schedule's own resolved zone (the viewer's, for a zoned fixture case). */
      scheduleTimezone?: string;
    }) {
      const [event] = await db.insert(events).values({
        eventName: opts.eventName,
        location: 'Test City',
      }).returning();
      createdEventIds.push(event.id);
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: opts.scheduleStartDate,
        eventStartTime: opts.scheduleStartTime ?? null,
        eventEndDate: opts.scheduleEndDate ?? null,
        eventEndTime: opts.scheduleEndTime ?? null,
        isMainSchedule: true,
        ...(opts.scheduleTimezone ? { timezone: opts.scheduleTimezone, timezoneStatus: 'RESOLVED' as const } : {}),
      });
      return event;
    }

    t.after(async () => {
      mockNow = null;
      await db.delete(events).where(inArray(events.id, createdEventIds));
    });

    async function queryTemporalFilter(
      temporalFilter: 'TODAY' | 'UPCOMING' | 'NEXT_7_DAYS',
      opts: { timezone?: string; asPageQuery?: boolean } = {}
    ) {
      // `asPageQuery` mirrors what the pages do (Story 11.22): the browser builds the condition
      // with the viewer's zone and sends it as `query`; otherwise the server builds it from `filter`.
      const variables = opts.asPageQuery
        ? {
            query: buildEventsQueryCondition({ temporalFilter, currentDate: mockNow ?? new Date(), timezone: opts.timezone }),
            timezone: opts.timezone ?? null,
          }
        : { filter: { temporalFilter }, timezone: opts.timezone ?? null };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query Events($query: EventQueryConditionInput, $filter: EventFilterInput, $timezone: String) {
              events(query: $query, filter: $filter, limit: 1000, timezone: $timezone) {
                items { id }
              }
            }
          `,
          variables,
        }),
      });
      const result = await response.json();
      assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
      return new Set<string>(result.data.events.items.map((i: { id: string }) => i.id));
    }

    await t.test('TODAY includes/excludes exactly per the shared ended-cases fixture (AC3, AC5)', async () => {
      for (const fixture of ENDED_CASE_FIXTURES) {
        const now = new Date(fixture.now);
        // Story 11.22: a fixture with a `timezone` is the viewer's: "today" is the viewer's day.
        // Story 11.22: a case with no `timezone` is UTC-pinned, so it sends 'UTC' explicitly (a
        // request with no zone now falls back to Asia/Jakarta, no longer the UTC date).
        const viewerTimezone = fixture.timezone ?? 'UTC';
        const todayISO = resolveTodayISO(now, viewerTimezone);
        const effectiveEnd = fixture.endDate ?? fixture.startDate;
        const overlapsToday = fixture.startDate <= todayISO && todayISO <= effectiveEnd;
        const expectedIncluded = overlapsToday && !fixture.expectedEnded;

        const event = await createEventWithSchedule({
          eventName: `0.i5d TODAY test - ${fixture.description}`,
          scheduleStartDate: fixture.startDate,
          scheduleStartTime: fixture.startTime,
          scheduleEndDate: fixture.endDate,
          scheduleEndTime: fixture.endTime,
          scheduleTimezone: fixture.timezone,
        });

        mockNow = now;
        for (const asPageQuery of [false, true]) {
          const ids = await queryTemporalFilter('TODAY', { timezone: viewerTimezone, asPageQuery });
          assert.strictEqual(
            ids.has(event.id),
            expectedIncluded,
            `case "${fixture.description}" (${asPageQuery ? 'page query' : 'filter'} path): expected included=${expectedIncluded} (overlapsToday=${overlapsToday}, expectedEnded=${fixture.expectedEnded})`
          );
        }
      }
    });

    await t.test('TODAY and NEXT_7_DAYS pin a known limit: two schedules can satisfy overlaps and notEnded separately (BUG-261201-w44)', async () => {
      // `overlaps` and `notEnded` compile to two separate EXISTS subqueries, so they may be satisfied by
      // different schedule rows. This event has one schedule that ended earlier today (it overlaps the
      // window but is ended) and one a month ahead (it is not ended but is outside the window). Nothing
      // in the window is still on, yet the event is listed. This test PINS today's behaviour so a change
      // is deliberate; when BUG-261201-w44 lands (one condition on the same row), flip the assertions.
      mockNow = new Date('2030-08-15T12:00:00Z');
      const event = await createEventWithSchedule({
        eventName: '0.i5d two-schedule limit - ended today',
        scheduleStartDate: '2030-08-15',
        scheduleStartTime: '08:00',
        scheduleEndDate: '2030-08-15',
        scheduleEndTime: '10:00',
        scheduleTimezone: 'UTC',
      });
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: '2030-09-15',
        eventEndDate: '2030-09-15',
        isMainSchedule: false,
      });

      for (const temporalFilter of ['TODAY', 'NEXT_7_DAYS'] as const) {
        for (const asPageQuery of [false, true]) {
          const ids = await queryTemporalFilter(temporalFilter, { timezone: 'UTC', asPageQuery });
          assert.ok(
            ids.has(event.id),
            `${temporalFilter} (${asPageQuery ? 'page query' : 'filter'} path): the known limit lists this event; if it no longer does, BUG-261201-w44 is fixed, flip this test`
          );
        }
      }
    });

    await t.test('UPCOMING matches the existing scheduleDateRange.overlaps{tomorrow, null} condition (AC2)', async () => {
      mockNow = new Date('2030-08-15T12:00:00Z');

      const tomorrowEvent = await createEventWithSchedule({
        eventName: '0.i5d UPCOMING test - starts tomorrow',
        scheduleStartDate: '2030-08-16',
      });
      const todayOnlyEvent = await createEventWithSchedule({
        eventName: '0.i5d UPCOMING test - today only, does not overlap [tomorrow, null)',
        scheduleStartDate: '2030-08-15',
        scheduleEndDate: '2030-08-15',
      });
      const farFutureEvent = await createEventWithSchedule({
        eventName: '0.i5d UPCOMING test - far future',
        scheduleStartDate: '2030-09-01',
      });

      const ids = await queryTemporalFilter('UPCOMING');
      assert.ok(ids.has(tomorrowEvent.id), 'event starting tomorrow should be included');
      assert.ok(ids.has(farFutureEvent.id), 'far-future event should be included');
      assert.ok(!ids.has(todayOnlyEvent.id), 'event ending today (not overlapping [tomorrow, null)) should NOT be included');
    });
  });

  await t.test('events - applicableDaysOfWeek narrows dayOfWeek/dateRange/TODAY/UPCOMING filtering (Story 3.6y)', async (t) => {
    const createdEventIds: string[] = [];

    async function createEventWithSchedule(opts: {
      eventName: string;
      scheduleStartDate: string;
      scheduleEndDate?: string | null;
      applicableDaysOfWeek?: string[] | null;
    }) {
      const [event] = await db.insert(events).values({
        eventName: opts.eventName,
        location: 'Test City',
      }).returning();
      createdEventIds.push(event.id);
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: opts.scheduleStartDate,
        eventEndDate: opts.scheduleEndDate ?? null,
        applicableDaysOfWeek: opts.applicableDaysOfWeek ?? null,
        isMainSchedule: true,
      });
      return event;
    }

    t.after(async () => {
      mockNow = null;
      await db.delete(events).where(inArray(events.id, createdEventIds));
    });

    // Mondays actually falling inside Sep 2030 (verified against Postgres's own EXTRACT(DOW),
    // not assumed): 2030-09-02, 09, 16, 23, 30. Fridays: 06, 13, 20, 27.
    const monEvent = await createEventWithSchedule({
      eventName: '3.6y test - MON-only schedule',
      scheduleStartDate: '2030-09-01',
      scheduleEndDate: '2030-09-30',
      applicableDaysOfWeek: ['MON'],
    });
    const controlEvent = await createEventWithSchedule({
      eventName: '3.6y test - control, no applicableDaysOfWeek',
      scheduleStartDate: '2030-09-01',
      scheduleEndDate: '2030-09-30',
      applicableDaysOfWeek: null,
    });

    async function queryEvents(args: { filter?: unknown; query?: unknown }) {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query Events($filter: EventFilterInput, $query: EventQueryConditionInput) {
              events(filter: $filter, query: $query, limit: 1000) {
                items { id }
              }
            }
          `,
          variables: args,
        }),
      });
      const result = await response.json();
      assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
      return new Set<string>(result.data.events.items.map((i: { id: string }) => i.id));
    }

    await t.test('AC1: dayOfWeek filter excludes a weekday not in applicableDaysOfWeek, matches one that is', async () => {
      mockNow = new Date('2030-09-01T12:00:00Z');

      const fridayIds = await queryEvents({
        filter: { dateRange: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'MONTH' }, dayOfWeek: 'FRI' },
      });
      assert.ok(!fridayIds.has(monEvent.id), 'MON-only schedule should NOT match a FRI filter');
      assert.ok(fridayIds.has(controlEvent.id), 'control (no applicableDaysOfWeek) schedule should match a FRI filter');

      const mondayIds = await queryEvents({
        filter: { dateRange: { anchor: 'THIS_MONTH', offsetAmount: 0, offsetUnit: 'MONTH' }, dayOfWeek: 'MON' },
      });
      assert.ok(mondayIds.has(monEvent.id), 'MON-only schedule should match a MON filter');
    });

    await t.test('AC2: plain dateRange (no dayOfWeek) excludes a window with no matching weekday, matches one that has one', async () => {
      // 2030-09-10/11/12 are Tue/Wed/Thu -- no Monday in this window (verified via EXTRACT(DOW)).
      const noMondayIds = await queryEvents({
        query: { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2030-09-10', to: '2030-09-12' } },
      });
      assert.ok(!noMondayIds.has(monEvent.id), 'a Tue-Thu window with no Monday should NOT match the MON-only schedule');
      assert.ok(noMondayIds.has(controlEvent.id), 'control schedule should still match since its raw span overlaps');

      // 2030-09-07..13 contains the Sep 9 Monday.
      const withMondayIds = await queryEvents({
        query: { field: 'scheduleDateRange', operator: 'overlaps', value: { from: '2030-09-07', to: '2030-09-13' } },
      });
      assert.ok(withMondayIds.has(monEvent.id), 'a window containing the Sep 9 Monday should match the MON-only schedule');
      assert.ok(withMondayIds.has(controlEvent.id), 'control schedule should also match');
    });

    await t.test('AC3: TODAY excludes a non-applicable weekday, includes an applicable one', async () => {
      mockNow = new Date('2030-09-10T12:00:00Z'); // Tuesday, inside the schedule span
      const tuesdayIds = await queryEvents({ filter: { temporalFilter: 'TODAY' } });
      assert.ok(!tuesdayIds.has(monEvent.id), 'MON-only schedule should NOT be in the TODAY bucket on a Tuesday');
      assert.ok(tuesdayIds.has(controlEvent.id), 'control schedule should be in the TODAY bucket on a Tuesday');

      mockNow = new Date('2030-09-09T12:00:00Z'); // Monday, inside the schedule span
      const mondayIds = await queryEvents({ filter: { temporalFilter: 'TODAY' } });
      assert.ok(mondayIds.has(monEvent.id), 'MON-only schedule should be in the TODAY bucket on a Monday');
    });

    await t.test('AC4: UPCOMING excludes a remaining span with zero matching weekdays, includes one with at least one', async () => {
      const noMondayRemainingEvent = await createEventWithSchedule({
        eventName: '3.6y test - UPCOMING, remaining span has no Monday',
        scheduleStartDate: '2030-09-10',
        scheduleEndDate: '2030-09-11',
        applicableDaysOfWeek: ['MON'],
      });

      mockNow = new Date('2030-09-09T12:00:00Z'); // tomorrow = 2030-09-10
      const ids = await queryEvents({ filter: { temporalFilter: 'UPCOMING' } });
      assert.ok(!ids.has(noMondayRemainingEvent.id), 'a remaining Tue-Wed span with no Monday should be excluded from UPCOMING');
      assert.ok(ids.has(monEvent.id), 'a remaining span that still contains a Monday (Sep 16/23/30) should be included in UPCOMING');
    });
  });

  await t.test('events - expression argument (Story 9.3 AC1, AC2)', async (t) => {
    const createdEventIds: string[] = [];

    async function createEventWithSchedule(opts: { eventName: string; scheduleStartDate: string; keyword?: string }) {
      const [event] = await db.insert(events).values({
        eventName: opts.eventName,
        location: 'Test City',
      }).returning();
      createdEventIds.push(event.id);
      await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: opts.scheduleStartDate,
        isMainSchedule: true,
      });
      return event;
    }

    t.after(async () => {
      await db.delete(events).where(inArray(events.id, createdEventIds));
    });

    async function queryEventsRaw(args: { filter?: unknown; expression?: unknown }) {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query Events($filter: EventFilterInput, $expression: FilterNodeInput) {
              events(filter: $filter, expression: $expression, limit: 1000) {
                items { id eventName }
              }
            }
          `,
          variables: args,
        }),
      });
      return response.json();
    }

    const jazzEvent = await createEventWithSchedule({
      eventName: '9.3 expression test - jazz event',
      scheduleStartDate: '2031-01-15',
    });
    const otherEvent = await createEventWithSchedule({
      eventName: '9.3 expression test - other event',
      scheduleStartDate: '2031-01-16',
    });

    await t.test('a valid expression returns the same results as the equivalent flat filter (parity)', async () => {
      const viaFilter = await queryEventsRaw({ filter: { keyword: 'jazz event' } });
      assert.ok(!viaFilter.errors, JSON.stringify(viaFilter.errors));
      const viaExpression = await queryEventsRaw({ expression: { field: 'keyword', value: 'jazz event' } });
      assert.ok(!viaExpression.errors, JSON.stringify(viaExpression.errors));

      const filterIds = new Set(viaFilter.data.events.items.map((i: { id: string }) => i.id));
      const expressionIds = new Set(viaExpression.data.events.items.map((i: { id: string }) => i.id));
      assert.deepStrictEqual(filterIds, expressionIds);
      assert.ok(filterIds.has(jazzEvent.id));
      assert.ok(!filterIds.has(otherEvent.id));
    });

    await t.test('a null-padded expression (GraphQL FilterNode wire shape the web client echoes back) behaves like the clean one', async () => {
      // GraphQL serializes EVERY FilterNode key on every node (absent ones as explicit null), and
      // the web app sends that exact shape back as `expression` -- it previously crashed the
      // compiler with "Cannot read properties of null (reading 'map')".
      const padded = {
        op: 'AND',
        field: null,
        value: null,
        child: null,
        children: [{ op: null, field: 'keyword', value: 'jazz event', children: null, child: null }],
      };
      const viaPadded = await queryEventsRaw({ expression: padded });
      assert.ok(!viaPadded.errors, JSON.stringify(viaPadded.errors));
      const viaClean = await queryEventsRaw({ expression: { field: 'keyword', value: 'jazz event' } });
      assert.ok(!viaClean.errors, JSON.stringify(viaClean.errors));

      const paddedIds = new Set(viaPadded.data.events.items.map((i: { id: string }) => i.id));
      const cleanIds = new Set(viaClean.data.events.items.map((i: { id: string }) => i.id));
      assert.deepStrictEqual(paddedIds, cleanIds);
      assert.ok(paddedIds.has(jazzEvent.id));
      assert.ok(!paddedIds.has(otherEvent.id));
    });

    await t.test('an invalid expression (over-depth) returns BAD_USER_INPUT', async () => {
      // Nest four AND groups deep (depth 5), exceeding FILTER_NODE_MAX_DEPTH (3).
      const overDepth = {
        op: 'AND',
        children: [{
          op: 'AND',
          children: [{
            op: 'AND',
            children: [{
              op: 'AND',
              children: [{ field: 'isFree', value: true }],
            }],
          }],
        }],
      };
      const result = await queryEventsRaw({ expression: overDepth });
      assert.ok(result.errors, 'over-depth expression should error');
      assert.strictEqual(result.errors[0].extensions?.code, 'BAD_USER_INPUT');
    });

    await t.test('supplying both filter and expression returns BAD_USER_INPUT', async () => {
      const result = await queryEventsRaw({
        filter: { keyword: 'jazz' },
        expression: { field: 'keyword', value: 'jazz' },
      });
      assert.ok(result.errors, 'both supplied should error');
      assert.strictEqual(result.errors[0].extensions?.code, 'BAD_USER_INPUT');
    });

    await t.test('a NOT(dateRange)-shaped expression does not trigger the pinned-date ORDER BY path (collectExactDates regression)', async () => {
      // NOT(dateRange overlaps exactly jazzEvent's single date) excludes that one date -- this
      // must NOT be collected by collectExactDates as a positively-pinned date (the bug Story
      // 9.3 fixes), so the event-level default ORDER BY is used, not the pinned-date one.
      const captured: { sql: string; params: unknown[] }[] = [];
      setSqlCaptureSink((sql, params) => captured.push({ sql, params }));
      let result: any;
      try {
        result = await queryEventsRaw({
          expression: {
            op: 'NOT',
            child: { field: 'dateRange', value: { anchor: 'THIS_WEEK', offsetAmount: 0, offsetUnit: 'WEEK' } },
          },
        });
      } finally {
        setSqlCaptureSink(null);
      }
      assert.ok(!result.errors, JSON.stringify(result.errors));

      const itemsStatement = captured.find((c) => /from\s+"events"/i.test(c.sql) && /order by/i.test(c.sql));
      assert.ok(itemsStatement, 'expected to capture the items SELECT with an ORDER BY clause');
      // The pinned-date branch's ORDER BY references the dedicated s5/s6/s7 schedule aliases;
      // the default event-level branch references s2/s3/s4 instead (see resolvers.ts). Asserting
      // on this distinguishing SQL text confirms the default (non-pinned) ORDER BY path was used.
      assert.ok(!/\bs5\./.test(itemsStatement!.sql), 'should NOT use the pinned-date ORDER BY (s5 alias)');
      assert.ok(/\bs2\./.test(itemsStatement!.sql), 'should use the default event-level ORDER BY (s2 alias)');
    });

    await t.test('an OR containing an exact-date dateRange does not trigger the pinned-date ORDER BY path (Epic 9 review P18)', async () => {
      // OR(dateRange TODAY, keyword) also matches events on other dates, so the single exact date
      // in one branch must not pin the result set's ordering.
      const captured: { sql: string; params: unknown[] }[] = [];
      setSqlCaptureSink((sql, params) => captured.push({ sql, params }));
      let result: any;
      try {
        result = await queryEventsRaw({
          expression: {
            op: 'OR',
            children: [
              { field: 'dateRange', value: { anchor: 'TODAY', offsetAmount: 0, offsetUnit: 'DAY' } },
              { field: 'keyword', value: 'jazz' },
            ],
          },
        });
      } finally {
        setSqlCaptureSink(null);
      }
      assert.ok(!result.errors, JSON.stringify(result.errors));

      const itemsStatement = captured.find((c) => /from\s+"events"/i.test(c.sql) && /order by/i.test(c.sql));
      assert.ok(itemsStatement, 'expected to capture the items SELECT with an ORDER BY clause');
      assert.ok(!/\bs5\./.test(itemsStatement!.sql), 'should NOT use the pinned-date ORDER BY (s5 alias)');
    });
  });

  await t.test('event - fetch single event by ID with schedules', async () => {
    const allReq = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ events(limit: 1) { items { id } } }` })
    });
    const allRes = await allReq.json();

    if (allRes.data.events.items.length === 0) return; // skip if no seed data
    const firstEventId = allRes.data.events.items[0].id;
    
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetEvent($id: ID!) {
            event(id: $id) {
              id
              eventName
              schedules {
                id
                eventStartDate
              }
            }
          }
        `,
        variables: { id: firstEventId }
      })
    });

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    assert.strictEqual(result.data.event.id, firstEventId);
    assert.ok(result.data.event.eventName);
    assert.ok(Array.isArray(result.data.event.schedules));
  });

  await t.test('eventBySlug - fetch single event by slug with schedules', async () => {
    const allReq = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `{ events(limit: 1) { items { id slug originalPostUrl durableImageUrl } } }` })
    });
    const allRes = await allReq.json();

    if (allRes.data.events.items.length === 0) return; // skip if no seed data
    const firstEvent = allRes.data.events.items[0];
    
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetEventBySlug($slug: String!) {
            eventBySlug(slug: $slug) {
              id
              eventName
              slug
              imageUrl
              durableImageUrl
              videoUrl
              sourcePostUrl
              originalPostUrl
              schedules {
                id
                eventStartDate
              }
            }
          }
        `,
        variables: { slug: firstEvent.slug }
      })
    });

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    assert.strictEqual(result.data.eventBySlug.id, firstEvent.id);
    assert.strictEqual(result.data.eventBySlug.slug, firstEvent.slug);
    assert.ok(result.data.eventBySlug.eventName);
    assert.ok(Array.isArray(result.data.eventBySlug.schedules));
    assert.strictEqual(result.data.eventBySlug.originalPostUrl, firstEvent.originalPostUrl);
    assert.strictEqual(result.data.eventBySlug.videoUrl, null, 'videoUrl should resolve and be null for existing seed data');
    // The seed gives some events a durable image, so compare with the list instead of assuming null.
    assert.strictEqual(result.data.eventBySlug.durableImageUrl, firstEvent.durableImageUrl, 'durableImageUrl should resolve to the same value as in the list');
  });

  await t.test('eventBySlug - return null for non-existent slug', async () => {
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetEventBySlug($slug: String!) {
            eventBySlug(slug: $slug) {
              id
            }
          }
        `,
        variables: { slug: 'non-existent-slug-12345' }
      })
    });

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    assert.strictEqual(result.data.eventBySlug, null);
  });

  await t.test('me - throws UNAUTHENTICATED error when not authenticated', async () => {
    mockUser = null;
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            me {
              id
              email
              role
            }
          }
        `
      })
    });

    const result = await response.json();
    assert.ok(result.errors, 'should return errors');
    assert.strictEqual(result.errors[0].extensions?.code, 'UNAUTHENTICATED');
  });

  await t.test('me - returns user details when authenticated', async () => {
    // Get an existing seeded user
    const seededUsers = await db.select().from(users).limit(1);
    if (seededUsers.length === 0) return;

    const testUser = seededUsers[0];
    mockUser = { userId: testUser.id, role: testUser.role };

    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            me {
              id
              email
              role
            }
          }
        `
      })
    });

    const result = await response.json();
    assert.ok(!result.errors, 'GraphQL errors returned');
    assert.strictEqual(result.data.me.id, testUser.id);
    assert.strictEqual(result.data.me.email, testUser.email);
    assert.strictEqual(result.data.me.role, testUser.role);
  });

  await t.test('withinRadius integration tests', async (t) => {
    // Get existing seeded user
    const seededUsers = await db.select().from(users).limit(1);
    if (seededUsers.length === 0) return;
    const testUser = seededUsers[0];
    // `Query.events` lazily creates a user_settings row for the authenticated caller; remember whether
    // this seeded user already had one so cleanup only removes a row this test caused (row-count ratchet).
    const seededUserHadSettings =
      (await db.select().from(userSettings).where(eq(userSettings.userId, testUser.id))).length > 0;

    const daysAhead = (n: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().split('T')[0];
    };

    // Create custom test user locations
    const [userLoc1] = await db.insert(userLocations).values({
      userId: testUser.id,
      name: 'Test Location 1',
      latitude: -6.2000,
      longitude: 106.8000,
      radius: 5000,
      locationDetails: {
        coordinates: { latitude: -6.2000, longitude: 106.8000 },
        formattedAddress: 'Test Location 1',
        placeName: 'Test Location 1',
        provider: 'GEOAPIFY'
      }
    }).returning();

    const [userLoc2] = await db.insert(userLocations).values({
      userId: testUser.id,
      name: 'Test Location 2',
      latitude: -6.3000,
      longitude: 106.9000,
      radius: 5000,
      locationDetails: {
        coordinates: { latitude: -6.3000, longitude: 106.9000 },
        formattedAddress: 'Test Location 2',
        placeName: 'Test Location 2',
        provider: 'GEOAPIFY'
      }
    }).returning();

    // Create 4 events + schedules at various distances
    const [eventA] = await db.insert(events).values({
      eventName: 'WithinRadius Event A',
      location: 'Test Location 1 Near',
    }).returning();
    const [schedA] = await db.insert(schedules).values({
      eventId: eventA.id,
      isMainSchedule: true,
      eventStartDate: daysAhead(1),
      latitude: -6.2010,
      longitude: 106.8010,
      locationDetails: { coordinates: { latitude: -6.2010, longitude: 106.8010 } }
    }).returning();

    const [eventB] = await db.insert(events).values({
      eventName: 'WithinRadius Event B',
      location: 'Test Location 2 Near',
    }).returning();
    const [schedB] = await db.insert(schedules).values({
      eventId: eventB.id,
      isMainSchedule: true,
      eventStartDate: daysAhead(2),
      latitude: -6.2990,
      longitude: 106.8990,
      locationDetails: { coordinates: { latitude: -6.2990, longitude: 106.8990 } }
    }).returning();

    const [eventC] = await db.insert(events).values({
      eventName: 'WithinRadius Event C',
      location: 'Far Away Event',
    }).returning();
    const [schedC] = await db.insert(schedules).values({
      eventId: eventC.id,
      isMainSchedule: true,
      eventStartDate: daysAhead(3),
      latitude: -1.0000,
      longitude: 100.0000,
      locationDetails: { coordinates: { latitude: -1.0000, longitude: 100.0000 } }
    }).returning();

    const [eventD] = await db.insert(events).values({
      eventName: 'WithinRadius Event D',
      location: 'No Coordinates Event',
    }).returning();
    const [schedD] = await db.insert(schedules).values({
      eventId: eventD.id,
      isMainSchedule: true,
      eventStartDate: daysAhead(4),
      latitude: null,
      longitude: null,
      locationDetails: null
    }).returning();

    t.after(async () => {
      await db.delete(schedules).where(inArray(schedules.id, [schedA.id, schedB.id, schedC.id, schedD.id]));
      await db.delete(events).where(inArray(events.id, [eventA.id, eventB.id, eventC.id, eventD.id]));
      await db.delete(userLocations).where(inArray(userLocations.id, [userLoc1.id, userLoc2.id]));
      if (!seededUserHadSettings) {
        await db.delete(userSettings).where(eq(userSettings.userId, testUser.id));
      }
    });

    await t.test('1. filters correctly within radius for saved location shape (AC1, AC6)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "scheduleCoordinates", operator: "withinRadius", value: { locationPreferenceId: "${userLoc1.id}", radiusKm: 10 } }) {
                items { id eventName }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));
      assert.ok(ids.has(eventA.id), 'should find event A near location 1');
      assert.ok(!ids.has(eventB.id), 'should not find event B which is far from location 1');
      assert.ok(!ids.has(eventC.id), 'should not find event C which is far');
      assert.ok(!ids.has(eventD.id), 'should not find event D which has no coordinates');
    });

    await t.test('2. filters correctly within radius for ad-hoc coordinate shape (AC1a)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "scheduleCoordinates", operator: "withinRadius", value: { latitude: -6.2000, longitude: 106.8000, radiusKm: 10 } }) {
                items { id eventName }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));
      assert.ok(ids.has(eventA.id), 'should find event A');
      assert.ok(!ids.has(eventB.id), 'should not find event B');
      assert.ok(!ids.has(eventC.id), 'should not find event C');
      assert.ok(!ids.has(eventD.id), 'should not find event D');
    });

    await t.test('3. unauthenticated withinRadius query throws UNAUTHENTICATED (AC4)', async () => {
      mockUser = null;
      const res1 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "scheduleCoordinates", operator: "withinRadius", value: { locationPreferenceId: "${userLoc1.id}", radiusKm: 10 } }) {
                items { id }
              }
            }
          `
        })
      });
      const result1 = await res1.json();
      assert.ok(result1.errors, 'unauthenticated query should return error');
      assert.strictEqual(result1.errors[0].extensions?.code, 'UNAUTHENTICATED');

      const res2 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "scheduleCoordinates", operator: "withinRadius", value: { latitude: -6.2000, longitude: 106.8000, radiusKm: 10 } }) {
                items { id }
              }
            }
          `
        })
      });
      const result2 = await res2.json();
      assert.ok(result2.errors, 'unauthenticated ad-hoc query should return error');
      assert.strictEqual(result2.errors[0].extensions?.code, 'UNAUTHENTICATED');
    });

    await t.test('4. unowned or unknown locationPreferenceId throws NOT_FOUND (AC4)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "scheduleCoordinates", operator: "withinRadius", value: { locationPreferenceId: "00000000-0000-0000-0000-000000000999", radiusKm: 10 } }) {
                items { id }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(result.errors, 'unknown location ID should return error');
      assert.strictEqual(result.errors[0].extensions?.code, 'NOT_FOUND');
      assert.strictEqual(result.errors[0].message, 'Location not found');
    });

    await t.test('5. or of two different owned locationPreferenceIds returns union of both radii (AC5)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: {
                operator: "or",
                conditions: [
                  { field: "scheduleCoordinates", operator: "withinRadius", value: { locationPreferenceId: "${userLoc1.id}", radiusKm: 10 } },
                  { field: "scheduleCoordinates", operator: "withinRadius", value: { locationPreferenceId: "${userLoc2.id}", radiusKm: 10 } }
                ]
              }) {
                items { id eventName }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));
      assert.ok(ids.has(eventA.id), 'should find event A (near loc 1)');
      assert.ok(ids.has(eventB.id), 'should find event B (near loc 2)');
      assert.ok(!ids.has(eventC.id), 'should not find event C (far)');
    });
  });

  await t.test('events - non-UNAUTHENTICATED auth errors propagate instead of falling back to anonymous (Story 2.7 narrowed auth-catch regression)', async (t) => {
    // `Query.events`'s silent auth probe swallows only `UNAUTHENTICATED` errors
    // (so anonymous callers are allowed) and must re-throw any OTHER error a
    // genuinely-authenticated caller triggers — otherwise a non-auth failure in
    // `requireAuth` would silently force the anonymous default (N=7) and drop the
    // self-hide exclusion, showing up to N extra days of events the user expected
    // hidden. `requireAuth` today can only ever throw `UNAUTHENTICATED`, so the
    // re-throw branch is unreachable via a real context; inject a different error
    // through the story seam and assert it propagates.
    const originalProbe = eventsAuthProbe;
    setEventsAuthProbe(() => {
      const err = new GraphQLError('boom from auth layer', { extensions: { code: 'INTERNAL' } });
      throw err;
    });
    t.after(() => setEventsAuthProbe(originalProbe));

    mockUser = null; // even an anonymous-looking context must not swallow a non-UNAUTHENTICATED error
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(limit: 5) {
              items { id }
              totalCount
            }
          }
        `
      })
    });

    const result = await response.json();
    assert.ok(result.errors, 'non-UNAUTHENTICATED auth error must propagate');
    assert.strictEqual(result.errors[0].extensions?.code, 'INTERNAL');
    assert.strictEqual(result.errors[0].message, 'boom from auth layer');
  });

  await t.test('userSettings integration tests (Story 2.6a)', async (t) => {
    let settingsTestUser: any;

    t.beforeEach(async () => {
      const email = `settings-user-${Math.random()}@example.com`;
      const [u] = await db.insert(users).values({
        email,
        name: 'Settings Test User',
        role: 'user'
      }).returning();
      settingsTestUser = u;
    });

    t.afterEach(async () => {
      await db.delete(users).where(eq(users.id, settingsTestUser.id));
    });

    await t.test('mySettings - throws UNAUTHENTICATED error when not authenticated (AC4)', async () => {
      mockUser = null;
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              mySettings {
                id
                hidePastEventsAfterDays
                pushNotificationsEnabled
              }
            }
          `
        })
      });

      const result = await response.json();
      assert.ok(result.errors, 'Expected unauthenticated error');
      assert.strictEqual(result.errors[0].extensions?.code, 'UNAUTHENTICATED');
    });

    await t.test('mySettings - transparently creates default settings row on first call (AC1, AC2)', async () => {
      mockUser = { userId: settingsTestUser.id, role: settingsTestUser.role };

      // Ensure no row exists beforehand
      const preCount = await db.select().from(userSettings).where(eq(userSettings.userId, settingsTestUser.id));
      assert.strictEqual(preCount.length, 0);

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              mySettings {
                hidePastEventsAfterDays
                pushNotificationsEnabled
              }
            }
          `
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned: ' + JSON.stringify(result.errors));
      assert.strictEqual(result.data.mySettings.hidePastEventsAfterDays, 0);
      assert.strictEqual(result.data.mySettings.pushNotificationsEnabled, true);

      // Verify row exists in DB
      const postCount = await db.select().from(userSettings).where(eq(userSettings.userId, settingsTestUser.id));
      assert.strictEqual(postCount.length, 1);
    });

    await t.test('mySettings - is race-safe and does not duplicate insert (AC2)', async () => {
      mockUser = { userId: settingsTestUser.id, role: settingsTestUser.role };

      // Fire concurrent requests
      const promises = Array.from({ length: 3 }).map(async () => {
        const res = await yoga.fetch('http://yoga/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `
              query {
                mySettings {
                  id
                }
              }
            `
          })
        });
        return (res as Response).json();
      });

      const results = await Promise.all(promises);
      for (const res of results) {
        assert.ok(!res.errors, 'Expected no error in concurrent calls');
      }

      // Assert only a single row exists in the database
      const rows = await db.select().from(userSettings).where(eq(userSettings.userId, settingsTestUser.id));
      assert.strictEqual(rows.length, 1);
    });

    await t.test('updateUserSettings - partially updates only provided fields (AC3)', async () => {
      mockUser = { userId: settingsTestUser.id, role: settingsTestUser.role };

      // 1. Update only pushNotificationsEnabled to false
      const res1 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation {
              updateUserSettings(input: { pushNotificationsEnabled: false }) {
                hidePastEventsAfterDays
                pushNotificationsEnabled
              }
            }
          `
        })
      });
      const result1 = await res1.json();
      assert.ok(!result1.errors, 'Mutation 1 failed');
      assert.strictEqual(result1.data.updateUserSettings.pushNotificationsEnabled, false);
      // hidePastEventsAfterDays should remain default (0)
      assert.strictEqual(result1.data.updateUserSettings.hidePastEventsAfterDays, 0);

      // 2. Update only hidePastEventsAfterDays to 14
      const res2 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation {
              updateUserSettings(input: { hidePastEventsAfterDays: 14 }) {
                hidePastEventsAfterDays
                pushNotificationsEnabled
              }
            }
          `
        })
      });
      const result2 = await res2.json();
      assert.ok(!result2.errors, 'Mutation 2 failed');
      assert.strictEqual(result2.data.updateUserSettings.hidePastEventsAfterDays, 14);
      // pushNotificationsEnabled should remain false from the previous mutation
      assert.strictEqual(result2.data.updateUserSettings.pushNotificationsEnabled, false);
    });

    await t.test('updateUserSettings - returns BAD_REQUEST on out-of-bounds hidePastEventsAfterDays (AC5)', async () => {
      mockUser = { userId: settingsTestUser.id, role: settingsTestUser.role };

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation {
              updateUserSettings(input: { hidePastEventsAfterDays: 400 }) {
                hidePastEventsAfterDays
              }
            }
          `
        })
      });

      const result = await response.json();
      assert.ok(result.errors, 'Expected validation error');
      assert.strictEqual(result.errors[0].extensions?.code, 'BAD_REQUEST');

      // Verify DB row remains unchanged (or default/unset)
      const rows = await db.select().from(userSettings).where(eq(userSettings.userId, settingsTestUser.id));
      if (rows.length > 0) {
        assert.notStrictEqual(rows[0].hidePastEventsAfterDays, 400);
      }
    });

    await t.test('updateUserSettings - throws UNAUTHENTICATED error when not authenticated (AC4)', async () => {
      mockUser = null;
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation {
              updateUserSettings(input: { pushNotificationsEnabled: false }) {
                id
              }
            }
          `
        })
      });

      const result = await response.json();
      assert.ok(result.errors, 'Expected unauthenticated error');
      assert.strictEqual(result.errors[0].extensions?.code, 'UNAUTHENTICATED');
    });
  });

  await t.test('events - default past-event visibility filter (Story 2.7)', async (t) => {
    const createdEventIds: string[] = [];
    const createdScheduleIds: string[] = [];
    
    const daysAgo = (n: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - n);
      return d.toISOString().split('T')[0];
    };
    const daysAhead = (n: number) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().split('T')[0];
    };

    const email = `visibility-test-${Math.random()}@example.com`;
    const [testUser] = await db.insert(users).values({
      email,
      name: 'Visibility Test User',
      role: 'user'
    }).returning();

    async function createTestEvent(opts: {
      eventName: string;
      startDate: string;
      endDate?: string | null;
      types?: string[];
      subSchedules?: { startDate: string; endDate?: string | null }[];
    }) {
      const [event] = await db.insert(events).values({
        eventName: opts.eventName,
        location: 'Test City',
        types: opts.types ?? null,
      }).returning();
      createdEventIds.push(event.id);

      const [sched] = await db.insert(schedules).values({
        eventId: event.id,
        eventStartDate: opts.startDate,
        eventEndDate: opts.endDate ?? null,
        isMainSchedule: true,
      }).returning();
      createdScheduleIds.push(sched.id);

      if (opts.subSchedules) {
        for (const sub of opts.subSchedules) {
          const [subSched] = await db.insert(schedules).values({
            eventId: event.id,
            eventStartDate: sub.startDate,
            eventEndDate: sub.endDate ?? null,
            isMainSchedule: false,
          }).returning();
          createdScheduleIds.push(subSched.id);
        }
      }
      return event;
    }

    const eventA = await createTestEvent({
      eventName: 'Past Event A (Ended 10 Days Ago)',
      startDate: daysAgo(12),
      endDate: daysAgo(10),
    });

    const eventB = await createTestEvent({
      eventName: 'Recent Event B (Ended 3 Days Ago)',
      startDate: daysAgo(4),
      endDate: daysAgo(3),
      types: ['FESTIVAL'],
    });

    // Boundary fixture for the N=0 default: ends exactly today, so it must stay visible
    // under the no-grace-window default (only events that ended before today are hidden).
    const eventD = await createTestEvent({
      eventName: 'Boundary Event D (Ends Today)',
      startDate: daysAgo(1),
      endDate: daysAgo(0),
      types: ['FESTIVAL'],
    });

    const eventC = await createTestEvent({
      eventName: 'Active Event C (Main ended, sub-schedule active)',
      startDate: daysAgo(12),
      endDate: daysAgo(10),
      subSchedules: [
        { startDate: daysAhead(1), endDate: daysAhead(2) }
      ]
    });

    t.after(async () => {
      if (createdScheduleIds.length > 0) {
        await db.delete(schedules).where(inArray(schedules.id, createdScheduleIds));
      }
      if (createdEventIds.length > 0) {
        await db.delete(events).where(inArray(events.id, createdEventIds));
      }
      await db.delete(userSettings).where(eq(userSettings.userId, testUser.id));
      await db.delete(users).where(eq(users.id, testUser.id));
    });

    await t.test('anonymous caller uses fixed default N=0 (AC1, AC3, AC4)', async () => {
      mockUser = null;
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: null, limit: 1000) {
                items { id eventName }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      assert.ok(!ids.has(eventA.id), 'Event A (ended 10 days ago) should be hidden');
      assert.ok(!ids.has(eventB.id), 'Event B (ended 3 days ago) should now be hidden under the N=0 default (no grace window)');
      assert.ok(ids.has(eventC.id), 'Event C with active sub-schedule should be visible');
      assert.ok(ids.has(eventD.id), 'Event D (ends today) should still be visible at the N=0 boundary');
    });

    await t.test('authenticated caller uses custom settings N (AC1, AC2, AC4)', async () => {
      mockUser = { userId: testUser.id, role: testUser.role };

      await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            mutation {
              updateUserSettings(input: { hidePastEventsAfterDays: 1 }) {
                hidePastEventsAfterDays
              }
            }
          `
        })
      });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: null, limit: 1000) {
                items { id eventName }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      assert.ok(!ids.has(eventA.id), 'Event A should be hidden');
      assert.ok(!ids.has(eventB.id), 'Event B (ended 3 days ago) should now be hidden under custom N=1 setting');
      assert.ok(ids.has(eventC.id), 'Event C should still be visible due to active sub-schedule');
    });

    await t.test('past-event filter combines correctly with existing caller query (AC5)', async () => {
      mockUser = null;
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "types", operator: "contains", value: "FESTIVAL" }, limit: 1000) {
                items { id eventName }
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      assert.ok(ids.has(eventD.id), 'Event D should match (type is FESTIVAL and still within the N=0 default boundary)');
      assert.ok(!ids.has(eventC.id), 'Event C should not match (type is not FESTIVAL)');
    });

    await t.test('Query.event lookup by ID bypasses visibility filter (AC8)', async () => {
      mockUser = null;
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEvent($id: ID!) {
              event(id: $id) {
                id
                eventName
              }
            }
          `,
          variables: { id: eventA.id }
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      assert.strictEqual(result.data.event.id, eventA.id, 'Query.event should retrieve past event A directly');
    });
  });

  await t.test('events - excludes self-reported events from list views (Story 4.3c)', async (t) => {
    const createdEventIds: string[] = [];
    const createdUserIds: string[] = [];
    const createdReportIds: string[] = [];

    // Create 2 test users (to test per-caller correlation)
    const [user1] = await db.insert(users).values({
      email: `reporter-1-${Date.now()}@test.com`,
      role: 'user',
    }).returning();
    createdUserIds.push(user1.id);

    const [user2] = await db.insert(users).values({
      email: `reporter-2-${Date.now()}@test.com`,
      role: 'user',
    }).returning();
    createdUserIds.push(user2.id);

    // Create 3 active events
    const [event1] = await db.insert(events).values({
      eventName: 'Reported Event 1 (Personal Pending)',
      location: 'Location 1',
      types: ['MUSIC'],
    }).returning();
    createdEventIds.push(event1.id);

    const [event2] = await db.insert(events).values({
      eventName: 'Reported Event 2 (Cancelled Upheld)',
      location: 'Location 2',
      types: ['MUSIC'],
    }).returning();
    createdEventIds.push(event2.id);

    const [event3] = await db.insert(events).values({
      eventName: 'Reported Event 3 (Dangerous Dismissed)',
      location: 'Location 3',
      types: ['MUSIC'],
    }).returning();
    createdEventIds.push(event3.id);

    // Main schedules for each event (to satisfy active/upcoming defaults)
    await db.insert(schedules).values([
      { eventId: event1.id, eventStartDate: '2030-08-15', isMainSchedule: true },
      { eventId: event2.id, eventStartDate: '2030-08-16', isMainSchedule: true },
      { eventId: event3.id, eventStartDate: '2030-08-17', isMainSchedule: true },
    ]);

    // User 1 reports event 1 for 'personal' (pending status)
    const [report1] = await db.insert(reports).values({
      eventId: event1.id,
      reporterUserId: user1.id,
      reason: 'personal',
      status: 'pending',
    }).returning();
    createdReportIds.push(report1.id);

    // User 1 reports event 2 for 'cancelled' (upheld status)
    const [report2] = await db.insert(reports).values({
      eventId: event2.id,
      reporterUserId: user1.id,
      reason: 'cancelled',
      status: 'upheld',
    }).returning();
    createdReportIds.push(report2.id);

    // User 1 reports event 3 for 'dangerous' (dismissed status)
    const [report3] = await db.insert(reports).values({
      eventId: event3.id,
      reporterUserId: user1.id,
      reason: 'dangerous',
      status: 'dismissed',
    }).returning();
    createdReportIds.push(report3.id);

    t.after(async () => {
      // Clean up in reverse order
      if (createdReportIds.length > 0) {
        await db.delete(reports).where(inArray(reports.id, createdReportIds));
      }
      if (createdEventIds.length > 0) {
        await db.delete(events).where(inArray(events.id, createdEventIds));
      }
      if (createdUserIds.length > 0) {
        await db.delete(users).where(inArray(users.id, createdUserIds));
      }
    });

    await t.test('1. excludes reported events for reporter (any reason, any status) in plural list query', async () => {
      mockUser = { userId: user1.id, role: user1.role };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(limit: 1000) {
                items { id eventName }
                totalCount
              }
            }
          `
        })
      });
      const result = await response.json();
      assert.ok(!result.errors, 'GraphQL errors returned');
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      // User 1 reported all three events, so they must be completely excluded
      assert.ok(!ids.has(event1.id), 'Event 1 should be excluded');
      assert.ok(!ids.has(event2.id), 'Event 2 should be excluded');
      assert.ok(!ids.has(event3.id), 'Event 3 should be excluded');

      // Check totalCount is correct as well: compare against the same query as an
      // unaffected caller (same visibility/date filtering, but none of these 3 events
      // are reported by them) rather than a raw DB count that ignores those filters.
      mockUser = null;
      const baselineResponse = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(limit: 1000) {
                totalCount
              }
            }
          `
        })
      });
      const baselineResult = await baselineResponse.json();
      assert.ok(!baselineResult.errors, 'GraphQL errors returned for baseline query');
      // totalCount should be the baseline (unaffected caller) minus the three excluded reported events
      assert.strictEqual(result.data.events.totalCount, baselineResult.data.events.totalCount - 3);
    });

    await t.test('2. reported events remain visible to a different authenticated user', async () => {
      mockUser = { userId: user2.id, role: user2.role };
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(limit: 1000) {
                items { id }
              }
            }
          `
        })
      });
      const result = await response.json();
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      // User 2 did NOT report any events, so they must be visible
      assert.ok(ids.has(event1.id), 'Event 1 should be visible to User 2');
      assert.ok(ids.has(event2.id), 'Event 2 should be visible to User 2');
      assert.ok(ids.has(event3.id), 'Event 3 should be visible to User 2');
    });

    await t.test('3. reported events remain visible to an anonymous (unauthenticated) caller', async () => {
      mockUser = null;
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(limit: 1000) {
                items { id }
              }
            }
          `
        })
      });
      const result = await response.json();
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      assert.ok(ids.has(event1.id), 'Event 1 should be visible to anonymous caller');
      assert.ok(ids.has(event2.id), 'Event 2 should be visible to anonymous caller');
      assert.ok(ids.has(event3.id), 'Event 3 should be visible to anonymous caller');
    });

    await t.test('4. singular event lookup (id and slug) bypasses list-view hide rule', async () => {
      mockUser = { userId: user1.id, role: user1.role };
      
      // Query.event(id)
      const responseById = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEvent($id: ID!) {
              event(id: $id) {
                id
                eventName
                isHiddenForCurrentUser
              }
            }
          `,
          variables: { id: event1.id }
        })
      });
      const resultById = await responseById.json();
      assert.strictEqual(resultById.data.event.id, event1.id, 'Query.event should retrieve reported event directly');
      assert.strictEqual(resultById.data.event.isHiddenForCurrentUser, true, 'isHiddenForCurrentUser should be true');

      // Query.eventBySlug(slug)
      const [fullEvent1] = await db.select().from(events).where(eq(events.id, event1.id));
      const responseBySlug = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlug($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                eventName
              }
            }
          `,
          variables: { slug: fullEvent1.slug }
        })
      });
      const resultBySlug = await responseBySlug.json();
      assert.strictEqual(resultBySlug.data.eventBySlug.id, event1.id, 'Query.eventBySlug should retrieve reported event directly');
    });

    await t.test('5. rule composes correctly with type condition and past-event default-visibility', async () => {
      mockUser = { userId: user1.id, role: user1.role };
      // Query: events of type 'MUSIC'.
      // If we queries as user1, event1, event2, event3 are still excluded.
      // If we queries as user2, they are matched since they are of type MUSIC.
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "types", operator: "contains", value: "MUSIC" }, limit: 1000) {
                items { id }
              }
            }
          `
        })
      });
      const result = await response.json();
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      assert.ok(!ids.has(event1.id), 'Event 1 should be excluded by report rule even when matching type query');
      assert.ok(!ids.has(event2.id), 'Event 2 should be excluded by report rule even when matching type query');
    });

    await t.test('6. isFavorited-sort path still excludes reported and favorited event', async () => {
      // Favorite event1 for user 1
      await db.insert(favorites).values({
        userId: user1.id,
        eventId: event1.id,
      });

      mockUser = { userId: user1.id, role: user1.role };
      // Query with field: "isFavorited", operator: "eq", value: true (uses sortByFavoritedAt)
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(query: { field: "isFavorited", operator: "eq", value: true }, limit: 1000) {
                items { id }
              }
            }
          `
        })
      });
      const result = await response.json();
      const items = result.data.events.items;
      const ids = new Set(items.map((i: any) => i.id));

      assert.ok(!ids.has(event1.id), 'Reported and favorited event 1 should be excluded even when querying favorites');
    });
  });

  await t.test('Event.sourceSocialMediaAccountProfile resolver', async (t) => {
    let testProfile: any;
    let testPost: any;
    let testEvent: any;

    t.before(async () => {
      // Create a test profile
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_profile_1',
        platform: 'instagram',
        displayName: 'Resolver Test Profile',
        username: 'resolver_test_profile_1',
      }).returning();
      testProfile = p;

      // Create a test post
      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_post_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_post_1',
        content: 'This is a test post',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      // Create a test event linked to post
      const [ev] = await db.insert(events).values({
        eventName: 'Resolver Test Event',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();
      testEvent = ev;
    });

    t.after(async () => {
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });

    await t.test('resolves profile successfully via parent postId -> posts -> socialMediaAccountProfiles', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventWithProfile($id: ID!) {
              event(id: $id) {
                id
                eventName
                sourceSocialMediaAccountProfile {
                  id
                  accountId
                  platform
                  displayName
                }
              }
            }
          `,
          variables: { id: testEvent.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.event.sourceSocialMediaAccountProfile.id, testProfile.id);
      assert.strictEqual(result.data.event.sourceSocialMediaAccountProfile.displayName, testProfile.displayName);
    });

    await t.test('returns null if event has no linked postId', async () => {
      const [noPostEvent] = await db.insert(events).values({
        eventName: 'No Post Event',
        location: 'Test location',
      }).returning();

      try {
        const response = await yoga.fetch('http://yoga/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `
              query GetEventWithProfile($id: ID!) {
                event(id: $id) {
                  id
                  sourceSocialMediaAccountProfile {
                    id
                  }
                }
              }
            `,
            variables: { id: noPostEvent.id }
          })
        });

        const result = await response.json();
        assert.ok(!result.errors, JSON.stringify(result.errors));
        assert.strictEqual(result.data.event.sourceSocialMediaAccountProfile, null);
      } finally {
        await db.delete(events).where(eq(events.id, noPostEvent.id));
      }
    });
  });

  await t.test('Event.coauthors resolver (Story 0.i6g)', async (t) => {
    let publisherProfile: any;
    let coauthorProfile: any;
    let testPost: any;
    let testEvent: any;
    let publisherAssociation: any;
    let coauthorAssociation: any;

    t.before(async () => {
      const [publisher] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_coauthors_publisher_1',
        platform: 'instagram',
        displayName: 'Resolver Test Publisher',
        username: 'resolver_test_coauthors_publisher_1',
      }).returning();
      publisherProfile = publisher;

      const [coauthor] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_coauthors_coauthor_1',
        platform: 'instagram',
        displayName: 'Resolver Test Coauthor',
        username: 'resolver_test_coauthors_coauthor_1',
      }).returning();
      coauthorProfile = coauthor;

      const [post] = await db.insert(posts).values({
        accountId: publisherProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_coauthors_post_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_coauthors_post_1',
        content: 'This is a test post with a coauthor',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'Resolver Test Coauthors Event',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();
      testEvent = ev;

      const [pubAssoc] = await db.insert(postAccountAssociations).values({
        postId: testPost.id,
        accountId: publisherProfile.id,
        role: 'PUBLISHER',
      }).returning();
      publisherAssociation = pubAssoc;

      const [coAssoc] = await db.insert(postAccountAssociations).values({
        postId: testPost.id,
        accountId: coauthorProfile.id,
        role: 'COAUTHOR',
      }).returning();
      coauthorAssociation = coAssoc;
    });

    t.after(async () => {
      if (coauthorAssociation) await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, coauthorAssociation.id));
      if (publisherAssociation) await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, publisherAssociation.id));
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (coauthorProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, coauthorProfile.id));
      if (publisherProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, publisherProfile.id));
    });

    await t.test('returns exactly the COAUTHOR-associated profile, not the PUBLISHER one', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventWithCoauthors($id: ID!) {
              event(id: $id) {
                id
                coauthors {
                  id
                  accountId
                  displayName
                }
              }
            }
          `,
          variables: { id: testEvent.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.event.coauthors.length, 1);
      assert.strictEqual(result.data.event.coauthors[0].id, coauthorProfile.id);
      assert.strictEqual(result.data.event.coauthors[0].accountId, coauthorProfile.accountId);
    });

    await t.test('returns [] (not null, not an error) when the event has no linked postId', async () => {
      const [noPostEvent] = await db.insert(events).values({
        eventName: 'No Post Event Coauthors',
        location: 'Test location',
      }).returning();

      try {
        const response = await yoga.fetch('http://yoga/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `
              query GetEventWithCoauthors($id: ID!) {
                event(id: $id) {
                  id
                  coauthors {
                    id
                  }
                }
              }
            `,
            variables: { id: noPostEvent.id }
          })
        });

        const result = await response.json();
        assert.ok(!result.errors, JSON.stringify(result.errors));
        assert.deepStrictEqual(result.data.event.coauthors, []);
      } finally {
        await db.delete(events).where(eq(events.id, noPostEvent.id));
      }
    });

    await t.test('returns [] when the post has zero COAUTHOR associations', async () => {
      const [onlyPublisherProfile] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_coauthors_only_publisher_1',
        platform: 'instagram',
        displayName: 'Resolver Test Only Publisher',
        username: 'resolver_test_coauthors_only_publisher_1',
      }).returning();

      const [onlyPublisherPost] = await db.insert(posts).values({
        accountId: onlyPublisherProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_coauthors_only_publisher_post_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_coauthors_only_publisher_post_1',
        content: 'This is a test post with no coauthors',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();

      const [onlyPublisherEvent] = await db.insert(events).values({
        eventName: 'Only Publisher Event',
        postId: onlyPublisherPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();

      const [onlyPublisherAssociation] = await db.insert(postAccountAssociations).values({
        postId: onlyPublisherPost.id,
        accountId: onlyPublisherProfile.id,
        role: 'PUBLISHER',
      }).returning();

      try {
        const response = await yoga.fetch('http://yoga/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `
              query GetEventWithCoauthors($id: ID!) {
                event(id: $id) {
                  id
                  coauthors {
                    id
                  }
                }
              }
            `,
            variables: { id: onlyPublisherEvent.id }
          })
        });

        const result = await response.json();
        assert.ok(!result.errors, JSON.stringify(result.errors));
        assert.deepStrictEqual(result.data.event.coauthors, []);
      } finally {
        await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, onlyPublisherAssociation.id));
        await db.delete(events).where(eq(events.id, onlyPublisherEvent.id));
        await db.delete(posts).where(eq(posts.id, onlyPublisherPost.id));
        await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, onlyPublisherProfile.id));
      }
    });
  });

  await t.test('Event.sourcePosts resolver (Story 3.6u)', async (t) => {
    let publisherProfile: any;
    let coauthorAProfile: any;
    let coauthorBProfile: any;
    let primaryPost: any;
    let manualPostEarly: any;
    let manualPostLate: any;
    let testEvent: any;
    const associationIds: string[] = [];
    const linkRows: Array<{ eventId: string; postId: string }> = [];

    t.before(async () => {
      const [publisher] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_source_posts_publisher_1',
        platform: 'instagram',
        displayName: 'Resolver Test Source Posts Publisher',
        username: 'resolver_test_source_posts_publisher_1',
      }).returning();
      publisherProfile = publisher;

      const [coauthorA] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_source_posts_coauthor_a',
        platform: 'instagram',
        displayName: 'Resolver Test Source Posts Coauthor A',
        username: 'resolver_test_source_posts_coauthor_a',
      }).returning();
      coauthorAProfile = coauthorA;

      const [coauthorB] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_source_posts_coauthor_b',
        platform: 'instagram',
        displayName: 'Resolver Test Source Posts Coauthor B',
        username: 'resolver_test_source_posts_coauthor_b',
      }).returning();
      coauthorBProfile = coauthorB;

      const [primary] = await db.insert(posts).values({
        accountId: publisherProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_source_posts_primary',
        originalPostUrl: 'https://instagram.com/p/resolver_test_source_posts_primary',
        content: 'Primary post',
        publishedAt: new Date(),
        isExtracted: true,
        groupingReason: 'single-event',
        extractedEventCount: 1,
        platformPostId: 'resolver_test_source_posts_primary',
        platformPostType: 'p',
      }).returning();
      primaryPost = primary;

      const [manualEarly] = await db.insert(posts).values({
        accountId: publisherProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_source_posts_manual_early',
        originalPostUrl: 'https://instagram.com/p/resolver_test_source_posts_manual_early',
        content: 'Manual early post',
        publishedAt: new Date(),
        isExtracted: true,
        groupingReason: 'program-lineup',
        extractedEventCount: 3,
      }).returning();
      manualPostEarly = manualEarly;

      const [manualLate] = await db.insert(posts).values({
        accountId: publisherProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_source_posts_manual_late',
        originalPostUrl: 'https://instagram.com/p/resolver_test_source_posts_manual_late',
        content: 'Manual late post',
        publishedAt: new Date(),
        isExtracted: true,
        groupingReason: 'roundup',
        extractedEventCount: null,
      }).returning();
      manualPostLate = manualLate;

      const [ev] = await db.insert(events).values({
        eventName: 'Resolver Test Source Posts Event',
        postId: primaryPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();
      testEvent = ev;

      // Link rows seeded in mixed order (late ordinal first, then early, then the primary's own
      // link last) to confirm the resolver re-sorts rather than trusting insertion order.
      const [lateLink] = await db.insert(eventPosts).values({
        eventId: testEvent.id,
        postId: manualPostLate.id,
        extractionOrdinal: 2,
      }).returning();
      linkRows.push({ eventId: lateLink.eventId, postId: lateLink.postId });

      const [earlyLink] = await db.insert(eventPosts).values({
        eventId: testEvent.id,
        postId: manualPostEarly.id,
        extractionOrdinal: 1,
      }).returning();
      linkRows.push({ eventId: earlyLink.eventId, postId: earlyLink.postId });

      const [primaryLink] = await db.insert(eventPosts).values({
        eventId: testEvent.id,
        postId: primaryPost.id,
        extractionOrdinal: 0,
      }).returning();
      linkRows.push({ eventId: primaryLink.eventId, postId: primaryLink.postId });

      const [assocA] = await db.insert(postAccountAssociations).values({
        postId: primaryPost.id,
        accountId: coauthorAProfile.id,
        role: 'COAUTHOR',
      }).returning();
      associationIds.push(assocA.id);

      const [assocB] = await db.insert(postAccountAssociations).values({
        postId: manualPostEarly.id,
        accountId: coauthorBProfile.id,
        role: 'COAUTHOR',
      }).returning();
      associationIds.push(assocB.id);
    });

    t.after(async () => {
      for (const id of associationIds) {
        await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, id));
      }
      if (testEvent) await db.delete(eventPosts).where(eq(eventPosts.eventId, testEvent.id));
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      for (const post of [primaryPost, manualPostEarly, manualPostLate]) {
        if (post) await db.delete(posts).where(eq(posts.id, post.id));
      }
      for (const profile of [publisherProfile, coauthorAProfile, coauthorBProfile]) {
        if (profile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
      }
    });

    await t.test('returns every linked post primary-first-then-extraction-ordinal, with per-post groupingReason/extractedEventCount/coauthors', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventWithSourcePosts($id: ID!) {
              event(id: $id) {
                id
                sourcePosts {
                  postId
                  isPrimary
                  groupingReason
                  extractedEventCount
                  platformPostId
                  postType
                  coauthors {
                    id
                    accountId
                  }
                }
              }
            }
          `,
          variables: { id: testEvent.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const sourcePosts = result.data.event.sourcePosts;
      assert.strictEqual(sourcePosts.length, 3);

      // Primary first.
      assert.strictEqual(sourcePosts[0].postId, primaryPost.id);
      assert.strictEqual(sourcePosts[0].platformPostId, 'resolver_test_source_posts_primary');
      assert.strictEqual(sourcePosts[0].postType, 'p');
      assert.strictEqual(sourcePosts[0].isPrimary, true);
      assert.strictEqual(sourcePosts[0].groupingReason, 'SINGLE_EVENT');
      assert.strictEqual(sourcePosts[0].extractedEventCount, 1);
      assert.strictEqual(sourcePosts[0].coauthors.length, 1);
      assert.strictEqual(sourcePosts[0].coauthors[0].id, coauthorAProfile.id);

      // Then link order by extraction ordinal (1 before 2), not insertion order.
      assert.strictEqual(sourcePosts[1].postId, manualPostEarly.id);
      assert.strictEqual(sourcePosts[1].isPrimary, false);
      assert.strictEqual(sourcePosts[1].groupingReason, 'PROGRAM_LINEUP');
      assert.strictEqual(sourcePosts[1].extractedEventCount, 3);
      assert.strictEqual(sourcePosts[1].coauthors.length, 1);
      assert.strictEqual(sourcePosts[1].coauthors[0].id, coauthorBProfile.id);

      assert.strictEqual(sourcePosts[2].postId, manualPostLate.id);
      assert.strictEqual(sourcePosts[2].isPrimary, false);
      assert.strictEqual(sourcePosts[2].groupingReason, 'ROUNDUP');
      assert.strictEqual(sourcePosts[2].extractedEventCount, null);
      assert.deepStrictEqual(sourcePosts[2].coauthors, []);
    });

    await t.test('returns [] for an event with zero linked posts', async () => {
      const [noLinksEvent] = await db.insert(events).values({
        eventName: 'No Links Event',
        location: 'Test location',
      }).returning();

      try {
        const response = await yoga.fetch('http://yoga/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `
              query GetEventWithSourcePosts($id: ID!) {
                event(id: $id) {
                  id
                  sourcePosts {
                    postId
                  }
                }
              }
            `,
            variables: { id: noLinksEvent.id }
          })
        });

        const result = await response.json();
        assert.ok(!result.errors, JSON.stringify(result.errors));
        assert.deepStrictEqual(result.data.event.sourcePosts, []);
      } finally {
        await db.delete(events).where(eq(events.id, noLinksEvent.id));
      }
    });
  });

  await t.test('Query.relatedEventIds resolver (Story 3.6u)', async (t) => {
    let sharedPost: any;
    let subjectEvent: any;
    let relatedEvent: any;
    let unrelatedEvent: any;
    let softDeletedEvent: any;
    let mergedEvent: any;
    const createdEventIds: string[] = [];

    t.before(async () => {
      const [profile] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_related_event_ids_publisher_1',
        platform: 'instagram',
        displayName: 'Resolver Test Related Event Ids Publisher',
        username: 'resolver_test_related_event_ids_publisher_1',
      }).returning();

      const [post] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_related_event_ids_post_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_related_event_ids_post_1',
        content: 'Shared post',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      sharedPost = post;

      const [unrelatedPost] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_related_event_ids_unrelated_post',
        originalPostUrl: 'https://instagram.com/p/resolver_test_related_event_ids_unrelated_post',
        content: 'Unrelated post',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();

      const [subject] = await db.insert(events).values({
        eventName: 'Subject Event', postId: sharedPost.id, extractionOrdinal: 0, location: 'Test location',
      }).returning();
      subjectEvent = subject;
      createdEventIds.push(subject.id);

      const [related] = await db.insert(events).values({
        eventName: 'Related Event', postId: sharedPost.id, extractionOrdinal: 1, location: 'Test location',
      }).returning();
      relatedEvent = related;
      createdEventIds.push(related.id);

      const [unrelated] = await db.insert(events).values({
        eventName: 'Unrelated Event', postId: unrelatedPost.id, extractionOrdinal: 0, location: 'Test location',
      }).returning();
      unrelatedEvent = unrelated;
      createdEventIds.push(unrelated.id);

      const [softDeleted] = await db.insert(events).values({
        eventName: 'Soft Deleted Related Event', postId: sharedPost.id, extractionOrdinal: 2, location: 'Test location', deletedAt: new Date(),
      }).returning();
      softDeletedEvent = softDeleted;
      createdEventIds.push(softDeleted.id);

      const [merged] = await db.insert(events).values({
        eventName: 'Merged-Away Related Event', postId: sharedPost.id, extractionOrdinal: 3, location: 'Test location', mergedIntoEventId: relatedEvent.id,
      }).returning();
      mergedEvent = merged;
      createdEventIds.push(merged.id);

      await db.insert(eventPosts).values([
        { eventId: subjectEvent.id, postId: sharedPost.id, extractionOrdinal: 0 },
        { eventId: relatedEvent.id, postId: sharedPost.id, extractionOrdinal: 1 },
        { eventId: softDeletedEvent.id, postId: sharedPost.id, extractionOrdinal: 2 },
        { eventId: mergedEvent.id, postId: sharedPost.id, extractionOrdinal: 3 },
        { eventId: unrelatedEvent.id, postId: unrelatedPost.id, extractionOrdinal: 0 },
      ]);

      t.after(async () => {
        await db.delete(eventPosts).where(inArray(eventPosts.eventId, createdEventIds));
        await db.delete(events).where(inArray(events.id, createdEventIds));
        await db.delete(posts).where(inArray(posts.id, [sharedPost.id, unrelatedPost.id]));
        await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
      });
    });

    await t.test('groups by shared post, including the other event but excluding the subject event itself, the soft-deleted event, and the merged-away event', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetRelatedEventIds($eventId: ID!) {
              relatedEventIds(eventId: $eventId) {
                postId
                eventIds
              }
            }
          `,
          variables: { eventId: subjectEvent.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const groups = result.data.relatedEventIds;
      assert.strictEqual(groups.length, 1);
      assert.strictEqual(groups[0].postId, sharedPost.id);
      assert.deepStrictEqual([...groups[0].eventIds].sort(), [relatedEvent.id].sort());
    });

    await t.test('returns [] when the subject event has no co-linked posts', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetRelatedEventIds($eventId: ID!) {
              relatedEventIds(eventId: $eventId) {
                postId
                eventIds
              }
            }
          `,
          variables: { eventId: unrelatedEvent.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.relatedEventIds, []);
    });
  });

  await t.test('Query.relatedEventIds resolver (postId variant, Story 3.6x)', async (t) => {
    let sharedPost: any;
    let liveEvent: any;
    let softDeletedEvent: any;
    let mergeTargetEvent: any;
    let mergedEvent: any;
    let unrelatedEvent: any;
    let noLinksPost: any;
    const createdEventIds: string[] = [];

    t.before(async () => {
      const [profile] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_related_event_ids_by_post_publisher_1',
        platform: 'instagram',
        displayName: 'Resolver Test Related Event Ids By Post Publisher',
        username: 'resolver_test_related_event_ids_by_post_publisher_1',
      }).returning();

      const [post] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_related_event_ids_by_post_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_related_event_ids_by_post_1',
        content: 'Shared post (postId variant)',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      sharedPost = post;

      const [noLinks] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_related_event_ids_by_post_no_links',
        originalPostUrl: 'https://instagram.com/p/resolver_test_related_event_ids_by_post_no_links',
        content: 'Post with no linked events',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      noLinksPost = noLinks;

      const [unrelatedPost] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_related_event_ids_by_post_unrelated',
        originalPostUrl: 'https://instagram.com/p/resolver_test_related_event_ids_by_post_unrelated',
        content: 'Unrelated post',
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();

      const [live] = await db.insert(events).values({
        eventName: 'Live Event', postId: sharedPost.id, extractionOrdinal: 0, location: 'Test location',
      }).returning();
      liveEvent = live;
      createdEventIds.push(live.id);

      const [softDeleted] = await db.insert(events).values({
        eventName: 'Soft Deleted Event', postId: sharedPost.id, extractionOrdinal: 1, location: 'Test location', deletedAt: new Date(),
      }).returning();
      softDeletedEvent = softDeleted;
      createdEventIds.push(softDeleted.id);

      const [mergeTarget] = await db.insert(events).values({
        eventName: 'Merge Target Event', postId: sharedPost.id, extractionOrdinal: 2, location: 'Test location',
      }).returning();
      mergeTargetEvent = mergeTarget;
      createdEventIds.push(mergeTarget.id);

      const [merged] = await db.insert(events).values({
        eventName: 'Merged-Away Event', postId: sharedPost.id, extractionOrdinal: 3, location: 'Test location', mergedIntoEventId: mergeTarget.id,
      }).returning();
      mergedEvent = merged;
      createdEventIds.push(merged.id);

      const [unrelated] = await db.insert(events).values({
        eventName: 'Unrelated Event', postId: unrelatedPost.id, extractionOrdinal: 0, location: 'Test location',
      }).returning();
      unrelatedEvent = unrelated;
      createdEventIds.push(unrelated.id);

      await db.insert(eventPosts).values([
        { eventId: liveEvent.id, postId: sharedPost.id, extractionOrdinal: 0 },
        { eventId: softDeletedEvent.id, postId: sharedPost.id, extractionOrdinal: 1 },
        { eventId: mergeTargetEvent.id, postId: sharedPost.id, extractionOrdinal: 2 },
        { eventId: mergedEvent.id, postId: sharedPost.id, extractionOrdinal: 3 },
        { eventId: unrelatedEvent.id, postId: unrelatedPost.id, extractionOrdinal: 0 },
      ]);

      t.after(async () => {
        await db.delete(eventPosts).where(inArray(eventPosts.eventId, createdEventIds));
        await db.delete(events).where(inArray(events.id, createdEventIds));
        await db.delete(posts).where(inArray(posts.id, [sharedPost.id, noLinksPost.id, unrelatedPost.id]));
        await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
      });
    });

    await t.test('returns a singleton group containing only the live, non-merged event linked to the post', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetRelatedEventIdsByPost($postId: ID!) {
              relatedEventIds(postId: $postId) {
                postId
                eventIds
              }
            }
          `,
          variables: { postId: sharedPost.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const groups = result.data.relatedEventIds;
      assert.strictEqual(groups.length, 1);
      assert.strictEqual(groups[0].postId, sharedPost.id);
      assert.deepStrictEqual([...groups[0].eventIds].sort(), [liveEvent.id, mergeTargetEvent.id].sort());
    });

    await t.test('AD-50: reports whether the posts list may be incomplete (COMPLETE, PARTIAL, IN_PROGRESS) without touching the events list', async () => {
      const progress = async () => {
        const response = await yoga.fetch('http://yoga/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: `query GetRelatedEventIdsByPost($postId: ID!) { relatedEventIds(postId: $postId) { postId extractionProgress } }`,
            variables: { postId: sharedPost.id },
          }),
        });
        const result = await response.json();
        assert.ok(!result.errors, JSON.stringify(result.errors));
        return result.data.relatedEventIds[0].extractionProgress;
      };
      assert.strictEqual(await progress(), 'COMPLETE');
      await db.update(posts).set({ extractionPartial: true }).where(eq(posts.id, sharedPost.id));
      assert.strictEqual(await progress(), 'PARTIAL');
      await db.update(posts).set({ extractionCursor: { version: 1, placeholder: 'only its presence matters here' } }).where(eq(posts.id, sharedPost.id));
      assert.strictEqual(await progress(), 'IN_PROGRESS', 'a chain still running outranks the partial flag');
      await db.update(posts).set({ extractionPartial: false, extractionCursor: null }).where(eq(posts.id, sharedPost.id));
      assert.strictEqual(await progress(), 'COMPLETE');
    });

    await t.test('returns [] for a post with no linked events', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetRelatedEventIdsByPost($postId: ID!) {
              relatedEventIds(postId: $postId) {
                postId
                eventIds
              }
            }
          `,
          variables: { postId: noLinksPost.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.relatedEventIds, []);
    });

    await t.test('throws a BAD_REQUEST error when neither eventId nor postId is provided', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetRelatedEventIdsNeither {
              relatedEventIds {
                postId
                eventIds
              }
            }
          `,
        })
      });

      const result = await response.json();
      assert.ok(result.errors, 'expected a GraphQL error');
      assert.match(result.errors[0].message, /Exactly one of eventId or postId must be provided/);
      assert.strictEqual(result.errors[0].extensions?.code, 'BAD_REQUEST');
    });

    await t.test('throws a BAD_REQUEST error when both eventId and postId are provided', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetRelatedEventIdsBoth($eventId: ID!, $postId: ID!) {
              relatedEventIds(eventId: $eventId, postId: $postId) {
                postId
                eventIds
              }
            }
          `,
          variables: { eventId: liveEvent.id, postId: sharedPost.id }
        })
      });

      const result = await response.json();
      assert.ok(result.errors, 'expected a GraphQL error');
      assert.match(result.errors[0].message, /Exactly one of eventId or postId must be provided/);
      assert.strictEqual(result.errors[0].extensions?.code, 'BAD_REQUEST');
    });
  });

  await t.test('Query.postByPlatformIdentifiers resolver (Story 3.6x)', async (t) => {
    let profile: any;
    let matchingPost: any;
    let otherPlatformPost: any;

    t.before(async () => {
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_post_by_platform_identifiers_publisher_1',
        platform: 'instagram',
        displayName: 'Resolver Test Post By Platform Identifiers Publisher',
        username: 'resolver_test_post_by_platform_identifiers_publisher_1',
      }).returning();
      profile = p;

      const [match] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_post_by_platform_identifiers_match',
        originalPostUrl: 'https://instagram.com/p/resolver_test_post_by_platform_identifiers_match',
        content: 'Matching post',
        publishedAt: new Date(),
        isExtracted: true,
        groupingReason: 'roundup',
        extractedEventCount: 4,
        platformPostId: 'resolver_test_post_by_platform_identifiers_triple',
        platformPostType: 'p',
      }).returning();
      matchingPost = match;

      // Same postType + platformPostId, different platform -- must resolve to null for this
      // platform's lookup, not accidentally match across platforms (platform-discrimination).
      const [otherPlatform] = await db.insert(posts).values({
        accountId: profile.id,
        platform: 'tiktok',
        postUrl: 'https://tiktok.com/@resolver_test/video/resolver_test_post_by_platform_identifiers_triple',
        originalPostUrl: 'https://tiktok.com/@resolver_test/video/resolver_test_post_by_platform_identifiers_triple',
        content: 'Same triple, different platform',
        publishedAt: new Date(),
        isExtracted: true,
        groupingReason: 'single-event',
        extractedEventCount: 1,
        platformPostId: 'resolver_test_post_by_platform_identifiers_triple',
        platformPostType: 'p',
      }).returning();
      otherPlatformPost = otherPlatform;
    });

    t.after(async () => {
      for (const post of [matchingPost, otherPlatformPost]) {
        if (post) await db.delete(posts).where(eq(posts.id, post.id));
      }
      if (profile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    });

    await t.test('resolves a seeded post with its account/groupingReason/extractedEventCount', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetPostByPlatformIdentifiers($platform: String!, $postType: String!, $platformPostId: String!) {
              postByPlatformIdentifiers(platform: $platform, postType: $postType, platformPostId: $platformPostId) {
                postId
                groupingReason
                extractedEventCount
                platformPostId
                postType
                account {
                  id
                  accountId
                  platform
                }
              }
            }
          `,
          variables: { platform: 'instagram', postType: 'p', platformPostId: 'resolver_test_post_by_platform_identifiers_triple' }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const post = result.data.postByPlatformIdentifiers;
      assert.ok(post);
      assert.strictEqual(post.postId, matchingPost.id);
      assert.strictEqual(post.groupingReason, 'ROUNDUP');
      assert.strictEqual(post.extractedEventCount, 4);
      assert.strictEqual(post.platformPostId, 'resolver_test_post_by_platform_identifiers_triple');
      assert.strictEqual(post.postType, 'p');
      assert.strictEqual(post.account.id, profile.id);
    });

    await t.test('returns null for a non-matching triple', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetPostByPlatformIdentifiers($platform: String!, $postType: String!, $platformPostId: String!) {
              postByPlatformIdentifiers(platform: $platform, postType: $postType, platformPostId: $platformPostId) {
                postId
              }
            }
          `,
          variables: { platform: 'instagram', postType: 'p', platformPostId: 'resolver_test_post_by_platform_identifiers_does_not_exist' }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.postByPlatformIdentifiers, null);
    });

    await t.test('discriminates by platform: same postType+platformPostId, different platform resolves to a different post', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetPostByPlatformIdentifiers($platform: String!, $postType: String!, $platformPostId: String!) {
              postByPlatformIdentifiers(platform: $platform, postType: $postType, platformPostId: $platformPostId) {
                postId
              }
            }
          `,
          variables: { platform: 'tiktok', postType: 'p', platformPostId: 'resolver_test_post_by_platform_identifiers_triple' }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.ok(result.data.postByPlatformIdentifiers);
      assert.strictEqual(result.data.postByPlatformIdentifiers.postId, otherPlatformPost.id);
    });
  });

  await t.test('Event.publishedAt resolver (Story 1.6f)', async (t) => {
    let testProfile: any;
    let testPost: any;
    let testEvent: any;
    let noPostEvent: any;

    t.before(async () => {
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_profile_publishedat_1',
        platform: 'instagram',
        displayName: 'Resolver Test Profile PublishedAt',
        username: 'resolver_test_profile_publishedat_1',
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_post_publishedat_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_post_publishedat_1',
        content: 'This is a test post for publishedAt',
        publishedAt: new Date('2026-01-15T10:30:00.000Z'),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'Resolver Test Event PublishedAt',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();
      testEvent = ev;

      const [ev2] = await db.insert(events).values({
        eventName: 'Resolver Test Event No Post PublishedAt',
        location: 'Test location',
      }).returning();
      noPostEvent = ev2;
    });

    t.after(async () => {
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (noPostEvent) await db.delete(events).where(eq(events.id, noPostEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });

    await t.test('event(id) returns publishedAt as an ISO string for an event with a linked post', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventPublishedAt($id: ID!) {
              event(id: $id) {
                id
                publishedAt
              }
            }
          `,
          variables: { id: testEvent.id }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.event.publishedAt, '2026-01-15T10:30:00.000Z');
    });

    await t.test('eventBySlug(slug) returns publishedAt as an ISO string for an event with a linked post', async () => {
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlugPublishedAt($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                publishedAt
              }
            }
          `,
          variables: { slug: testEvent.slug }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.eventBySlug.publishedAt, '2026-01-15T10:30:00.000Z');
    });

    await t.test('event(id) / eventBySlug(slug) return null publishedAt for an event with no linked post', async () => {
      const responseById = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventPublishedAt($id: ID!) {
              event(id: $id) {
                id
                publishedAt
              }
            }
          `,
          variables: { id: noPostEvent.id }
        })
      });
      const resultById = await responseById.json();
      assert.ok(!resultById.errors, JSON.stringify(resultById.errors));
      assert.strictEqual(resultById.data.event.publishedAt, null);

      const responseBySlug = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlugPublishedAt($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                publishedAt
              }
            }
          `,
          variables: { slug: noPostEvent.slug }
        })
      });
      const resultBySlug = await responseBySlug.json();
      assert.ok(!resultBySlug.errors, JSON.stringify(resultBySlug.errors));
      assert.strictEqual(resultBySlug.data.eventBySlug.publishedAt, null);
    });
  });

  await t.test('Event.hashtags resolver (Story 1.6g)', async (t) => {
    let testProfile: any;
    let testPostWithHashtags: any;
    let testPostNoHashtags: any;
    let eventWithHashtags: any;
    let eventNoHashtags: any;
    let noPostEvent: any;

    t.before(async () => {
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'resolver_test_profile_hashtags_1',
        platform: 'instagram',
        displayName: 'Resolver Test Profile Hashtags',
        username: 'resolver_test_profile_hashtags_1',
      }).returning();
      testProfile = p;

      const [postWithHashtags] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_post_hashtags_1',
        originalPostUrl: 'https://instagram.com/p/resolver_test_post_hashtags_1',
        content: 'This is a test post for hashtags',
        publishedAt: new Date(),
        hashtags: ['frcc2026', 'jakartaevents'],
        isExtracted: true,
      }).returning();
      testPostWithHashtags = postWithHashtags;

      const [postNoHashtags] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/resolver_test_post_hashtags_2',
        originalPostUrl: 'https://instagram.com/p/resolver_test_post_hashtags_2',
        content: 'This is a test post with no hashtags',
        publishedAt: new Date(),
        hashtags: [],
        isExtracted: true,
      }).returning();
      testPostNoHashtags = postNoHashtags;

      const [ev1] = await db.insert(events).values({
        eventName: 'Resolver Test Event With Hashtags',
        postId: testPostWithHashtags.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();
      eventWithHashtags = ev1;

      const [ev2] = await db.insert(events).values({
        eventName: 'Resolver Test Event No Hashtags',
        postId: testPostNoHashtags.id,
        extractionOrdinal: 0,
        location: 'Test location',
      }).returning();
      eventNoHashtags = ev2;

      const [ev3] = await db.insert(events).values({
        eventName: 'Resolver Test Event No Linked Post Hashtags',
        location: 'Test location',
      }).returning();
      noPostEvent = ev3;
    });

    t.after(async () => {
      if (eventWithHashtags) await db.delete(events).where(eq(events.id, eventWithHashtags.id));
      if (eventNoHashtags) await db.delete(events).where(eq(events.id, eventNoHashtags.id));
      if (noPostEvent) await db.delete(events).where(eq(events.id, noPostEvent.id));
      if (testPostWithHashtags) await db.delete(posts).where(eq(posts.id, testPostWithHashtags.id));
      if (testPostNoHashtags) await db.delete(posts).where(eq(posts.id, testPostNoHashtags.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });

    await t.test('event(id) / eventBySlug(slug) return the raw hashtags array for an event with a linked post that has hashtags', async () => {
      const responseById = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventHashtags($id: ID!) {
              event(id: $id) {
                id
                hashtags
              }
            }
          `,
          variables: { id: eventWithHashtags.id }
        })
      });
      const resultById = await responseById.json();
      assert.ok(!resultById.errors, JSON.stringify(resultById.errors));
      assert.deepStrictEqual(resultById.data.event.hashtags, ['frcc2026', 'jakartaevents']);

      const responseBySlug = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlugHashtags($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                hashtags
              }
            }
          `,
          variables: { slug: eventWithHashtags.slug }
        })
      });
      const resultBySlug = await responseBySlug.json();
      assert.ok(!resultBySlug.errors, JSON.stringify(resultBySlug.errors));
      assert.deepStrictEqual(resultBySlug.data.eventBySlug.hashtags, ['frcc2026', 'jakartaevents']);
    });

    await t.test('event(id) / eventBySlug(slug) return an empty array for an event with a linked post that has no hashtags', async () => {
      const responseById = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventHashtags($id: ID!) {
              event(id: $id) {
                id
                hashtags
              }
            }
          `,
          variables: { id: eventNoHashtags.id }
        })
      });
      const resultById = await responseById.json();
      assert.ok(!resultById.errors, JSON.stringify(resultById.errors));
      assert.deepStrictEqual(resultById.data.event.hashtags, []);

      const responseBySlug = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlugHashtags($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                hashtags
              }
            }
          `,
          variables: { slug: eventNoHashtags.slug }
        })
      });
      const resultBySlug = await responseBySlug.json();
      assert.ok(!resultBySlug.errors, JSON.stringify(resultBySlug.errors));
      assert.deepStrictEqual(resultBySlug.data.eventBySlug.hashtags, []);
    });

    await t.test('event(id) / eventBySlug(slug) return null hashtags for an event with no linked post', async () => {
      const responseById = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventHashtags($id: ID!) {
              event(id: $id) {
                id
                hashtags
              }
            }
          `,
          variables: { id: noPostEvent.id }
        })
      });
      const resultById = await responseById.json();
      assert.ok(!resultById.errors, JSON.stringify(resultById.errors));
      assert.strictEqual(resultById.data.event.hashtags, null);

      const responseBySlug = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlugHashtags($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                hashtags
              }
            }
          `,
          variables: { slug: noPostEvent.slug }
        })
      });
      const resultBySlug = await responseBySlug.json();
      assert.ok(!resultBySlug.errors, JSON.stringify(resultBySlug.errors));
      assert.strictEqual(resultBySlug.data.eventBySlug.hashtags, null);
    });
  });

  await t.test('Event image serving and consent gates (Story 3.6h)', async (t) => {
    let testProfile: any;
    let testPost: any;
    let testEvent: any;

    // Use relative timestamps (delta from "now") so this test stays valid regardless of when
    // it runs — a hardcoded absolute date would drift into the past and change the expiry outcome.
    const expiredDate = new Date(Date.now() - 60 * 60 * 1000); // 1 hour ago (expired)
    const futureDate = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now (still valid)
    
    t.after(async () => {
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));
    });

    await t.test('Case 1: account isImageStorageOptedIn: false and expired original -> resolves null (AC3)', async () => {
      const uId = crypto.randomUUID();
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'consent_acc_1_' + uId,
        platform: 'instagram',
        displayName: 'Non-Opted-In Profile',
        username: 'consent_acc_1_' + uId,
        isImageStorageOptedIn: false,
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/consent_post_1_' + uId,
        originalPostUrl: 'https://instagram.com/p/consent_post_1_' + uId,
        content: 'Original Caption',
        imageUrl: 'https://instagram.com/p/original_img_1.png',
        durableImageUrl: 'https://cdn.test.com/posts/durable_img_1.png',
        imageUrlExpiresAt: expiredDate,
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'Consent Test Event 1',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
        slug: 'consent-test-event-1-' + uId,
      }).returning();
      testEvent = ev;

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlug($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                eventName
                imageUrl
                durableImageUrl
              }
            }
          `,
          variables: { slug: testEvent.slug }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.eventBySlug.imageUrl, null, 'Should return null for non-opted-in expired event');
      assert.strictEqual(result.data.eventBySlug.durableImageUrl, 'https://cdn.test.com/posts/durable_img_1.png');
    });

    await t.test('Case 2: account isImageStorageOptedIn: true and expired original -> resolves durableImageUrl (AC4)', async () => {
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));

      const uId = crypto.randomUUID();
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'consent_acc_2_' + uId,
        platform: 'instagram',
        displayName: 'Opted-In Profile',
        username: 'consent_acc_2_' + uId,
        isImageStorageOptedIn: true,
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/consent_post_2_' + uId,
        originalPostUrl: 'https://instagram.com/p/consent_post_2_' + uId,
        content: 'Original Caption',
        imageUrl: 'https://instagram.com/p/original_img_2.png',
        durableImageUrl: 'https://cdn.test.com/posts/durable_img_2.png',
        imageUrlExpiresAt: expiredDate,
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'Consent Test Event 2',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
        slug: 'consent-test-event-2-' + uId,
      }).returning();
      testEvent = ev;

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlug($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                eventName
                imageUrl
                durableImageUrl
              }
            }
          `,
          variables: { slug: testEvent.slug }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.eventBySlug.imageUrl, 'https://cdn.test.com/posts/durable_img_2.png', 'Should return durableImageUrl for opted-in expired event');
    });

    await t.test('Case 3: account isImageStorageOptedIn: false and still-valid original -> resolves original imageUrl (AC5)', async () => {
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));

      const uId = crypto.randomUUID();
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'consent_acc_3_' + uId,
        platform: 'instagram',
        displayName: 'Non-Opted-In Profile',
        username: 'consent_acc_3_' + uId,
        isImageStorageOptedIn: false,
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/consent_post_3_' + uId,
        originalPostUrl: 'https://instagram.com/p/consent_post_3_' + uId,
        content: 'Original Caption',
        imageUrl: 'https://instagram.com/p/original_img_3.png',
        durableImageUrl: 'https://cdn.test.com/posts/durable_img_3.png',
        imageUrlExpiresAt: futureDate,
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'Consent Test Event 3',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
        slug: 'consent-test-event-3-' + uId,
      }).returning();
      testEvent = ev;

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlug($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                eventName
                imageUrl
                durableImageUrl
              }
            }
          `,
          variables: { slug: testEvent.slug }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.eventBySlug.imageUrl, 'https://instagram.com/p/original_img_3.png', 'Should return original imageUrl for non-opted-in still-valid event');
    });

    await t.test('Case 4: account isImageStorageOptedIn: false, expired original, durableImageUrl null, durableThumbnailUrl present -> resolves durableThumbnailUrl (Story 3.6n2 AC2/AC3)', async () => {
      if (testEvent) await db.delete(events).where(eq(events.id, testEvent.id));
      if (testPost) await db.delete(posts).where(eq(posts.id, testPost.id));
      if (testProfile) await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id));

      const uId = crypto.randomUUID();
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'consent_acc_4_' + uId,
        platform: 'instagram',
        displayName: 'Non-Opted-In Profile (thumbnail only)',
        username: 'consent_acc_4_' + uId,
        isImageStorageOptedIn: false,
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/consent_post_4_' + uId,
        originalPostUrl: 'https://instagram.com/p/consent_post_4_' + uId,
        content: 'Original Caption',
        imageUrl: 'https://instagram.com/p/original_img_4.png',
        durableImageUrl: null,
        durableThumbnailUrl: 'https://cdn.test.com/posts/durable_thumbnail_4.png',
        imageUrlExpiresAt: expiredDate,
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'Consent Test Event 4',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
        slug: 'consent-test-event-4-' + uId,
      }).returning();
      testEvent = ev;

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlug($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                eventName
                imageUrl
                durableImageUrl
                durableThumbnailUrl
              }
            }
          `,
          variables: { slug: testEvent.slug }
        })
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.eventBySlug.durableThumbnailUrl, 'https://cdn.test.com/posts/durable_thumbnail_4.png', 'durableThumbnailUrl should resolve the raw stored value (AC1/AC2)');
      assert.strictEqual(result.data.eventBySlug.imageUrl, 'https://cdn.test.com/posts/durable_thumbnail_4.png', 'imageUrl should resolve to the thumbnail when not opted-in, original expired, and no durableImageUrl (AC3 new branch)');
      assert.strictEqual(result.data.eventBySlug.durableImageUrl, null, 'durableImageUrl remains null -- only the thumbnail fills the gap');
    });
  });

  await t.test('Event.instagramEmbed resolver (Story 3.7e)', async (t) => {
    let testProfile: any;
    let testPost: any;
    let testEvent: any;

    const fetchMock = mock.method(globalThis, 'fetch', async (): Promise<{ ok: boolean; json: () => Promise<any> }> => ({
      ok: true,
      json: async () => ({ html: '<blockquote>embed</blockquote>' }),
    }));

    const cleanup = async () => {
      if (testEvent) { await db.delete(events).where(eq(events.id, testEvent.id)); testEvent = undefined; }
      if (testPost) { await db.delete(instagramOembedCache).where(eq(instagramOembedCache.postUrl, testPost.originalPostUrl)); await db.delete(posts).where(eq(posts.id, testPost.id)); testPost = undefined; }
      if (testProfile) { await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id)); testProfile = undefined; }
    };

    t.afterEach(async () => {
      fetchMock.mock.resetCalls();
      fetchMock.mock.mockImplementation(async () => ({
        ok: true,
        json: async () => ({ html: '<blockquote>embed</blockquote>' }),
      }));
      await cleanup();
    });

    t.after(() => {
      mock.restoreAll();
    });

    async function seedEventWithPost(opts: { isImageStorageOptedIn: boolean; durableImageUrl?: string | null }) {
      const uId = crypto.randomUUID();
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'ig_embed_acc_' + uId,
        platform: 'instagram',
        displayName: 'IG Embed Test Profile',
        username: 'ig_embed_acc_' + uId,
        isImageStorageOptedIn: opts.isImageStorageOptedIn,
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/ig_embed_post_' + uId,
        originalPostUrl: 'https://instagram.com/p/ig_embed_post_' + uId,
        content: 'IG Embed Caption',
        durableImageUrl: opts.durableImageUrl ?? null,
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const [ev] = await db.insert(events).values({
        eventName: 'IG Embed Test Event',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
        slug: 'ig-embed-test-event-' + uId,
      }).returning();
      testEvent = ev;

      return testEvent.slug;
    }

    const instagramEmbedQuery = `
      query GetEventBySlug($slug: String!) {
        eventBySlug(slug: $slug) {
          id
          instagramEmbed {
            status
            html
            durableImageUrl
          }
        }
      }
    `;

    await t.test('adapter AVAILABLE -> AVAILABLE shape with html', async () => {
      const slug = await seedEventWithPost({ isImageStorageOptedIn: false });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedQuery, variables: { slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.eventBySlug.instagramEmbed, {
        status: 'AVAILABLE',
        html: '<blockquote>embed</blockquote>',
        durableImageUrl: null,
      });
    });

    await t.test('adapter UNAVAILABLE + not opted-in -> durableImageUrl null', async () => {
      fetchMock.mock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }));
      const slug = await seedEventWithPost({ isImageStorageOptedIn: false, durableImageUrl: 'https://cdn.test.com/ig_embed_durable.png' });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedQuery, variables: { slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.eventBySlug.instagramEmbed, {
        status: 'UNAVAILABLE',
        html: null,
        durableImageUrl: null,
      });
    });

    await t.test('adapter UNAVAILABLE + opted-in + durable URL present -> fallback shape', async () => {
      fetchMock.mock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }));
      const slug = await seedEventWithPost({ isImageStorageOptedIn: true, durableImageUrl: 'https://cdn.test.com/ig_embed_durable.png' });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedQuery, variables: { slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.eventBySlug.instagramEmbed, {
        status: 'UNAVAILABLE',
        html: null,
        durableImageUrl: 'https://cdn.test.com/ig_embed_durable.png',
      });
    });

    await t.test('no linked post -> instagramEmbed resolves null, adapter never called', async () => {
      const uId = crypto.randomUUID();
      const [ev] = await db.insert(events).values({
        eventName: 'IG Embed No-Post Event',
        location: 'Test location',
        slug: 'ig-embed-no-post-event-' + uId,
      }).returning();
      testEvent = ev;

      fetchMock.mock.resetCalls();
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedQuery, variables: { slug: testEvent.slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.strictEqual(result.data.eventBySlug.instagramEmbed, null);
      assert.equal(fetchMock.mock.calls.length, 0);
    });

    await t.test('AC4 regression: query omitting instagramEmbed never invokes the adapter', async () => {
      const slug = await seedEventWithPost({ isImageStorageOptedIn: false });

      fetchMock.mock.resetCalls();
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query GetEventBySlug($slug: String!) {
              eventBySlug(slug: $slug) {
                id
                eventName
              }
            }
          `,
          variables: { slug },
        }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.equal(fetchMock.mock.calls.length, 0, 'resolveInstagramOEmbed (and thus fetch) must not be called when instagramEmbed is not selected');
    });
  });

  await t.test('Query.instagramEmbedBySlug resolver (Story 3.7h)', async (t) => {
    let testProfile: any;
    let testPost: any;
    let testEvent: any;
    let lastPermalink: string | undefined;

    const fetchMock = mock.method(globalThis, 'fetch', async (): Promise<{ ok: boolean; json: () => Promise<any> }> => ({
      ok: true,
      json: async () => ({ html: '<blockquote>embed</blockquote>' }),
    }));

    const cleanup = async () => {
      if (testEvent) { await db.delete(events).where(eq(events.id, testEvent.id)); testEvent = undefined; }
      if (testPost) { await db.delete(posts).where(eq(posts.id, testPost.id)); testPost = undefined; }
      if (testProfile) { await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, testProfile.id)); testProfile = undefined; }
      if (lastPermalink) { await db.delete(instagramOembedCache).where(eq(instagramOembedCache.postUrl, lastPermalink)); lastPermalink = undefined; }
    };

    t.afterEach(async () => {
      fetchMock.mock.resetCalls();
      fetchMock.mock.mockImplementation(async () => ({
        ok: true,
        json: async () => ({ html: '<blockquote>embed</blockquote>' }),
      }));
      await cleanup();
    });

    t.after(() => {
      mock.restoreAll();
    });

    // Seeds an event whose slug is the new platform-prefixed form (`ig_p_<uId>`) directly, not
    // via ingestion, so the resolver has a real `platformPostId` to round-trip through
    // `resolveInstagramOEmbed`'s mocked `fetch`. Also tracks the exact permalink the resolver
    // will build (`buildInstagramPermalink('p', uId)`) so the test can assert the AVAILABLE path
    // never queries the DB-backed opt-in/durable-image fallback data for it.
    async function seedEventWithPlatformPrefixedSlug(opts: { isImageStorageOptedIn: boolean; durableImageUrl?: string | null }) {
      const uId = crypto.randomUUID().replace(/-/g, '');
      const [p] = await db.insert(socialMediaAccountProfiles).values({
        accountId: 'ig_byslug_acc_' + uId,
        platform: 'instagram',
        displayName: 'IG By-Slug Test Profile',
        username: 'ig_byslug_acc_' + uId,
        isImageStorageOptedIn: opts.isImageStorageOptedIn,
      }).returning();
      testProfile = p;

      const [post] = await db.insert(posts).values({
        accountId: testProfile.id,
        platform: 'instagram',
        postUrl: 'https://instagram.com/p/ig_byslug_post_' + uId,
        originalPostUrl: 'https://instagram.com/p/ig_byslug_post_' + uId,
        content: 'IG By-Slug Caption',
        durableImageUrl: opts.durableImageUrl ?? null,
        publishedAt: new Date(),
        isExtracted: true,
      }).returning();
      testPost = post;

      const slug = `ig_p_${uId}`;
      const [ev] = await db.insert(events).values({
        eventName: 'IG By-Slug Test Event',
        postId: testPost.id,
        extractionOrdinal: 0,
        location: 'Test location',
        slug,
      }).returning();
      testEvent = ev;

      lastPermalink = `https://www.instagram.com/p/${uId}/`;

      return slug;
    }

    const instagramEmbedBySlugQuery = `
      query GetInstagramEmbedBySlug($slug: String!) {
        instagramEmbedBySlug(slug: $slug) {
          status
          html
          durableImageUrl
        }
      }
    `;

    await t.test('adapter AVAILABLE -> lookup-free AVAILABLE shape with html', async () => {
      // isImageStorageOptedIn: true + a durable URL would produce a *different* UNAVAILABLE
      // shape if the posts/account join ran -- seeding it this way and still getting the
      // AVAILABLE shape back proves the join never executed on this branch (AC3).
      const slug = await seedEventWithPlatformPrefixedSlug({
        isImageStorageOptedIn: true,
        durableImageUrl: 'https://cdn.test.com/ig_byslug_durable.png',
      });

      const dbSelectSpy = mock.method(db, 'select');
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedBySlugQuery, variables: { slug } }),
      });
      dbSelectSpy.mock.restore();

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.instagramEmbedBySlug, {
        status: 'AVAILABLE',
        html: '<blockquote>embed</blockquote>',
        durableImageUrl: null,
      });
      assert.equal(dbSelectSpy.mock.calls.length, 0, 'the posts/account fallback join must never run on the AVAILABLE path');
    });

    await t.test('adapter UNAVAILABLE + not opted-in -> durableImageUrl null', async () => {
      fetchMock.mock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }));
      const slug = await seedEventWithPlatformPrefixedSlug({ isImageStorageOptedIn: false });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedBySlugQuery, variables: { slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.instagramEmbedBySlug, {
        status: 'UNAVAILABLE',
        html: null,
        durableImageUrl: null,
      });
    });

    await t.test('adapter UNAVAILABLE + opted-in + durable URL present -> fallback shape', async () => {
      fetchMock.mock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }));
      const slug = await seedEventWithPlatformPrefixedSlug({
        isImageStorageOptedIn: true,
        durableImageUrl: 'https://cdn.test.com/ig_byslug_durable.png',
      });

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedBySlugQuery, variables: { slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.instagramEmbedBySlug, {
        status: 'UNAVAILABLE',
        html: null,
        durableImageUrl: 'https://cdn.test.com/ig_byslug_durable.png',
      });
    });

    await t.test('legacy hex slug -> NOT_RESOLVABLE_FROM_SLUG, adapter never invoked', async () => {
      const uId = crypto.randomUUID();
      const hexSlug = crypto.randomBytes(6).toString('hex');
      const [ev] = await db.insert(events).values({
        eventName: 'Legacy Hex Slug Event ' + uId,
        location: 'Test location',
        slug: hexSlug,
      }).returning();
      testEvent = ev;

      fetchMock.mock.resetCalls();
      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedBySlugQuery, variables: { slug: hexSlug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.instagramEmbedBySlug, {
        status: 'NOT_RESOLVABLE_FROM_SLUG',
        html: null,
        durableImageUrl: null,
      });
      assert.equal(fetchMock.mock.calls.length, 0, 'resolveInstagramOEmbed (and thus fetch) must not be called for a non-resolvable slug');
    });

    await t.test('well-formed slug with no linked post -> UNAVAILABLE, no throw', async () => {
      fetchMock.mock.mockImplementation(async () => ({ ok: false, json: async () => ({}) }));
      const uId = crypto.randomUUID().replace(/-/g, '');
      const slug = `ig_p_${uId}`;
      const [ev] = await db.insert(events).values({
        eventName: 'IG By-Slug No-Post Event',
        location: 'Test location',
        slug,
      }).returning();
      testEvent = ev;
      lastPermalink = `https://www.instagram.com/p/${uId}/`;

      const response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: instagramEmbedBySlugQuery, variables: { slug } }),
      });

      const result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      assert.deepStrictEqual(result.data.instagramEmbedBySlug, {
        status: 'UNAVAILABLE',
        html: null,
        durableImageUrl: null,
      });
    });
  });

  await t.test('events - includeMyArchived opt-in bypass (Story 4.8)', async () => {
    // Use freshly-generated IDs rather than fixed literals: other suites grab
    // "the first N users" via an unfiltered `select ... limit N`, so a fixed,
    // well-known ID can get picked up by unrelated tests and accumulate FK
    // references (account votes, widgets, ...) that block deleting it here.
    const userId = crypto.randomUUID();
    const otherUserId = crypto.randomUUID();

    // Still clean up defensively in case a prior interrupted run left rows behind.
    await db.delete(accountVotes).where(inArray(accountVotes.userId, [userId, otherUserId]));
    await db.delete(users).where(inArray(users.id, [userId, otherUserId]));
    await db.insert(users).values([
      { id: userId, email: 'user@test.com', role: 'user' },
      { id: otherUserId, email: 'other@test.com', role: 'user' }
    ]);

    // Seed a soft-deleted event that userId favorited
    const softDeletedEventId = 'ea111111-1111-1111-1111-ea1111111111';
    const activeEventId = 'ea222222-2222-2222-2222-ea2222222222';
    const pastEventId = 'ea333333-3333-3333-3333-ea3333333333';

    await db.delete(events).where(inArray(events.id, [softDeletedEventId, activeEventId, pastEventId]));
    await db.insert(events).values([
      { id: softDeletedEventId, eventName: 'Archived Soft-deleted Event', slug: 'archived-soft-deleted-event', deletedAt: new Date(), location: 'Test Location' },
      { id: activeEventId, eventName: 'Normal Active Event', slug: 'normal-active-event', location: 'Test Location' },
      { id: pastEventId, eventName: 'Expired Past Event', slug: 'expired-past-event', location: 'Test Location' }
    ]);

    // Seed schedules (expired schedule for pastEventId, main schedules for others)
    await db.delete(schedules).where(inArray(schedules.eventId, [softDeletedEventId, activeEventId, pastEventId]));
    await db.insert(schedules).values([
      { id: '11111111-1111-1111-1111-111111111111', eventId: softDeletedEventId, isMainSchedule: true, eventStartDate: '2026-08-30' },
      { id: '22222222-2222-2222-2222-222222222222', eventId: activeEventId, isMainSchedule: true, eventStartDate: '2026-08-30' },
      { id: '33333333-3333-3333-3333-333333333333', eventId: pastEventId, isMainSchedule: true, eventStartDate: '1970-01-01' } // definitely past
    ]);

    // Seed favorites (userId favorites softDeletedEventId and pastEventId)
    await db.delete(favorites).where(inArray(favorites.eventId, [softDeletedEventId, pastEventId]));
    await db.insert(favorites).values([
      { id: '44444444-4444-4444-4444-444444444444', userId, eventId: softDeletedEventId },
      { id: '55555555-5555-5555-5555-555555555555', userId, eventId: pastEventId }
    ]);

    try {
      // Test 1: Unauthenticated request throws UNAUTHORIZED / UNAUTHENTICATED
      mockUser = null;
      const res1 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(includeMyArchived: true) {
                items { id }
              }
            }
          `
        })
      });
      const result1 = await res1.json();
      assert.ok(result1.errors);
      assert.strictEqual(result1.errors[0].extensions?.code, 'UNAUTHENTICATED');

      // Test 2: Authenticated request returns archived/hidden events where there is a personal connection
      mockUser = { userId, role: 'user' };
      const res2 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(includeMyArchived: true) {
                items {
                  id
                  eventName
                  deletedAt
                  isExpiredForCurrentUser
                }
              }
            }
          `
        })
      });
      const result2 = await res2.json();
      assert.ok(!result2.errors, JSON.stringify(result2.errors));
      const items2 = result2.data.events.items;
      // Should contain softDeletedEventId and pastEventId, but NOT activeEventId (no hidden rule applies to activeEventId)
      const itemIds = items2.map((item: any) => item.id);
      assert.ok(itemIds.includes(softDeletedEventId));
      assert.ok(itemIds.includes(pastEventId));
      assert.ok(!itemIds.includes(activeEventId));

      const pastItem = items2.find((i: any) => i.id === pastEventId);
      assert.strictEqual(pastItem.isExpiredForCurrentUser, true);

      // Test 3: Other user gets nothing or only their own (otherUserId hasn't favorited pastEventId, and soft-deleted is only visible to owners/connections)
      mockUser = { userId: otherUserId, role: 'user' };
      const res3 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              events(includeMyArchived: true) {
                items { id }
              }
            }
          `
        })
      });
      const result3 = await res3.json();
      assert.ok(!result3.errors);
      const itemIds3 = result3.data.events.items.map((item: any) => item.id);
      assert.ok(!itemIds3.includes(pastEventId));

      // Test 4: Singular Query.event and Query.eventBySlug owner-scoped bypass on soft-deleted
      // Case A: Owner (with personal connection) gets the soft-deleted event details when includeMyArchived: true
      mockUser = { userId, role: 'user' };
      const res4 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              event(id: "${softDeletedEventId}", includeMyArchived: true) {
                id
                eventName
              }
            }
          `
        })
      });
      const result4 = await res4.json();
      assert.ok(!result4.errors);
      assert.strictEqual(result4.data.event?.id, softDeletedEventId);

      // Case B: Non-owner gets null/not found for includeMyArchived: true on soft-deleted
      mockUser = { userId: otherUserId, role: 'user' };
      const res5 = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              event(id: "${softDeletedEventId}", includeMyArchived: true) {
                id
              }
            }
          `
        })
      });
      const result5 = await res5.json();
      assert.ok(!result5.errors);
      assert.strictEqual(result5.data.event, null);

    } finally {
      // Clean up
      await db.delete(favorites).where(inArray(favorites.eventId, [softDeletedEventId, pastEventId]));
      await db.delete(schedules).where(inArray(schedules.eventId, [softDeletedEventId, activeEventId, pastEventId]));
      await db.delete(events).where(inArray(events.id, [softDeletedEventId, activeEventId, pastEventId]));
      await db.delete(accountVotes).where(inArray(accountVotes.userId, [userId, otherUserId]));
      await db.delete(users).where(inArray(users.id, [userId, otherUserId]));
    }
  });

  await t.test('events - Query.event/Query.eventBySlug includeMyArchived personal connection via a coauthor-only subscription (Story 3.18, AC4)', async () => {
    const coauthorUserId = crypto.randomUUID();
    const unrelatedUserId = crypto.randomUUID();

    await db.delete(users).where(inArray(users.id, [coauthorUserId, unrelatedUserId]));
    await db.insert(users).values([
      { id: coauthorUserId, email: 'coauthor-conn@test.com', role: 'user' },
      { id: unrelatedUserId, email: 'unrelated-conn@test.com', role: 'user' },
    ]);

    const suffix = Date.now();

    const [publisherProfile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: 'acc-conn-publisher-' + suffix,
      username: 'conn_publisher_' + suffix,
      displayName: 'Conn Publisher',
    }).returning();

    const [coauthorProfile] = await db.insert(socialMediaAccountProfiles).values({
      platform: 'instagram',
      accountId: 'acc-conn-coauthor-' + suffix,
      username: 'conn_coauthor_' + suffix,
      displayName: 'Conn Coauthor',
    }).returning();

    // Primary post's bare posts.accountId is the publisher (account X) -- NOT the coauthor
    // (account Y) the test user is subscribed to. Only a COAUTHOR association row names Y.
    const [post] = await db.insert(posts).values({
      accountId: publisherProfile.id,
      platform: 'instagram',
      postUrl: 'https://instagram.com/p/conn-archived-' + suffix,
      publishedAt: new Date('2026-01-01T00:00:00Z'),
    }).returning();

    const [association] = await db.insert(postAccountAssociations).values({
      postId: post.id,
      accountId: coauthorProfile.id,
      role: 'COAUTHOR',
    }).returning();

    const eventId = crypto.randomUUID();
    const eventSlug = 'conn-archived-event-' + suffix;
    await db.insert(events).values({
      id: eventId,
      eventName: 'Coauthor Connection Archived Event',
      slug: eventSlug,
      location: 'Test Location',
      postId: post.id,
      extractionOrdinal: 0,
      deletedAt: new Date(), // moderator-archived
    });
    await db.insert(eventPosts).values({ eventId, postId: post.id, extractionOrdinal: 0 });

    const [sub] = await db.insert(subscriptions).values({
      userId: coauthorUserId,
      accountId: coauthorProfile.id,
    }).returning();

    try {
      // The coauthor-only subscriber sees the archived event via Query.event...
      mockUser = { userId: coauthorUserId, role: 'user' };
      const resEvent = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              event(id: "${eventId}", includeMyArchived: true) {
                id
                eventName
              }
            }
          `
        })
      });
      const resultEvent = await resEvent.json();
      assert.ok(!resultEvent.errors, JSON.stringify(resultEvent.errors));
      assert.strictEqual(resultEvent.data.event?.id, eventId);

      // ...and via Query.eventBySlug.
      const resSlug = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              eventBySlug(slug: "${eventSlug}", includeMyArchived: true) {
                id
                eventName
              }
            }
          `
        })
      });
      const resultSlug = await resSlug.json();
      assert.ok(!resultSlug.errors, JSON.stringify(resultSlug.errors));
      assert.strictEqual(resultSlug.data.eventBySlug?.id, eventId);

      // An unrelated third user (no subscription to the publisher or the coauthor) still gets
      // null/not-found for both queries -- unaffected by the fix.
      mockUser = { userId: unrelatedUserId, role: 'user' };
      const resEventUnrelated = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              event(id: "${eventId}", includeMyArchived: true) {
                id
              }
            }
          `
        })
      });
      const resultEventUnrelated = await resEventUnrelated.json();
      assert.ok(!resultEventUnrelated.errors, JSON.stringify(resultEventUnrelated.errors));
      assert.strictEqual(resultEventUnrelated.data.event, null);

      const resSlugUnrelated = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query {
              eventBySlug(slug: "${eventSlug}", includeMyArchived: true) {
                id
              }
            }
          `
        })
      });
      const resultSlugUnrelated = await resSlugUnrelated.json();
      assert.ok(!resultSlugUnrelated.errors, JSON.stringify(resultSlugUnrelated.errors));
      assert.strictEqual(resultSlugUnrelated.data.eventBySlug, null);
    } finally {
      await db.delete(subscriptions).where(eq(subscriptions.id, sub.id));
      await db.delete(eventPosts).where(eq(eventPosts.eventId, eventId));
      await db.delete(events).where(eq(events.id, eventId));
      await db.delete(postAccountAssociations).where(eq(postAccountAssociations.id, association.id));
      await db.delete(posts).where(eq(posts.id, post.id));
      await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [publisherProfile.id, coauthorProfile.id]));
      await db.delete(users).where(inArray(users.id, [coauthorUserId, unrelatedUserId]));
    }
  });
});

test('Story 4.4a - Soft Delete and Moderator Mutations integration', async (t) => {
  // Real users for role-gating checks (getOrCreateUserSettings requires a real users.id FK)
  const [regularTestUser] = await db.insert(users).values({
    email: `soft-delete-regular-${Date.now()}@test.com`,
    role: 'user',
  }).returning();

  const [moderatorTestUser] = await db.insert(users).values({
    email: `soft-delete-moderator-${Date.now()}@test.com`,
    role: 'moderator',
  }).returning();

  // Let's seed an active event and a soft-deleted event
  const [activeEvent] = await db.insert(events).values({
    eventName: '4.4a Active Event',
    location: 'Active City',
  }).returning();

  const [deletedEvent] = await db.insert(events).values({
    eventName: '4.4a Soft Deleted Event',
    location: 'Deleted City',
    deletedAt: new Date(),
  }).returning();

  // Use a date relative to "now" so this stays within the default past-event
  // visibility window (Story 2.7) regardless of when the test suite runs.
  const upcomingScheduleDate = (() => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().split('T')[0];
  })();

  // Create a schedule for each so that they are sortable / queryable without crashes
  await db.insert(schedules).values([
    { eventId: activeEvent.id, eventStartDate: upcomingScheduleDate, isMainSchedule: true },
    { eventId: deletedEvent.id, eventStartDate: upcomingScheduleDate, isMainSchedule: true },
  ]);

  t.after(async () => {
    // Cleanup
    await db.delete(schedules).where(inArray(schedules.eventId, [activeEvent.id, deletedEvent.id]));
    await db.delete(events).where(inArray(events.id, [activeEvent.id, deletedEvent.id]));
    await db.delete(users).where(inArray(users.id, [regularTestUser.id, moderatorTestUser.id]));
  });

  await t.test('events - default query excludes soft-deleted events', async () => {
    mockUser = null;
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(limit: 100) {
              items { id eventName }
            }
          }
        `
      })
    });
    const result = await response.json();
    assert.ok(!result.errors, 'Should have no errors');
    const items = result.data.events.items;
    const foundDeleted = items.some((item: any) => item.id === deletedEvent.id);
    const foundActive = items.some((item: any) => item.id === activeEvent.id);
    assert.strictEqual(foundDeleted, false, 'Soft-deleted event should be excluded');
    assert.strictEqual(foundActive, true, 'Active event should be included');
  });

  await t.test('events - includeSoftDeleted: true auth/role gating', async () => {
    // Unauthenticated
    mockUser = null;
    let response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(includeSoftDeleted: true) {
              items { id }
            }
          }
        `
      })
    });
    let result = await response.json();
    assert.ok(result.errors, 'Should fail without auth');
    assert.strictEqual(result.errors[0].extensions?.code, 'UNAUTHENTICATED');

    // Authenticated regular user
    mockUser = { userId: regularTestUser.id, role: regularTestUser.role };
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(includeSoftDeleted: true) {
              items { id }
            }
          }
        `
      })
    });
    result = await response.json();
    assert.ok(result.errors, 'Should fail for non-moderator');
    assert.strictEqual(result.errors[0].extensions?.code, 'FORBIDDEN');

    // Authenticated moderator
    mockUser = { userId: moderatorTestUser.id, role: moderatorTestUser.role };
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            events(includeSoftDeleted: true) {
              items { id }
            }
          }
        `
      })
    });
    result = await response.json();
    assert.ok(!result.errors, 'Should succeed for moderator');
    const items = result.data.events.items;
    const foundDeleted = items.some((item: any) => item.id === deletedEvent.id);
    const foundActive = items.some((item: any) => item.id === activeEvent.id);
    assert.strictEqual(foundDeleted, true, 'Soft-deleted event should be included');
    assert.strictEqual(foundActive, true, 'Active event should be included');
  });

  await t.test('event(id) / eventBySlug(slug) returns null for soft-deleted event', async () => {
    mockUser = null;
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query GetEvent($id: ID!, $slug: String!) {
            event(id: $id) { id }
            eventBySlug(slug: $slug) { id }
          }
        `,
        variables: { id: deletedEvent.id, slug: deletedEvent.slug }
      })
    });
    const result = await response.json();
    assert.ok(!result.errors);
    assert.strictEqual(result.data.event, null);
    assert.strictEqual(result.data.eventBySlug, null);
  });

  await t.test('restoreEvent mutation - full transition state machine', async () => {
    // Unauthenticated
    mockUser = null;
    let response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "${deletedEvent.id}", action: RESTORE) { id }
          }
        `
      })
    });
    let result = await response.json();
    assert.strictEqual(result.errors?.[0].extensions?.code, 'UNAUTHENTICATED');

    // regular user
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'user' };
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "${deletedEvent.id}", action: RESTORE) { id }
          }
        `
      })
    });
    result = await response.json();
    assert.strictEqual(result.errors?.[0].extensions?.code, 'FORBIDDEN');

    // Moderator - NOT_FOUND
    mockUser = { userId: '00000000-0000-0000-0000-000000000004', role: 'moderator' };
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "00000000-0000-0000-0000-000000000000", action: RESTORE) { id }
          }
        `
      })
    });
    result = await response.json();
    assert.strictEqual(result.errors?.[0].extensions?.code, 'NOT_FOUND');

    // Moderator - INVALID_STATE_TRANSITION (RESTORE on already active event)
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "${activeEvent.id}", action: RESTORE) { id }
          }
        `
      })
    });
    result = await response.json();
    assert.strictEqual(result.errors?.[0].extensions?.code, 'INVALID_STATE_TRANSITION');

    // Moderator - RESTORE on soft-deleted event
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "${deletedEvent.id}", action: RESTORE) { id eventName }
          }
        `
      })
    });
    result = await response.json();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.restoreEvent.eventName, '4.4a Soft Deleted Event');

    // Verify it is active now
    const [restoredRows] = await db.select().from(events).where(eq(events.id, deletedEvent.id));
    assert.strictEqual(restoredRows.deletedAt, null);

    // Moderator - DELETE (soft delete) on now-active event
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "${deletedEvent.id}", action: DELETE) { id }
          }
        `
      })
    });
    result = await response.json();
    assert.ok(!result.errors);

    const [softDeletedRows] = await db.select().from(events).where(eq(events.id, deletedEvent.id));
    assert.ok(softDeletedRows.deletedAt !== null);

    // Moderator - INVALID_STATE_TRANSITION (DELETE on already soft-deleted event)
    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            restoreEvent(id: "${deletedEvent.id}", action: DELETE) { id }
          }
        `
      })
    });
    result = await response.json();
    assert.strictEqual(result.errors?.[0].extensions?.code, 'INVALID_STATE_TRANSITION');
  });

  await t.test('deleteEventPermanently mutation and cascade proof', async () => {
    // Create a temp user to satisfy FK
    const [tempUser] = await db.insert(users).values({
      email: `temp-cascade-reporter-${Date.now()}@test.com`,
      role: 'user',
    }).returning();

    // Create an event, a schedule, and a report on it
    const [tempEvent] = await db.insert(events).values({
      eventName: '4.4a Temp Cascade Event',
      location: 'Cascade City',
    }).returning();

    const [tempSchedule] = await db.insert(schedules).values({
      eventId: tempEvent.id,
      eventStartDate: '2026-08-15',
    }).returning();

    const [tempReport] = await db.insert(reports).values({
      eventId: tempEvent.id,
      reporterUserId: tempUser.id,
      reason: 'cancelled',
      status: 'pending',
    }).returning();

    mockUser = { userId: '00000000-0000-0000-0000-000000000002', role: 'moderator' };

    // Execute hard delete
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            deleteEventPermanently(id: "${tempEvent.id}")
          }
        `
      })
    });
    const result = await response.json();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.deleteEventPermanently, true);

    // Verify event is completely gone
    const eventRows = await db.select().from(events).where(eq(events.id, tempEvent.id));
    assert.strictEqual(eventRows.length, 0);

    // Verify schedule cascades
    const scheduleRows = await db.select().from(schedules).where(eq(schedules.id, tempSchedule.id));
    assert.strictEqual(scheduleRows.length, 0);

    // Verify report cascades
    const reportRows = await db.select().from(reports).where(eq(reports.id, tempReport.id));
    assert.strictEqual(reportRows.length, 0);

    // Clean up temp user
    await db.delete(users).where(eq(users.id, tempUser.id));
  });
});

test('queryUnprocessedPayloads resolver integration via Yoga', async (t) => {
  await t.test('serializes lowercase-stored context.source back to the uppercase enum', async () => {
    const [payload] = await db.insert(unprocessedScraperPayloads).values({
      rawPayload: { content: 'test' },
      validationError: [{ keyword: 'required', message: 'field required' }],
      context: {
        source: 'apify',
        scraperVendor: 'instagram',
        accountId: null,
        postUrl: 'https://example.com/post',
        timestamp: new Date().toISOString(),
        parserVersion: '3.4g',
      },
    }).returning();

    mockUser = { userId: '00000000-0000-0000-0000-000000000005', role: 'moderator' };

    // Not using filters.source here: it goes through a separate context->>'source' raw SQL
    // comparison that returns no matches regardless of enum casing (pre-existing, unrelated bug).
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            queryUnprocessedPayloads(first: 5) {
              edges {
                node {
                  id
                  context { source }
                }
              }
            }
          }
        `
      })
    });

    const result = await response.json();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    const node = result.data.queryUnprocessedPayloads.edges.find((e: any) => e.node.id === payload.id)?.node;
    assert.ok(node, 'inserted payload should be present in the result set');
    assert.strictEqual(node.context.source, 'APIFY');

    await db.delete(unprocessedScraperPayloads).where(eq(unprocessedScraperPayloads.id, payload.id));
  });
});


test('setImageStorageOptIn and queryModeratorAccountProfiles integration tests', async (t) => {
  let seededAccount: any;
  let seededPost: any;

  t.before(async () => {
    const [acc] = await db.insert(socialMediaAccountProfiles).values({
      accountId: `test-opt-in-acc-${Date.now()}`,
      platform: 'INSTAGRAM',
      username: 'testoptin',
      displayName: 'Test Opt-In',
    }).returning();
    seededAccount = acc;

    const [pst] = await db.insert(posts).values({
      accountId: acc.id,
      postUrl: `https://instagram.com/p/testoptin-${Date.now()}`,
      content: 'Hello World',
      durableImageUrl: 'https://cdn.festdaily.com/durable-image-123.jpg',
      isExtracted: false,
      publishedAt: new Date(),
      platform: 'INSTAGRAM',
    }).returning();
    seededPost = pst;
  });

  t.after(async () => {
    if (seededPost) {
      await db.delete(posts).where(eq(posts.id, seededPost.id));
    }
    if (seededAccount) {
      await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, seededAccount.id));
    }
  });

  await t.test('setImageStorageOptIn mutation - FORBIDDEN for non-moderator', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'user' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            setImageStorageOptIn(accountId: "${seededAccount.id}", optedIn: true) {
              id
              isImageStorageOptedIn
              imageStorageOptInSource
            }
          }
        `
      })
    });
    const result = await response.json();
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions?.code, 'FORBIDDEN');
  });

  await t.test('previewPostReextraction mutation - FORBIDDEN for non-moderator (AD-40)', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'user' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation { previewPostReextraction(postId: "${seededPost.id}") { jobId errorCode errorMessage } }`
      })
    });
    const result = await response.json();
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions?.code, 'FORBIDDEN');
  });

  await t.test('postReextractionPreview query - FORBIDDEN for non-moderator (AD-40)', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'user' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query { postReextractionPreview(id: "00000000-0000-4000-8000-0000000000aa") { status } }`
      })
    });
    const result = await response.json();
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions?.code, 'FORBIDDEN');
  });

  await t.test('applyPostReextraction mutation - FORBIDDEN for non-moderator (AD-40 Apply)', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'user' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation { applyPostReextraction(jobId: "00000000-0000-4000-8000-0000000000dd") { errorCode errorMessage summary { queuedForReview } } }`
      })
    });
    const result = await response.json();
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions?.code, 'FORBIDDEN');
  });

  await t.test('applyPostReextraction mutation - a moderator\'s unknown job id is a typed NOT_FOUND, not a thrown error (AD-40 Apply)', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'moderator' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation { applyPostReextraction(jobId: "00000000-0000-4000-8000-0000000000dd") { errorCode errorMessage summary { queuedForReview } } }`
      })
    });
    const result = await response.json();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.applyPostReextraction.errorCode, 'NOT_FOUND');
    assert.strictEqual(result.data.applyPostReextraction.summary, null);
  });

  await t.test('previewPostReextraction mutation - BAD_REQUEST unless exactly one of postId/url (AD-40)', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000003', role: 'moderator' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation { previewPostReextraction { jobId errorCode errorMessage } }`
      })
    });
    const result = await response.json();
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions?.code, 'BAD_REQUEST');
  });

  await t.test('setImageStorageOptIn mutation - NOT_FOUND for unknown accountId', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000004', role: 'moderator' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            setImageStorageOptIn(accountId: "00000000-0000-0000-0000-000000000000", optedIn: true) {
              id
            }
          }
        `
      })
    });
    const result = await response.json();
    assert.ok(result.errors);
    assert.strictEqual(result.errors[0].extensions?.code, 'NOT_FOUND');
  });

  await t.test('setImageStorageOptIn mutation - Happy Path', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000004', role: 'moderator' };
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            setImageStorageOptIn(accountId: "${seededAccount.id}", optedIn: true) {
              id
              isImageStorageOptedIn
              imageStorageOptInSource
            }
          }
        `
      })
    });
    const result = await response.json();
    assert.ok(!result.errors, JSON.stringify(result.errors));
    assert.strictEqual(result.data.setImageStorageOptIn.isImageStorageOptedIn, true);
    assert.strictEqual(result.data.setImageStorageOptIn.imageStorageOptInSource, 'MODERATOR');
  });

  await t.test('setImageStorageOptIn mutation - Opting out does not retroactively delete durableImageUrl (AC3)', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000004', role: 'moderator' };
    
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          mutation {
            setImageStorageOptIn(accountId: "${seededAccount.id}", optedIn: false) {
              id
              isImageStorageOptedIn
            }
          }
        `
      })
    });
    const result = await response.json();
    assert.ok(!result.errors);
    assert.strictEqual(result.data.setImageStorageOptIn.isImageStorageOptedIn, false);

    const [pst] = await db.select().from(posts).where(eq(posts.id, seededPost.id));
    assert.strictEqual(pst.durableImageUrl, 'https://cdn.festdaily.com/durable-image-123.jpg', 'durableImageUrl must remain unchanged');
  });

  await t.test('queryModeratorAccountProfiles - Happy Path & Search filter', async () => {
    mockUser = { userId: '00000000-0000-0000-0000-000000000004', role: 'moderator' };

    // Page through the list (FIND-043): the table is shared and ordered by display name, so the seeded account need not be on the first page.
    let response: Awaited<ReturnType<typeof yoga.fetch>>;
    let result: any;
    let after: string | null = null;
    let found = false;
    do {
      response = await yoga.fetch('http://yoga/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `
            query($after: String) {
              queryModeratorAccountProfiles(first: 50, after: $after) {
                edges {
                  node {
                    id
                    displayName
                    username
                  }
                }
                pageInfo {
                  hasNextPage
                  endCursor
                }
                totalCount
              }
            }
          `,
          variables: { after },
        })
      });
      result = await response.json();
      assert.ok(!result.errors, JSON.stringify(result.errors));
      const page = result.data.queryModeratorAccountProfiles;
      found = page.edges.some((e: any) => e.node.id === seededAccount.id);
      after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (!found && after);
    assert.ok(found, 'the seeded account is listed');

    response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `
          query {
            queryModeratorAccountProfiles(filters: { search: "Opt-In" }) {
              edges {
                node {
                  id
                  displayName
                }
              }
            }
          }
        `
      })
    });
    result = await response.json();
    assert.ok(!result.errors);
    const searchNodes = result.data.queryModeratorAccountProfiles.edges.map((e: any) => e.node);
    assert.ok(searchNodes.some((n: any) => n.id === seededAccount.id));
    assert.strictEqual(searchNodes[0].displayName, 'Test Opt-In');
  });
});

test('events - query-count is a constant, not O(N), when batched fields are requested (Story 1.3j AC8)', async (t) => {
  // Story 1.3j (AC8 / Performance NFR) — the events resolver used to cost `1 + 1 + 3N` DB
  // queries per page (parent select + totalCount + per-row isFavorited/favoriteCount/
  // isAddedToCalendar/schedules field resolvers). After this story it must cost a small
  // constant: parent items select + one batched schedules select + one totalCount select.

  const createdUser = await db.insert(users).values({
    email: `qc-${crypto.randomUUID()}@example.com`,
    name: 'Query Count User',
    role: 'user',
  }).returning();
  const qcUser = createdUser[0];
  mockUser = { userId: qcUser.id, role: 'user' };

  const createdEventIds: string[] = [];
  const createdFavoriteIds: string[] = [];

  async function createEventWithSchedule(eventName: string) {
    const [event] = await db.insert(events).values({
      eventName,
      location: 'Test City',
    }).returning();
    createdEventIds.push(event.id);
    await db.insert(schedules).values({
      eventId: event.id,
      eventStartDate: '2030-09-10',
      eventEndDate: '2030-09-11',
      isMainSchedule: true,
    });
    return event;
  }

  t.after(async () => {
    mockUser = null;
    enableQueryDebug(false);
    if (createdFavoriteIds.length) {
      await db.delete(favorites).where(inArray(favorites.id, createdFavoriteIds));
    }
    if (createdEventIds.length) {
      await db.delete(schedules).where(inArray(schedules.eventId, createdEventIds));
      await db.delete(events).where(inArray(events.id, createdEventIds));
    }
    await db.delete(users).where(eq(users.id, qcUser.id));
  });

  // N = 3 parent events, each with >= 1 schedule, and a couple of favorites for the authed
  // user so isFavorited/favoriteCount actually vary across rows.
  const eventA = await createEventWithSchedule('1.3j qc - event A');
  const eventB = await createEventWithSchedule('1.3j qc - event B');
  const eventC = await createEventWithSchedule('1.3j qc - event C');

  for (const ev of [eventA, eventB]) {
    const [fav] = await db.insert(favorites).values({
      userId: qcUser.id,
      eventId: ev.id,
    }).returning();
    createdFavoriteIds.push(fav.id);
  }

  // Scope the query to exactly the 3 events this test created via an `id in [...]`
  // condition, so the result set (and therefore `favorited.length` below) is deterministic
  // regardless of whatever other events already exist in the database (e.g. local dev seed
  // fixtures dated ahead of these, which would otherwise crowd the 3 seeded events out of a
  // plain `limit: 10` page).
  // Story 11.22: the pages always send `timezone`; with it sent the resolver issues no extra
  // stored-zone select (without it, a signed-in caller costs one more), so the constant holds.
  const idsFilter = JSON.stringify([eventA.id, eventB.id, eventC.id]);
  const baseQuery = `
    query {
      events(limit: 10, timezone: "Asia/Jakarta", query: { field: "id", operator: "in", value: ${idsFilter} }) {
        items {
          id
          schedules { id }
          isFavorited
          favoriteCount
          isAddedToCalendar
        }
        totalCount
        hasMore
      }
    }
  `;
  const queryWithoutTotalCount = `
    query {
      events(limit: 10, timezone: "Asia/Jakarta", query: { field: "id", operator: "in", value: ${idsFilter} }) {
        items {
          id
          schedules { id }
          isFavorited
          favoriteCount
          isAddedToCalendar
        }
        hasMore
      }
    }
  `;

  async function runEventsQuery(q: string) {
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ query: q }),
    });
    const count = getExecutedQueryCount();
    enableQueryDebug(false);
    const result = await response.json();
    return { result, count };
  }

  // AC8: constant, not O(N). Previously this was `1 + 1 + 3N` = 11 for N=3; after batching it
  // must be a small constant (parent select + schedules batch + totalCount select ≈ 3).
  const { result, count } = await runEventsQuery(baseQuery);
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  const items = (result.data.events.items as any[]);
  assert.strictEqual(items.length, 3, 'should return exactly the 3 seeded events');
  const withCount = count;
  assert.ok(count >= 3, `expected at least 3 queries, got ${count}`);
  assert.ok(count <= 4, `expected a small constant query count (<= 4) but got ${count}`);

  // Sanity: batched fields are actually populated per row via the parent select.
  const favorited = items.filter((i: any) => i.isFavorited === true);
  assert.strictEqual(favorited.length, 2, 'two authed events should read isFavorited=true from parent select');
  for (const item of items) {
    assert.ok(Array.isArray(item.schedules), 'batched schedules should be attached to each parent');
    assert.ok(item.schedules.length >= 1, 'each seeded event should have at least one schedule');
    assert.ok(typeof item.favoriteCount === 'number', 'favoriteCount should be pre-populated');
  }

  // AC4: dropping `totalCount` from the selection set skips that query entirely (count drops by
  // exactly 1), proving the gate.
  const second = await runEventsQuery(queryWithoutTotalCount);
  assert.ok(!second.result.errors, `GraphQL errors returned (no totalCount): ${JSON.stringify(second.result.errors)}`);
  assert.strictEqual(second.count, withCount - 1, 'removing totalCount should drop the query count by exactly 1');
  assert.ok(second.count >= 2, 'items + schedules selects should still run');
});

test('eventBySlug/event - schedules.isAddedToCalendar batches at a constant query count, not O(N schedules) (Story 1.6c AC1, AC7)', async (t) => {
  // Story 1.6c (AC1) — `event`/`eventBySlug` reuse Story 1.3j's batched-schedules code path
  // (Task 1's shared `batchScheduleRowsForEvents` extraction) with an added
  // `isAddedToCalendar` virtual field. Before this story, resolving N schedules'
  // `isAddedToCalendar` cost 1 (parent) + 1 (schedules) + N (one per-schedule
  // isAddedToCalendar query) = 2 + N. After batching it must be a small constant (parent
  // select + one batched schedules-with-isAddedToCalendar select), regardless of N.

  const createdUser = await db.insert(users).values({
    email: `qc16c-${crypto.randomUUID()}@example.com`,
    name: 'Story 1.6c Query Count User',
    role: 'user',
  }).returning();
  const qcUser = createdUser[0];

  const [event] = await db.insert(events).values({
    eventName: '1.6c qc - event with 3 schedules',
    location: 'Test City',
  }).returning();

  const createdSchedules = await db.insert(schedules).values([
    { eventId: event.id, eventStartDate: '2030-10-01', isMainSchedule: true },
    { eventId: event.id, eventStartDate: '2030-10-02', isMainSchedule: false },
    { eventId: event.id, eventStartDate: '2030-10-03', isMainSchedule: false },
  ]).returning();

  // AC7: seed a real calendar addition for exactly one of the three schedules, so the
  // hydration-correctness assertion below can distinguish "batched real state" from
  // "forced false for everyone".
  const [calendarAddition] = await db.insert(calendarAdditions).values({
    userId: qcUser.id,
    eventId: event.id,
    scheduleId: createdSchedules[1].id,
  }).returning();

  t.after(async () => {
    mockUser = null;
    enableQueryDebug(false);
    await db.delete(calendarAdditions).where(eq(calendarAdditions.id, calendarAddition.id));
    await db.delete(schedules).where(eq(schedules.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id));
    await db.delete(users).where(eq(users.id, qcUser.id));
  });

  const query = `
    query GetEventBySlug($slug: String!) {
      eventBySlug(slug: $slug) {
        id
        schedules {
          id
          isAddedToCalendar
        }
      }
    }
  `;

  async function runQuery() {
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ query, variables: { slug: event.slug } }),
    });
    const count = getExecutedQueryCount();
    enableQueryDebug(false);
    const result = await response.json();
    return { result, count };
  }

  // Authenticated caller: constant query count (parent select + batched schedules select),
  // not 2 + N (N=3 here).
  mockUser = { userId: qcUser.id, role: 'user' };
  const { result: authedResult, count: authedCount } = await runQuery();
  assert.ok(!authedResult.errors, `GraphQL errors returned: ${JSON.stringify(authedResult.errors)}`);
  const authedSchedules = authedResult.data.eventBySlug.schedules as Array<{ id: string; isAddedToCalendar: boolean }>;
  assert.strictEqual(authedSchedules.length, 3, 'should return all 3 seeded schedules');
  assert.ok(authedCount <= 3, `expected a small constant query count (<= 3) but got ${authedCount}`);

  // AC7: the batched result reflects the visitor's REAL calendar-addition state, not a forced
  // `false` — exactly one schedule (the one seeded above) is `true`.
  const addedTrue = authedSchedules.filter((s) => s.isAddedToCalendar === true);
  assert.strictEqual(addedTrue.length, 1, 'exactly one schedule should read isAddedToCalendar=true from the batched select');
  assert.strictEqual(
    authedSchedules.find((s) => s.id === createdSchedules[1].id)?.isAddedToCalendar,
    true,
    'the specific schedule seeded with a calendar addition should be true'
  );

  // Anonymous caller: `isAddedToCalendar` is `false` for every schedule without needing
  // `calendarAdditions` in scope at all (mirrors `fieldMap.isAddedToCalendar`'s existing
  // `userId ? ... : sql\`false\`` shape) — and still a small constant query count.
  mockUser = null;
  const { result: anonResult, count: anonCount } = await runQuery();
  assert.ok(!anonResult.errors, `GraphQL errors returned (anonymous): ${JSON.stringify(anonResult.errors)}`);
  const anonSchedules = anonResult.data.eventBySlug.schedules as Array<{ id: string; isAddedToCalendar: boolean }>;
  assert.strictEqual(anonSchedules.length, 3);
  assert.ok(anonSchedules.every((s) => s.isAddedToCalendar === false), 'every schedule should read isAddedToCalendar=false for an anonymous caller');
  assert.ok(anonCount <= 3, `expected a small constant query count (<= 3) but got ${anonCount}`);
});

test('Schedule.applicableDaysOfWeek round-trips via the existing buildOptimizedDrizzleSelect passthrough on all three schedules select sites (Story 1.3k AC3, Task 3)', async (t) => {
  // Story 1.3k AC3 — this is a read-only, additive-field addition. No new resolver code should
  // be needed: `buildOptimizedDrizzleSelect` matches any requested GraphQL field name straight
  // to its Drizzle column (see optimized-select.ts), so seeding `applicableDaysOfWeek` on a
  // schedule row and requesting the field through GraphQL should just work across:
  //   1. the legacy per-row `Schedule.schedules` field resolver (this test, via `eventBySlug`,
  //      which for a single event still exercises the batched `batchScheduleRowsForEvents` path
  //      shared with `events`/`event`),
  //   2. the batched `events` list resolver path (same shared function, asserted separately
  //      below via `Query.events`).
  // Note: DB-backed integration tests are not executable in this sandbox (no Postgres
  // available) — this test is written and type-checked but not run here; it is expected to run
  // in a real environment with `DATABASE_URL` configured, per this story's Definition of Done.

  const [event] = await db.insert(events).values({
    eventName: '1.3k - event with a recurring schedule',
    location: 'Test City',
  }).returning();

  const [schedule] = await db.insert(schedules).values({
    eventId: event.id,
    eventStartDate: '2030-09-07',
    eventEndDate: '2030-09-28',
    isMainSchedule: true,
    applicableDaysOfWeek: ['MON'],
  }).returning();

  t.after(async () => {
    await db.delete(schedules).where(eq(schedules.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id));
  });

  const byIdQuery = `
    query GetEventBySlug($slug: String!) {
      eventBySlug(slug: $slug) {
        id
        schedules {
          id
          applicableDaysOfWeek
        }
      }
    }
  `;
  const byIdResponse = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ query: byIdQuery, variables: { slug: event.slug } }),
  });
  const byIdResult = await byIdResponse.json();
  assert.ok(!byIdResult.errors, `GraphQL errors returned: ${JSON.stringify(byIdResult.errors)}`);
  const byIdSchedules = byIdResult.data.eventBySlug.schedules as Array<{ id: string; applicableDaysOfWeek: string[] | null }>;
  const foundById = byIdSchedules.find((s) => s.id === schedule.id);
  assert.deepStrictEqual(foundById?.applicableDaysOfWeek, ['MON'], 'applicableDaysOfWeek should round-trip through the batched schedules() field resolver with no new resolver code');

  const eventsQuery = `
    query GetEvents {
      events(limit: 50) {
        items {
          id
          schedules {
            id
            applicableDaysOfWeek
          }
        }
      }
    }
  `;
  const eventsResponse = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ query: eventsQuery }),
  });
  const eventsResult = await eventsResponse.json();
  assert.ok(!eventsResult.errors, `GraphQL errors returned: ${JSON.stringify(eventsResult.errors)}`);
  const matchingItem = eventsResult.data.events.items.find((n: any) => n.id === event.id);
  assert.ok(matchingItem, 'seeded event should appear in the events() connection');
  const matchingSchedule = matchingItem.schedules.find((s: any) => s.id === schedule.id);
  assert.deepStrictEqual(matchingSchedule?.applicableDaysOfWeek, ['MON'], 'applicableDaysOfWeek should round-trip through the events() batched schedules path with no new resolver code');
});

test('eventBySlug - event_slug_aliases fallback (Story 3.6v, AC5/AC6)', async (t) => {
  mockUser = null;

  const [event] = await db.insert(events).values({
    eventName: '3.6v alias-fallback event',
    location: 'Test City',
  }).returning();

  const aliasSlug = 'old-slug-' + crypto.randomUUID();
  await db.insert(eventSlugAliases).values({ slug: aliasSlug, eventId: event.id });

  t.after(async () => {
    await db.delete(eventSlugAliases).where(eq(eventSlugAliases.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id));
    enableQueryDebug(false);
    mockUser = null;
  });

  const query = `
    query GetEventBySlug($slug: String!) {
      eventBySlug(slug: $slug) {
        id
        slug
      }
    }
  `;

  async function runEventBySlugQuery(slug: string) {
    enableQueryDebug(true);
    resetExecutedQueryCount();
    const response = await yoga.fetch('http://yoga/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables: { slug } }),
    });
    const count = getExecutedQueryCount();
    enableQueryDebug(false);
    const result = await response.json();
    return { result, count };
  }

  // A direct canonical-slug hit never touches event_slug_aliases at all.
  const direct = await runEventBySlugQuery(event.slug);
  assert.ok(!direct.result.errors, `GraphQL errors returned: ${JSON.stringify(direct.result.errors)}`);
  assert.strictEqual(direct.result.data.eventBySlug.id, event.id);
  assert.strictEqual(direct.result.data.eventBySlug.slug, event.slug);

  // A slug miss that hits an alias returns the SAME canonical event, transparently -- same
  // shape as a direct hit, with its own (different) slug intact. Two extra queries versus the
  // direct-hit path above: the initial (failed) slug select still runs once, then the alias
  // lookup, then the second select keyed on the alias's eventId.
  const viaAlias = await runEventBySlugQuery(aliasSlug);
  assert.ok(!viaAlias.result.errors, `GraphQL errors returned: ${JSON.stringify(viaAlias.result.errors)}`);
  assert.ok(viaAlias.result.data.eventBySlug, 'alias hit should resolve to the canonical event, not null');
  assert.strictEqual(viaAlias.result.data.eventBySlug.id, event.id);
  assert.strictEqual(viaAlias.result.data.eventBySlug.slug, event.slug);
  assert.notStrictEqual(
    viaAlias.result.data.eventBySlug.slug,
    aliasSlug,
    'the returned slug must disagree with the requested (alias) slug -- this disagreement is the redirect signal Task 7 detects'
  );
  assert.strictEqual(viaAlias.count, direct.count + 2, 'an alias hit costs exactly two extra queries versus a direct hit (the alias lookup plus the second select)');

  // A slug miss that ALSO misses as an alias still returns null, unchanged from today.
  const missBoth = await runEventBySlugQuery('neither-a-slug-nor-an-alias-' + crypto.randomUUID());
  assert.ok(!missBoth.result.errors, `GraphQL errors returned: ${JSON.stringify(missBoth.result.errors)}`);
  assert.strictEqual(missBoth.result.data.eventBySlug, null);
});

// Story 3.22 (FIND-071), Task 6/AC5 -- proves old links keep working with ZERO resolver/route
// changes once an event is re-keyed by the legacy-event-slugs backfill script: a request for
// the event's OLD hex slug is still served correctly by Story 3.6v's already-built, unmodified
// `eventBySlug` canonical-lookup-then-alias-fallback mechanism (exercised directly above by its
// own dedicated test) -- this test only proves a *backfill-script-written* alias row is served
// identically to a promotion-written one. `apps/web`'s route-level redirect-on-slug-mismatch
// behavior for an alias hit is already covered by Story 3.6v's own page.test.tsx/@modal test
// files against a manually-inserted alias row, which is structurally indistinguishable from one
// this story's script inserts -- no new web-level test is required by this story.
test('eventBySlug - resolves a Story 3.22 backfill-written alias after healing+re-keying (AC5)', async (t) => {
  mockUser = null;
  const suffix = Date.now().toString();

  const [profile] = await db.insert(socialMediaAccountProfiles).values({
    accountId: 'acc-3-22-' + suffix,
    platform: 'instagram',
    displayName: '3.22 Alias Test Account',
    username: '3_22_alias_test_' + suffix,
  }).returning();

  // Parseable URL, null identity -- exactly the bug this story's Task 3 heals (pre-3.7f data,
  // or a post that will never get another extraction job).
  const [post] = await db.insert(posts).values({
    accountId: profile.id,
    platform: 'instagram',
    postUrl: `https://instagram.com/p/story-3-22-${suffix}`,
    publishedAt: new Date('2026-01-01T00:00:00Z'),
  }).returning();

  // A legacy hex slug (same shape `events.slug`'s own $defaultFn(generateSlug) produces),
  // pointing at the still-unhealed post above.
  const legacyHexSlug = crypto.createHash('md5').update('story-3-22-' + suffix).digest('hex').slice(0, 12);
  const [event] = await db.insert(events).values({
    eventName: '3.22 backfill alias-fallback event',
    slug: legacyHexSlug,
    location: 'Test City',
    postId: post.id,
    extractionOrdinal: 0,
  }).returning();

  t.after(async () => {
    await db.delete(eventSlugAliases).where(eq(eventSlugAliases.eventId, event.id));
    await db.delete(events).where(eq(events.id, event.id));
    await db.delete(posts).where(eq(posts.id, post.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id));
    mockUser = null;
  });

  // Run the actual Task 3/4 functions (real writes -- this is the Task 6 integration proof,
  // not a dry run) -- the exact same functions the backfill script's `--apply` mode calls.
  const healResult = await healPostPlatformIdentity(db);
  assert.ok(healResult.healed >= 1);
  const reslugResult = await reslugLegacyEvents(db);
  assert.ok(reslugResult.reslugged >= 1);

  const [reslugged] = await db.select().from(events).where(eq(events.id, event.id));
  assert.strictEqual(reslugged.slug, `ig_p_story-3-22-${suffix}`, 'event was re-keyed to its platform-prefixed slug');
  assert.notStrictEqual(reslugged.slug, legacyHexSlug);

  // The proof: fetch by the OLD hex slug via the resolver directly -- Story 3.6v's unmodified
  // alias-fallback mechanism must serve the SAME canonical event, now carrying its NEW slug,
  // not a 404 and not a redirect loop.
  const query = `
    query GetEventBySlug($slug: String!) {
      eventBySlug(slug: $slug) {
        id
        slug
      }
    }
  `;
  const response = await yoga.fetch('http://yoga/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { slug: legacyHexSlug } }),
  });
  const result = await response.json();
  assert.ok(!result.errors, `GraphQL errors returned: ${JSON.stringify(result.errors)}`);
  assert.ok(result.data.eventBySlug, 'a backfill-written alias row must resolve, not 404');
  assert.strictEqual(result.data.eventBySlug.id, event.id);
  assert.strictEqual(result.data.eventBySlug.slug, reslugged.slug, 'the resolver returns the event\'s canonical (new) slug, proving the old-slug alias fallback correctly served a backfill-script-written row');
});
