/*
 * Story 11.2 (AC 11, 12, 13): the files of the replay gate, all OUTSIDE the repository: the gate set folder, `frozen.json`, the history and
 * the recording. Hashing is `node:crypto` here (the domain takes hashes as strings). Library code: no gateway client.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import {
  buildFrozenSet,
  emptyGateHistory,
  gatePostKey,
  parseFrozenSet,
  parseGateHistory,
  parseGateLabel,
  parseGateRecording,
  type FrozenSet,
  type GateHistory,
  type GateRecording,
} from '@festgrid/domain/extraction-eval';
import { loadLabelledPosts, readJsonFile } from './extraction-eval-run.js';
import { REPO_ROOT } from './gate-baseline-variant.js';
import type { GateRunPost } from './extraction-replay-gate-run.js';

export const FROZEN_FILE = 'frozen.json';
export const RECORDING_FILE = 'gate-recording.json';
/** A `--no-model` memory recording has no replay cells: it never shares the gate recording's file. */
export const MEMORY_RECORDING_FILE = 'memory-recording.json';

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The nearest existing folder of a path (a file that is not written yet has none of its own). */
function nearestExisting(path: string): string {
  let current = resolve(path);
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return current;
    current = parent;
  }
  return current;
}

/** The git common dir of a folder; `'none'` when it is not in a repository; `'unknown'` when git itself failed (missing, or refusing the folder). */
function commonDirOf(folder: string): string {
  try {
    const out = execFileSync('git', ['-C', folder.replace(/\\/g, '/'), 'rev-parse', '--git-common-dir'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    return resolve(folder, out);
  } catch (err) {
    const stderr = String((err as { stderr?: unknown }).stderr ?? '');
    return /not a git repository/i.test(stderr) ? 'none' : 'unknown';
  }
}

/** The path with its nearest existing parent resolved through links and junctions (a path inside the checkout cannot hide behind one). */
function realTarget(path: string): string {
  const target = resolve(path);
  const existing = nearestExisting(target);
  try {
    return join(realpathSync(existing), relative(existing, target));
  } catch {
    return target;
  }
}

/** True when the path is inside this repository's tree or inside any checkout or worktree of the same repository (when git cannot tell, it counts as inside). */
export function isInsideCheckout(path: string): boolean {
  const target = realTarget(path);
  for (const root of new Set([REPO_ROOT, realTarget(REPO_ROOT)])) {
    const rel = relative(root, target);
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) return true;
  }
  // `git -C` needs a folder: an existing file (the history) is asked about its own folder.
  const near = nearestExisting(target);
  const theirs = commonDirOf(statSync(near).isDirectory() ? near : dirname(near));
  if (theirs === 'none') return false;
  return theirs === 'unknown' || theirs === commonDirOf(REPO_ROOT);
}

/** The set folder, history file, recording and output folder must be outside the checkout (AC 11): the repository is public. */
export function refuseInsideCheckout(path: string, what: string): void {
  if (isInsideCheckout(path)) throw new Error(`${what} must be outside the git checkout (the repository is public; real posts, labels and recordings never go in it): ${path}`);
}

const normalizeLines = (text: string): string => text.replace(/\r\n/g, '\n');

/** The posts of a gate set: `<postId>/label.json` (validated by the eval's parser) and `<postId>/gate.json` (validated here), images checked. */
export function loadGateSet(dir: string): GateRunPost[] {
  const posts = loadLabelledPosts(dir, undefined);
  if (posts.length === 0) throw new Error(`${dir}: the gate set holds no <postId>/label.json`);
  return posts.map(({ post, folder }) => {
    const file = join(folder, 'gate.json');
    if (!existsSync(file)) throw new Error(`${file}: missing (the gate labels are written before any model output is read)`);
    return { post, folder, gate: parseGateLabel(readJsonFile(file), file, post.events.length) };
  });
}

/** Per post, the hash of its two label files (line endings normalised, so Windows and Linux agree), and the freeze id over all of them. */
export function hashGateSet(posts: GateRunPost[]): { perPost: Record<string, string>; freezeId: string } {
  const perPost: Record<string, string> = {};
  for (const { post, folder } of posts) {
    const read = (name: string): string => normalizeLines(readFileSync(join(folder, name), 'utf8'));
    perPost[post.postId] = sha256(`${read('label.json')}\u0001${read('gate.json')}`);
  }
  const lines = Object.keys(perPost)
    .sort()
    .map((id) => `${id}:${perPost[id]}`);
  return { perPost, freezeId: sha256(lines.join('\n')) };
}

/** The hashes the history stores for freshness: of the post id and the normalised caption, never the text. */
export const postKeyHashes = (posts: GateRunPost[]): string[] => posts.map(({ post }) => sha256(gatePostKey(post.postId, post.caption)));

export function writeFrozen(dir: string, posts: GateRunPost[], now: Date): FrozenSet {
  const { perPost, freezeId } = hashGateSet(posts);
  const frozen = buildFrozenSet(perPost, freezeId, now.toISOString());
  writeFileSync(join(dir, FROZEN_FILE), `${JSON.stringify(frozen, null, 2)}\n`);
  return frozen;
}

export function loadFrozen(dir: string): FrozenSet | null {
  const file = join(dir, FROZEN_FILE);
  return existsSync(file) ? parseFrozenSet(readJsonFile(file), file) : null;
}

export function loadHistory(path: string | undefined): GateHistory {
  if (path === undefined || !existsSync(path)) return emptyGateHistory();
  return parseGateHistory(readJsonFile(path), path);
}

export function saveHistory(path: string, history: GateHistory): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(history, null, 2)}\n`);
}

export function loadRecording(path: string): GateRecording | null {
  return existsSync(path) ? parseGateRecording(readJsonFile(path), path) : null;
}
