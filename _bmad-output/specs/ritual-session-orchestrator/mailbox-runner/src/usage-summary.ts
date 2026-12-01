/**
 * Prints a batch's token usage for the closing commit message: the children (create, dev, review,
 * fix), the decider children as a separate subtotal, the supervising session's own usage, and the
 * overhead ratio (orchestrator + deciders) / children.
 *
 *   tsx src/usage-summary.ts --mailbox ../mailbox [--session <orchestrator session id>]
 *
 * Without --session it uses CLAUDE_CODE_SESSION_ID, which is set when the orchestrator runs it.
 */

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

async function main() {
  const get = (flag: string): string | undefined => {
    const i = process.argv.indexOf(flag);
    return i === -1 ? undefined : process.argv[i + 1];
  };
  const mailbox = get("--mailbox");
  if (!mailbox) throw new Error("Usage: usage-summary.ts --mailbox <dir> [--session <id>]");
  // A batch with no recorded child still has an orchestrator worth measuring.
  const records = await readUsageRecords(mailbox).catch(() => []);
  console.log(usageReport(records, await orchestrator(get("--session") ?? parentSessionId())).join("\n"));
}

main();
