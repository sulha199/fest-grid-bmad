/**
 * Story 11.15, AC 3 -- the shortlist of posts worth re-scraping, ONE definition used by the dry run and the reader script. A post is on it
 * when it feeds an event that: has no caption and no readable full image on this post, has no other source post, is still active at least
 * 30 days after the run date, and has no performers and no ticket price. Nothing is re-scraped unless the owner picks the post.
 */
import type { Layer2SourceSet } from './select-layer2-posts.js';

export const RESCRAPE_MIN_DAYS_AHEAD = 30;

function addDays(now: Date, days: number): string {
  return new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Post ids, sorted and unique. */
export function selectRescrapeShortlist(set: Layer2SourceSet, now: Date): string[] {
  const cutoff = addDays(now, RESCRAPE_MIN_DAYS_AHEAD);
  const shortlist = new Set<string>();
  for (const facts of set.events.values()) {
    if (facts.postIds.length !== 1) continue;
    const post = set.posts.get(facts.postIds[0]);
    if (!post || post.kind !== 'none') continue;
    if (facts.lastDate === null || facts.lastDate < cutoff) continue;
    if (facts.hasPerformers || facts.hasTicketPrice) continue;
    shortlist.add(post.postId);
  }
  return [...shortlist].sort();
}
