#!/usr/bin/env tsx
/**
 * Story 15.5 AC 13 (AD-69 rule 4, PRD "Speed"): LOCAL-ONLY measurement of the personal bucket build and of the Discovery read.
 *
 *   cd apps/backend && DISCOVERY_PERSONALIZATION_ENABLED=true npx tsx scripts/measure-discovery-build.ts [--events 3000] [--reads 40]
 *
 * It refuses a database that is not on this machine (`assertLocalDatabase`), seeds a fictional catalogue (every event name starts with
 * `measure-15-5 `, dates in 2036, so no real event is touched) and one user with signals and the personalization consent of Story 17.1, runs
 * the inline build parts one by one (candidates, inputs, ranking, write), then reads the page repeatedly and prints the 50th and 95th
 * percentile. It counts the statements of the build: in production each costs a round trip to the database. It stops if the list was not
 * written or a read did not answer from it, because the reads would then time the date order. The reads select ids only and skip what the
 * resolver adds around them, so they are not the production read. It deletes everything it made, also on a
 * failure. The budgets (build under 2 s, read p95 under 500 ms) are checked by the dev and reported; the production figures are an owner step
 * after release. It adds no index and no migration.
 */
import { and, inArray, like } from 'drizzle-orm';
import { events, schedules, users, favorites, eventViews, userLocations, discoveryBuckets } from '@festgrid/database';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { db, enableQueryDebug, getExecutedQueryCount, resetExecutedQueryCount } from '../src/db/client.js';
import { CURRENT_LEGAL_VERSION } from '@festgrid/domain/consent';
import { acceptConsent } from '../src/lib/consent/accept-consent.js';
import { loadDiscoveryCandidatesByList } from '../src/lib/discovery/load-candidates.js';
import { loadUserBuildInputs, buildUserLists } from '../src/lib/discovery/build-user-bucket.js';
import { writeUserBucket } from '../src/lib/discovery/user-bucket-store.js';
import { claimOnDemandBuild } from '../src/lib/discovery/user-discovery-state.js';
import { readDiscoveryPage } from '../src/lib/discovery/read-pipeline.js';
import { nextDiscoveryBatch } from '../src/lib/discovery/next-discovery-batch.js';

const PREFIX = 'measure-15-5 ';
const NOW = new Date('2036-03-10T05:00:00.000Z');
const TIMEZONE = 'Asia/Jakarta';
const CATEGORIES = ['CAT_A', 'CAT_B', 'CAT_C', 'CAT_D', 'CAT_E', 'CAT_F'];

function argNumber(flag: string, fallback: number): number {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? Number(process.argv[index + 1]) : fallback;
}
const percentile = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
const ms = async <T>(fn: () => Promise<T>): Promise<[T, number]> => {
  const start = performance.now();
  const value = await fn();
  return [value, Math.round((performance.now() - start) * 10) / 10];
};

