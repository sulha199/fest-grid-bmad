/**
 * Invokes and monitors one of this repo's real turbo checks -- test, build,
 * or lint -- picking the summarizer that matches the requested kind.
 * Same invoke/monitor approach as run-tests.ts (spawn, heartbeat every 30s
 * so a long silent stretch doesn't read as hung, enforce a timeout), applied
 * generically across all three check kinds rather than duplicated per kind.
 *
 * Usage:
 *   tsx src/run-check.ts --kind test|build|lint [--cwd C:/projects/portfolio/festgrid/bmad] \
 *       [--filter @festgrid/ui] [--command "pnpm build"] [--timeout-ms 1200000] \
 *       [--heartbeat-ms 30000] [--log-file <path to save the full raw output>] [--baseline <file>]
 *
 * --cwd defaults to the repo root (derived from this file's location). If
 * neither --filter nor --command is given, defaults to "pnpm <kind>" (the
 * full monorepo run). --filter scopes to one or more packages via turbo's
 * own filter syntax (a bare package name like "@festgrid/ui", a path like
 * "./apps/web", or turbo's "...@festgrid/ui" dependents-inclusive form) --
 * routed through `pnpm exec turbo run <kind> --filter=<expr>` rather than
 * `pnpm --filter <pkg> <kind>`, specifically so the output keeps turbo's own
 * per-task line prefix and summary line that this script's summarizers
 * parse against; a raw pnpm-filtered run would bypass turbo entirely and
 * produce output neither summarizer recognizes. --command is a full
 * override for anything --filter doesn't cover -- pass one or the other,
 * not both. Prints the summary to stdout and exits 0 if the check passed, 1
 * if it failed or timed out. The full raw output is always available via
 * --log-file if the summary needs cross-checking against the real log.
 *
 * Scoping guidance: --filter is for `test` during iterative per-task work
 * where the change is genuinely confined to one package -- lint and build
 * should stay unfiltered (full monorepo) per this project's own rule that
 * a change in one package can break another's build/lint, and the final
 * pre-review check of all three should always be a full, unfiltered run
 * regardless of how per-task checks were scoped.
 */

import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { summarizeTestOutput, formatSummary } from "./test-output-summary.js";
import { summarizeBuildOrLintOutput, formatBuildLintSummary } from "./build-lint-output-summary.js";
import { withTestEnv } from "./test-env.js";
import { killTree, treeSpawnOptions } from "./kill-tree.js";
import { formatVerdict, judgeAgainstBaseline, loadBaseline } from "./test-baseline.js";
import { checkPreflight, formatPreflightFailure } from "./preflight-check.js";

// src/ -> mailbox-runner -> ritual-session-orchestrator -> specs -> _bmad-output -> repo root
const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");

type CheckKind = "test" | "build" | "lint";

