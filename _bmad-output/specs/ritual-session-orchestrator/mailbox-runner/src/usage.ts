/**
 * Token usage of one child run, taken from the SDK's `result` message. `modelUsage` is used
 * rather than `usage` because it also counts subagent and compaction calls.
 *
 * The totals are CUMULATIVE over a session: a resumed run reports its earlier runs again
 * (checked 2026-11-30 with SDK 0.3.332, although the SDK's own type comment says a resume starts
 * fresh). So a session's cost is its latest record, never the sum: see summarizeUsage.
 * `turns` is not cumulative.
 */

import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { ModelUsage } from "@anthropic-ai/claude-agent-sdk";

export interface UsageSource {
  session_id?: string;
  num_turns: number;
  is_error: boolean;
  total_cost_usd: number;
  modelUsage?: Record<string, ModelUsage>;
  permission_denials?: unknown[];
}

export interface UsageRecord {
  label: string;
  sessionId?: string;
  at: string;
  turns: number;
  isError: boolean;
  costUsd: number;
  denials?: number;
  modelUsage: Record<string, ModelUsage>;
}

/**
 * A `success` subtype can still carry `is_error: true` (seen: a usage-limit rejection, one turn,
 * no work done), so both fields have to agree before a child counts as having succeeded.
 */
export function ritualSucceeded(result: { subtype: string; is_error: boolean }): boolean {
  return result.subtype === "success" && !result.is_error;
}

function formatModels(modelUsage: Record<string, ModelUsage>): string {
  const models = Object.entries(modelUsage).map(
    ([model, u]) =>
      `${model}: input=${u.inputTokens} cache_write=${u.cacheCreationInputTokens} ` +
      `cache_read=${u.cacheReadInputTokens} output=${u.outputTokens}`,
  );
  return models.join(" | ") || "no model usage reported";
}

export function formatUsageLine(label: string, result: UsageSource): string {
  return (
    `[run-ritual] usage label="${label}" session=${result.session_id?.slice(0, 8) ?? "?"} ` +
    `turns=${result.num_turns} is_error=${result.is_error} denials=${result.permission_denials?.length ?? 0} ` +
    `cost_usd=${result.total_cost_usd.toFixed(2)} | ${formatModels(result.modelUsage ?? {})}`
  );
}

export async function appendUsageRecord(mailboxDir: string, label: string, result: UsageSource): Promise<void> {
  await mkdir(mailboxDir, { recursive: true });
  const record: UsageRecord = {
    label,
    sessionId: result.session_id,
    at: new Date().toISOString(),
    turns: result.num_turns,
    isError: result.is_error,
    costUsd: result.total_cost_usd,
    denials: result.permission_denials?.length ?? 0,
    modelUsage: result.modelUsage ?? {},
  };
  await appendFile(path.join(mailboxDir, "usage.jsonl"), `${JSON.stringify(record)}\n`, "utf-8");
}

/** One line per session (its latest record) and the total cost across sessions. */
export function summarizeUsage(records: UsageRecord[]): { lines: string[]; totalCostUsd: number } {
  const sessions = new Map<string, { labels: string[]; latest: UsageRecord }>();
  for (const record of records) {
    const key = record.sessionId ?? record.label;
    const labels = sessions.get(key)?.labels ?? [];
    sessions.set(key, {
      labels: labels.includes(record.label) ? labels : [...labels, record.label],
      latest: record,
    });
  }
  let totalCostUsd = 0;
  const lines = [...sessions.values()].map(({ labels, latest }) => {
    totalCostUsd += latest.costUsd;
    return `- ${labels.join(" + ")}: cost_usd=${latest.costUsd.toFixed(2)} | ${formatModels(latest.modelUsage)}`;
  });
  return { lines, totalCostUsd };
}

export async function readUsageRecords(mailboxDir: string): Promise<UsageRecord[]> {
  const raw = await readFile(path.join(mailboxDir, "usage.jsonl"), "utf-8");
  return raw
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as UsageRecord);
}
