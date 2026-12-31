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
import type { LineTotals } from "./commit-lines.js";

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

/** Appends a record as it is (a killed run's tokens come from its transcript, not from a result message). */
export async function appendUsageRecordRaw(mailboxDir: string, record: UsageRecord): Promise<void> {
  await mkdir(mailboxDir, { recursive: true });
  await appendFile(path.join(mailboxDir, "usage.jsonl"), `${JSON.stringify(record)}\n`, "utf-8");
}

/** The latest record of each session: totals are cumulative, so earlier records of a session are never added. */
function latestPerSession(records: UsageRecord[]): UsageRecord[] {
  const latest = new Map<string, UsageRecord>();
  for (const r of records) latest.set(r.sessionId ?? r.label, r);
  return [...latest.values()];
}

/**
 * US$ per token across the sessions that report a cost. A run that was killed or errored before its `result`
 * message has tokens (from its transcript) and cost 0: that is "not recorded", not "free", so its cost is
 * estimated at this rate (seen 2026-12-13, slice C3: a dev run killed by a worker restart, about US$1.09, was missing).
 */
export function blendedRate(records: UsageRecord[]): number | undefined {
  let cost = 0;
  let tokens = 0;
  for (const r of latestPerSession(records)) {
    if (r.costUsd > 0) {
      cost += r.costUsd;
      tokens += totalTokens(r.modelUsage);
    }
  }
  return tokens > 0 ? cost / tokens : undefined;
}

/** A session with tokens and no recorded cost. */
const unpriced = (r: UsageRecord): boolean => r.costUsd === 0 && totalTokens(r.modelUsage) > 0;

/** Turns of all runs: unlike the token totals, `turns` counts one run only, so a resumed session's runs are added. */
const totalTurns = (records: UsageRecord[]): number => records.reduce((n, r) => n + r.turns, 0);

/** One line per session (its latest record, with the turns of all its runs) and the total cost across sessions; `rate` (US$ per token) estimates the sessions with tokens and no cost. */
export function summarizeUsage(records: UsageRecord[], rate?: number): { lines: string[]; totalCostUsd: number; estimatedUsd: number; unpriced: number } {
  const sessions = new Map<string, { labels: string[]; turns: number; latest: UsageRecord }>();
  for (const record of records) {
    const key = record.sessionId ?? record.label;
    const labels = sessions.get(key)?.labels ?? [];
    sessions.set(key, {
      labels: labels.includes(record.label) ? labels : [...labels, record.label],
      turns: (sessions.get(key)?.turns ?? 0) + record.turns,
      latest: record,
    });
  }
  let totalCostUsd = 0;
  let estimatedUsd = 0;
  let unpricedCount = 0;
  const lines = [...sessions.values()].map(({ labels, turns, latest }) => {
    totalCostUsd += latest.costUsd;
    let note = "";
    if (unpriced(latest)) {
      unpricedCount++;
      const est = rate === undefined ? undefined : totalTokens(latest.modelUsage) * rate;
      if (est !== undefined) estimatedUsd += est;
      note = est === undefined ? " (cost not recorded: killed or errored run; no rate to estimate it)" : ` (cost not recorded: killed or errored run; estimated ~${est.toFixed(2)} at the batch's own rate)`;
    }
    return `- ${labels.join(" + ")}: turns=${turns} cost_usd=${latest.costUsd.toFixed(2)}${note} | ${formatModels(latest.modelUsage)}`;
  });
  return { lines, totalCostUsd, estimatedUsd, unpriced: unpricedCount };
}

export async function readUsageRecords(mailboxDir: string): Promise<UsageRecord[]> {
  const raw = await readFile(path.join(mailboxDir, "usage.jsonl"), "utf-8");
  return raw
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as UsageRecord);
}

/** A decider child's label, e.g. "11.4/decider-gate-xyz-1": overhead, not one of the story's own children. */
export const isDeciderLabel = (label: string): boolean => /\/decider-/.test(label);

export function totalTokens(modelUsage: Record<string, ModelUsage>): number {
  return Object.values(modelUsage).reduce((n, u) => n + u.inputTokens + u.cacheCreationInputTokens + u.cacheReadInputTokens + u.outputTokens, 0);
}

export interface Group {
  lines: string[];
  sessions: number;
  turns: number;
  /** Recorded cost. */
  costUsd: number;
  /** Cost estimated for sessions with tokens and no recorded cost. */
  estimatedUsd: number;
  unpriced: number;
  tokens: number;
}

function group(records: UsageRecord[], rate?: number): Group {
  const { lines, totalCostUsd, estimatedUsd, unpriced: unpricedCount } = summarizeUsage(records, rate);
  // summarizeUsage keeps the latest record of each session: the same rule gives the token total.
  const latest = latestPerSession(records);
  const tokens = latest.reduce((n, r) => n + totalTokens(r.modelUsage), 0);
  return { lines, sessions: latest.length, turns: totalTurns(records), costUsd: totalCostUsd, estimatedUsd, unpriced: unpricedCount, tokens };
}

