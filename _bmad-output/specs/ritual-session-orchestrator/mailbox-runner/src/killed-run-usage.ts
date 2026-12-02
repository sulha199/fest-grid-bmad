/**
 * The tokens a child had used when it was killed (container restart): such a run prints no `result`, so
 * `usage.jsonl` had no line for it. Taken from the child's own transcript and stored under the child's
 * session id; a later record of the same session (a resume that finishes) replaces it, because
 * usage.ts keeps the latest record per session (the totals are cumulative).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ModelUsage } from "@anthropic-ai/claude-agent-sdk";
import { safeLabel } from "./detached.js";
import { findTranscripts, readTranscripts, type TranscriptUsage } from "./orchestrator-usage.js";
import { appendUsageRecordRaw } from "./usage.js";

/** A transcript sum in the shape of the SDK's modelUsage; the fields a transcript lacks are zero. */
export function toModelUsage(t: TranscriptUsage): Record<string, ModelUsage> {
  const out: Record<string, ModelUsage> = {};
  for (const [model, m] of Object.entries(t.models)) {
    out[model] = { inputTokens: m.input, outputTokens: m.output, cacheReadInputTokens: m.cacheRead, cacheCreationInputTokens: m.cacheWrite, webSearchRequests: 0, costUSD: 0, contextWindow: 0, maxOutputTokens: 0 } as ModelUsage;
  }
  return out;
}

/** Returns true when a record was written. Best effort: no saved session or no transcript means no record. */
export async function recordKilledRun(mailbox: string, label: string, projectsDir?: string): Promise<boolean> {
  try {
    const saved = JSON.parse(await readFile(path.join(mailbox, "sessions", `${safeLabel(label)}.json`), "utf-8")) as { sessionId?: string };
    if (!saved.sessionId) return false;
    const files = await findTranscripts(saved.sessionId, projectsDir);
    if (!files.length) return false;
    const usage = await readTranscripts(files);
    if (!usage.requests) return false;
    await appendUsageRecordRaw(mailbox, { label, sessionId: saved.sessionId, at: new Date().toISOString(), turns: usage.requests, isError: true, costUsd: 0, denials: 0, modelUsage: toModelUsage(usage) });
    return true;
  } catch {
    return false;
  }
}
