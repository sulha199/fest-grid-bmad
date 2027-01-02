/**
 * Story 11.11 (AC 5, owner answer Q1): the race-pack step. It feeds the ACTIVE stored race-pack events (`activity_type = RACE_PACK_COLLECTION`)
 * through the Story 11.10 matcher (`findRacePackMatch`, never a second matching path) and acts on the tier:
 *   high -> the journaled `mergeEvents` (the main event wins, the pickup is the loser; undoable with `undoEventMerge`);
 *   mid  -> one `event_match_candidates` row (a suggestion for a moderator), `onConflictDoNothing` on the pair;
 *   low or no match -> nothing.
 * A pair that already has a suggestion row (any status, either direction) is skipped and counted, so a pair a moderator accepted or rejected
 * is never suggested again. Run AFTER the main backfill (`backfill-active-events.ts`): the matcher reads stored core names and activity types.
 *
 * Rails: a DRY RUN (default) is read only (`REPEATABLE READ, READ ONLY`; `DATABASE_URL`, a SELECT role is enough) and prints counts, tiers
 * and ids with a plan fingerprint. `--apply --moderator-id <users.id> --expect-plan <fingerprint>` needs `DATA_SCRIPT_WRITER_DATABASE_URL`
 * (never falls back to `DATABASE_URL`) and is refused (exit 2) before any connection without any of the three; one transaction, all or none,
 * re-planned inside and refused when the fingerprint differs. A record file (ids only) is written before the first write and completed after
 * the commit. `--restore <applied-file> [--apply]` deletes the suggestion rows that run inserted, only while they are still `pending`;
 * merges are undone one by one with `undoEventMerge` (runbook `docs/infrastructure/7-event-dedup.md`). Output is counts, tiers and ids only:
 * never a name, caption, URL or connection string, and a database error prints its class and SQLSTATE code only.
 *
 * This module imports nothing that opens a database connection (not `db/client.js`): the runner supplies the connections.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { eventMatchCandidates, eventPosts, events, posts, schedules } from '@festgrid/database';
import { buildActiveEventCondition } from '@festgrid/graphql-select';
import { ACTIVITY_TYPE_RACE_PACK_COLLECTION, readStoredEventLinks } from '@festgrid/domain';
import type { EventInsertValues, ScheduleInsertValues } from '@festgrid/domain/events';
import type { db as appDb } from '../../db/client.js';
import { findRacePackMatch } from './match-event-to-existing.js';
import { mergeEvents } from './merge-events.js';
import type { DbExecutor } from './set-event-primary-post.js';

export const WRITER_ENV_VAR = 'DATA_SCRIPT_WRITER_DATABASE_URL';
export const READ_ENV_VAR = 'DATABASE_URL';
export const EXIT_OK = 0;
export const EXIT_FAILURE = 1;
export const EXIT_REFUSED = 2;
const ID_PRINT_CAP = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Tier = 'high' | 'mid' | 'low';

export interface RacePackPair {
  pickupId: string;
  mainId: string;
  tier: 'high' | 'mid';
  score: number;
  /** The pickup's primary post (the suggestion row's `post_id`). */
  postId: string;
}

export interface RacePackPlan {
  scanned: number;
  /** Pairs to act on: tier high or mid, no suggestion row yet, sorted by pickup id. */
  pairs: RacePackPair[];
  byTier: Record<Tier, number>;
  noMatch: number;
  noPost: number;
  skippedExistingSuggestion: number;
}

/** The fingerprint covers the actions (which pickup, which main event, which tier, the score), in order, and the activity of the day it was planned. */
export function planFingerprint(pairs: readonly RacePackPair[]): string {
  const canonical = pairs.map((p) => [p.pickupId, p.mainId, p.tier, p.score.toFixed(6), p.postId]);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 12);
}

