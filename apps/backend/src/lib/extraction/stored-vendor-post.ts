import { and, desc, eq, gte, isNull, or, sql, type SQL } from 'drizzle-orm';
import { scraperActorRuns } from '@festgrid/database';
import { buildPostImageUrls, dedupeImageUrlsByFileName } from '@festgrid/domain';
import { isImageUrlExpired, reextractRefreshReasons } from '@festgrid/domain/posts';
import { parsePlatformPostIdentity } from '@festgrid/domain/scraper';
import { db } from '../../db/client.js';
import type { DbExecutor } from '../events/set-event-primary-post.js';
import { fetchApifyRunOutput, fetchBrightDataRunOutput, type VendorRunOutput } from '../scraper/fetch-vendor-run-output.js';

// Every re-extract reads what Apify or Bright Data already delivered for a post BEFORE it asks for the post again (owner decision
// 2026-12-27): the caption and image links come from the stored dataset, and a new scrape is only for slides the stored data cannot
// give (missing or expired links). Two places hold a dataset: our copy of a run's items (`scraper_actor_runs.raw_output`, free and
// cleared 30 days after the run) and, when that copy does not have the post, the vendor's own dataset (Apify run dataset, Bright Data
// snapshot; both expire). Nothing here writes, and no caption or URL is logged.

export type StoredPostSource = 'run_output' | 'apify_dataset' | 'brightdata_dataset';

/** What one dataset item says about a post. `caption` is '' for an item with none (a flyer-only post). */
export interface StoredPostItem {
  caption: string;
  imageUrl: string | null;
  additionalImageUrls: string[];
  ownerUsername?: string;
  ownerId?: string;
  ownerDisplayName?: string;
  publishedAt?: string;
}

export interface StoredVendorPost {
  /** The newest non-empty caption; '' when every dataset that holds the post has none; null when no dataset holds the post. */
  caption: string | null;
  captionSource: StoredPostSource | null;
  /** One entry per dataset that holds the post, newest run first. */
  items: Array<StoredPostItem & { source: StoredPostSource; runStartedAt: Date }>;
  /** Vendor datasets asked for and not readable (expired, deleted, or the vendor did not answer). */
  unreadableDatasets: number;
}

export const EMPTY_STORED_VENDOR_POST: StoredVendorPost = { caption: null, captionSource: null, items: [], unreadableDatasets: 0 };

/** Runs whose stored copy mentions the post, newest first. */
const MAX_STORED_RUNS = 10;
/** Runs with no stored copy whose vendor dataset is read (the post's own run first). */
const MAX_VENDOR_DATASETS = 3;
/** A URL that is not stored has no account to narrow by; older datasets are gone at the vendor anyway. */
const UNKNOWN_ACCOUNT_LOOKBACK_DAYS = 45;
const VENDOR_READ_TIMEOUT_MS = 15_000;

export type VendorRunReader = (runId: string) => Promise<VendorRunOutput>;
const defaultReaders: Record<'APIFY' | 'BRIGHTDATA', VendorRunReader> = { APIFY: fetchApifyRunOutput, BRIGHTDATA: fetchBrightDataRunOutput };
let readers = defaultReaders;

/** Test seam: a test must never call a vendor. Call with no argument to restore. */
export function setVendorRunReaders(next?: Partial<typeof defaultReaders>): void {
  readers = { ...defaultReaders, ...next };
}

