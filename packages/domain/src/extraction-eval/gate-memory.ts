import type { MemoryPostPeaks, MemoryRecording } from './gate-types.js';

/*
 * Story 11.2 (AC 20): the peak-memory pair is recordable here, run in slice L2b (Story 12.2). `comparePeakMemory` reads the peaks of two
 * recordings (one without the new decoder, one with) and says whether the second stays within the allowed ratio of the first.
 */

export const DEFAULT_MAX_MEMORY_RATIO = 1.1;

export interface MemoryComparison {
  withoutPeakRssBytes: number;
  withPeakRssBytes: number;
  /** `with` over `without`, of the single highest RSS of each recording. */
  ratio: number;
  maxRatio: number;
  within: boolean;
  /** The ratio per post, in the order of the recordings (the same set in both). */
  perPostRatios: number[];
  node: { without: string; with: string };
  platform: { without: string; with: string };
}

/** A post's peak is the higher of its request build and its call. */
export const postPeakRss = (post: MemoryPostPeaks): number => Math.max(post.buildRssBytes, post.callRssBytes);

export function comparePeakMemory(without: MemoryRecording, withRecording: MemoryRecording, maxRatio = DEFAULT_MAX_MEMORY_RATIO): MemoryComparison {
  if (without.posts.length === 0 || without.posts.length !== withRecording.posts.length) {
    throw new Error('the two memory recordings must hold the same, non-empty set of posts');
  }
  if (without.mode !== withRecording.mode) throw new Error('the two memory recordings were made in different modes (live and no-model peaks are not comparable)');
  // Paired by post id, never by position: a reordered set would divide one post's peak by another's.
  const otherById = new Map(withRecording.posts.map((p) => [p.postId, p]));
  if (otherById.size !== withRecording.posts.length || without.posts.some((p) => !otherById.has(p.postId))) {
    throw new Error('the two memory recordings must hold the same posts (by id)');
  }
  const base = without.posts.map(postPeakRss);
  const other = without.posts.map((p) => postPeakRss(otherById.get(p.postId)!));
  if (base.some((b) => b <= 0)) throw new Error('a recorded peak is not a positive number of bytes');
  const withoutPeak = Math.max(...base);
  const withPeak = Math.max(...other);
  const ratio = withPeak / withoutPeak;
  return {
    withoutPeakRssBytes: withoutPeak,
    withPeakRssBytes: withPeak,
    ratio,
    maxRatio,
    within: ratio <= maxRatio,
    perPostRatios: other.map((o, i) => o / base[i]!),
    node: { without: without.node, with: withRecording.node },
    platform: { without: without.platform, with: withRecording.platform },
  };
}
