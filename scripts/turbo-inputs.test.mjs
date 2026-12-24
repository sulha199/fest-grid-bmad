// Guard: turbo must see every file that a package's tests or build read outside that package.
//
// Why: turbo hashes a task from its own package and its workspace dependencies. A test that scans
// `apps/web/src` from `packages/ui`, or bundles `apps/backend` from `apps/infrastructure`, was replayed
// from cache after those files changed, so CI stayed green without running it. The fix is a
// `$TURBO_ROOT$/...` entry in the package's `turbo.json`; this file fails when one is missing.
//
// Run by CI as `node --test scripts/turbo-inputs.test.mjs`, never through turbo (it must not be cached).
//
// What it can see: path strings and imports in a package's source that lead to a tracked file or folder
// outside it, checked against the real input list from `turbo run --dry=json`. What it cannot see: a path
// put together from variables, or a file reached only through an import chain of a bundler (see BUNDLES).

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** A package that bundles another one reads that package's runtime dependencies, which no string names. */
const BUNDLES = { 'apps/infrastructure': 'apps/backend' };

const TOP_DIRS = 'apps|packages|\\.github|scripts|docs|design-artifacts|_bmad-output';

/**
 * Repo-relative candidates named by the string literals of one source file. `file` and `packageDir` are
 * repo-relative. `imports` holds the candidates that come from an import or require.
 */
