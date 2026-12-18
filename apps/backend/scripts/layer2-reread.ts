#!/usr/bin/env tsx
/**
 * Story 11.15 -- the OPERATOR script of the layer 2 re-read (not a harness script: it calls a model). Run on the owner's machine, after the
 * merge, with the owner's per-step go-ahead:
 *
 *   LAYER2_SOURCE_DATABASE_URL = the production `backup_ro` URL (read only)   DATABASE_URL = the LOCAL database (bookkeeping only)
 *   npx tsx scripts/layer2-reread.ts --list [--shortlist-file <path outside the repository>]
 *   npx tsx scripts/layer2-reread.ts --read --model <name> --max-total-usd <n> [--picks <file>] [--limit <n>] [--canary] [--again] [--answers-dir <dir>]
 *
 * `--list` is read only and prints counts and ids (never a caption or a link); the shortlist file (id, account kind, post link) is written
 * only where the owner points it and never inside the repository. `--read` reads the posts that have a caption or a readable full image,
 * plus the shortlist posts the owner PICKED (a pick not on the shortlist refuses the whole run). A picked post is scraped right before it
 * is read, through the app's post scraper (its usage rows land in the LOCAL database); its caption lives in memory for that one read and is
 * never stored (AC 4). Each answer is facts only, one file per post, resumable. The definition `backfill-active-events-reread` reads the folder.
 *
 * `db/client` and the scraper chain are imported lazily, only by the mode that needs them, so importing this module opens no connection.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { and, eq, inArray } from 'drizzle-orm';
import * as schema from '@festgrid/database';
import { eventPosts, events, posts, schedules } from '@festgrid/database';
import { REEXTRACT_MAX_CAROUSEL_IMAGES } from '@festgrid/domain/posts';
import { isScrapableAccountType } from '@festgrid/domain/scraper';
import { isLocalDatabaseUrl } from '../src/lib/test-support/assert-local-database.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import {
  answersDirAllowed,
  defaultAnswersDir,
  insideRepositoryUnprotected,
  readOneAnswer,
  readSkipMarker,
  writeAnswer,
  writeSkipMarker,
  type Layer2Answer,
  type SkipReason,
} from '../src/lib/layer2/layer2-answer.js';
import { ClaudeCliReader, type LocalModelReader } from '../src/lib/layer2/local-model-reader.js';
import { MIN_CALL_BUDGET_USD, readPost, type Layer2SourcePost, type Layer2StoredEventRef } from '../src/lib/layer2/read-post.js';
import { selectLayer2Sources, type Layer2SourceSet } from '../src/lib/layer2/select-layer2-posts.js';
import { selectRescrapeShortlist } from '../src/lib/layer2/select-rescrape-shortlist.js';

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 2;
const CANARY_POSTS = 3;
const SCRAPE_BUDGET_MS = 5 * 60_000;
const ID_PRINT_CAP = 50;
/** A model call that cannot work at all (no binary, a refused command line, a crashing CLI) fails the same way for every post: stop after this many in a row. */
export const MAX_CONSECUTIVE_HARD_FAILURES = 3;
export const ANSWERS_DIR_VARIABLE = 'LAYER2_ANSWERS_DIR';
const HARD_FAILURE_KINDS = ['spawn', 'too-long', 'exit'] as const;

export interface ScrapedForRead {
  content: string;
  imageUrl: string | null;
  additionalImageUrls: string[];
}

export interface Layer2RereadIO {
  env: NodeJS.ProcessEnv;
  now: () => Date;
  log: (line: string) => void;
  error: (line: string) => void;
  /** Opens the read-only source connection. */
  connectSource: (url: string) => Promise<{ db: DbExecutor; close: () => Promise<void> }>;
  /** Scrapes one picked post right now. `null` = the platform has no such post. */
  scrape: (post: { platform: string; postUrl: string }) => Promise<ScrapedForRead | null>;
  /** The per-URL single-flight lease around a scrape (AD-34 Rule 7); `null` = a scrape of this post is already in flight. */
  claimScrape: (postUrl: string) => Promise<{ release: () => Promise<void> } | null>;
  makeReader: (options: { model: string; maxBudgetUsd: number }) => LocalModelReader;
  maxEvents: number;
  maxCarouselImages: number;
  /** Test seam: how many posts in a row may fail with the same spawn, too-long or exit failure before the run stops (default 3). */
  maxConsecutiveHardFailures?: number;
  /** Test seam: replaces the source selection (the default is `selectLayer2Sources`). */
  selectSources?: typeof selectLayer2Sources;
}

