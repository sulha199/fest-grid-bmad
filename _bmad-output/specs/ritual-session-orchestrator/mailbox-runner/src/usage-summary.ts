/**
 * Prints a batch's token usage for the closing commit message: the children (create, dev, review,
 * fix), the decider children as a separate subtotal, the supervising session's own usage, and the
 * overhead ratio (orchestrator + deciders) / children.
 *
 *   tsx src/usage-summary.ts --mailbox ../mailbox [--session <orchestrator session id>]
 *                            [--batch <name> | --since <sha>] [--until <ref>] [--cwd <repo>] [--per-commit]
 *
 * Without --session it uses CLAUDE_CODE_SESSION_ID, which is set when the orchestrator runs it.
 *
 * Lines changed (commit-lines.ts) make the output side of the report: lines per million tokens and per US$.
 * The commits are `<since>..<until>` on the first-parent chain. --batch takes <since> from the pipeline state
 * (the HEAD when its first story started); --since names it. Without either the lines are "not measured".
 * A run that was killed or errored has tokens and no recorded cost: its cost, and the orchestrator's, are estimates.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { formatCommitLines, readCommitLines, totalLines, type CommitLines } from "./commit-lines.js";
import { safeLabel } from "./detached.js";
import { findTranscripts, formatOrchestratorLine, readTranscripts, transcriptTokens } from "./orchestrator-usage.js";
import { parentSessionId } from "./child-env.js";
import { readUsageRecords, usageReport } from "./usage.js";

async function orchestrator(sessionId: string | undefined): Promise<{ line: string; tokens?: number }> {
  if (!sessionId) return { line: "- orchestrator: not measured (no session id)" };
  const files = await findTranscripts(sessionId);
  if (files.length === 0) return { line: `- orchestrator: not measured (no transcript for session ${sessionId.slice(0, 8)})` };
  const usage = await readTranscripts(files);
  return { line: formatOrchestratorLine(sessionId, usage), tokens: transcriptTokens(usage) };
}

/** HEAD when the batch's first story started, from `mailbox/pipeline/<batch>.json`. */
async function batchStart(mailbox: string, batch: string): Promise<string | undefined> {
  try {
    const state = JSON.parse(await readFile(path.join(mailbox, "pipeline", `${safeLabel(batch)}.json`), "utf-8")) as { heads?: Record<string, { start?: string }> };
    return Object.values(state.heads ?? {}).find((h) => h.start)?.start;
  } catch {
    return undefined;
  }
}

async function main() {
  const get = (flag: string): string | undefined => {
    const i = process.argv.indexOf(flag);
    return i === -1 ? undefined : process.argv[i + 1];
  };
  const mailbox = get("--mailbox");
  if (!mailbox) throw new Error("Usage: usage-summary.ts --mailbox <dir> [--session <id>]");
  // A batch with no recorded child still has an orchestrator worth measuring.
  const records = await readUsageRecords(mailbox).catch(() => []);
  const batch = get("--batch");
  const since = get("--since") ?? (batch ? await batchStart(mailbox, batch) : undefined);
  let commits: CommitLines[] | undefined;
  let note: string | undefined;
  if (since) {
    commits = await readCommitLines(path.resolve(get("--cwd") ?? process.cwd()), since, get("--until")).catch((e: Error) => {
      note = `- lines changed: not measured (git log ${since}..${get("--until") ?? "HEAD"} failed: ${e.message.split("\n")[0]})`;
      return undefined;
    });
  } else if (batch) {
    note = `- lines changed: not measured (no start commit in the pipeline state of batch ${batch}; give --since)`;
  }
  const lines = usageReport(records, await orchestrator(get("--session") ?? parentSessionId()), commits && totalLines(commits));
  if (note) lines.splice(lines.findIndex((l) => l.startsWith("- lines changed: not measured")), 1, note);
  if (commits && process.argv.includes("--per-commit")) lines.push("- commits:", ...commits.map(formatCommitLines));
  console.log(lines.join("\n"));
}

main();
