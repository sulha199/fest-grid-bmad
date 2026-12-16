/**
 * A baseline of test failures on a clean `master`, so that only NEW failures count (pipeline-design.md,
 * Part 1b). Some backend tests fail in the cloud sandbox on a clean `master` too (seen in Story 11.3);
 * without a baseline they would send a `bmad-quick-dev` child after a failure no story caused.
 *
 *   tsx src/test-baseline.ts record --log <run-check raw log of a clean master> --out test-baseline.json \
 *       [--sha <master commit>] [--command "<test command>"]
 *
 * run-check.ts `--baseline <file>` then passes a run whose failures are all in the file. Two guards keep
 * it honest: a failed turbo task with no listed failure (a crash, a compile error) is new, and a
 * baseline recorded from a run with no turbo summary is refused.
 */

import { readFile, writeFile } from "node:fs/promises";
import { summarizeTestOutput, type TestFailure, type TestSummary } from "./test-output-summary.js";

export interface Baseline {
  recordedAt: string;
  masterSha?: string;
  command?: string;
  /** Tasks that failed in the recorded run, and the failures they listed. */
  failedTasks: number;
  /** `note`: why a failure that was not recorded from a clean run was added by hand (who found it, and why no story caused it). */
  failures: Array<{ package: string; description: string; note?: string }>;
}

/**
 * Vitest prints a failing test with its duration ("the cooldown cause shows the time 13ms"), and the duration changes from run to run.
 * Matching on the raw text made a failure that is in the baseline look new every time its timing moved by a millisecond, so the
 * duration is dropped from the key. A baseline file recorded with the duration in its descriptions still matches.
 */
export const stripDuration = (description: string): string => description.replace(/\s+\d+(?:\.\d+)?\s?m?s$/, "");

const key = (f: { package: string; description: string }) => `${f.package}\u0000${stripDuration(f.description)}`;

export function makeBaseline(raw: string, meta: { sha?: string; command?: string; now?: string }): Baseline {
  const s = summarizeTestOutput(raw);
  if (s.tasksTotal === undefined || s.tasksSuccessful === undefined) throw new Error("no turbo summary line in the log; not a complete run, no baseline recorded");
  const seen = new Set<string>();
  const failures = s.failures.filter((f) => !seen.has(key(f)) && seen.add(key(f))).map(({ package: p, description }) => ({ package: p, description }));
  return { recordedAt: meta.now ?? new Date().toISOString(), masterSha: meta.sha, command: meta.command, failedTasks: s.tasksTotal - s.tasksSuccessful, failures };
}

export interface Verdict {
  pass: boolean;
  newFailures: TestFailure[];
  ignored: number;
  /** Failed turbo tasks that no listed failure explains (a crash or compile error): always new. */
  unexplainedTasks: number;
}

/** Passes when every failure is in the baseline and no failed task is left unexplained. */
export function judgeAgainstBaseline(summary: TestSummary, baseline: Baseline): Verdict {
  const known = new Set(baseline.failures.map(key));
  const newFailures = summary.failures.filter((f) => !known.has(key(f)));
  const ignored = summary.failures.length - newFailures.length;
  const failedTasks = (summary.tasksTotal ?? 0) - (summary.tasksSuccessful ?? 0);
  const packagesListed = new Set(summary.failures.map((f) => f.package)).size;
  const unexplainedTasks = summary.tasksTotal === undefined ? 1 : Math.max(0, failedTasks - packagesListed);
  return { pass: summary.overallPass !== undefined && newFailures.length === 0 && unexplainedTasks === 0, newFailures, ignored, unexplainedTasks };
}

export function formatVerdict(v: Verdict): string {
  const lines = [v.pass ? `NO NEW FAILURES (${v.ignored} baseline failure(s) ignored)` : "NEW TEST FAILURES"];
  if (v.newFailures.length) {
    lines.push(`${v.newFailures.length} new failure(s):`);
    for (const f of v.newFailures) lines.push(`  [${f.package}] ${f.description}`);
  }
  if (v.unexplainedTasks) lines.push(`${v.unexplainedTasks} failed task(s) list no failure (a crash or compile error): counted as new`);
  return lines.join("\n");
}

export async function loadBaseline(file: string): Promise<Baseline | undefined> {
  const text = await readFile(file, "utf-8").catch(() => undefined);
  return text ? (JSON.parse(text) as Baseline) : undefined;
}

async function main() {
  const argv = process.argv.slice(2);
  const get = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  if (argv[0] !== "record" || !get("--log") || !get("--out")) throw new Error('Usage: test-baseline.ts record --log <raw log> --out <file> [--sha <sha>] [--command "<cmd>"]');
  const b = makeBaseline(await readFile(get("--log")!, "utf-8"), { sha: get("--sha"), command: get("--command") });
  await writeFile(get("--out")!, `${JSON.stringify(b, null, 2)}\n`, "utf-8");
  console.log(`[test-baseline] ${b.failures.length} failure(s) in ${b.failedTasks} failed task(s) recorded in ${get("--out")}`);
}

if (process.argv[1]?.endsWith("test-baseline.ts")) {
  main().catch((e) => {
    console.error(`[test-baseline] ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  });
}
