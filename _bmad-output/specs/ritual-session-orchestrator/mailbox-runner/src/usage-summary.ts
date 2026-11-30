/**
 * Prints a batch's token usage for the closing commit message: one line per child session, then
 * the supervising session's own, read from its transcript.
 *
 *   tsx src/usage-summary.ts --mailbox ../mailbox [--session <orchestrator session id>]
 *
 * Without --session it uses CLAUDE_CODE_SESSION_ID, which is set when the orchestrator runs it.
 */

import { findTranscripts, formatOrchestratorLine, readTranscripts } from "./orchestrator-usage.js";
import { parentSessionId } from "./child-env.js";
import { readUsageRecords, summarizeUsage } from "./usage.js";

async function orchestratorLine(sessionId: string | undefined): Promise<string> {
  if (!sessionId) return "- orchestrator: not measured (no session id)";
  const files = await findTranscripts(sessionId);
  if (files.length === 0) return `- orchestrator: not measured (no transcript for session ${sessionId.slice(0, 8)})`;
  return formatOrchestratorLine(sessionId, await readTranscripts(files));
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
  const { lines, totalCostUsd } = summarizeUsage(records);
  console.log(
    [
      ...(records.length ? lines : ["- children: no usage records"]),
      `- children total cost_usd=${totalCostUsd.toFixed(2)}`,
      await orchestratorLine(get("--session") ?? parentSessionId()),
    ].join("\n"),
  );
}

main();
