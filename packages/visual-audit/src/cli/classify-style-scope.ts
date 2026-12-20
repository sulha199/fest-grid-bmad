/**
 * Style scope of a change, for the prototype fast path (`.claude/skills/prototype-parity/references/protocol.md`).
 *
 *   pnpm --filter @festgrid/visual-audit scope:classify -- <file> [<file> ...]
 *   pnpm --filter @festgrid/visual-audit scope:classify -- --diff[=<base>]   (changed files since <base>, default HEAD; plus untracked)
 *   add --json for machine output
 *
 * Counts, for every file, the non-test source files that import something it exports (barrels are followed because the
 * imported NAME is matched, not the path), lists the visual-audit manifests that mention those names, and prints the tier
 * (`src/rules/style-scope.ts`). Exit code 0: the fast path may continue (tier 1-2). Non-zero: stop. 3 = tier 3-4, ask the owner;
 * 2 = bad input (a path that is not a file is never read as "local"). `pnpm` reports any non-zero as 1: read the printed line.
 * The count is an approximation by name; the file list is printed so a human or the dev agent can check it.
 */

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { classifyScope, summarizeScope, type ScopeVerdict } from '../rules/style-scope.js';

const SOURCE_EXT = /\.[cm]?[jt]sx?$/;
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'generated', 'test-results', 'playwright-report', '.git', 'coverage']);
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)__tests__\/|\.stories\./;
const EXPORT_DECL = /export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/g;
const EXPORT_LIST = /export\s*(?:type\s*)?\{([^}]*)\}(?!\s*from)/g;
const IMPORT_STMT = /(?:import|export)\s+(?:type\s+)?([^'";]*?)\s+from\s+['"][^'"]+['"]/g;
/** Names too common to mean "this file's export is used here". */
const NOISE_NAMES = new Set(['default', 'cn', 'index', 'props', 'Props', 'type', 'Type']);

function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

function walk(dir: string, root: string, out: string[]): void {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, root, out);
    else if (SOURCE_EXT.test(entry)) out.push(relative(root, full));
  }
}

export function exportedNames(source: string): string[] {
  const names = new Set<string>();
  for (const m of source.matchAll(EXPORT_DECL)) names.add(m[1]);
  for (const m of source.matchAll(EXPORT_LIST)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, '').trim();
      if (name) names.add(name);
    }
  }
  return [...names].filter((n) => n.length > 1 && !NOISE_NAMES.has(n));
}

export function importedNames(source: string): Set<string> {
  const names = new Set<string>();
  for (const m of source.matchAll(IMPORT_STMT)) {
    for (const token of m[1].replace(/[{}*]/g, ',').split(',')) {
      const name = token.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, '').trim();
      if (name) names.add(name);
    }
  }
  return names;
}

interface FileReport extends ScopeVerdict {
  consumers: string[];
  manifests: string[];
}

function main(): number {
  const args = process.argv.slice(2).filter((a) => a !== '--');
  const json = args.includes('--json');
  const diffArg = args.find((a) => a === '--diff' || a.startsWith('--diff='));
  const root = git(process.cwd(), 'rev-parse', '--show-toplevel');

  // `pnpm --filter` runs in the package directory, so a path is tried relative to the repo root first (what the docs show),
  // then to the directory the process runs in. A path found in neither stays root-relative and fails below.
  const resolveTyped = (a: string): string => {
    if (statSync(join(root, a), { throwIfNoEntry: false }) !== undefined) return a;
    const fromCwd = relative(root, join(process.cwd(), a));
    return statSync(join(root, fromCwd), { throwIfNoEntry: false }) !== undefined ? fromCwd : a;
  };
  let files = args.filter((a) => !a.startsWith('--')).map(resolveTyped);
  if (diffArg !== undefined) {
    const base = diffArg.includes('=') ? diffArg.slice('--diff='.length) : 'HEAD';
    const changed = git(root, 'diff', '--name-only', base).split('\n');
    const untracked = git(root, 'ls-files', '--others', '--exclude-standard').split('\n');
    files = [...new Set([...changed, ...untracked])].filter((f) => f !== '');
  }
  if (files.length === 0) {
    console.error('No file given: pass paths, or --diff[=<base>].');
    return 2;
  }

  // Fail closed: a path that is not a file is a typo or a deleted file, never "tier 1, local, go ahead".
  const missing = files.filter((f) => statSync(join(root, f), { throwIfNoEntry: false }) === undefined && diffArg === undefined);
  if (missing.length > 0) {
    console.error(`Not a file in the repo: ${missing.join(', ')}. Nothing was classified.`);
    return 2;
  }

  const allSources: string[] = [];
  for (const top of ['apps', 'packages']) walk(join(root, top), root, allSources);
  const imports = new Map<string, Set<string>>();
  for (const file of allSources) {
    if (TEST_FILE.test(file)) continue;
    imports.set(file, importedNames(readFileSync(join(root, file), 'utf8')));
  }
  const manifestFiles = allSources.filter((f) => f.startsWith('packages/visual-audit/manifests/') && !f.includes('client-entries/'));

  const reports: FileReport[] = files.map((file) => {
    const isSource = SOURCE_EXT.test(file) && statSync(join(root, file), { throwIfNoEntry: false }) !== undefined; // a file deleted in the diff has no exports to read; the path rules still classify it
    const names = isSource ? exportedNames(readFileSync(join(root, file), 'utf8')) : [];
    const consumers = names.length === 0
      ? []
      : [...imports.entries()]
          .filter(([other, imported]) => other !== file && !/(^|\/)index\.[cm]?[jt]sx?$/.test(other) && names.some((n) => imported.has(n)))
          .map(([other]) => other)
          .sort();
    const mounting = names.length === 0
      ? []
      : manifestFiles.filter((m) => names.some((n) => new RegExp(`\\b${n}\\b`).test(readFileSync(join(root, m), 'utf8')))).sort();
    return { ...classifyScope(file, consumers.length), consumers, manifests: mounting };
  });
  const summary = summarizeScope(reports);

  if (json) {
    console.log(JSON.stringify({ summary, files: reports }, null, 2));
  } else {
    console.log(`Style scope of ${reports.length} file(s):`);
    for (const r of reports) {
      console.log(`  tier ${r.tier}  ${r.label.padEnd(16)} ${r.path}`);
      console.log(`          ${r.reason}`);
      if (r.consumers.length > 0) console.log(`          consumers (${r.consumers.length}): ${r.consumers.slice(0, 8).join(', ')}${r.consumers.length > 8 ? ', ...' : ''}`);
      if (r.manifests.length > 0) console.log(`          visual-audit manifests that mention it (re-run them): ${r.manifests.join(', ')}`);
    }
    console.log(
      summary.fastPathAllowed
        ? `Overall: tier ${summary.tier} (${summary.label}). The fast path may continue.`
        : `Overall: tier ${summary.tier} (${summary.label}), decided by ${summary.decidedBy.join(', ')}. STOP: the fast path may not change this by itself; ask the owner.`
    );
  }
  return summary.fastPathAllowed ? 0 : 3;
}

// Only run when executed directly (the helpers above are imported by tests).
if (process.argv[1] !== undefined && /classify-style-scope\.[cm]?[jt]s$/.test(process.argv[1])) {
  process.exitCode = main();
}
