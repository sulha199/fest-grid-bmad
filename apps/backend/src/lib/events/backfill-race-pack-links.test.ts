import test from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { eq, inArray, or } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { eventMatchCandidates, eventMerges, eventPosts, eventSlugAliases, events, postAccountAssociations, posts, schedules, socialMediaAccountProfiles, users } from '@festgrid/database';
import { RACE_PACK_NEVER_WRITTEN_FIELDS } from '@festgrid/domain/events';
import { db } from '../../db/client.js';
import { assertLocalDatabase } from '../test-support/assert-local-database.js';
import { insertEventWithPrimaryPost } from './set-event-primary-post.js';
import { undoEventMerge } from './merge-events.js';
import {
  EXIT_FAILURE,
  EXIT_OK,
  EXIT_REFUSED,
  WRITER_ENV_VAR,
  planFingerprint,
  planRacePackLinks,
  runRacePackBackfill,
  type RacePackConnection,
  type RacePackIO,
} from './backfill-race-pack-links.js';

/** Story 11.11 (AC 5): the race-pack step on the LOCAL database, made-up fixtures (year 2031, `.example` hosts). */
assertLocalDatabase();

const LOCAL_URL = process.env.DATABASE_URL as string;
const NOW = new Date('2031-03-01T00:00:00.000Z');
const PICKUP = 'RACE_PACK_COLLECTION';

