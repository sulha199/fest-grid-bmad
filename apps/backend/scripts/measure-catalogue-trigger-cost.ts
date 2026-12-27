/**
 * Story 16.3 (AC 6, AD-71): the cost of the five catalogue triggers on one extraction write. LOCAL ONLY (refuses a database that is not on
 * localhost); no production, no AWS, no paid call; fictional data only.
 *
 *   cd apps/backend && npx tsx scripts/measure-catalogue-trigger-cost.ts [writes=200] [rounds=3]
 *
 * One write is what `writeIngestionDecision` does for a new event (an `events` row, its `schedules` row and the post links) in its own
 * committed transaction. The script alternates the phases (triggers disabled, enabled) for each round, so a slow minute of the machine
 * hits both, prints the per-write median and 95th percentile of each phase and the relative difference, then deletes what it wrote.
 * Triggers are always re-enabled (also on an error): each one separately, and `pg_trigger.tgenabled` is checked at the end (exit code 1 and a
 * warning if any is still off). Both arguments must be whole numbers of 1 or more.
 */
import { eq, inArray, like } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { events, posts, socialMediaAccountProfiles, postAccountAssociations } from '@festgrid/database';
import type { EventInsertValues, ExtractedEventMessage, ScheduleInsertValues } from '@festgrid/domain/events';
import { db } from '../src/db/client.js';
import { loadBackendEnv } from '../src/env.js';
import { writeIngestionDecision } from '../src/lib/ingestor/write-ingestion-decision.js';
import type { IngestionMatchEvaluation } from '../src/lib/ingestor/evaluate-ingestion-match.js';
import { compactCatalogueChanges } from '../src/lib/events/catalogue-version.js';

const TRIGGERS: Array<[string, string]> = [
  ['events', 'trg_events_catalogue_insert_delete'],
  ['events', 'trg_events_catalogue_update'],
  ['schedules', 'trg_schedules_catalogue_insert_delete'],
  ['schedules', 'trg_schedules_catalogue_update'],
  ['posts', 'trg_posts_catalogue_update'],
];
const PREFIX = 'catalogue-cost-16-3 ';