/** `raw_output` is sometimes a JSON string holding the array (drizzle/postgres.js double-encoding). */
export function parseRunItems(rawOutput: unknown): unknown[] {
  let value = rawOutput;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
const urls = (value: unknown): string[] => (Array.isArray(value) ? value.filter((url): url is string => typeof url === 'string' && url !== '') : []);

function images(cover: string | undefined, slides: string[]): Pick<StoredPostItem, 'imageUrl' | 'additionalImageUrls'> {
  if (!cover) return { imageUrl: null, additionalImageUrls: dedupeImageUrlsByFileName(slides) };
  return { imageUrl: cover, additionalImageUrls: buildPostImageUrls(cover, slides).additionalImageUrls };
}

/**
 * The item as a post, when it is the post asked for; null otherwise (another post, or an error record). Pure on purpose: the record
 * mappers persist an unreadable record to the unprocessed-payload table, which a read of old data must not do. Field names are the
 * ones those mappers read.
 */
export function readStoredItem(vendor: 'APIFY' | 'BRIGHTDATA', item: unknown, shortcode: string): StoredPostItem | null {
  if (typeof item !== 'object' || item === null) return null;
  const r = item as Record<string, unknown>;
  if (r.error || r.error_code) return null;
  const url = text(r.url) ?? text(r.postUrl);
  const code = text(r.shortCode) ?? text(r.shortcode) ?? parsePlatformPostIdentity({ postUrl: url }).platformPostId;
  if (code !== shortcode) return null;

  if (vendor === 'BRIGHTDATA') {
    const photos = urls(r.photos);
    return {
      caption: text(r.description) ?? '',
      ...images(photos[0], photos.slice(1)),
      ownerUsername: text(r.user_posted),
      publishedAt: text(r.date_posted),
    };
  }
  const childUrls = Array.isArray(r.childPosts) ? urls(r.childPosts.map((child) => (child as { displayUrl?: unknown } | null)?.displayUrl)) : [];
  return {
    caption: text(r.caption) ?? text(r.text) ?? text(r.description) ?? '',
    ...images(text(r.displayUrl) ?? text(r.imageUrl), childUrls),
    ownerUsername: text(r.ownerUsername),
    ownerId: text(r.ownerId),
    ownerDisplayName: text(r.ownerFullName),
    publishedAt: text(r.timestamp),
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('dataset read timed out')), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/**
 * Everything the stored datasets say about one post. The stored copies are read first; a vendor dataset is asked only for runs that
 * have no stored copy (the post's own run first, then the account's), and only while no dataset has given the post a caption and an
 * image, within `vendorBudgetMs`. Never throws for a vendor: an unreadable dataset is counted.
 */
export async function findStoredVendorPost(input: {
  shortcode: string;
  /** `posts.account_id`; absent for a URL that is not stored. */
  accountId?: string;
  /** `posts.scraper_actor_run_id`, the run that delivered the post. */
  linkedRunId?: string | null;
  executor?: DbExecutor;
  vendorBudgetMs?: number;
  now?: Date;
}): Promise<StoredVendorPost> {
  const { shortcode, accountId, linkedRunId } = input;
  const executor = input.executor ?? db;
  const now = input.now ?? new Date();
  const scope: SQL = accountId
    ? eq(scraperActorRuns.profileId, accountId)
    : gte(scraperActorRuns.startedAt, new Date(now.getTime() - UNKNOWN_ACCOUNT_LOOKBACK_DAYS * 86_400_000));
  const linked = linkedRunId ? eq(scraperActorRuns.id, linkedRunId) : undefined;
  const columns = {
    id: scraperActorRuns.id,
    vendor: scraperActorRuns.vendor,
    runId: scraperActorRuns.runId,
    startedAt: scraperActorRuns.startedAt,
  };

  const storedRuns = await executor
    .select({ ...columns, rawOutput: scraperActorRuns.rawOutput })
    .from(scraperActorRuns)
    .where(or(linked, and(scope, sql`strpos(${scraperActorRuns.rawOutput}::text, ${shortcode}) > 0`)))
    .orderBy(desc(scraperActorRuns.startedAt))
    .limit(MAX_STORED_RUNS);

  const items: StoredVendorPost['items'] = [];
  const readRunIds = new Set<string>();
  const collect = (run: { id: string; vendor: 'APIFY' | 'BRIGHTDATA'; startedAt: Date }, rows: unknown[], source: StoredPostSource) => {
    for (const row of rows) {
      const item = readStoredItem(run.vendor, row, shortcode);
      if (!item) continue;
      items.push({ ...item, source, runStartedAt: run.startedAt });
      readRunIds.add(run.id);
      return;
    }
  };
  for (const run of storedRuns) collect(run, parseRunItems(run.rawOutput), 'run_output');

  let unreadableDatasets = 0;
  const complete = () => items.some((item) => item.caption !== '' && item.imageUrl);
  // A vendor dataset is narrowed by the post's run or its account; with neither there is nothing to ask for.
  if (!complete() && (linkedRunId || accountId)) {
    // A run id of ours (`sync-unstarted-...`) names no dataset at the vendor.
    const without = await executor
      .select(columns)
      .from(scraperActorRuns)
      .where(and(or(linked, accountId ? and(scope, isNull(scraperActorRuns.rawOutput)) : undefined), sql`${scraperActorRuns.runId} NOT LIKE 'sync-unstarted-%'`))
      .orderBy(desc(sql`${scraperActorRuns.id} = ${linkedRunId ?? null}`), desc(scraperActorRuns.startedAt))
      .limit(MAX_VENDOR_DATASETS);
    const deadline = Date.now() + (input.vendorBudgetMs ?? VENDOR_READ_TIMEOUT_MS * 2);
    for (const run of without) {
      if (complete()) break;
      if (readRunIds.has(run.id)) continue;
      const left = deadline - Date.now();
      if (left <= 0) break;
      try {
        const output = await withTimeout(readers[run.vendor](run.runId), Math.min(VENDOR_READ_TIMEOUT_MS, left));
        collect(run, output.items, run.vendor === 'APIFY' ? 'apify_dataset' : 'brightdata_dataset');
      } catch (error) {
        unreadableDatasets += 1;
        console.warn(`[stored-vendor-post] a ${run.vendor} dataset could not be read (${error instanceof Error ? error.name : 'error'})`);
      }
    }
  }

  items.sort((a, b) => b.runStartedAt.getTime() - a.runStartedAt.getTime());
  const captioned = items.find((item) => item.caption !== '') ?? items[0];
  return {
    caption: captioned?.caption ?? null,
    captionSource: captioned?.source ?? null,
    items,
    unreadableDatasets,
  };
}

/** A dataset item whose links can all still be fetched. */
export function hasLiveImages(item: Pick<StoredPostItem, 'imageUrl' | 'additionalImageUrls'>, now: Date): boolean {
  return Boolean(item.imageUrl) && ![item.imageUrl as string, ...item.additionalImageUrls].some((url) => isImageUrlExpired(url, now));
}

/**
 * The dataset items worth saving over a post's images, newest first: links still live, and either the post's images need a refresh
 * or the item knows more slides than the post does. The caller saves them through `saveRefreshedPostImages`, the one rule.
 */
export function storedImageCandidates<T extends Pick<StoredPostItem, 'imageUrl' | 'additionalImageUrls'>>(
  post: Parameters<typeof reextractRefreshReasons>[0],
  items: readonly T[],
  now: Date
): T[] {
  const stale = reextractRefreshReasons(post, now).length > 0;
  const known = post.additionalImageUrls?.length ?? 0;
  return items.filter((item) => hasLiveImages(item, now) && (stale || item.additionalImageUrls.length > known));
}