interface Options {
  mode: 'list' | 'read';
  shortlistFile?: string;
  model?: string;
  maxTotalUsd?: number;
  picks?: string;
  limit?: number;
  canary: boolean;
  again: boolean;
  answersDir?: string;
}

function parseArgs(argv: string[]): Options | string {
  const options: Options = { mode: 'list', canary: false, again: false };
  let mode: 'list' | 'read' | null = null;
  const takesValue = new Set(['--shortlist-file', '--model', '--max-total-usd', '--picks', '--limit', '--answers-dir']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--list' || arg === '--read') {
      if (mode !== null) return 'choose one of --list and --read';
      mode = arg === '--list' ? 'list' : 'read';
    } else if (arg === '--canary') options.canary = true;
    else if (arg === '--again') options.again = true;
    else if (takesValue.has(arg)) {
      const value = argv[++i];
      if (value === undefined || value.startsWith('--')) return `${arg} needs a value`;
      if (arg === '--shortlist-file') options.shortlistFile = value;
      else if (arg === '--model') options.model = value;
      else if (arg === '--picks') options.picks = value;
      else if (arg === '--answers-dir') options.answersDir = value;
      else {
        const number = Number(value);
        if (!Number.isFinite(number) || number <= 0) return `${arg} needs a positive number`;
        if (arg === '--max-total-usd') options.maxTotalUsd = number;
        else {
          options.limit = Math.floor(number);
          if (options.limit < 1) return `${arg} needs a whole number of 1 or more`;
        }
      }
    } else return `unknown argument ${arg}`;
  }
  if (mode === null) return 'choose one of --list and --read';
  options.mode = mode;
  return options;
}