async function main() {
  assertLocalDatabase();
  process.env.DISCOVERY_PERSONALIZATION_ENABLED = 'true';
  const eventCount = argNumber('--events', 3000);
  const reads = argNumber('--reads', 40);
  const eventIds: string[] = [];
  let userId: string | null = null;
  try {
    for (let from = 0; from < eventCount; from += 500) {
      const chunk = Array.from({ length: Math.min(500, eventCount - from) }, (_, i) => from + i);
      const rows = await db.insert(events).values(chunk.map((n) => ({
        eventName: `${PREFIX}${n}`,
        location: 'Test City',
        categories: [CATEGORIES[n % CATEGORIES.length], CATEGORIES[(n * 7 + 1) % CATEGORIES.length]],
        types: [`TYPE_${n % 5}`],
      }))).returning({ id: events.id });
      eventIds.push(...rows.map((r) => r.id));
      await db.insert(schedules).values(rows.map((row, i) => {
        const day = new Date(Date.UTC(2036, 2, 10) + ((from + i) % 90) * 86_400_000).toISOString().slice(0, 10);
        return { eventId: row.id, eventStartDate: day, latitude: -6.2 + ((from + i) % 50) * 0.01, longitude: 106.8 };
      }));
    }
    const [user] = await db.insert(users).values({ email: `measure-15-5-${Math.random()}@example.com`, name: 'Measure', role: 'user' }).returning();
    userId = user.id;
    await acceptConsent({ userId: user.id, now: NOW, legalVersion: CURRENT_LEGAL_VERSION, personalization: true, adultConfirmed: true });
    await db.insert(favorites).values(eventIds.slice(0, 40).map((eventId) => ({ userId: user.id, eventId })));
    await db.insert(eventViews).values(eventIds.slice(100, 400).map((eventId, i) => ({ userId: user.id, eventId, readLevel: i % 3, lastViewedAt: new Date(NOW.getTime() - (i % 60) * 86_400_000) })));
    await db.insert(userLocations).values({ userId: user.id, name: 'Home', latitude: -6.2, longitude: 106.8, radius: 10_000, locationDetails: {} as never });

    resetExecutedQueryCount();
    enableQueryDebug(true);
    await claimOnDemandBuild({ userId: user.id, now: NOW, exemption: 'ALLOWED' });
    const [candidates, candidatesMs] = await ms(() => loadDiscoveryCandidatesByList({ userId: user.id, now: NOW, timezone: TIMEZONE }));
    const [inputs, inputsMs] = await ms(() => loadUserBuildInputs({ userId: user.id, now: NOW }));
    const [lists, rankingMs] = await ms(() => buildUserLists({ userId: user.id, now: NOW, timezone: TIMEZONE, candidates, browserLocation: null, inputs }));
    const [written, writeMs] = await ms(() => writeUserBucket({ userId: user.id, lists, forDay: '2036-03-10', generatedAt: NOW, builtBy: 'INLINE' }));
    const buildStatements = getExecutedQueryCount();
    enableQueryDebug(false);
    if (written !== 'WRITTEN') throw new Error(`the personal list was not written: ${written}`);
    const buildMs = Math.round((candidatesMs + inputsMs + rankingMs + writeMs) * 10) / 10;
    console.log(JSON.stringify({ catalogue: eventCount, candidates: { anytime: candidates.anytime.length, today: candidates.today.length, next7: candidates.next7.length }, sizes: { anytime: lists.anytime.length, today: lists.today.length, next7: lists.next7.length }, write: written }));
    console.log(JSON.stringify({ buildMs, candidatesMs, inputsMs, rankingMs, writeMs, statements: buildStatements, budgetMs: 2000, withinBudget: buildMs < 2000 }));

    // Story 15.9 AC 15: one next batch (no gate: AD-69 rule 4 names reads and builds). The slot of the build above is 31 minutes old by then.
    const [batch, batchMs] = await ms(() => nextDiscoveryBatch({ userId: user.id, list: 'ANYTIME', now: new Date(NOW.getTime() + 31 * 60_000), requestedTimezone: TIMEZONE, excludeIds: lists.anytime.slice(0, 200), location: null }));
    console.log(JSON.stringify({ nextBatchMs: batchMs, returned: batch.length }));

    const durations: number[] = [];
    for (let i = 0; i < reads; i++) {
      const [page, took] = await ms(() => readDiscoveryPage({
        userId: user.id,
        input: { list: 'ANYTIME' },
        limit: 10,
        offset: 0,
        now: new Date(NOW.getTime() + 60_000),
        timezone: TIMEZONE,
        today: '2036-03-10',
        wantsTotalCount: true,
        items: { select: () => ({ id: events.id }), hydrate: async () => undefined },
      }));
      if (page.discovery.source !== 'OWN') throw new Error(`a read did not answer from the personal list: ${page.discovery.source}`);
      durations.push(took);
    }
    durations.sort((a, b) => a - b);
    const p95 = percentile(durations, 95);
    console.log(JSON.stringify({ reads, readP50Ms: percentile(durations, 50), readP95Ms: p95, budgetMs: 500, withinBudget: p95 < 500 }));
  } finally {
    if (userId) await db.delete(discoveryBuckets).where(inArray(discoveryBuckets.userId, [userId]));
    if (eventIds.length > 0) await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(events).where(and(like(events.eventName, `${PREFIX}%`)));
    if (userId) await db.delete(users).where(inArray(users.id, [userId]));
  }
}

main().then(() => process.exit(0), (error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
