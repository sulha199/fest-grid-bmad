/**
 * The export of the re-extract bridge: for each post behind the asked event slugs, its caption and images, so the moderator's AI
 * session can read them itself.
 *
 * Stored data first (owner decision 2026-12-27, `stored-vendor-post.ts`): the caption and image links come from the post and from
 * what Apify or Bright Data already delivered. A scrape is made only for slides the stored data cannot give (links missing,
 * expired or not downloadable), or when the moderator asks to look for new slides; its caption is used only when no stored data
 * has one. The only writes are the fresh image links (the one rule of every re-extract) and the vendor usage of a scrape.
 */
import { eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import { eventPosts, eventSlugAliases, events, posts, schedules } from '@festgrid/database';
import { REEXTRACT_POST_PROVIDER_ORDER } from '@festgrid/domain/jobs';
import { isImageUrlExpired, reextractRefreshReasons } from '@festgrid/domain/posts';
import { parsePlatformPostIdentity, type ScrapedPost } from '@festgrid/domain/scraper';
import { db } from '../../../db/client.js';
import { findStoredVendorPost, type StoredPostSource } from '../../extraction/stored-vendor-post.js';
import { saveRefreshedPostImages, saveStoredDatasetImages } from '../../extraction/save-refreshed-post-images.js';
import { isStoredPostAccountScrapable } from '../../scraper/post-scrape-gate.js';
import { fetchScrapedPost } from '../../scraper/post-scraper.js';
import { claimPostUrlScrape } from '../../scraper/post-url-scrape-lease.js';
import type { RescrapeMode } from './contract.js';

const MAX_IMAGES_PER_POST = 40;
const MAX_IMAGE_DOWNLOAD_BYTES = 25 * 1024 * 1024;
const IMAGE_MAX_SIDE = 1440;
const SCRAPE_BUDGET_MS = 150_000;

export type CaptionSource = 'post' | StoredPostSource | 'rescrape';

export interface ExportedImage {
  /** 0 is the cover. */
  slide: number;
  /** base64 JPEG; absent when the link could not be downloaded. */
  jpeg?: string;
}

export interface ExportedPost {
  shortcode: string;
  url: string;
  grouping: string | null;
  title: string | null;
  publishedAt: string;
  ownerUsername: string | null;
  chainInFlight: boolean;
  accountScrapable: boolean;
  caption: string | null;
  captionSource: CaptionSource | null;
  datasets: Array<{ source: StoredPostSource; runStartedAt: string; slides: number; captionChars: number }>;
  unreadableDatasets: number;
  rescrape: { mode: RescrapeMode; done: boolean; reasons: string[]; result: 'not_needed' | 'ok' | 'failed' | 'refused' };
  /** Slides any source knows of (cover included), and the ones delivered. */
  slidesKnown: number;
  images: ExportedImage[];
  linkedEvents: Array<{ slug: string; name: string; deleted: boolean; merged: boolean; startDates: string[] }>;
  requestedSlugs: string[];
}

export type ImageDownloader = (url: string) => Promise<Buffer>;
export type PostScrape = (url: string) => Promise<ScrapedPost | null>;

export const downloadImageAsJpeg: ImageDownloader = async (url) => {
  if (new URL(url).protocol !== 'https:') throw new Error('not an https link');
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_IMAGE_DOWNLOAD_BYTES) throw new Error('image too large');
  return sharp(bytes).rotate().resize({ width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
};

const scrapeThroughChain: PostScrape = (url) =>
  fetchScrapedPost({ platform: 'instagram', url, budgetMs: SCRAPE_BUDGET_MS, order: REEXTRACT_POST_PROVIDER_ORDER });

type LinkSet = { imageUrl?: string | null; additionalImageUrls?: readonly string[] | null };
const linksOf = (set: LinkSet): string[] => [set.imageUrl, ...(set.additionalImageUrls ?? [])].filter((url): url is string => Boolean(url));

/** Downloads one link set at a time until one comes back whole; else keeps the one that gave the most images. */
async function downloadBestSet(sets: LinkSet[], slidesKnown: number, download: ImageDownloader): Promise<ExportedImage[]> {
  let best: ExportedImage[] = [];
  const tried = new Set<string>();
  for (const set of sets) {
    const links = linksOf(set).slice(0, MAX_IMAGES_PER_POST);
    const key = links.join(' ');
    if (links.length === 0 || tried.has(key)) continue;
    tried.add(key);
    const images: ExportedImage[] = [];
    for (const [slide, url] of links.entries()) {
      try {
        images.push({ slide, jpeg: (await download(url)).toString('base64') });
      } catch {
        images.push({ slide });
      }
    }
    const delivered = images.filter((image) => image.jpeg).length;
    if (delivered > best.filter((image) => image.jpeg).length) best = images;
    if (delivered === links.length && links.length >= Math.min(slidesKnown, MAX_IMAGES_PER_POST)) break;
  }
  return best;
}

/** The posts behind the slugs (a current slug or an old one that redirects), with the slugs that led to each. */
export async function resolvePostsBySlugs(slugs: string[]): Promise<{ posts: Array<{ postId: string; slugs: string[] }>; notFound: string[]; noPost: string[] }> {
  const byPost = new Map<string, string[]>();
  const notFound: string[] = [];
  const noPost: string[] = [];
  for (const slug of slugs) {
    let [event] = await db.select({ id: events.id }).from(events).where(eq(events.slug, slug)).limit(1);
    if (!event) {
      [event] = await db.select({ id: eventSlugAliases.eventId }).from(eventSlugAliases).where(eq(eventSlugAliases.slug, slug)).limit(1);
    }
    if (!event) {
      notFound.push(slug);
      continue;
    }
    const links = await db.select({ postId: eventPosts.postId }).from(eventPosts).where(eq(eventPosts.eventId, event.id));
    if (links.length === 0) noPost.push(slug);
    for (const link of links) byPost.set(link.postId, [...(byPost.get(link.postId) ?? []), slug]);
  }
  return { posts: [...byPost].map(([postId, asked]) => ({ postId, slugs: asked })), notFound, noPost };
}

async function linkedEvents(postId: string): Promise<ExportedPost['linkedEvents']> {
  const rows = await db
    .select({ id: events.id, slug: events.slug, name: events.eventName, deleted: events.deletedAt, merged: events.mergedIntoEventId })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, postId));
  const dates = rows.length
    ? await db.select({ eventId: schedules.eventId, start: schedules.eventStartDate }).from(schedules).where(inArray(schedules.eventId, rows.map((r) => r.id)))
    : [];
  return rows.map((row) => ({
    slug: row.slug,
    name: row.name,
    deleted: row.deleted !== null,
    merged: row.merged !== null,
    startDates: dates.filter((d) => d.eventId === row.id && d.start).map((d) => String(d.start)),
  }));
}