/** Switches every trigger, each in its own try, so one failing ALTER does not leave the others as they were; throws after the loop if any failed. */
async function setTriggers(enabled: boolean): Promise<void> {
  const failed: string[] = [];
  for (const [table, trigger] of TRIGGERS) {
    try {
      await db.execute(sql.raw(`ALTER TABLE ${table} ${enabled ? 'ENABLE' : 'DISABLE'} TRIGGER ${trigger}`));
    } catch (error) {
      failed.push(`${trigger}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }
  if (failed.length > 0) throw new Error(`could not ${enabled ? 'enable' : 'disable'} ${failed.length} trigger(s): ${failed.join('; ')}`);
}

/** The triggers that are not enabled (`tgenabled <> 'O'`); empty when all five are on. */
async function disabledTriggers(): Promise<string[]> {
  const rows = (await db.execute(sql.raw(`select tgname from pg_trigger where tgname in (${TRIGGERS.map(([, t]) => `'${t}'`).join(',')}) and tgenabled <> 'O'`))) as unknown as Array<{ tgname: string }>;
  return rows.map((r) => r.tgname);
}

/** A positive whole number from an argument, or a thrown error naming the argument (0, negative, NaN and fractions would give NaN statistics). */
function positiveInt(raw: string | undefined, fallback: number, name: string): number {
  const value = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a whole number of 1 or more (got "${raw}")`);
  return value;
}

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

async function main(): Promise<void> {
  const url = loadBackendEnv().databaseUrl ?? '';
  if (!/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url)) throw new Error('This script only runs against a local database.');
  const writes = positiveInt(process.argv[2], 200, 'writes');
  const rounds = positiveInt(process.argv[3], 3, 'rounds');
  const tag = `${Date.now()}-cost`;

  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: `acc-${tag}`, platform: 'instagram', displayName: 'Cost Test', username: `cost_${tag}` }).returning();
  const postIds: string[] = [];
  const times: Record<'off' | 'on', number[]> = { off: [], on: [] };
  try {
    for (let round = 0; round < rounds; round++) {
      for (const phase of (round % 2 === 0 ? ['off', 'on'] : ['on', 'off']) as Array<'off' | 'on'>) {
        await setTriggers(phase === 'on');
        for (let i = 0; i < writes; i++) {
          const [post] = await db.insert(posts).values({ accountId: profile.id, platform: 'instagram', postUrl: `https://instagram.example/p/${tag}-${round}-${phase}-${i}`, publishedAt: new Date('2093-01-01T00:00:00Z') }).returning();
          postIds.push(post.id);
          await db.insert(postAccountAssociations).values({ postId: post.id, accountId: profile.id, role: 'PUBLISHER' });
          const message = { postId: post.id, sourceSocialMediaAccountId: profile.accountId, eventName: 'x', types: [], categories: [], schedules: [], confidenceScore: 0.9 } as unknown as ExtractedEventMessage;
          const event = { eventName: `${PREFIX}${round}-${phase}-${i}`, location: 'Fictional Hall', hasPrivateContact: false, postId: post.id, sourceSocialMediaAccountId: profile.id, types: ['FESTIVAL'], categories: ['MUSIC'] } as unknown as EventInsertValues;
          const scheduleValues: ScheduleInsertValues[] = [{ isMainSchedule: true, eventStartDate: '2093-05-20' }, { isMainSchedule: false, eventStartDate: '2093-05-21' }];
          const evaluation: IngestionMatchEvaluation = { event, scheduleValues, isStub: false, match: null };
          const started = process.hrtime.bigint();
          await db.transaction((tx) => writeIngestionDecision(tx, message, 0, evaluation));
          times[phase].push(Number(process.hrtime.bigint() - started) / 1e6);
        }
      }
    }
  } finally {
    // Every cleanup step runs on its own, so one failure does not skip the rest; a trigger left disabled is reported loudly at the end.
    const step = async (label: string, run: () => Promise<unknown>): Promise<void> => {
      try {
        await run();
      } catch (error) {
        console.error(`cleanup step failed (${label}): ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    };
    await step('enable triggers', () => setTriggers(true));
    await step('delete events', () => db.delete(events).where(like(events.eventName, `${PREFIX}%`)));
    if (postIds.length > 0) {
      await step('delete post associations', () => db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds)));
      await step('delete posts', () => db.delete(posts).where(inArray(posts.id, postIds)));
    }
    await step('delete profile', () => db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, profile.id)));
    await step('fold catalogue changes', () => compactCatalogueChanges());
    const stillOff = await disabledTriggers().catch(() => ['(could not read pg_trigger)']);
    if (stillOff.length > 0) {
      console.error(`WARNING: these triggers are NOT enabled and must be switched on by hand (ALTER TABLE ... ENABLE TRIGGER ...): ${stillOff.join(', ')}`);
      process.exitCode = 1;
    }
  }

  const stat = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return { n: sorted.length, median: percentile(sorted, 0.5), p95: percentile(sorted, 0.95) };
  };
  const off = stat(times.off);
  const on = stat(times.on);
  const fmt = (x: number) => x.toFixed(2);
  console.log(`triggers disabled: n=${off.n} median ${fmt(off.median)} ms, p95 ${fmt(off.p95)} ms`);
  console.log(`triggers enabled : n=${on.n} median ${fmt(on.median)} ms, p95 ${fmt(on.p95)} ms`);
  console.log(`difference: median ${(((on.median - off.median) / off.median) * 100).toFixed(1)} %, p95 ${(((on.p95 - off.p95) / off.p95) * 100).toFixed(1)} %`);
  process.exit(process.exitCode ?? 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