const M = (n: number) => `${(n / 1e6).toFixed(2)}M`;

const n0 = (x: number) => Math.round(x).toLocaleString("en-US");
const usd = (x: number) => x.toFixed(2);

/** x per y, or "?" when y is 0: a ratio with no denominator is not zero. */
function per(x: number, y: number, digits = 0): string {
  return y > 0 ? (x / y).toFixed(digits) : "?";
}

/**
 * The closing report. Children are the create, dev, review and fix sessions; the deciders are counted
 * with the orchestrator as overhead (pipeline-design.md, "Token baseline"). Target: overhead / children < 1.
 *
 * Costs: a run with tokens and no recorded cost (killed by a restart, or errored) is estimated at the
 * batch's own US$ per token, and so is the orchestrator, whose transcript holds tokens only. Both are
 * marked as estimates. `lines` (commit-lines.ts) adds lines per million tokens and per US$.
 */
export function usageReport(records: UsageRecord[], orchestrator: { line: string; tokens?: number }, lines?: LineTotals): string[] {
  const rate = blendedRate(records);
  const children = group(records.filter((r) => !isDeciderLabel(r.label)), rate);
  const deciders = group(records.filter((r) => isDeciderLabel(r.label)), rate);
  const overhead = deciders.tokens + (orchestrator.tokens ?? 0);
  const ratio =
    orchestrator.tokens === undefined
      ? "overhead not complete: the orchestrator is not measured"
      : children.tokens
        ? `overhead / children = ${(overhead / children.tokens).toFixed(2)} (target below 1)`
        : "no children recorded";
  const est = (g: Group) => (g.unpriced ? ` (+ ~${usd(g.estimatedUsd)} estimated for ${g.unpriced} run(s) with tokens and no recorded cost)` : "");
  const out = [
    ...(children.sessions ? children.lines : ["- children: no usage records"]),
    `- children total (create, dev, review, fix): sessions=${children.sessions} turns=${children.turns} tokens=${M(children.tokens)} cost_usd=${usd(children.costUsd)}${est(children)}`,
    ...(deciders.sessions ? deciders.lines : []),
    `- deciders subtotal (overhead): calls=${deciders.sessions} tokens=${M(deciders.tokens)} cost_usd=${usd(deciders.costUsd)}${est(deciders)}`,
    orchestrator.line,
    `- overhead (orchestrator + deciders): tokens=${orchestrator.tokens === undefined ? "?" : M(overhead)}; ${ratio}`,
  ];

  // Money: recorded plus estimated, the denominator of the lines-per-US$ metric.
  const childrenUsd = children.costUsd + children.estimatedUsd;
  const decidersUsd = deciders.costUsd + deciders.estimatedUsd;
  const orchestratorUsd = rate !== undefined && orchestrator.tokens !== undefined ? orchestrator.tokens * rate : undefined;
  const allInUsd = childrenUsd + decidersUsd + (orchestratorUsd ?? 0);
  const allInTokens = children.tokens + overhead;
  out.push(
    `- cost, recorded + estimated (US$): children ${usd(childrenUsd)}, deciders ${usd(decidersUsd)}, orchestrator ${orchestratorUsd === undefined ? "?" : `~${usd(orchestratorUsd)} (estimate: its tokens at the batch's own rate of US$${rate === undefined ? "?" : (rate * 1e6).toFixed(3)} per M tokens; the transcript holds no cost)`}; all-in ${orchestratorUsd === undefined && orchestrator.tokens === undefined ? `${usd(allInUsd)} without the orchestrator` : usd(allInUsd)}` +
      (childrenUsd > 0 && orchestratorUsd !== undefined ? `; overhead / children by cost = ${((decidersUsd + orchestratorUsd) / childrenUsd).toFixed(2)}` : ""),
  );

  if (!lines) {
    out.push("- lines changed: not measured (give --batch or --since)");
  } else {
    const allIn = orchestrator.tokens === undefined ? "all-in (orchestrator not measured, left out)" : "all-in";
    out.push(
      `- lines changed (added + deleted, ${lines.commits} commit(s)): source=${n0(lines.source)} (code ${n0(lines.code)}, tests ${n0(lines.tests)}); not counted: docs ${n0(lines.docs)}, generated ${n0(lines.generated)}`,
      `- lines per M tokens: children ${per(lines.source, children.tokens / 1e6)}; ${allIn} ${per(lines.source, allInTokens / 1e6)}`,
      `- lines per US$: children ${per(lines.source, childrenUsd, 1)}; ${allIn} ${per(lines.source, allInUsd, 1)}` + ` | US$ per 1,000 lines: children ${per(childrenUsd * 1000, lines.source, 2)}; ${allIn} ${per(allInUsd * 1000, lines.source, 2)}`,
    );
  }
  return out;
}