/** Read only: SELECT is enough. */
/** `onlyEventIds` is a test seam: it restricts the scan to those pickups (the real runs never pass it). */
export async function planRacePackLinks(executor: DbExecutor, now: Date, onlyEventIds?: readonly string[]): Promise<RacePackPlan> {
  const instant = now.toISOString();
  const pickups = await executor
    .select({
      id: events.id,
      postId: events.postId,
      eventName: events.eventName,
      coreEventName: events.coreEventName,
      activityType: events.activityType,
      types: events.types,
      categories: events.categories,
      location: events.location,
      links: events.links,
    })
    .from(events)
    .where(and(buildActiveEventCondition(instant, events), eq(events.activityType, ACTIVITY_TYPE_RACE_PACK_COLLECTION), isNull(events.mergedIntoEventId), onlyEventIds ? inArray(events.id, [...onlyEventIds]) : undefined))
    .orderBy(asc(events.id));
  const plan: RacePackPlan = { scanned: pickups.length, pairs: [], byTier: { high: 0, mid: 0, low: 0 }, noMatch: 0, noPost: 0, skippedExistingSuggestion: 0 };

  for (const pickup of pickups) {
    // The pickup's primary post: `events.post_id`, else its oldest linked post. A pickup with neither cannot be a suggestion row.
    let postId = pickup.postId;
    if (!postId) {
      const [linked] = await executor.select({ postId: eventPosts.postId }).from(eventPosts).where(eq(eventPosts.eventId, pickup.id)).orderBy(asc(eventPosts.createdAt), asc(eventPosts.postId)).limit(1);
      postId = linked?.postId ?? null;
    }
    if (!postId) {
      plan.noPost += 1;
      continue;
    }
    const [post] = await executor.select({ accountId: posts.accountId }).from(posts).where(eq(posts.id, postId)).limit(1);
    // A post row that is gone (or has no account) is the same as no post: an empty account id must never reach the matcher's uuid comparison.
    if (!post?.accountId) {
      plan.noPost += 1;
      continue;
    }
    const scheduleRows = await executor.select().from(schedules).where(eq(schedules.eventId, pickup.id)).orderBy(asc(schedules.eventStartDate), asc(schedules.id));
    const newEvent: EventInsertValues = {
      postId,
      sourceSocialMediaAccountId: post.accountId,
      eventName: pickup.eventName,
      types: pickup.types ?? [],
      categories: pickup.categories ?? [],
      location: pickup.location,
      hasPrivateContact: false,
      links: readStoredEventLinks(pickup.links),
      coreEventName: pickup.coreEventName,
      activityType: pickup.activityType,
    };
    const newSchedules: ScheduleInsertValues[] = scheduleRows.map((row) => ({
      isMainSchedule: row.isMainSchedule,
      eventStartDate: row.eventStartDate,
      // Story 11.33: the stored precision, so the admission pairs month with month and day with day.
      datePrecision: row.datePrecision,
      eventEndDate: row.eventEndDate,
      title: row.title,
      location: row.location,
      latitude: row.latitude,
      longitude: row.longitude,
    }));
    const usableDates = [...new Set(newSchedules.map((s) => s.eventStartDate).filter(Boolean))];
    // No tagged organizer handle is stored, so that leg is skipped (as the backlog drain does).
    const match = await findRacePackMatch(executor, newEvent, newSchedules, usableDates, { postId, accountId: post?.accountId, groupingReason: null }, null);
    if (!match) {
      plan.noMatch += 1;
      continue;
    }
    plan.byTier[match.tier] += 1;
    if (match.tier === 'low') continue;
    const [existing] = await executor
      .select({ id: eventMatchCandidates.id })
      .from(eventMatchCandidates)
      .where(
        or(
          and(eq(eventMatchCandidates.eventId, pickup.id), eq(eventMatchCandidates.candidateEventId, match.candidate.id)),
          and(eq(eventMatchCandidates.eventId, match.candidate.id), eq(eventMatchCandidates.candidateEventId, pickup.id))
        )
      )
      .limit(1);
    if (existing) {
      plan.skippedExistingSuggestion += 1;
      continue;
    }
    plan.pairs.push({ pickupId: pickup.id, mainId: match.candidate.id, tier: match.tier, score: match.score, postId });
  }
  return plan;
}

export interface RacePackApplyResult {
  merges: Array<{ pickupId: string; mainId: string; mergeId: string }>;
  suggestions: Array<{ pickupId: string; mainId: string; suggestionId: string }>;
}

