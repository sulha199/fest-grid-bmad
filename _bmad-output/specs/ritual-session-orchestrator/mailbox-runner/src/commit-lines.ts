/**
 * Lines changed per commit, the output side of the cost metrics: lines per million tokens and lines per
 * US$ (usage.ts prints them). Read from `git log --numstat` over the commits of a batch.
 *
 * A line is "added + deleted". Paths are sorted into four kinds, because one number would mislead
 * (seen 2026-12-13, Story 11.13: 5,781 of 9,576 lines were an automatic Drizzle snapshot):
 *   generated  snapshots, lockfiles, build output: never counted as work
 *   docs       `_bmad-output/`, `docs/`, markdown: story files, ledgers, reviews
 *   tests      test and e2e files
 *   code       everything else
 * The headline metric is code + tests.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type LineKind = "generated" | "docs" | "tests" | "code";

export interface CommitLines {
  sha: string;
  subject: string;
  files: number;
  generated: number;
  docs: number;
  tests: number;
  code: number;
}

const GENERATED = [/(^|\/)drizzle\/meta\/[^/]*_snapshot\.json$/, /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/, /\.tsbuildinfo$/, /(^|\/)(dist|\.next|coverage)\//];
const DOCS = [/^_bmad-output\//, /^docs\//, /\.mdx?$/];
const TESTS = [/\.(test|spec)\.[cm]?[jt]sx?$/, /(^|\/)(__tests__|tests?|e2e)\//];

export function kindOf(path: string): LineKind {
  if (GENERATED.some((re) => re.test(path))) return "generated";
  if (TESTS.some((re) => re.test(path))) return "tests"; // before docs: a test file under _bmad-output/specs is still a test
  if (DOCS.some((re) => re.test(path))) return "docs";
  return "code";
}

/** `src/{a => b}/f.ts` and `a.ts => b.ts` (numstat rename forms) both name the new path. */
export function newPath(p: string): string {
  const braces = /^(.*)\{(.*) => (.*)\}(.*)$/.exec(p);
  if (braces) return `${braces[1]}${braces[3]}${braces[4]}`.replace(/\/\//g, "/");
  const plain = /^.* => (.*)$/.exec(p);
  return plain ? plain[1] : p;
}

/**
 * Parses `git log --numstat --format=@@@%H%x09%s`. A binary file ("-\t-") counts as a file and no lines.
 */
export function parseNumstat(text: string): CommitLines[] {
  const commits: CommitLines[] = [];
  let cur: CommitLines | undefined;
  for (const line of text.split("\n")) {
    if (line.startsWith("@@@")) {
      const [sha, ...subject] = line.slice(3).split("\t");
      cur = { sha, subject: subject.join("\t"), files: 0, generated: 0, docs: 0, tests: 0, code: 0 };
      commits.push(cur);
      continue;
    }
    const m = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
    if (!m || !cur) continue;
    cur.files++;
    const n = (m[1] === "-" ? 0 : Number(m[1])) + (m[2] === "-" ? 0 : Number(m[2]));
    cur[kindOf(newPath(m[3]))] += n;
  }
  return commits;
}

/** Commits of `since..until` on the first-parent chain, merges left out: what a merge of master brought in is not the batch's work. */
export async function readCommitLines(cwd: string, since: string, until = "HEAD"): Promise<CommitLines[]> {
  const { stdout } = await exec("git", ["log", "--first-parent", "--no-merges", "--reverse", "--numstat", "--format=@@@%H%x09%s", `${since}..${until}`], { cwd, maxBuffer: 256 * 1024 * 1024 });
  return parseNumstat(stdout);
}

export interface LineTotals {
  commits: number;
  generated: number;
  docs: number;
  tests: number;
  code: number;
  /** code + tests: the lines the metrics divide. */
  source: number;
}

export function totalLines(commits: CommitLines[]): LineTotals {
  const t = { commits: commits.length, generated: 0, docs: 0, tests: 0, code: 0, source: 0 };
  for (const c of commits) {
    t.generated += c.generated;
    t.docs += c.docs;
    t.tests += c.tests;
    t.code += c.code;
  }
  t.source = t.code + t.tests;
  return t;
}

const n = (x: number) => x.toLocaleString("en-US");

export function formatCommitLines(c: CommitLines): string {
  return `- ${c.sha.slice(0, 8)} code=${n(c.code)} tests=${n(c.tests)} docs=${n(c.docs)} generated=${n(c.generated)} files=${c.files} | ${c.subject}`;
}
