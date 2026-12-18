/**
 * Story 11.15 -- the source posts of the ACTIVE events, classified from STORED data only (no network, no model): has a caption (an empty
 * string is none), has an image that can still be read at full resolution (a re-hosted full copy, or a post image link that has not
 * expired), is a curator account's post, how many slides lie beyond the carousel cap. The stored 480 by 480 thumbnail is never a source.
 * Read only. `import type` of the executor keeps this module free of a connection at import.
 */
import { and, asc, eq, inArray } from 'drizzle-orm';
import { eventPosts, events, posts, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { postImagesNeedRefresh } from '@festgrid/domain/posts';
import type { DbExecutor } from '../events/set-event-primary-post.js';
import { selectActiveEventIds } from '../data-scripts/active-selector.js';

const BATCH_SIZE = 200;

export type Layer2SourceKind = 'caption' | 'image-only' | 'none';

export interface Layer2PostRow {
  postId: string;
  platform: string;
  postUrl: string;
  publishedAt: string;
  ownerUsername: string | null;
  curator: boolean;
  hasCaption: boolean;
  /** A re-hosted full copy, or a post image link whose expiry is not past. */
  hasImageCandidate: boolean;
  slidesBeyondCap: number;
  kind: Layer2SourceKind;
}

export interface Layer2EventFacts {
  postIds: string[];
  /** The latest of each schedule's end date (else start date), `YYYY-MM-DD`. */
  lastDate: string | null;
  hasPerformers: boolean;
  hasTicketPrice: boolean;
}

export interface Layer2SourceSet {
  eventsScanned: number;
  posts: Map<string, Layer2PostRow>;
  events: Map<string, Layer2EventFacts>;
}

export interface StoredPostForClassification {
  content: string | null;
  imageUrl: string | null;
  durableImageUrl: string | null;
  additionalImageUrls: string[] | null;
  imageUrlExpiresAt: Date | null;
}

/** Pure: what a stored post offers to a read. */
export function classifyStoredPost(
  post: StoredPostForClassification,
  now: Date,
  maxCarouselImages: number,
): { hasCaption: boolean; hasImageCandidate: boolean; slidesBeyondCap: number; kind: Layer2SourceKind } {
  const hasCaption = (post.content ?? '').trim() !== '';
  const slides = post.additionalImageUrls ?? [];
  const hasImageCandidate =
    (post.durableImageUrl ?? '') !== '' ||
    ((post.imageUrl ?? '') !== '' || slides.length > 0
      ? !postImagesNeedRefresh({ imageUrl: post.imageUrl, imageUrlExpiresAt: post.imageUrlExpiresAt, additionalImageUrls: slides }, now)
      : false);
  return {
    hasCaption,
    hasImageCandidate,
    slidesBeyondCap: Math.max(0, slides.length - maxCarouselImages),
    kind: hasCaption ? 'caption' : hasImageCandidate ? 'image-only' : 'none',
  };
}

export async function selectLayer2Sources(executor: DbExecutor, options: { now: Date; maxCarouselImages: number }): Promise<Layer2SourceSet> {
  const eventIds = await selectActiveEventIds(executor, { now: options.now });
  const eventFacts = new Map<string, Layer2EventFacts>();
  for (let start = 0; start < eventIds.length; start += BATCH_SIZE) {
    const batch = eventIds.slice(start, start + BATCH_SIZE);
    const eventRows = await executor.select({ id: events.id, postId: events.postId }).from(events).where(inArray(events.id, batch));
    const linkRows = await executor.select({ eventId: eventPosts.eventId, postId: eventPosts.postId }).from(eventPosts).where(inArray(eventPosts.eventId, batch));
    const scheduleRows = await executor
      .select({ eventId: schedules.eventId, start: schedules.eventStartDate, end: schedules.eventEndDate, performers: schedules.performers, ticketPrice: schedules.ticketPrice })
      .from(schedules)
      .where(inArray(schedules.eventId, batch))
      .orderBy(asc(schedules.eventStartDate), asc(schedules.id));
    for (const id of batch) eventFacts.set(id, { postIds: [], lastDate: null, hasPerformers: false, hasTicketPrice: false });
    const addPost = (eventId: string, postId: string | null) => {
      const facts = eventFacts.get(eventId);
      if (facts && postId && !facts.postIds.includes(postId)) facts.postIds.push(postId);
    };
    for (const row of eventRows) addPost(row.id, row.postId);
    for (const row of linkRows) addPost(row.eventId, row.postId);
    for (const row of scheduleRows) {
      const facts = eventFacts.get(row.eventId);
      if (!facts) continue;
      const last = row.end ?? row.start;
      if (last && (facts.lastDate === null || last > facts.lastDate)) facts.lastDate = last;
      if ((row.performers ?? []).some((name) => name.trim() !== '')) facts.hasPerformers = true;
      if ((row.ticketPrice ?? '').trim() !== '') facts.hasTicketPrice = true;
    }
  }
  for (const facts of eventFacts.values()) facts.postIds.sort();

  const postIds = [...new Set([...eventFacts.values()].flatMap((facts) => facts.postIds))].sort();
  const postRows = new Map<string, Layer2PostRow>();
  for (let start = 0; start < postIds.length; start += BATCH_SIZE) {
    const batch = postIds.slice(start, start + BATCH_SIZE);
    const rows = await executor
      .select({
        id: posts.id,
        platform: posts.platform,
        postUrl: posts.postUrl,
        publishedAt: posts.publishedAt,
        content: posts.content,
        imageUrl: posts.imageUrl,
        durableImageUrl: posts.durableImageUrl,
        additionalImageUrls: posts.additionalImageUrls,
        imageUrlExpiresAt: posts.imageUrlExpiresAt,
        accountType: socialMediaAccountProfiles.accountType,
        username: socialMediaAccountProfiles.username,
      })
      .from(posts)
      .innerJoin(socialMediaAccountProfiles, eq(socialMediaAccountProfiles.id, posts.accountId))
      .where(and(inArray(posts.id, batch)));
    for (const row of rows) {
      postRows.set(row.id, {
        postId: row.id,
        platform: row.platform,
        postUrl: row.postUrl,
        publishedAt: row.publishedAt.toISOString(),
        ownerUsername: row.username,
        curator: row.accountType === 'CURATOR_GUIDE',
        ...classifyStoredPost(row, options.now, options.maxCarouselImages),
      });
    }
  }
  return { eventsScanned: eventIds.length, posts: postRows, events: eventFacts };
}
