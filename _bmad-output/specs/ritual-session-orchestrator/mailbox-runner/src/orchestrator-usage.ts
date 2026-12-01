/**
 * Tokens used by the supervising session itself, read from its Claude Code transcript:
 * `<config>/projects/<folder>/<session-id>.jsonl`, plus `<session-id>/subagents/*.jsonl`.
 * Children have their own session ids and files, so they are not counted again here.
 *
 * The totals cover the WHOLE session, not just one batch, and stop at the moment of reading.
 * No cost is reported: the transcript holds tokens only.
 */

import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

export interface ModelTokens {
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
}

export interface TranscriptUsage {
  requests: number;
  /** Mean tokens sent per request: what a long session makes every turn cost. */
  avgContext: number;
  models: Record<string, ModelTokens>;
}

interface Usage {
  input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  output_tokens?: number;
}

export function sumTranscript(lines: Iterable<string>): TranscriptUsage {
  // A streamed message is written several times under one id; the fullest copy counts, once.
  const messages = new Map<string, { model: string; usage: Usage }>();
  for (const line of lines) {
    let entry: { type?: string; uuid?: string; message?: { id?: string; model?: string; usage?: Usage } };
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // blank or half-written last line
    }
    const message = entry.message;
    if (entry.type !== "assistant" || !message?.usage || !message.model || message.model === "<synthetic>") continue;
    const key = message.id ?? entry.uuid ?? line;
    const seen = messages.get(key);
    if (!seen || (message.usage.output_tokens ?? 0) >= (seen.usage.output_tokens ?? 0)) {
      messages.set(key, { model: message.model, usage: message.usage });
    }
  }

  const models: Record<string, ModelTokens> = {};
  let context = 0;
  for (const { model, usage } of messages.values()) {
    const total = (models[model] ??= { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
    total.input += usage.input_tokens ?? 0;
    total.cacheWrite += usage.cache_creation_input_tokens ?? 0;
    total.cacheRead += usage.cache_read_input_tokens ?? 0;
    total.output += usage.output_tokens ?? 0;
    context +=
      (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0);
  }
  return { requests: messages.size, avgContext: messages.size ? Math.round(context / messages.size) : 0, models };
}

/** The session's own transcript and its subagents' transcripts, in whichever project folder holds it. */
export async function findTranscripts(sessionId: string, projectsDir = defaultProjectsDir()): Promise<string[]> {
  const folders = await readdir(projectsDir).catch(() => [] as string[]);
  const files: string[] = [];
  for (const folder of folders) {
    const base = path.join(projectsDir, folder);
    const names = await readdir(base).catch(() => [] as string[]);
    if (!names.includes(`${sessionId}.jsonl`)) continue;
    files.push(path.join(base, `${sessionId}.jsonl`));
    const subagents = path.join(base, sessionId, "subagents");
    for (const name of await readdir(subagents).catch(() => [] as string[])) {
      if (name.endsWith(".jsonl")) files.push(path.join(subagents, name));
    }
  }
  return files;
}

function defaultProjectsDir(): string {
  return path.join(process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), ".claude"), "projects");
}

export async function readTranscripts(files: string[]): Promise<TranscriptUsage> {
  const lines: string[] = [];
  for (const file of files) {
    for (const line of (await readFile(file, "utf-8")).split("\n")) lines.push(line);
  }
  return sumTranscript(lines);
}

export function formatOrchestratorLine(sessionId: string, usage: TranscriptUsage): string {
  const models = Object.entries(usage.models).map(
    ([model, t]) => `${model}: input=${t.input} cache_write=${t.cacheWrite} cache_read=${t.cacheRead} output=${t.output}`,
  );
  return (
    `- orchestrator (session ${sessionId.slice(0, 8)}, whole session): requests=${usage.requests} ` +
    `avg_context=${usage.avgContext} | ${models.join(" | ") || "no model usage found"}`
  );
}

/** Tokens of every kind across models: input + cache_write + cache_read + output. */
export function transcriptTokens(usage: TranscriptUsage): number {
  return Object.values(usage.models).reduce((n, t) => n + t.input + t.cacheWrite + t.cacheRead + t.output, 0);
}