export async function exportPost(
  postId: string,
  requestedSlugs: string[],
  mode: RescrapeMode,
  deps: { download?: ImageDownloader; scrape?: PostScrape; now?: Date } = {}
): Promise<ExportedPost> {
  const download = deps.download ?? downloadImageAsJpeg;
  const scrape = deps.scrape ?? scrapeThroughChain;
  const now = deps.now ?? new Date();
  const load = async () => (await db.select().from(posts).where(eq(posts.id, postId)).limit(1))[0];
  let post = await load();
  const shortcode = post.platformPostId ?? parsePlatformPostIdentity({ postUrl: post.postUrl }).platformPostId ?? '';
  // AD-34: a personal or unclassified account is never scraped, and its datasets are not read for a re-extract.
  const accountScrapable = await isStoredPostAccountScrapable(post.accountId);
  const stored =
    accountScrapable && shortcode
      ? await findStoredVendorPost({ shortcode, accountId: post.accountId, linkedRunId: post.scraperActorRunId, vendorBudgetMs: 90_000, now })
      : { caption: null, captionSource: null, items: [], unreadableDatasets: 0 };
  // AD-51 Rule 4: while a stepped extraction holds the post's images, nothing of them is changed (no save, no scrape).
  const chainInFlight = post.extractionCursor !== null;
  if (!chainInFlight) ({ post } = await saveStoredDatasetImages(post, stored.items, now));

  let caption: string | null = post.content ?? stored.caption;
  let captionSource: CaptionSource | null = post.content != null ? 'post' : stored.captionSource;
  const slidesKnownBefore = Math.max(linksOf(post).length, ...stored.items.map((item) => linksOf(item).length), 0);

  const reasons: string[] = reextractRefreshReasons(post, now, { captionMissing: caption == null });
  if (!post.imageUrl) reasons.push('NO_IMAGES_STORED');
  let images = await downloadBestSet([post, ...stored.items], slidesKnownBefore, download);
  if (images.some((image) => !image.jpeg) || images.length < Math.min(slidesKnownBefore, MAX_IMAGES_PER_POST)) reasons.push('SLIDES_NOT_DOWNLOADABLE');
  if (mode === 'always') reasons.push('NEW_SLIDES_ASKED');

  const rescrape: ExportedPost['rescrape'] = { mode, done: false, reasons, result: 'not_needed' };
  let scraped: ScrapedPost | null = null;
  const wanted = mode === 'always' || (mode === 'auto' && reasons.length > 0);
  if (wanted && (!accountScrapable || chainInFlight)) {
    rescrape.result = 'refused';
  } else if (wanted) {
    const lease = await claimPostUrlScrape(post.postUrl, SCRAPE_BUDGET_MS + 30_000);
    if (!lease) {
      rescrape.result = 'refused';
    } else {
      try {
        scraped = await scrape(post.postUrl);
        rescrape.done = true;
        rescrape.result = scraped ? 'ok' : 'failed';
      } catch (error) {
        console.warn(`[moderation-bridge:reextract] the scrape failed (${error instanceof Error ? error.name : 'error'})`);
        rescrape.done = true;
        rescrape.result = 'failed';
      } finally {
        await lease.release();
      }
    }
  }

  if (scraped) {
    await saveRefreshedPostImages({ postId: post.id, scraped, now });
    post = await load();
    if (caption == null) {
      caption = scraped.content;
      captionSource = 'rescrape';
    }
    const known = Math.max(slidesKnownBefore, linksOf(scraped).length);
    const fresh = await downloadBestSet([post, scraped], known, download);
    const count = (list: ExportedImage[]) => list.filter((image) => image.jpeg).length;
    // The scrape's images replace the stored ones only when they give at least as many.
    if (count(fresh) >= count(images)) images = fresh;
  }

  const slidesKnown = Math.max(slidesKnownBefore, scraped ? linksOf(scraped).length : 0, linksOf(post).filter((url) => !isImageUrlExpired(url, now)).length);
  return {
    shortcode,
    url: post.postUrl,
    grouping: post.groupingReason,
    title: post.title,
    publishedAt: post.publishedAt.toISOString(),
    ownerUsername: post.ownerUsername,
    chainInFlight,
    accountScrapable,
    caption,
    captionSource,
    datasets: stored.items.map((item) => ({
      source: item.source,
      runStartedAt: item.runStartedAt.toISOString(),
      slides: linksOf(item).length,
      captionChars: item.caption.length,
    })),
    unreadableDatasets: stored.unreadableDatasets,
    rescrape,
    slidesKnown,
    images,
    linkedEvents: await linkedEvents(post.id),
    requestedSlugs,
  };
}
