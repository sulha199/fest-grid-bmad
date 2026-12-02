// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkSkew } from './check-skew';
import { main } from './run';
import { assertHeadIsMergeCommit, readGitRef, readWorkingTree, type SourceLocations } from './sources';

const locations: SourceLocations = { schemaDir: 'schema', documentDir: 'docs' };
const SCHEMA = 'type Query { events: [Event!]! } type Event { id: ID! name: String }';
const DOC = 'query Events { events { id name } }';

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function git(root: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** A temporary repository: one root commit with a schema and a document. */
function newRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'skew-repo-'));
  roots.push(root);
  git(root, 'init', '-q', '-b', 'main');
  write(root, 'schema/events.graphql', SCHEMA);
  write(root, 'docs/queries.graphql', DOC);
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'first');
  return root;
}

function commit(root: string, message: string): void {
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', message);
}

/** A repository whose HEAD is a real merge commit (`--no-ff`) of a branch that adds a web field the base lacks. */
function newMergeRepo(): string {
  const root = newRepo();
  git(root, 'checkout', '-q', '-b', 'feature');
  write(root, 'docs/queries.graphql', 'query Events { events { id name nickname } }');
  commit(root, 'web adds nickname');
  git(root, 'checkout', '-q', 'main');
  write(root, 'schema/other.graphql', 'extend type Event { venue: String }');
  commit(root, 'api adds venue');
  git(root, 'merge', '-q', '--no-ff', '-m', 'merge', 'feature');
  return root;
}

function run(root: string, argv: string[]): { code: number; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  write(root, 'exceptions.json', '[]');
  const code = main(argv, { cwd: root, locations, exceptionsFile: 'exceptions.json', out: (l) => out.push(l), err: (l) => err.push(l) });
  return { code, out, err };
}

