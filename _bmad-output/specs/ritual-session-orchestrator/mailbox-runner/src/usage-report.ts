/**
 * The usage report of a mailbox: every recorded child and decider, the supervising session and the lines changed.
 * usage-summary.ts prints it; run-pipeline.ts writes it to the slice's usage file, because the mailbox lives only
 * in the root session's container and its numbers are gone with it (owner, 2026-12-31).
 */

import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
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

export interface ReportOptions {
  mailbox: string;
  batch?: string;
  cwd: string;
  session?: string;
  since?: string;
  until?: string;
  perCommit?: boolean;
  /** Says why the lines are not measured, instead of looking for a start commit. */
  noLines?: string;
}

export async function buildUsageReport(o: ReportOptions): Promise<string[]> {
  // A batch with no recorded child still has an orchestrator worth measuring.
  const records = await readUsageRecords(o.mailbox).catch(() => []);
  const since = o.noLines ? undefined : (o.since ?? (o.batch ? await batchStart(o.mailbox, o.batch) : undefined));
  let commits: CommitLines[] | undefined;
  let note: string | undefined = o.noLines ? `- lines changed: not measured (${o.noLines})` : undefined;
  if (since) {
    commits = await readCommitLines(path.resolve(o.cwd), since, o.until).catch((e: Error) => {
      note = `- lines changed: not measured (git log ${since}..${o.until ?? "HEAD"} failed: ${e.message.split("\n")[0]})`;
      return undefined;
    });
  } else if (o.batch && !o.noLines) {
    note = `- lines changed: not measured (no start commit in the pipeline state of batch ${o.batch}; give --since)`;
  }
  const lines = usageReport(records, await orchestrator(o.session ?? parentSessionId()), commits && totalLines(commits));
  if (note) lines.splice(lines.findIndex((l) => l.startsWith("- lines changed: not measured")), 1, note);
  if (commits && o.perCommit) lines.push("- commits:", ...commits.map(formatCommitLines));
  return lines;
}

/** A name for this mailbox that a new container (an empty mailbox) does not share, so its numbers are added, not written over the old ones. */
export async function mailboxId(mailbox: string): Promise<string> {
  const file = path.join(mailbox, "usage-id");
  const saved = (await readFile(file, "utf-8").catch(() => "")).trim();
  if (saved) return saved;
  const id = randomUUID().slice(0, 8);
  await mkdir(mailbox, { recursive: true });
  await writeFile(file, id, "utf-8");
  return id;
}

async function batchCount(mailbox: string): Promise<number> {
  return (await readdir(path.join(mailbox, "pipeline")).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).length;
}

/**
 * The section of one mailbox for a slice usage file, or undefined when no child was recorded. It covers the whole
 * mailbox (every batch this container ran), so part batches of one slice are never counted twice.
 */
export async function usageSection(o: { mailbox: string; batch: string; cwd: string; date: string; session?: string }): Promise<{ id: string; text: string } | undefined> {
  if ((await readUsageRecords(o.mailbox).catch(() => [])).length === 0) return undefined;
  const id = await mailboxId(o.mailbox);
  const noLines = (await batchCount(o.mailbox)) > 1 ? "this mailbox holds more than one batch" : undefined;
  const report = await buildUsageReport({ mailbox: o.mailbox, batch: o.batch, cwd: o.cwd, session: o.session, noLines });
  return { id, text: [`## Mailbox ${id}`, "", `Last written ${o.date} by batch ${o.batch}.`, "", ...report].join("\n") + "\n" };
}
