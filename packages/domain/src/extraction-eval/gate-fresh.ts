import { normalizeText } from './normalize.js';

/*
 * Story 11.2 (AC 12, 13): "labels first" and "never used by an earlier release", as checks on hashes. The domain takes the hashes as
 * strings (hashing is node:crypto, in apps/backend). Messages carry counts, never post ids or captions.
 */

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The text a post's freshness hash is made from: the opaque id and the normalised caption. */
export function gatePostKey(postId: string, caption: string): string {
  return `${postId}\n${normalizeText(caption)}`;
}

export interface GateHistoryRelease {
  releaseId: string;
  /** The freeze id of the set this release used, so scoring the same set again after `release --record` is not read as a stale set. */
  freezeId: string;
  /** `YYYY-MM-DD`. */
  date: string;
  postCount: number;
  runs: number;
  verdict: string;
  model: string;
  promptHashB: string;
  /** Hashes of `gatePostKey` of the set's posts: never a post id or a caption. */
  postKeyHashes: string[];
  /** The first-look composer precision of arm B, in counts. */
  composer: { shown: number; correct: number; precision: number | null };
}

export interface GateHistory {
  version: 1;
  releases: GateHistoryRelease[];
}

export const emptyGateHistory = (): GateHistory => ({ version: 1, releases: [] });

export function parseGateHistory(raw: unknown, source: string): GateHistory {
  if (!isObject(raw) || raw.version !== 1 || !Array.isArray(raw.releases)) throw new Error(`${source}: a gate history needs version 1 and releases`);
  raw.releases.forEach((release: unknown, i) => {
    if (!isObject(release) || typeof release.releaseId !== 'string' || !Array.isArray(release.postKeyHashes) || !isObject(release.composer)) {
      throw new Error(`${source}: releases[${i}] needs releaseId, postKeyHashes and composer`);
    }
  });
  return raw as unknown as GateHistory;
}

/** How many of these post hashes an earlier release already used (a release of the set with `exceptFreezeId` is the set itself, not an earlier one). */
export function countUsedPosts(postKeyHashes: readonly string[], history: GateHistory, exceptFreezeId?: string): number {
  const used = new Set(history.releases.filter((release) => release.freezeId !== exceptFreezeId).flatMap((release) => release.postKeyHashes));
  return postKeyHashes.filter((hash) => used.has(hash)).length;
}

/** The refusal text for a set that is not fresh, or null. It gives the count, never the posts. */
export function freshnessProblem(postKeyHashes: readonly string[], history: GateHistory, exceptFreezeId?: string): string | null {
  const used = countUsedPosts(postKeyHashes, history, exceptFreezeId);
  return used === 0 ? null : `${used} of ${postKeyHashes.length} posts of this set were used by an earlier release (a gate set must be fresh: write a new set)`;
}

/** The history with this release appended (the input is not changed). */
export function appendRelease(history: GateHistory, release: GateHistoryRelease): GateHistory {
  return { version: 1, releases: [...history.releases, release] };
}

/** The composer precision of the latest earlier release that recorded one, or null (the first release sets the baseline). */
export function previousComposerPrecision(history: GateHistory): number | null {
  for (let i = history.releases.length - 1; i >= 0; i -= 1) {
    const precision = history.releases[i]!.composer.precision;
    if (precision !== null) return precision;
  }
  return null;
}

export interface FrozenSet {
  version: 1;
  /** The hash of every `label.json` and `gate.json` of the set. */
  freezeId: string;
  frozenAt: string;
  postCount: number;
  /** Per post: the hash of its two label files. */
  posts: Record<string, string>;
}

export function buildFrozenSet(posts: Record<string, string>, freezeId: string, frozenAt: string): FrozenSet {
  return { version: 1, freezeId, frozenAt, postCount: Object.keys(posts).length, posts };
}

export function parseFrozenSet(raw: unknown, source: string): FrozenSet {
  if (!isObject(raw) || raw.version !== 1 || typeof raw.freezeId !== 'string' || typeof raw.frozenAt !== 'string' || !isObject(raw.posts)) {
    throw new Error(`${source}: frozen.json needs version 1, freezeId, frozenAt and posts`);
  }
  return raw as unknown as FrozenSet;
}

/** What differs between the frozen set and the files now, as counts. Empty: nothing changed since the freeze. */
export function frozenSetProblems(frozen: FrozenSet, current: Record<string, string>): string[] {
  const problems: string[] = [];
  const frozenIds = Object.keys(frozen.posts);
  const changed = frozenIds.filter((id) => id in current && current[id] !== frozen.posts[id]).length;
  const removed = frozenIds.filter((id) => !(id in current)).length;
  const added = Object.keys(current).filter((id) => !(id in frozen.posts)).length;
  if (changed > 0) problems.push(`${changed} post label file(s) changed after the freeze`);
  if (removed > 0) problems.push(`${removed} frozen post(s) are missing from the set folder`);
  if (added > 0) problems.push(`${added} post(s) were added to the set folder after the freeze`);
  return problems;
}

/** A recording whose first answer is older than the freeze was made before the labels were frozen: `score` refuses it. */
export function recordingPredatesFreeze(frozenAt: string, firstAnswerAt: string | null): boolean {
  return firstAnswerAt !== null && Date.parse(firstAnswerAt) < Date.parse(frozenAt);
}