/** The writes, in the caller's transaction (all or none). */
export async function applyRacePackPairs(tx: DbExecutor, pairs: readonly RacePackPair[], moderatorId: string): Promise<RacePackApplyResult> {
  const result: RacePackApplyResult = { merges: [], suggestions: [] };
  for (const pair of pairs) {
    if (pair.tier === 'high') {
      const merged = await mergeEvents(tx, pair.mainId, pair.pickupId, moderatorId, null);
      result.merges.push({ pickupId: pair.pickupId, mainId: pair.mainId, mergeId: merged.merge.id });
    } else {
      const [row] = await tx
        .insert(eventMatchCandidates)
        .values({ eventId: pair.pickupId, candidateEventId: pair.mainId, score: pair.score, postId: pair.postId })
        .onConflictDoNothing({ target: [eventMatchCandidates.eventId, eventMatchCandidates.candidateEventId] })
        .returning({ id: eventMatchCandidates.id });
      if (row) result.suggestions.push({ pickupId: pair.pickupId, mainId: pair.mainId, suggestionId: row.id });
    }
  }
  return result;
}

// ---- the runner core (no process, no db/client) ----

export interface RacePackConnection {
  db: Pick<typeof appDb, 'transaction'>;
  close(): Promise<void>;
}

export interface RacePackIO {
  argv: string[];
  env: Record<string, string | undefined>;
  connect(connectionString: string): Promise<RacePackConnection>;
  now(): Date;
  log(line: string): void;
  error(line: string): void;
  defaultRollbackDir: string;
  /** Test seam; defaults to the file system. */
  writeFile?: (filePath: string, content: string) => Promise<void>;
  readFile?: (filePath: string) => Promise<string>;
  /** Test seam: restricts the scan to these pickup ids. */
  onlyEventIds?: readonly string[];
}

type Parsed =
  | { ok: true; apply: boolean; moderatorId?: string; expectPlan?: string; rollbackDir?: string; restoreFile?: string }
  | { ok: false; error: string };

export function parseRacePackArgs(argv: string[]): Parsed {
  let apply = false;
  let moderatorId: string | undefined;
  let expectPlan: string | undefined;
  let rollbackDir: string | undefined;
  let restoreFile: string | undefined;
  const seen = new Set<string>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--') && seen.has(arg)) return { ok: false, error: `${arg} was given twice` };
    seen.add(arg);
    if (arg === '--apply') apply = true;
    else if (arg === '--moderator-id' || arg === '--expect-plan' || arg === '--rollback-dir' || arg === '--restore') {
      const value = argv[++i];
      if (value === undefined || value === '' || value.startsWith('--')) return { ok: false, error: `${arg} needs a value` };
      if (arg === '--moderator-id') moderatorId = value;
      else if (arg === '--expect-plan') expectPlan = value;
      else if (arg === '--rollback-dir') rollbackDir = value;
      else restoreFile = value;
    } else return { ok: false, error: arg.startsWith('--') ? `unknown option ${arg}` : 'unexpected argument' };
  }
  if (moderatorId !== undefined && !UUID.test(moderatorId)) return { ok: false, error: '--moderator-id must be a users.id uuid' };
  if (expectPlan !== undefined && !apply) return { ok: false, error: '--expect-plan only works with --apply' };
  return { ok: true, apply, moderatorId, expectPlan, rollbackDir, restoreFile };
}

function errorCode(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  const cause = (error as { cause?: { code?: unknown } } | null)?.cause?.code;
  const sqlstate = typeof code === 'string' ? code : typeof cause === 'string' ? cause : null;
  return `${error instanceof Error ? error.name : 'Error'}${sqlstate ? ` (code ${sqlstate})` : ''}`;
}

function printPlan(plan: RacePackPlan, log: (line: string) => void): void {
  log(`race-pack events scanned: ${plan.scanned}`);
  log(`by tier: high=${plan.byTier.high} mid=${plan.byTier.mid} low=${plan.byTier.low}, no match=${plan.noMatch}, no post=${plan.noPost}`);
  log(`pairs skipped, a suggestion row exists already: ${plan.skippedExistingSuggestion}`);
  log(`to act on: ${plan.pairs.length} (merge ${plan.pairs.filter((p) => p.tier === 'high').length}, suggest ${plan.pairs.filter((p) => p.tier === 'mid').length})`);
  for (const p of plan.pairs.slice(0, ID_PRINT_CAP)) log(`  pickup ${p.pickupId} -> main ${p.mainId} tier ${p.tier} score ${p.score.toFixed(2)}`);
  if (plan.pairs.length > ID_PRINT_CAP) log(`  ... and ${plan.pairs.length - ID_PRINT_CAP} more`);
  log(`Plan fingerprint: ${planFingerprint(plan.pairs)}`);
}