test('backfill-race-pack-links (local database)', async (t) => {
  const suffix = `${Date.now()}-rpl`;
  const tempDirs: string[] = [];
  const eventIds: string[] = [];
  const postIds: string[] = [];
  const key = new Map<string, string>();
  const tempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'race-pack-links-'));
    tempDirs.push(dir);
    return dir;
  };

  const [account] = await db.insert(socialMediaAccountProfiles).values({ accountId: `acc-${suffix}`, platform: 'instagram', displayName: 'RPL Org', username: `rpl_${suffix}`, accountType: 'ORGANIZER_VENUE_EVENT', accountTypeStatus: 'CONFIRMED' }).returning();
  const [moderator] = await db.insert(users).values({ email: `rpl-mod-${suffix}@example.com`, name: 'RPL Moderator', role: 'moderator' }).returning();

  t.after(async () => {
    const mine = eventIds;
    if (mine.length > 0) {
      await db.delete(eventMerges).where(inArray(eventMerges.winnerEventId, mine));
      await db.delete(eventMatchCandidates).where(or(inArray(eventMatchCandidates.eventId, mine), inArray(eventMatchCandidates.candidateEventId, mine)));
      await db.delete(eventSlugAliases).where(inArray(eventSlugAliases.eventId, mine));
      await db.delete(schedules).where(inArray(schedules.eventId, mine));
      await db.delete(eventPosts).where(inArray(eventPosts.eventId, mine));
      await db.delete(events).where(inArray(events.id, mine));
    }
    if (postIds.length > 0) {
      await db.delete(postAccountAssociations).where(inArray(postAccountAssociations.postId, postIds));
      await db.delete(posts).where(inArray(posts.id, postIds));
    }
    await db.delete(users).where(eq(users.id, moderator.id));
    await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.id, account.id));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  async function makeEvent(k: string, name: string, startDate: string, opts: { core?: string | null; activityType?: string | null; location?: string } = {}) {
    const [post] = await db.insert(posts).values({ accountId: account.id, platform: 'instagram', postUrl: `https://instagram.example/p/${k}-${suffix}`, publishedAt: new Date('2031-01-01T00:00:00Z') }).returning();
    postIds.push(post.id);
    await db.insert(postAccountAssociations).values({ postId: post.id, accountId: account.id, role: 'PUBLISHER' });
    const inserted = await insertEventWithPrimaryPost(db, {
      eventName: name,
      location: opts.location ?? 'Stored Hall',
      hasPrivateContact: false,
      postId: post.id,
      sourceSocialMediaAccountId: account.id,
      coreEventName: opts.core === undefined ? name : opts.core,
      activityType: opts.activityType ?? null,
    } as never);
    if (!inserted) throw new Error('expected insert');
    eventIds.push(inserted.id);
    key.set(k, inserted.id);
    await db.insert(schedules).values({ eventId: inserted.id, eventStartDate: startDate, isMainSchedule: true, location: opts.location ?? 'Stored Hall' });
    return inserted.id;
  }
  const idOf = (k: string) => key.get(k) as string;

  // high: same core name, same day, same venue, same account. mid: a pickup 5 days before (outside the 2-day window, inside the race window).
  const mainHigh = await makeEvent('main-high', `Quokka Run ${suffix}`, '2031-04-10');
  const pickHigh = await makeEvent('pick-high', `Quokka Run Pickup ${suffix}`, '2031-04-10', { core: `Quokka Run ${suffix}`, activityType: PICKUP });
  const mainMid = await makeEvent('main-mid', `Wombat Run ${suffix}`, '2031-05-10');
  const pickMid = await makeEvent('pick-mid', `Wombat Run Pickup ${suffix}`, '2031-05-05', { core: `Wombat Run ${suffix}`, activityType: PICKUP });
  const pickNone = await makeEvent('pick-none', `Lonely Run Pickup ${suffix}`, '2031-06-05', { core: `Lonely Run ${suffix}`, activityType: PICKUP });
  const pickPast = await makeEvent('pick-past', `Old Run Pickup ${suffix}`, '2020-01-05', { core: `Old Run ${suffix}`, activityType: PICKUP });
  await makeEvent('main-old', `Old Run ${suffix}`, '2020-01-10');
  const onlyIds = [pickHigh, pickMid, pickNone, pickPast];

  async function plan(only: readonly string[] = onlyIds) {
    return db.transaction(async (tx) => planRacePackLinks(tx as never, NOW, only), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  const snapshot = async () => ({
    events: await db.select().from(events).where(inArray(events.id, eventIds)).orderBy(events.id),
    candidates: await db.select().from(eventMatchCandidates).where(or(inArray(eventMatchCandidates.eventId, eventIds), inArray(eventMatchCandidates.candidateEventId, eventIds))),
    merges: await db.select().from(eventMerges).where(inArray(eventMerges.winnerEventId, eventIds)),
  });

  function io(argv: string[], over: Partial<RacePackIO> = {}) {
    const out: string[] = [];
    const err: string[] = [];
    const connected: string[] = [];
    const real: RacePackIO = {
      argv,
      env: { DATABASE_URL: 'synthetic-read-marker', [WRITER_ENV_VAR]: 'synthetic-writer-marker' },
      async connect(url: string): Promise<RacePackConnection> {
        connected.push(url);
        const client = postgres(LOCAL_URL, { max: 1, prepare: false });
        return { db: drizzle(client, { schema }), close: () => client.end() };
      },
      now: () => NOW,
      log: (line) => out.push(line),
      error: (line) => err.push(line),
      defaultRollbackDir: path.join(tempDir(), 'default'),
      onlyEventIds: onlyIds,
      ...over,
    };
    return { real, out, err, connected, text: () => [...out, ...err].join('\n') };
  }
  async function fingerprint(): Promise<string> {
    const dry = io([]);
    assert.strictEqual(await runRacePackBackfill(dry.real), EXIT_OK, dry.text());
    return dry.out.find((l) => l.startsWith('Plan fingerprint: '))!.slice('Plan fingerprint: '.length);
  }

  await t.test('the plan: tier high and mid pairs, low or no match nothing, a past pickup is not read', async () => {
    const p = await plan();
    assert.strictEqual(p.scanned, 3, 'the past pickup is not scanned');
    const byPickup = new Map(p.pairs.map((x) => [x.pickupId, x]));
    assert.strictEqual(byPickup.get(pickHigh)?.mainId, mainHigh);
    assert.strictEqual(byPickup.get(pickHigh)?.tier, 'high');
    assert.strictEqual(byPickup.get(pickMid)?.mainId, mainMid);
    assert.strictEqual(byPickup.get(pickMid)?.tier, 'mid');
    assert.ok(!byPickup.has(pickNone) && !byPickup.has(pickPast));
    assert.strictEqual(p.noMatch, 1);
    assert.strictEqual(planFingerprint(p.pairs), planFingerprint((await plan()).pairs), 'a second plan has the same fingerprint');
  });

  await t.test('the dry run writes nothing, needs no writer variable and prints counts and ids only', async () => {
    const before = await snapshot();
    const dry = io([], { env: { DATABASE_URL: 'synthetic-read-marker' } });
    assert.strictEqual(await runRacePackBackfill(dry.real), EXIT_OK, dry.text());
    assert.deepStrictEqual(dry.connected, ['synthetic-read-marker']);
    assert.ok(dry.out.some((l) => l.startsWith('DRY RUN')));
    assert.ok(dry.out.some((l) => l.includes(pickHigh) && l.includes('tier high')));
    assert.ok(!dry.text().includes('Quokka') && !dry.text().includes(suffix), 'no name in the output');
    assert.deepStrictEqual(await snapshot(), before);
  });

  await t.test('apply is refused before any connection without the writer variable, --expect-plan or --moderator-id; a wrong fingerprint is refused', async () => {
    const before = await snapshot();
    const cases: Array<[string[], Partial<RacePackIO>]> = [
      [['--apply', '--expect-plan', 'abc', '--moderator-id', moderator.id], { env: { DATABASE_URL: 'x' } }],
      [['--apply', '--moderator-id', moderator.id], {}],
      [['--apply', '--expect-plan', 'abc'], {}],
      [['--expect-plan', 'abc'], {}],
      [['--apply', '--expect-plan', 'abc', '--moderator-id', 'not-a-uuid'], {}],
      [['--bogus'], {}],
    ];
    for (const [argv, over] of cases) {
      const run = io(argv, over);
      assert.strictEqual(await runRacePackBackfill(run.real), EXIT_REFUSED, argv.join(' '));
      assert.deepStrictEqual(run.connected, [], 'no connection was opened');
    }
    const wrong = io(['--apply', '--expect-plan', '000000000000', '--moderator-id', moderator.id, '--rollback-dir', path.join(tempDir(), 'r')]);
    assert.strictEqual(await runRacePackBackfill(wrong.real), EXIT_REFUSED, wrong.text());
    assert.deepStrictEqual(wrong.connected, ['synthetic-writer-marker']);
    assert.deepStrictEqual(await snapshot(), before, 'nothing changed');
  });

  await t.test('apply: a high pair is merged and journaled, a mid pair becomes one suggestion, the winner keeps its own fields; a rerun finds nothing', async () => {
    const winnerBefore = (await db.select().from(events).where(eq(events.id, mainHigh)))[0];
    const fp = await fingerprint();
    const dir = path.join(tempDir(), 'rollback');
    const run = io(['--apply', '--expect-plan', fp, '--moderator-id', moderator.id, '--rollback-dir', dir]);
    assert.strictEqual(await runRacePackBackfill(run.real), EXIT_OK, run.text());
    assert.ok(run.out.includes('merged: 1, suggestions inserted: 1'), run.text());
    assert.ok(!run.text().includes('Quokka'));

    const [loser] = await db.select().from(events).where(eq(events.id, pickHigh));
    assert.ok(loser.deletedAt !== null && loser.mergedIntoEventId === mainHigh, 'the pickup is the loser');
    const [winner] = await db.select().from(events).where(eq(events.id, mainHigh));
    for (const field of RACE_PACK_NEVER_WRITTEN_FIELDS) assert.strictEqual(winner[field], winnerBefore[field], field);
    const journal = await db.select().from(eventMerges).where(eq(eventMerges.winnerEventId, mainHigh));
    assert.strictEqual(journal.length, 1);
    assert.strictEqual(journal[0].loserEventId, pickHigh);
    const suggestions = await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.eventId, pickMid));
    assert.strictEqual(suggestions.length, 1);
    assert.deepStrictEqual([suggestions[0].candidateEventId, suggestions[0].status], [mainMid, 'pending']);

    const files = fs.readdirSync(dir);
    const applied = files.find((f) => f.endsWith('.applied.json')) as string;
    const record = JSON.parse(fs.readFileSync(path.join(dir, applied), 'utf8'));
    assert.strictEqual(record.suggestions.length, 1);
    assert.strictEqual(record.merges[0].mergeId, journal[0].id);
    assert.ok(files.length === 2, 'the record file and the applied-rows file');

    // A second run: the merged pickup is not active any more and the pair of the mid event has a suggestion row (any status): nothing to do.
    const again = await plan();
    assert.strictEqual(again.pairs.length, 0);
    assert.strictEqual(again.skippedExistingSuggestion, 1);
    // A resolved pair is never suggested again either.
    await db.update(eventMatchCandidates).set({ status: 'rejected' }).where(eq(eventMatchCandidates.id, suggestions[0].id));
    assert.strictEqual((await plan()).pairs.length, 0);
    await db.update(eventMatchCandidates).set({ status: 'pending' }).where(eq(eventMatchCandidates.id, suggestions[0].id));

    // Restore: dry run first, then apply; a resolved suggestion is kept.
    const appliedPath = path.join(dir, applied);
    const restoreDry = io(['--restore', appliedPath]);
    assert.strictEqual(await runRacePackBackfill(restoreDry.real), EXIT_OK, restoreDry.text());
    assert.ok(restoreDry.out.some((l) => l.includes('would delete) (still pending): 1') || l.includes('would delete (still pending): 1')), restoreDry.text());
    assert.strictEqual((await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.eventId, pickMid))).length, 1);
    await db.update(eventMatchCandidates).set({ status: 'accepted' }).where(eq(eventMatchCandidates.id, suggestions[0].id));
    const keep = io(['--restore', appliedPath, '--apply']);
    assert.strictEqual(await runRacePackBackfill(keep.real), EXIT_OK, keep.text());
    assert.ok(keep.out.some((l) => l.includes('deleted (still pending): 0, kept (resolved since): 1')), keep.text());
    assert.strictEqual((await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.eventId, pickMid))).length, 1);
    await db.update(eventMatchCandidates).set({ status: 'pending' }).where(eq(eventMatchCandidates.id, suggestions[0].id));
    const del = io(['--restore', appliedPath, '--apply']);
    assert.strictEqual(await runRacePackBackfill(del.real), EXIT_OK, del.text());
    assert.strictEqual((await db.select().from(eventMatchCandidates).where(eq(eventMatchCandidates.eventId, pickMid))).length, 0);

    // The merge is undone with undoEventMerge, which restores both events.
    await db.transaction(async (tx) => undoEventMerge(tx, journal[0].id, moderator.id));
    const [back] = await db.select().from(events).where(eq(events.id, pickHigh));
    assert.ok(back.deletedAt === null && back.mergedIntoEventId === null);
    await db.delete(eventMerges).where(eq(eventMerges.id, journal[0].id));
  });

  await t.test('a restore file that is not this script\'s applied-rows file is refused', async () => {
    const file = path.join(tempDir(), 'x.json');
    fs.writeFileSync(file, JSON.stringify({ kind: 'something-else' }));
    const run = io(['--restore', file]);
    assert.strictEqual(await runRacePackBackfill(run.real), EXIT_REFUSED);
    const missing = io(['--restore', path.join(tempDir(), 'none.json')]);
    assert.strictEqual(await runRacePackBackfill(missing.real), EXIT_REFUSED);
    // Review 2026-12-18: a null entry in the list is skipped, never a crash.
    const withNull = path.join(tempDir(), 'null.json');
    fs.writeFileSync(withNull, JSON.stringify({ kind: 'race-pack-links-applied', suggestions: [null, {}] }));
    const nulls = io(['--restore', withNull]);
    assert.strictEqual(await runRacePackBackfill(nulls.real), EXIT_OK, nulls.text());
  });

  await t.test('all or nothing: a failure on the second pair leaves nothing, and the error is printed as a class and code only', async () => {
    const before = await snapshot();
    const fp = await fingerprint();
    const run = io(['--apply', '--expect-plan', fp, '--moderator-id', moderator.id, '--rollback-dir', path.join(tempDir(), 'rb')]);
    // A moderator id that is not a user: the merge's journal insert fails (foreign key), after the first write attempt.
    run.real.argv = ['--apply', '--expect-plan', fp, '--moderator-id', '00000000-0000-4000-8000-000000000000', '--rollback-dir', path.join(tempDir(), 'rb')];
    const code = await runRacePackBackfill(run.real);
    assert.strictEqual(code, EXIT_FAILURE, run.text());
    assert.ok(/code \d{5}/.test(run.text()) && !run.text().includes('00000000-0000-4000'), run.text());
    assert.deepStrictEqual(await snapshot(), before);
  });
});
