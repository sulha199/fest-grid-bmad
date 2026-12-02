import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceFile, SourceSet } from './check-skew';

/** Where the API schema and the web documents live, relative to the repository root. */
export const SCHEMA_DIR = 'apps/backend/src/schema';
export const DOCUMENT_DIR = 'apps/web/src';

export interface SourceLocations {
  schemaDir: string;
  documentDir: string;
}

export const DEFAULT_LOCATIONS: SourceLocations = { schemaDir: SCHEMA_DIR, documentDir: DOCUMENT_DIR };

/** Local git only: reads objects already in the clone. It never fetches. */
function git(root: string, args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
}

function byPath(a: SourceFile, b: SourceFile): number {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

function walkGraphql(root: string, dir: string, out: string[]): void {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walkGraphql(root, path, out);
    else if (entry.name.endsWith('.graphql')) out.push(path);
  }
}

/** A side with no `.graphql` file would validate clean: a renamed directory must fail, never pass. */
function requireFiles(files: SourceFile[], dir: string, where: string): SourceFile[] {
  if (files.length === 0) throw new Error(`No .graphql file under ${dir} in ${where}: the check would validate nothing. Was the directory moved or renamed?`);
  return files;
}

/** The pull request's merged result: the files of the working tree. */
export function readWorkingTree(root: string, locations: SourceLocations = DEFAULT_LOCATIONS): SourceSet {
  const read = (dir: string): SourceFile[] => {
    const paths: string[] = [];
    walkGraphql(root, dir, paths);
    const files = paths.map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') })).sort(byPath);
    return requireFiles(files, dir, 'the working tree');
  };
  return { schemaFiles: read(locations.schemaDir), documentFiles: read(locations.documentDir) };
}

/** The files of a git ref (`git ls-tree` and `git show`). A missing ref is an error, never a silent pass. */
export function readGitRef(root: string, ref: string, locations: SourceLocations = DEFAULT_LOCATIONS): SourceSet {
  try {
    git(root, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]);
  } catch {
    throw new Error(
      `Git ref "${ref}" does not resolve in this clone. A shallow clone is the likely cause: the ci job's checkout needs ` +
        '`fetch-depth: 2` so that the base of the merge commit (HEAD^1) is present. The check never fetches.',
    );
  }
  const read = (dir: string): SourceFile[] =>
    requireFiles(
      // -z: paths are NUL-separated and never quoted, so a non-ASCII path is not skipped.
      git(root, ['ls-tree', '-r', '-z', '--name-only', ref, '--', dir])
        .split('\0')
        .filter((path) => path.endsWith('.graphql'))
        .map((path) => ({ path, text: git(root, ['show', `${ref}:${path}`]) }))
        .sort(byPath),
      dir,
      ref,
    );
  return { schemaFiles: read(locations.schemaDir), documentFiles: read(locations.documentDir) };
}

/**
 * Owner rule (Story 0.56, Q-a): in a pull request run `HEAD` must be GitHub's merge commit, so that `HEAD^1` is the
 * base branch. With `fetch-depth: 2` a single-parent commit still has `HEAD^1`, so only a second parent proves it.
 */
export function assertHeadIsMergeCommit(root: string, ref: string): void {
  try {
    git(root, ['rev-parse', '--verify', '-q', `${ref}^2`]);
  } catch {
    throw new Error(
      `"${ref}" is not a merge commit (it has no second parent). On a pull request the ci job must check out GitHub's ` +
        'merge commit (not the pull request head, and not a push) and `fetch-depth: 2` keeps its parents. Without a second ' +
        `parent, ${ref}^1 is not the base branch, so the check refuses to compare against it.`,
    );
  }
}