async function databaseHash(tx: DbExecutor): Promise<string> {
  const rows = (await tx.execute(sql`select current_database() as name, (select oid::text from pg_database where datname = current_database()) as oid`)) as unknown as Array<{ name: string; oid: string }>;
  return createHash('sha256').update(`${rows[0]?.name}:${rows[0]?.oid}`).digest('hex').slice(0, 8);
}

function stamp(now: Date): string {
  return now.toISOString().replace(/[:.]/g, '-');
}

export async function runRacePackBackfill(io: RacePackIO): Promise<number> {
  const args = parseRacePackArgs(io.argv);
  if (!args.ok) {
    io.error(`Refused: ${args.error}`);
    return EXIT_REFUSED;
  }
  const writeFile = io.writeFile ?? (async (filePath: string, content: string) => {
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, content, { mode: 0o600 });
  });
  const readFile = io.readFile ?? ((filePath: string) => fs.promises.readFile(filePath, 'utf8'));
  const writerUrl = io.env[WRITER_ENV_VAR]?.trim() ? io.env[WRITER_ENV_VAR] : undefined;
  const readUrl = io.env[READ_ENV_VAR]?.trim() ? io.env[READ_ENV_VAR] : undefined;

  if (args.restoreFile !== undefined) return restore(io, args, writerUrl, readFile);

  if (args.apply) {
    if (!writerUrl) {
      io.error(`Refused: --apply needs ${WRITER_ENV_VAR}.`);
      return EXIT_REFUSED;
    }
    if (!args.expectPlan) {
      io.error('Refused: --apply needs --expect-plan <fingerprint> from the dry run that was reviewed.');
      return EXIT_REFUSED;
    }
    if (!args.moderatorId) {
      io.error('Refused: --apply needs --moderator-id <users.id>.');
      return EXIT_REFUSED;
    }
  } else if (!readUrl) {
    io.error(`Refused: ${READ_ENV_VAR} is not set.`);
    return EXIT_REFUSED;
  }

  const connection = await io.connect((args.apply ? writerUrl : readUrl) as string);
  try {
    const now = io.now();
    if (!args.apply) {
      let plan!: RacePackPlan;
      let hash = '';
      await connection.db.transaction(
        async (tx) => {
          hash = await databaseHash(tx as unknown as DbExecutor);
          plan = await planRacePackLinks(tx as unknown as DbExecutor, now, io.onlyEventIds);
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' }
      );
      io.log(`DRY RUN: nothing is merged or written. Target: ${hash}`);
      printPlan(plan, io.log);
      return EXIT_OK;
    }

    // APPLY: plan inside the transaction, refuse on a different fingerprint, write the record file first, then act.
    const dir = args.rollbackDir ?? io.defaultRollbackDir;
    const planFile = path.join(dir, `race-pack-links-${stamp(now)}.json`);
    let refused: string | null = null;
    let result: RacePackApplyResult | undefined;
    let plan: RacePackPlan | undefined;
    await connection.db.transaction(async (tx) => {
      const executor = tx as unknown as DbExecutor;
      plan = await planRacePackLinks(executor, now, io.onlyEventIds);
      const fingerprint = planFingerprint(plan.pairs);
      if (fingerprint !== args.expectPlan) {
        refused = `the plan differs from the reviewed one (now ${fingerprint}); run the dry run again`;
        return;
      }
      await writeFile(
        planFile,
        JSON.stringify({ version: 1, kind: 'race-pack-links-plan', target: await databaseHash(executor), createdAt: now.toISOString(), fingerprint, planned: plan.pairs.map((p) => ({ pickupId: p.pickupId, mainId: p.mainId, tier: p.tier })) }, null, 2)
      );
      result = await applyRacePackPairs(executor, plan.pairs, args.moderatorId as string);
      // Same snapshot as the dry run, so a pickup or main event that changed after the plan was read is not merged on a stale view.
    }, { isolationLevel: 'repeatable read' });
    if (refused || !result || !plan) {
      io.error(`Refused: ${refused}`);
      return EXIT_REFUSED;
    }
    // The transaction has COMMITTED. From here a failure must never say "rolled back": the ids go to the console first, then the file.
    io.log('APPLIED (committed).');
    io.log(`event_merges journal ids (undoEventMerge): ${result.merges.map((m) => m.mergeId).join(', ') || 'none'}`);
    io.log(`suggestion row ids: ${result.suggestions.map((s) => s.suggestionId).join(', ') || 'none'}`);
    const appliedFile = planFile.replace(/\.json$/, '.applied.json');
    try {
      await writeFile(appliedFile, JSON.stringify({ version: 1, kind: 'race-pack-links-applied', merges: result.merges, suggestions: result.suggestions }, null, 2));
    } catch (error) {
      io.error(`The changes are COMMITTED, but the applied-rows file could not be written (${errorCode(error)}). Keep the ids printed above; do not run --apply again.`);
      return EXIT_FAILURE;
    }
    printPlan(plan, io.log);
    io.log(`merged: ${result.merges.length}, suggestions inserted: ${result.suggestions.length}`);
    io.log(`Record file: ${planFile}`);
    io.log(`Applied-rows file: ${appliedFile}`);
    return EXIT_OK;
  } catch (error) {
    io.error(`Failed: the transaction was rolled back, nothing was changed (${errorCode(error)}).`);
    return EXIT_FAILURE;
  } finally {
    await connection.close();
  }
}