interface Args {
  kind: CheckKind;
  cwd: string;
  command: string;
  timeoutMs: number;
  heartbeatMs: number;
  logFile?: string;
  /** test only: failures listed in this file are ignored; only new ones fail the run. */
  baseline?: string;
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const kind = get("--kind");
  if (kind !== "test" && kind !== "build" && kind !== "lint") {
    throw new Error(
      `Required: --kind test|build|lint [--cwd <repo-root>] [--filter <turbo-filter-expr>] [--command "pnpm <kind>"] [--timeout-ms N] [--heartbeat-ms N] [--log-file <path>]`
    );
  }
  const filter = get("--filter");
  const command = get("--command");
  if (filter && command) {
    throw new Error("Pass either --filter or --command, not both -- --command is a full override and would make --filter a no-op.");
  }
  return {
    kind,
    cwd: get("--cwd") ?? DEFAULT_REPO_ROOT,
    // --filter routes through `pnpm exec turbo run <kind> --filter=<expr>` rather than
    // `pnpm --filter <pkg> <kind>` (which would call the package's own script
    // directly) specifically so the output keeps turbo's "<pkg>:<kind>: " line
    // prefix and "Tasks: X successful, Y total" summary line -- both
    // test-output-summary.ts and build-lint-output-summary.ts parse against
    // that exact shape, and a non-turbo run would silently produce zero
    // matches (overallPass: undefined, no failures found, not "all passed").
    // This also preserves turbo's own dependsOn graph (test depends on ^build),
    // which a raw `pnpm --filter <pkg> test` would skip.
    command: command ?? (filter ? `pnpm exec turbo run ${kind} --filter=${filter}` : `pnpm ${kind}`),
    timeoutMs: Number(get("--timeout-ms") ?? 20 * 60 * 1000), // 20 min default -- a full monorepo run is a genuinely long task
    heartbeatMs: Number(get("--heartbeat-ms") ?? 30 * 1000),
    logFile: get("--log-file"),
    baseline: get("--baseline"),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  // A "test" run is the one kind that actually talks to the local Postgres
  // service and writes real WAL/checkpoint data (see ../README.md's Resume
  // section: two real crashes of postgresql-x64-18 this session, correlated
  // with the C: drive sitting at 92-95% full) -- lint/build don't touch the
  // DB at all, so there's nothing useful to preflight for them. Failing here
  // is deliberately fast and specific instead of letting a 300+ test
  // ECONNREFUSED cascade (or a mid-suite Postgres crash) be the first signal.
  if (args.kind === "test") {
    const preflight = await checkPreflight(args.cwd);
    if (!preflight.ok) {
      console.error(formatPreflightFailure(preflight));
      process.exitCode = 1;
      return;
    }
    console.log(`[run-check:test] preflight OK -- ${preflight.checks.map((c) => c.detail).join("; ")}`);
  }

  console.log(`[run-check:${args.kind}] running "${args.command}" in ${args.cwd} (timeout ${Math.round(args.timeoutMs / 1000)}s)`);

  let output = "";
  const startedAt = Date.now();

  const child = spawn(args.command, {
    cwd: args.cwd,
    // A test run gets the dummy values a fresh checkout lacks (test-env.ts); lint and build are left alone.
    ...(args.kind === "test" ? { env: withTestEnv(process.env) } : {}),
    ...treeSpawnOptions(), // own process group on POSIX, so the timeout can kill pnpm/turbo/the runner too
    shell: true, // pnpm is a .cmd shim on Windows; the command itself is fixed/simple, not a caller-supplied multi-word argument, so this doesn't hit the argv-re-tokenization bug found in dispatch-ritual.ts
  });

  child.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  const heartbeat = setInterval(() => {
    const elapsedS = Math.round((Date.now() - startedAt) / 1000);
    const lastLine = output.trim().split(/\r?\n/).pop() ?? "";
    console.log(`[run-check:${args.kind}] still running (${elapsedS}s elapsed) -- last output: ${lastLine.slice(0, 160)}`);
  }, args.heartbeatMs);

  // detached children no longer die with us: stop the tree if this script is interrupted.
  for (const sig of ["SIGINT", "SIGTERM"] as const) {
    process.once(sig, () => void killTree(child.pid!).then(() => process.exit(1)));
  }

  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    console.error(`[run-check:${args.kind}] exceeded ${args.timeoutMs}ms -- killing process tree`);
    // Not child.kill() -- see kill-tree.ts: child.pid is the shell's, a bare SIGKILL
    // on it leaves pnpm/turbo/the actual test runner (our grandchildren) running.
    void killTree(child.pid!);
  }, args.timeoutMs);

  const exitCode = await new Promise<number>((resolve) => {
    child.on("exit", (code) => resolve(code ?? 1));
    child.on("error", (err) => {
      console.error(`[run-check:${args.kind}] failed to spawn: ${err.message}`);
      resolve(1);
    });
  });

  clearInterval(heartbeat);
  clearTimeout(timeout);

  const elapsedS = Math.round((Date.now() - startedAt) / 1000);
  console.log(`[run-check:${args.kind}] finished in ${elapsedS}s, exit code ${exitCode}${timedOut ? " (TIMED OUT, process killed)" : ""}`);

  if (args.logFile) {
    await writeFile(args.logFile, output, "utf-8");
    console.log(`[run-check:${args.kind}] full raw output saved to ${args.logFile}`);
  }

  if (timedOut) {
    console.log("\nTIMED OUT before completing -- no summary available; check the raw log.");
    process.exitCode = 1;
    return;
  }

  if (args.kind === "test") {
    const summary = summarizeTestOutput(output);
    console.log(`\n${formatSummary(summary)}`);
    const baseline = args.baseline && summary.overallPass === false ? await loadBaseline(args.baseline) : undefined;
    if (baseline) {
      const verdict = judgeAgainstBaseline(summary, baseline);
      console.log(`\n[run-check:test] against baseline ${args.baseline} (master ${baseline.masterSha?.slice(0, 8) ?? "?"}):\n${formatVerdict(verdict)}`);
      process.exitCode = verdict.pass ? 0 : 1;
      return;
    }
    process.exitCode = summary.overallPass === false || (summary.overallPass === undefined && exitCode !== 0) ? 1 : 0;
  } else {
    const summary = summarizeBuildOrLintOutput(output);
    console.log(`\n${formatBuildLintSummary(args.kind, summary)}`);
    process.exitCode = summary.overallPass === false || (summary.overallPass === undefined && exitCode !== 0) ? 1 : 0;
  }
}

main().catch((err) => {
  console.error(`[run-check] ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