/** Two URLs name one database when scheme-less host, port and database name agree (user and password are ignored). */
function databaseIdentity(url: string): string | null {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.toLowerCase()}:${parsed.port || '5432'}${parsed.pathname}`;
  } catch {
    return null;
  }
}

function factCount(answer: Layer2Answer): number {
  return answer.events.reduce(
    (sum, e) =>
      sum +
      (e.coreEventName ? 1 : 0) + (e.activityType ? 1 : 0) + e.prizes.length + e.promos.length + e.inclusions.length + (e.isFree ? 1 : 0) +
      e.eventTiers.length + e.schedules.reduce((n, s) => n + s.performers.length, 0),
    0,
  );
}

/** --again keeps the old answer when the new read has fewer events or fewer facts. */
export function isWeaker(next: Layer2Answer, previous: Layer2Answer): boolean {
  return next.events.length < previous.events.length || factCount(next) < factCount(previous);
}

function readPickIds(file: string): string[] {
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter((line) => line !== '');
}

/** A marker that cannot be written is not worth stopping the run for: the post is then only read again on the next resume. */
function writeMarker(dir: string, postId: string, reason: SkipReason, at: string): void {
  try {
    writeSkipMarker(dir, postId, reason, at);
  } catch {
    /* the next resume reads the post again */
  }
}

function count(kinds: Record<string, number>, key: string): void {
  kinds[key] = (kinds[key] ?? 0) + 1;
}

function printList(set: Layer2SourceSet, shortlist: string[], log: (line: string) => void): void {
  const byKind: Record<string, number> = {};
  let curators = 0;
  let overCap = 0;
  for (const post of set.posts.values()) {
    count(byKind, post.kind);
    if (post.curator) curators += 1;
    if (post.slidesBeyondCap > 0) overCap += 1;
  }
  log(`active events scanned: ${set.eventsScanned}`);
  log(`source posts: ${set.posts.size} (${Object.entries(byKind).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(' ') || 'none'})`);
  log(`curator posts: ${curators}, posts with slides beyond the carousel cap: ${overCap}`);
  log(`re-scrape shortlist: ${shortlist.length} posts`);
  for (const id of shortlist.slice(0, ID_PRINT_CAP)) log(`  ${id}`);
  if (shortlist.length > ID_PRINT_CAP) log(`  ... and ${shortlist.length - ID_PRINT_CAP} more (all of them are in the shortlist file)`);
}

async function loadReadInputs(db: DbExecutor, postId: string): Promise<{ post: Layer2SourcePost; platform: string; postUrl: string; scrapable: boolean; stored: Layer2StoredEventRef[] } | null> {
  const [row] = await db
    .select({
      id: posts.id,
      platform: posts.platform,
      postUrl: posts.postUrl,
      content: posts.content,
      imageUrl: posts.imageUrl,
      durableImageUrl: posts.durableImageUrl,
      additionalImageUrls: posts.additionalImageUrls,
      imageUrlExpiresAt: posts.imageUrlExpiresAt,
      publishedAt: posts.publishedAt,
    })
    .from(posts)
    .where(eq(posts.id, postId))
    .limit(1);
  if (!row) return null;
  const owner = await db
    .select({ type: schema.socialMediaAccountProfiles.accountType, status: schema.socialMediaAccountProfiles.accountTypeStatus, username: schema.socialMediaAccountProfiles.username, displayName: schema.socialMediaAccountProfiles.displayName })
    .from(posts)
    .innerJoin(schema.socialMediaAccountProfiles, eq(schema.socialMediaAccountProfiles.id, posts.accountId))
    .where(eq(posts.id, postId))
    .limit(1);
  const links = await db.select({ eventId: eventPosts.eventId }).from(eventPosts).where(eq(eventPosts.postId, postId));
  const primary = await db.select({ id: events.id }).from(events).where(eq(events.postId, postId));
  const eventIds = [...new Set([...links.map((l) => l.eventId), ...primary.map((p) => p.id)])].sort();
  const eventRows = eventIds.length ? await db.select({ id: events.id, eventName: events.eventName, deletedAt: events.deletedAt }).from(events).where(inArray(events.id, eventIds)) : [];
  const scheduleRows = eventIds.length
    ? await db.select({ eventId: schedules.eventId, start: schedules.eventStartDate, ticketPrice: schedules.ticketPrice }).from(schedules).where(and(inArray(schedules.eventId, eventIds)))
    : [];
  const stored: Layer2StoredEventRef[] = eventRows.map((event) => {
    const rows = scheduleRows.filter((r) => r.eventId === event.id);
    return {
      id: event.id,
      eventName: event.eventName,
      startDates: rows.map((r) => r.start),
      deleted: event.deletedAt !== null,
      priceTexts: rows.map((r) => r.ticketPrice ?? '').filter((p) => p.trim() !== ''),
    };
  });
  return {
    platform: row.platform,
    postUrl: row.postUrl,
    // The scrape gate (AD-34): the rule is `isScrapableAccountType`, asked of the owning account's row in the SOURCE database (the local
    // database holds no such account). No owner row = never classified = allowed, as in `post-scrape-gate.ts`.
    scrapable: owner[0] === undefined ? true : isScrapableAccountType(owner[0].type, owner[0].status),
    stored,
    post: {
      id: row.id,
      content: row.content,
      // The re-hosted full copy, else the post's own image link; never the stored thumbnail.
      imageUrl: row.durableImageUrl && row.durableImageUrl.trim() !== '' ? row.durableImageUrl : row.imageUrl,
      additionalImageUrls: row.additionalImageUrls ?? [],
      coverExpiresAt: row.imageUrlExpiresAt,
      publishedAt: row.publishedAt.toISOString(),
      ownerUsername: owner[0]?.username,
      ownerDisplayName: owner[0]?.displayName,
      curator: owner[0]?.type === 'CURATOR_GUIDE',
    },
  };
}

export async function runLayer2Reread(argv: string[], io: Layer2RereadIO): Promise<number> {
  const parsed = parseArgs(argv);
  if (typeof parsed === 'string') {
    io.error(`Refused: ${parsed}.`);
    return EXIT_REFUSED;
  }
  const options = parsed;
  const sourceUrl = io.env.LAYER2_SOURCE_DATABASE_URL;
  const localUrl = io.env.DATABASE_URL;
  if (!sourceUrl) {
    io.error('Refused: LAYER2_SOURCE_DATABASE_URL (the read-only source database) is not set.');
    return EXIT_REFUSED;
  }
  if (!isLocalDatabaseUrl(localUrl)) {
    io.error('Refused: DATABASE_URL must name the LOCAL database (the scraper chain writes its usage rows there).');
    return EXIT_REFUSED;
  }
  const sourceIdentity = databaseIdentity(sourceUrl);
  if (sourceIdentity === null || sourceIdentity === databaseIdentity(localUrl as string)) {
    io.error('Refused: LAYER2_SOURCE_DATABASE_URL and DATABASE_URL must name different databases.');
    return EXIT_REFUSED;
  }
  if (options.mode === 'read') {
    if (!options.model || options.maxTotalUsd === undefined) {
      io.error('Refused: --read needs --model and --max-total-usd.');
      return EXIT_REFUSED;
    }
  }
  if (options.shortlistFile && insideRepositoryUnprotected(options.shortlistFile)) {
    io.error('Refused: the shortlist file must be outside the repository (or in a private folder).');
    return EXIT_REFUSED;
  }
  const picks = options.picks ? readPickIds(options.picks) : [];
  const answersDir = options.answersDir ? path.resolve(options.answersDir) : defaultAnswersDir(io.env);
  if (!answersDirAllowed(answersDir)) {
    io.error('Refused: the answers folder must be outside the repository (or in a private folder, or the git-ignored default).');
    return EXIT_REFUSED;
  }

  const source = await io.connectSource(sourceUrl);
  try {
    const now = io.now();
    const set = await (io.selectSources ?? selectLayer2Sources)(source.db, { now, maxCarouselImages: io.maxCarouselImages });
    const shortlist = selectRescrapeShortlist(set, now);

    if (options.mode === 'list') {
      printList(set, shortlist, io.log);
      if (options.shortlistFile) {
        const lines = shortlist.map((id) => {
          const post = set.posts.get(id)!;
          return `${id}\t${post.curator ? 'curator' : 'other'}\t${post.postUrl}`;
        });
        fs.mkdirSync(path.dirname(path.resolve(options.shortlistFile)), { recursive: true });
        fs.writeFileSync(options.shortlistFile, `${lines.join('\n')}\n`, 'utf8');
        io.log(`shortlist file written: ${shortlist.length} rows`);
      }
      return EXIT_OK;
    }

    const notShortlisted = picks.filter((id) => !shortlist.includes(id));
    if (notShortlisted.length > 0) {
      io.error(`Refused: ${notShortlisted.length} pick(s) are not on the shortlist (nothing was scraped or read).`);
      return EXIT_REFUSED;
    }
    const pickSet = new Set(picks);
    // Picked posts go first, so a --canary or --limit run always reaches the scrape path.
    let queue = [...set.posts.values()]
      .filter((post) => post.kind !== 'none' || pickSet.has(post.postId))
      .map((post) => post.postId)
      .sort((a, b) => Number(pickSet.has(b)) - Number(pickSet.has(a)) || (a < b ? -1 : a > b ? 1 : 0));
    // A canary is at most 3 posts; an explicit smaller --limit wins (it never reads MORE than the owner asked for).
    const limit = options.canary ? Math.min(CANARY_POSTS, options.limit ?? CANARY_POSTS) : options.limit;
    const cap = options.maxTotalUsd as number;
    const reader = (budget: number) => io.makeReader({ model: options.model as string, maxBudgetUsd: budget });
    let spent = 0;
    const outcomes: Record<string, number> = {};
    let done = 0;
    // A post with an answer, or with a skip marker (a read that cannot give one), is not paid for again; --again reads it anew.
    if (!options.again) {
      queue = queue.filter((id) => {
        if (readOneAnswer(answersDir, id) === null && readSkipMarker(answersDir, id) === null) return true;
        count(outcomes, 'skipped');
        return false;
      });
    }
    if (limit !== undefined) queue = queue.slice(0, limit);
    let stoppedAtCap = false;
    let hardFailureKind: string | null = null;
    let hardFailureRun = 0;
    let stoppedForFailures = false;
    const hardFailureLimit = io.maxConsecutiveHardFailures ?? MAX_CONSECUTIVE_HARD_FAILURES;
    for (const [index, postId] of queue.entries()) {
      const label = `[${index + 1}/${queue.length}] ${postId}`;
      // The cap is hard: no call starts with less than the floor left of it.
      if (cap - spent < MIN_CALL_BUDGET_USD) {
        stoppedAtCap = true;
        break;
      }
      const inputs = await loadReadInputs(source.db, postId);
      if (!inputs) {
        count(outcomes, 'failed');
        io.log(`${label} failed (post missing)`);
        continue;
      }
      let post = inputs.post;
      const picked = pickSet.has(postId);
      let lease: { release: () => Promise<void> } | null = null;
      if (picked) {
        // The scrape gate and the single-flight lease come first (AD-34 Rules 6 and 7): a personal or unclassified-pending account is never
        // scraped, and one URL is never scraped twice at once.
        if (!inputs.scrapable) {
          count(outcomes, 'skipped');
          io.log(`${label} skipped (account-not-scrapable)`);
          continue;
        }
        lease = await io.claimScrape(inputs.postUrl);
        if (lease === null) {
          count(outcomes, 'skipped');
          io.log(`${label} skipped (scrape-in-flight)`);
          continue;
        }
      }
      try {
        if (picked) {
          // Scraped right before it is read (AC 3); caption and links live in memory for this one read (AC 4).
          let scraped: ScrapedForRead | null = null;
          let scrapeFailure = '';
          try {
            scraped = await io.scrape({ platform: inputs.platform, postUrl: inputs.postUrl });
          } catch (error) {
            scraped = null;
            scrapeFailure = error instanceof Error ? error.name.slice(0, 40) : 'unknown';
          }
          if (!scraped) {
            // Without a marker every later resume would scrape (and pay for) this post again, outside the spend cap.
            writeMarker(answersDir, postId, scrapeFailure ? 'scrape-error' : 'scrape-empty', now.toISOString());
            count(outcomes, 'failed');
            io.log(`${label} failed (scrape${scrapeFailure ? `: ${scrapeFailure}` : ': no result'})`);
            continue;
          }
          post = { ...post, content: scraped.content, imageUrl: scraped.imageUrl, additionalImageUrls: scraped.additionalImageUrls, coverExpiresAt: null };
        }
      } finally {
        await lease?.release();
      }
      const result = await readPost({
        post,
        storedEvents: inputs.stored,
        reader: reader(cap - spent),
        maxCostUsd: cap - spent,
        now,
        maxEvents: io.maxEvents,
        maxCarouselImages: io.maxCarouselImages,
      });
      spent += result.costUsd;
      done += 1;
      let outcome: string = result.outcome;
      let detail = result.failure ? ` (${result.failure})` : '';
      if (result.outcome === 'read' && result.answer) {
        const previous = options.again ? readOneAnswer(answersDir, postId) : null;
        if (previous && isWeaker(result.answer, previous)) {
          count(outcomes, 'kept-previous');
          io.log(`${label} kept the previous answer (the new read has fewer events or facts)`);
          continue;
        }
        try {
          writeAnswer(answersDir, result.answer);
        } catch (error) {
          // The read is paid for: a file that cannot be written (the folder, a disk, a cap) is counted and logged by class, and the run goes on.
          outcome = 'unwritable';
          detail = ` (${error instanceof Error ? error.name.slice(0, 40) : 'unknown'})`;
        }
      } else if (result.outcome === 'no-input' && picked) {
        // A picked post that scrapes with no caption and no image would be scraped (paid, outside the cap) again on every resume.
        writeMarker(answersDir, postId, 'no-input', now.toISOString());
      } else if (result.outcome === 'failed' && result.failure === 'invalid-answer') {
        writeMarker(answersDir, postId, 'invalid-answer', now.toISOString());
      }
      count(outcomes, outcome);
      io.log(`${label} ${outcome}${detail} requests=${result.requests}`);
      // The same hard failure post after post means the call itself cannot work: stop with one clear line instead of walking the whole queue.
      const kind = HARD_FAILURE_KINDS.find((k) => result.failure === `LocalModelError:${k}`) ?? null;
      if (kind !== null && kind === hardFailureKind) hardFailureRun += 1;
      else hardFailureRun = kind === null ? 0 : 1;
      hardFailureKind = kind;
      if (kind !== null && hardFailureRun >= hardFailureLimit) {
        stoppedForFailures = true;
        io.error(`Stopped: ${hardFailureRun} posts in a row failed with "${kind}"; the model CLI cannot work (check LAYER2_CLAUDE_BIN: a .cmd shim must be the real executable, the PATH, the proxy and certificate variables). No answer was lost; fix it and run again.`);
        break;
      }
    }
    io.log(`posts attempted: ${done}, outcomes: ${Object.entries(outcomes).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(' ') || 'none'}`);
    io.log(`spent: ${spent.toFixed(4)} USD of ${cap} USD${stoppedAtCap ? ' (stopped at the cap; run again to resume)' : ''}`);
    // The data script takes no flags: when this run used another folder than the shared default, say exactly what to set for it.
    if (path.resolve(answersDir) !== path.resolve(defaultAnswersDir(io.env))) {
      io.log('The answers folder of this run is not the default one. To plan with these answers, run the data script with:');
      io.log(`${ANSWERS_DIR_VARIABLE}=${answersDir}`);
    }
    return stoppedForFailures ? EXIT_FAILED : EXIT_OK;
  } finally {
    await source.close();
  }
}

async function main(): Promise<number> {
  // Imported here so importing this module (the test) loads no env and opens no connection of its own.
  const { loadBackendEnv } = await import('../src/env.js');
  const env = loadBackendEnv();
  return runLayer2Reread(process.argv.slice(2), {
    env: process.env,
    now: () => new Date(),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
    maxEvents: env.maxExtractedEventsPerPost,
    maxCarouselImages: Math.min(env.maxReextractCarouselImages, REEXTRACT_MAX_CAROUSEL_IMAGES),
    async connectSource(url) {
      const client = postgres(url, { max: 1, prepare: false });
      await client`set session characteristics as transaction read only`;
      return { db: drizzle(client, { schema }) as unknown as DbExecutor, close: () => client.end() };
    },
    async scrape({ platform, postUrl }) {
      const { fetchScrapedPost } = await import('../src/lib/scraper/post-scraper.js');
      const scraped = await fetchScrapedPost({ platform: platform as never, url: postUrl, budgetMs: SCRAPE_BUDGET_MS, order: ['apify', 'brightdata'] as never });
      return scraped ? { content: scraped.content ?? '', imageUrl: scraped.imageUrl ?? null, additionalImageUrls: scraped.additionalImageUrls ?? [] } : null;
    },
    async claimScrape(postUrl) {
      const { claimPostUrlScrape } = await import('../src/lib/scraper/post-url-scrape-lease.js');
      return claimPostUrlScrape(postUrl, SCRAPE_BUDGET_MS + 60_000);
    },
    makeReader: ({ model, maxBudgetUsd }) => new ClaudeCliReader({ model, maxBudgetUsd }),
  });
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`Layer 2 re-read failed (${error instanceof Error ? error.name : 'unknown error'}).`);
      process.exit(EXIT_FAILED);
    },
  );
}
