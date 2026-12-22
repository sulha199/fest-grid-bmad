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
  const base = without.posts.map(postPeakRss);
  const other = withRecording.posts.map(postPeakRss);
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
