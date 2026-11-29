/**
 * Token usage of one child run, taken from the SDK's `result` message. `modelUsage` is used
 * rather than `usage` because it also counts subagent and compaction calls. The totals cover
 * one query() call: a resumed run starts from zero, so a story's cost is the sum of its runs.
 */

import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { ModelUsage } from "@anthropic-ai/claude-agent-sdk";

export interface UsageSource {
  num_turns: number;
  is_error: boolean;
  total_cost_usd: number;
  modelUsage?: Record<string, ModelUsage>;
}

/**
 * A `success` subtype can still carry `is_error: true` (seen: a usage-limit rejection, one turn,
 * no work done), so both fields have to agree before a child counts as having succeeded.
 */
export function ritualSucceeded(result: { subtype: string; is_error: boolean }): boolean {
  return result.subtype === "success" && !result.is_error;
}

export function formatUsageLine(label: string, result: UsageSource): string {
  const models = Object.entries(result.modelUsage ?? {}).map(
    ([model, u]) =>
      `${model}: input=${u.inputTokens} cache_write=${u.cacheCreationInputTokens} ` +
      `cache_read=${u.cacheReadInputTokens} output=${u.outputTokens}`,
  );
  return (
    `[run-ritual] usage label="${label}" turns=${result.num_turns} is_error=${result.is_error} ` +
    `cost_usd=${result.total_cost_usd.toFixed(2)} | ${models.join(" | ") || "no model usage reported"}`
  );
}

export async function appendUsageRecord(mailboxDir: string, label: string, result: UsageSource): Promise<void> {
  await mkdir(mailboxDir, { recursive: true });
  const record = {
    label,
    at: new Date().toISOString(),
    turns: result.num_turns,
    isError: result.is_error,
    costUsd: result.total_cost_usd,
    modelUsage: result.modelUsage ?? {},
  };
  await appendFile(path.join(mailboxDir, "usage.jsonl"), `${JSON.stringify(record)}\n`, "utf-8");
}