describe('source reader', () => {
  it('reads a ref from local git objects, and the working tree', () => {
    const root = newRepo();
    write(root, 'docs/queries.graphql', 'query Events { events { id } }');
    commit(root, 'second');
    const first = readGitRef(root, 'HEAD^1', locations);
    expect(first.documentFiles).toEqual([{ path: 'docs/queries.graphql', text: DOC }]);
    expect(first.schemaFiles.map((f) => f.path)).toEqual(['schema/events.graphql']);
    write(root, 'docs/queries.graphql', 'query Events { events { id name } }');
    expect(readWorkingTree(root, locations).documentFiles[0].text).toContain('name');
    expect(readGitRef(root, 'HEAD', locations).documentFiles[0].text).toBe('query Events { events { id } }');
  });

  it('fails with a message naming the ref when it is missing', () => {
    const root = newRepo();
    expect(() => readGitRef(root, 'HEAD^1', locations)).toThrow(/"HEAD\^1".*shallow clone/s);
    expect(() => readGitRef(root, 'no-such-ref', locations)).toThrow(/"no-such-ref"/);
  });

  it('fails when a side holds no .graphql file, in a ref and in the working tree (never a pass over nothing)', () => {
    const root = newRepo();
    expect(() => readGitRef(root, 'HEAD', { schemaDir: 'schema', documentDir: 'moved-docs' })).toThrow(/No \.graphql file under moved-docs in HEAD/);
    expect(() => readGitRef(root, 'HEAD', { schemaDir: 'moved-schema', documentDir: 'docs' })).toThrow(/No \.graphql file under moved-schema/);
    mkdirSync(join(root, 'docs/empty'));
    expect(() => readWorkingTree(root, { schemaDir: 'schema', documentDir: 'docs/empty' })).toThrow(/No \.graphql file under docs\/empty in the working tree/);
  });

  it('reads a document whose path has non-ASCII characters (ls-tree -z, no quoted path)', () => {
    const root = newRepo();
    write(root, 'docs/événements.graphql', 'query Fete { events { id } }');
    commit(root, 'accented path');
    const files = readGitRef(root, 'HEAD', locations).documentFiles.map((file) => file.path);
    expect(files).toContain('docs/événements.graphql');
  });

  it('runs only local git reads: no fetch, pull or clone appears in the reader', () => {
    const text = readFileSync(join(__dirname, 'sources.ts'), 'utf8');
    const gitCalls = [...text.matchAll(/git\(root, \[\s*'([a-z-]+)'/g)].map((m) => m[1]);
    expect(gitCalls.length).toBeGreaterThan(0);
    for (const call of gitCalls) expect(['rev-parse', 'ls-tree', 'show']).toContain(call);
    expect(text).not.toMatch(/'(fetch|pull|clone|ls-remote|push)'/);
    expect(text).not.toMatch(/process\.env/);
  });
});

describe('merge-commit rule (owner rule, Story 0.56 Q-a)', () => {
  it('(1) a non-merge HEAD with one parent fails, before any schema is read', () => {
    const root = newRepo();
    write(root, 'docs/queries.graphql', 'query Events { events { id } }');
    commit(root, 'second');
    expect(git(root, 'rev-parse', '--verify', 'HEAD^1')).toBeTruthy(); // HEAD^1 resolves, so a missing base would not catch it
    expect(() => assertHeadIsMergeCommit(root, 'HEAD')).toThrow(/"HEAD" is not a merge commit.*merge commit.*fetch-depth: 2/s);
    const { code, out, err } = run(root, ['--require-merge-commit']);
    expect(code).not.toBe(0);
    expect(err.join('\n')).toMatch(/"HEAD" is not a merge commit/);
    expect(err.join('\n')).toMatch(/ci job must check out GitHub's merge commit/);
    expect(out).toEqual([]);
    expect(err.join('\n')).not.toMatch(/skew check passed/);
  });

  it('(2) a real merge commit passes the rule and the check runs with HEAD^1 as the base', () => {
    const root = newMergeRepo();
    expect(() => assertHeadIsMergeCommit(root, 'HEAD')).not.toThrow();
    // The merged result holds the web's nickname field, which the base (main before the merge) lacks.
    const { code, err } = run(root, ['--require-merge-commit']);
    expect(code).toBe(1);
    expect(err.join('\n')).toMatch(/nickname/);
    expect(err.join('\n')).toMatch(/head-documents-vs-base-schema/);
  });

  it('(3) a root commit fails with the flag, and without it the missing base fails with the missing-ref message', () => {
    const root = newRepo();
    const withFlag = run(root, ['--require-merge-commit']);
    expect(withFlag.code).not.toBe(0);
    expect(withFlag.err.join('\n')).toMatch(/not a merge commit/);
    const without = run(root, []);
    expect(without.code).not.toBe(0);
    expect(without.err.join('\n')).toMatch(/"HEAD\^1" does not resolve/);
  });

  it('(4) a non-merge HEAD without the flag and with --base-ref HEAD passes (the manual V3 shape)', () => {
    const root = newRepo();
    write(root, 'docs/queries.graphql', 'query Events { events { id } }');
    commit(root, 'second');
    const { code, out } = run(root, ['--base-ref', 'HEAD']);
    expect(code).toBe(0);
    expect(out.join('\n')).toMatch(/skew check passed/);
  });

  it('(5) --head-ref pointing at a merge commit passes the rule while HEAD itself is not a merge commit', () => {
    const root = newMergeRepo();
    const mergeSha = git(root, 'rev-parse', 'HEAD');
    git(root, 'checkout', '-q', '--detach', 'HEAD^1'); // a single-parent commit
    expect(() => assertHeadIsMergeCommit(root, 'HEAD')).toThrow();
    const { code, err } = run(root, ['--require-merge-commit', '--head-ref', mergeSha, '--base-ref', `${mergeSha}^1`]);
    expect(err.join('\n')).not.toMatch(/not a merge commit/);
    expect(code).toBe(1); // reached the validation: the merged web adds nickname
  });
});

describe('runner', () => {
  it('passes a clean pair, prints a one-line summary and holds no environment value', () => {
    process.env.SKEW_RUNNER_SECRET = 'runner-secret-value';
    const root = newRepo();
    write(root, 'schema/other.graphql', 'extend type Event { venue: String }');
    commit(root, 'additive api change');
    const { code, out, err } = run(root, []);
    delete process.env.SKEW_RUNNER_SECRET;
    expect(code).toBe(0);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/1 head and 1 base document files, 2 head and 1 base schema files, 0 accepted/);
    expect([...out, ...err].join('\n')).not.toContain('runner-secret-value');
  });

  it('fails with the document, the message and the fix, and warns about a stale exception', () => {
    const root = newRepo();
    write(root, 'docs/queries.graphql', 'query Events { events { id name nickname } }');
    commit(root, 'web ahead of api');
    write(root, 'exceptions.json', '[]');
    const stale = [{ name: 'stale', direction: 'head-documents-vs-base-schema', document: 'docs/x.graphql', message: 'm', reason: 'r', source: 's' }];
    write(root, 'exceptions.json', JSON.stringify(stale));
    const out: string[] = [];
    const err: string[] = [];
    const code = main([], { cwd: root, locations, exceptionsFile: 'exceptions.json', out: (l) => out.push(l), err: (l) => err.push(l) });
    expect(code).toBe(1);
    expect(err.join('\n')).toMatch(/docs\/queries\.graphql:1/);
    expect(err.join('\n')).toMatch(/nickname/);
    expect(err.join('\n')).toMatch(/Fix:/);
    expect(out.join('\n')).toMatch(/warning: exception "stale" matches no finding/);
  });

  it('exits 2 on an unknown argument and ignores a stray `--`', () => {
    const root = newRepo();
    const bad = run(root, ['--bogus']);
    expect(bad.code).toBe(2);
    expect(bad.err.join('\n')).toMatch(/Unknown argument "--bogus"/);
    expect(run(root, ['--', '--base-ref', 'HEAD']).code).toBe(0);
  });

  it('checkSkew on two commits of the repository agrees with the runner', () => {
    const root = newMergeRepo();
    const result = checkSkew({ base: readGitRef(root, 'HEAD^1', locations), head: readWorkingTree(root, locations) });
    expect(result.findings).toHaveLength(1);
  });
});

describe('cli entry point', () => {
  it('always runs main: an unknown argument exits 2 with the message, never a silent exit 0', () => {
    // Start the CLI with the current node and tsx's own entry: no `pnpm` (a `.cmd` shim on Windows), no shell, any cwd.
    const webDir = join(__dirname, '..', '..');
    const tsxCli = createRequire(join(webDir, 'package.json')).resolve('tsx/cli');
    const cli = join(__dirname, 'cli.ts');
    let status: unknown = 0;
    let stderr = '';
    try {
      execFileSync(process.execPath, [tsxCli, cli, '--bogus'], { cwd: webDir, encoding: 'utf8', stdio: 'pipe', windowsHide: true });
    } catch (error) {
      const failure = error as { status?: number | null; stderr?: string };
      // A spawn failure has no numeric `status`: fail with the real error instead of a number that merely mismatches.
      if (typeof failure.status !== 'number') throw new Error(`the CLI process could not be run: ${String(error)}`);
      status = failure.status;
      stderr = failure.stderr ?? '';
    }
    expect(status).toBe(2);
    expect(stderr).toContain('Unknown argument');
  });
});
