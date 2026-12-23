import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, resolve, sep } from 'path';

/**
 * Shared helpers of the source-scan ratchets (Story 11.13): a regex scan of non-test source files, not an AST parse. Used only by tests.
 */
export const REPO_ROOT = resolve(process.cwd(), '..', '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'generated', '.turbo', '.next']);
const SCRIPT_FILE = /\.(ts|mts|cts|js|mjs|cjs)$/;

/** A script or source file that is neither a declaration nor a test. */
export function isScriptSourceFile(name: string): boolean {
  return SCRIPT_FILE.test(name) && !/\.d\.(ts|mts|cts)$/.test(name) && !/\.test\.(ts|mts|cts|js|mjs|cjs)$/.test(name);
}

export interface ScannedFile {
  /** Path relative to the repository root, with `/` separators. */
  path: string;
  content: string;
}

/** Every file under `roots` that `accept(name)` takes, minus skipped directories (node_modules, dist, generated) and `skipDirs` (full paths). */
export function collectFiles(roots: readonly string[], accept: (name: string) => boolean, skipDirs: ReadonlySet<string> = new Set()): ScannedFile[] {
  const out: ScannedFile[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (!SKIP_DIRS.has(entry) && !skipDirs.has(full)) walk(full);
      } else if (accept(entry)) {
        out.push({ path: relative(REPO_ROOT, full).split(sep).join('/'), content: readFileSync(full, 'utf8') });
      }
    }
  };
  roots.forEach(walk);
  return out;
}

/**
 * Every module specifier a source text imports: static `import ... from`, side-effect `import 'x'`, `export ... from` (also over several
 * lines) and the dynamic `import('x')` / `require('x')` with a string literal. Comments are not stripped (strip them first with the caller's own rule).
 */
export function importSpecifiers(code: string): string[] {
  const found: string[] = [];
  const patterns = [
    /\b(?:import|export)\s+(?:type\s+)?[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const pattern of patterns) {
    let hit: RegExpExecArray | null;
    while ((hit = pattern.exec(code)) !== null) found.push(hit[1]);
  }
  return found;
}

/** The text up to the end of the current statement (first top-level `;`, or a closing bracket that ends the enclosing block). */
export function extractRestOfStatement(content: string, fromIndex: number): string {
  let depth = 0;
  for (let i = fromIndex; i < content.length; i++) {
    const ch = content[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) return content.slice(fromIndex, i);
      depth--;
    } else if (ch === ';' && depth === 0) return content.slice(fromIndex, i);
  }
  return content.slice(fromIndex);
}

/** The text between the parenthesis that opens at `openIndex - 1` and its matching close. */
export function extractCallArguments(content: string, openIndex: number): string {
  let depth = 1;
  for (let i = openIndex; i < content.length; i++) {
    const ch = content[i];
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return content.slice(openIndex, i);
    }
  }
  return content.slice(openIndex);
}

/** True when a `.insert(table)` / `.update(table)` statement (table in `tables`) names `pattern` inside its `.values(...)` or `.set(...)`. */
export function writesColumnsOf(content: string, tables: readonly string[], pattern: RegExp): boolean {
  const write = new RegExp(`\\.(insert|update)\\(\\s*(?:${tables.join('|')})\\s*\\)`, 'g');
  let hit: RegExpExecArray | null;
  while ((hit = write.exec(content)) !== null) {
    const tail = extractRestOfStatement(content, hit.index + hit[0].length);
    const call = /\.(values|set)\(/g;
    let c: RegExpExecArray | null;
    while ((c = call.exec(tail)) !== null) {
      if (pattern.test(extractCallArguments(tail, c.index + c[0].length))) return true;
    }
  }
  return false;
}