async function restore(io: RacePackIO, args: Extract<Parsed, { ok: true }>, writerUrl: string | undefined, readFile: (p: string) => Promise<string>): Promise<number> {
  let applied: { kind?: unknown; suggestions?: Array<{ suggestionId?: unknown }> };
  try {
    applied = JSON.parse(await readFile(args.restoreFile as string));
  } catch {
    io.error('Refused: the restore file could not be read.');
    return EXIT_REFUSED;
  }
  if (applied.kind !== 'race-pack-links-applied' || !Array.isArray(applied.suggestions)) {
    io.error('Refused: the restore file is not an applied-rows file of this script (the .applied.json one).');
    return EXIT_REFUSED;
  }
  const ids = applied.suggestions.map((s) => s?.suggestionId).filter((id): id is string => typeof id === 'string' && UUID.test(id));
  const readUrl = io.env[READ_ENV_VAR]?.trim() ? io.env[READ_ENV_VAR] : undefined;
  if (args.apply && !writerUrl) {
    io.error(`Refused: --apply needs ${WRITER_ENV_VAR}.`);
    return EXIT_REFUSED;
  }
  if (!args.apply && !readUrl) {
    io.error(`Refused: ${READ_ENV_VAR} is not set.`);
    return EXIT_REFUSED;
  }
  const connection = await io.connect((args.apply ? writerUrl : readUrl) as string);
  try {
    let deleted = 0;
    let kept = 0;
    await connection.db.transaction(async (tx) => {
      const executor = tx as unknown as DbExecutor;
      const rows = ids.length === 0 ? [] : await executor.select({ id: eventMatchCandidates.id, status: eventMatchCandidates.status }).from(eventMatchCandidates).where(inArray(eventMatchCandidates.id, ids));
      const pending = rows.filter((r) => r.status === 'pending').map((r) => r.id);
      kept = rows.length - pending.length;
      deleted = pending.length;
      if (args.apply && pending.length > 0) {
        await executor.delete(eventMatchCandidates).where(and(inArray(eventMatchCandidates.id, pending), eq(eventMatchCandidates.status, 'pending')));
      }
    }, args.apply ? undefined : { isolationLevel: 'repeatable read', accessMode: 'read only' });
    io.log(args.apply ? 'RESTORE APPLIED.' : 'RESTORE DRY RUN: nothing is deleted.');
    io.log(`suggestion rows listed: ${ids.length}, ${args.apply ? 'deleted' : 'would delete'} (still pending): ${deleted}, kept (resolved since): ${kept}`);
    io.log('Merges are not undone here: use undoEventMerge with the journal ids (docs/infrastructure/7-event-dedup.md).');
    return EXIT_OK;
  } catch (error) {
    io.error(`Failed: the transaction was rolled back, nothing was changed (${errorCode(error)}).`);
    return EXIT_FAILURE;
  } finally {
    await connection.close();
  }
}
