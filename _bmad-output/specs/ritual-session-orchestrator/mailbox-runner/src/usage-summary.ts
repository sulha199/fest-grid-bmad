/**
 * Prints a batch's token usage for the closing commit message: the children (create, dev, review,
 * fix), the decider children as a separate subtotal, the supervising session's own usage, and the
 * overhead ratio (orchestrator + deciders) / children.
 *
 *   tsx src/usage-summary.ts --mailbox ../mailbox [--session <orchestrator session id>]
 *                            [--batch <name> | --since <sha>] [--until <ref>] [--cwd <repo>] [--per-commit]
 *
 * run-pipeline.ts writes the same report to the slice's usage file by itself (usage-report.ts).
 *
 * Without --session it uses CLAUDE_CODE_SESSION_ID, which is set when the orchestrator runs it.
 *
 * Lines changed (commit-lines.ts) make the output side of the report: lines per million tokens and per US$.
 * The commits are `<since>..<until>` on the first-parent chain. --batch takes <since> from the pipeline state
 * (the HEAD when its first story started); --since names it. Without either the lines are "not measured".
 * A run that was killed or errored has tokens and no recorded cost: its cost, and the orchestrator's, are estimates.
 */

import path from "node:path";
import { buildUsageReport } from "./usage-report.js";

async function main() {
  const get = (flag: string): string | undefined => {
    const i = process.argv.indexOf(flag);
    return i === -1 ? undefined : process.argv[i + 1];
  };
  const mailbox = get("--mailbox");
  if (!mailbox) throw new Error("Usage: usage-summary.ts --mailbox <dir> [--session <id>]");
  const lines = await buildUsageReport({
    mailbox,
    batch: get("--batch"),
    cwd: path.resolve(get("--cwd") ?? process.cwd()),
    session: get("--session"),
    since: get("--since"),
    until: get("--until"),
    perCommit: process.argv.includes("--per-commit"),
  });
  console.log(lines.join("\n"));
}

main();