export function extractReferences(source, file, packageDir) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const references = new Set();
  const imports = new Set();
  const trimSlash = (value) => value.replace(/\/+$/, '');

  for (const match of text.matchAll(/(['"`])([^'"`\n]*?)\1/g)) {
    const value = match[2];
    const isImport = /(\bfrom|\bimport|\bimport\(|\brequire\()\s*$/.test(text.slice(Math.max(0, match.index - 12), match.index));
    if (value.startsWith('.')) {
      // Relative to the file (an import, __dirname) or to the package (the working directory of a test).
      for (const base of isImport ? [posix.dirname(file)] : [posix.dirname(file), packageDir]) {
        const target = trimSlash(posix.normalize(posix.join(base, value)));
        references.add(target);
        if (isImport) imports.add(target);
      }
    }
    const fromRoot = value.replace(/^(\.\.\/)+/, '');
    if (new RegExp(`^(${TOP_DIRS})/`).test(fromRoot)) references.add(trimSlash(fromRoot));
  }

  // join(root, 'apps', 'web', 'src') and resolve(__dirname, '..', 'web')
  const segments = new RegExp(`(?:['"](?:${TOP_DIRS}|\\.\\.)['"])(?:\\s*,\\s*['"][\\w.@\\[\\]-]+['"])+`, 'g');
  for (const match of text.matchAll(segments)) {
    const parts = [...match[0].matchAll(/['"]([^'"]+)['"]/g)].map((part) => part[1]);
    references.add(posix.normalize(parts.join('/')).replace(/^(\.\.\/)+/, ''));
  }

  return { references, imports };
}

/**
 * The tracked files behind a candidate that lies outside the `own` directories: the file itself, or
 * every file of the folder. A bare package folder stands for its `src` and `package.json`.
 */
export function outsideFiles(candidate, own, tracked) {
  if (candidate === '.' || candidate.startsWith('..') || /^(apps|packages)$/.test(candidate)) return [];
  if (own.some((dir) => candidate === dir || candidate.startsWith(`${dir}/`))) return [];
  if (tracked.includes(candidate)) return [candidate];
  const barePackage = /^(apps|packages)\/[^/]+$/.test(candidate);
  return tracked.filter((path) =>
    barePackage ? path === `${candidate}/package.json` || path.startsWith(`${candidate}/src/`) : path.startsWith(`${candidate}/`),
  );
}

function loadRepo() {
  const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter(Boolean);
  const packages = new Map();
  for (const path of tracked) {
    const match = /^((?:apps|packages)\/[^/]+)\/package\.json$/.exec(path);
    if (match) packages.set(match[1], JSON.parse(readFileSync(join(root, path), 'utf8')));
  }
  return { tracked, packages };
}

/** The workspace packages `dir` depends on, however far. */
function closure(dir, packages, fields, seen = new Set()) {
  const manifest = packages.get(dir);
  for (const name of fields.flatMap((field) => Object.keys(manifest[field] ?? {}))) {
    const [dependency] = [...packages].find(([, other]) => other.name === name) ?? [];
    if (dependency && !seen.has(dependency)) {
      seen.add(dependency);
      closure(dependency, packages, fields, seen);
    }
  }
  return seen;
}

/** For each `<dir>#<task>`: every file whose change gives that task a new hash. */
function turboInputs() {
  const output = execFileSync('pnpm', ['exec', 'turbo', 'run', 'test', 'build', '--dry=json'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  const dry = JSON.parse(output.slice(output.indexOf('{')));
  const tasks = new Map(dry.tasks.map((task) => [task.taskId, task]));
  const global = Object.keys(dry.globalCacheInputs?.files ?? {});

  const covered = new Map();
  for (const task of dry.tasks) {
    const files = new Set(global);
    const queue = [task.taskId];
    const visited = new Set();
    while (queue.length > 0) {
      const id = queue.pop();
      if (visited.has(id)) continue;
      visited.add(id);
      const current = tasks.get(id);
      const directory = current.directory.replace(/\\/g, '/');
      for (const input of Object.keys(current.inputs ?? {})) files.add(posix.normalize(posix.join(directory, input)));
      queue.push(...current.dependencies);
    }
    covered.set(`${task.directory.replace(/\\/g, '/')}#${task.task}`, files);
  }
  return covered;
}

test('turbo sees every file that a test or a build reads outside its own package', () => {
  const { tracked, packages } = loadRepo();
  const covered = turboInputs();
  const missing = new Map();

  const check = (dir, task, path, where) => {
    const inputs = covered.get(`${dir}#${task}`);
    assert.ok(inputs, `turbo has no "${task}" task for ${dir}`);
    if (!inputs.has(path)) missing.set(`${dir}#${task} ${path}`, where);
  };

  for (const [dir, manifest] of packages) {
    const scripts = manifest.scripts ?? {};
    if (!scripts.test) continue;
    const own = [dir, ...closure(dir, packages, ['dependencies', 'devDependencies'])];

    for (const file of tracked) {
      if (!file.startsWith(`${dir}/`) || !/\.[cm]?[jt]sx?$/.test(file) || /\/(generated|public)\//.test(file)) continue;
      const { references, imports } = extractReferences(readFileSync(join(root, file), 'utf8'), file, dir);
      for (const reference of references) {
        for (const path of outsideFiles(reference, own, tracked)) check(dir, 'test', path, file);
      }
      if (!scripts.build) continue;
      for (const imported of imports) {
        // An import names a module without its extension.
        const module = ['', '.ts', '.tsx', '/index.ts'].map((end) => imported + end).find((path) => tracked.includes(path));
        if (module) for (const path of outsideFiles(module, own, tracked)) check(dir, 'build', path, file);
      }
    }

    const bundled = BUNDLES[dir];
    if (bundled) {
      for (const dependency of closure(bundled, packages, ['dependencies'])) {
        for (const path of tracked) {
          const source = path.startsWith(`${dependency}/`) && /\.tsx?$|\/package\.json$/.test(path);
          if (source && !/\.test\.tsx?$|__tests__/.test(path)) check(dir, 'test', path, `bundled through ${bundled}`);
        }
      }
    }
  }

  const report = [...missing].map(([what, where]) => `  ${what}   (named in ${where})`);
  assert.equal(
    missing.size,
    0,
    `turbo would replay a cached result after these files change. Add them to the package's turbo.json inputs ` +
      `as $TURBO_ROOT$/...:\n${report.slice(0, 40).join('\n')}${report.length > 40 ? `\n  ...and ${report.length - 40} more` : ''}`,
  );
});

test('the scanner still finds each way of leaving a package', () => {
  const found = (source) => [...extractReferences(source, 'packages/ui/src/__tests__/a.test.ts', 'packages/ui').references];
  assert.ok(found("const r = path.resolve(__dirname, '../../../../apps/web/src');").includes('apps/web/src'));
  assert.ok(found("join(REPO_ROOT, 'apps/web/src')").includes('apps/web/src'));
  assert.ok(found("join(repoRoot, 'apps', 'backend', 'src')").includes('apps/backend/src'));
  assert.ok(found("readFileSync(resolve(process.cwd(), '../../design-artifacts/X.md'))").includes('design-artifacts/X.md'));
  assert.ok(!found("// see '../../../../apps/web/src'").includes('apps/web/src'));
  const { imports } = extractReferences("import { a } from '../../../../apps/web/src/a';", 'packages/ui/src/__tests__/a.test.ts', 'packages/ui');
  assert.ok(imports.has('apps/web/src/a'));
});

test('a folder reference stands for every file in it, and only outside the own directories', () => {
  const tracked = ['apps/web/src/a.ts', 'apps/web/src/b.ts', 'apps/web/package.json', 'apps/web/public/x.png', 'packages/ui/src/c.ts'];
  assert.deepEqual(outsideFiles('apps/web/src', ['packages/ui'], tracked), ['apps/web/src/a.ts', 'apps/web/src/b.ts']);
  assert.deepEqual(outsideFiles('apps/web', ['packages/ui'], tracked), ['apps/web/src/a.ts', 'apps/web/src/b.ts', 'apps/web/package.json']);
  assert.deepEqual(outsideFiles('packages/ui/src', ['packages/ui'], tracked), []);
  assert.deepEqual(outsideFiles('apps/web/nothing', ['packages/ui'], tracked), []);
});
