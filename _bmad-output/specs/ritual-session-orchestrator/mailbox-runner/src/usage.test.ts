import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { DEFAULT_SIGNAL } from "./detached.js";
import { appendUsageRecord, formatUsageLine, isDeciderLabel, ritualSucceeded, summarizeUsage, usageReport, totalTokens, type UsageRecord, type UsageSource } from "./usage.js";

const result: UsageSource = {
  num_turns: 12,
  is_error: false,
  total_cost_usd: 1.234,
  modelUsage: {
    "claude-sonnet-5-5": {
      inputTokens: 10,
      outputTokens: 20,
      cacheReadInputTokens: 30,
      cacheCreationInputTokens: 40,
      webSearchRequests: 0,
      costUSD: 1.234,
      contextWindow: 200000,
      maxOutputTokens: 32000,
    },
  },
};

describe("ritualSucceeded", () => {
  it("is true only for a success result that is not an error", () => {
    assert.equal(ritualSucceeded({ subtype: "success", is_error: false }), true);
    assert.equal(ritualSucceeded({ subtype: "success", is_error: true }), false);
    assert.equal(ritualSucceeded({ subtype: "error_during_execution", is_error: true }), false);
    assert.equal(ritualSucceeded({ subtype: "error_max_turns", is_error: false }), false);
  });
});

describe("formatUsageLine", () => {
  it("reports per-model tokens on one line that watch-log prints", () => {
    const line = formatUsageLine("0.55/bmad-dev-story", result);
    assert.equal(
      line,
      '[run-ritual] usage label="0.55/bmad-dev-story" session=? turns=12 is_error=false denials=0 cost_usd=1.23 | ' +
        "claude-sonnet-5-5: input=10 cache_write=40 cache_read=30 output=20",
    );
    assert.ok(DEFAULT_SIGNAL.test(line));
  });

  it("still reports a run with no model usage, such as a usage-limit rejection", () => {
    const line = formatUsageLine("x", { num_turns: 1, is_error: true, total_cost_usd: 0 });
    assert.match(line, /is_error=true .*no model usage reported$/);
  });
});

describe("summarizeUsage", () => {
  it("counts a resumed session once, with its latest totals", () => {
    const record = (label: string, sessionId: string, costUsd: number): UsageRecord => ({
      label,
      sessionId,
      at: "",
      turns: 1,
      isError: false,
      costUsd,
      modelUsage: {},
    });
    const { lines, totalCostUsd } = summarizeUsage([
      record("11.1/dev", "a", 2.05),
      record("11.1/create", "b", 1.98),
      record("11.1/dev-finish", "a", 2.24),
    ]);
    assert.equal(lines.length, 2);
    assert.match(lines[0], /11\.1\/dev \+ 11\.1\/dev-finish: cost_usd=2\.24/);
    assert.equal(totalCostUsd.toFixed(2), "4.22");
  });
});

describe("appendUsageRecord", () => {
  it("appends one JSON line per run, so a resumed story keeps both", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "usage-"));
    try {
      await appendUsageRecord(dir, "a", result);
      await appendUsageRecord(dir, "a", result);
      const lines = (await readFile(path.join(dir, "usage.jsonl"), "utf-8")).trim().split("\n");
      assert.equal(lines.length, 2);
      assert.equal(JSON.parse(lines[0]).turns, 12);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("usageReport", () => {
  const rec = (label: string, sessionId: string, tokens: number, cost: number): UsageRecord => ({
    label,
    sessionId,
    at: "t",
    turns: 1,
    isError: false,
    costUsd: cost,
    modelUsage: { m: { inputTokens: tokens, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0, costUSD: cost, contextWindow: 1, maxOutputTokens: 1 } },
  });

  it("recognises a decider by its label", () => {
    assert.equal(isDeciderLabel("11.22/decider-gate-abc-1"), true);
    assert.equal(isDeciderLabel("11.22/bmad-dev-story"), false);
    assert.equal(isDeciderLabel("11.22/bmad-quick-dev(test-fix)"), false);
  });

  it("keeps the deciders out of the children total and adds them to the overhead", () => {
    const records = [
      rec("11.22/bmad-create-story", "s1", 4_000_000, 1),
      rec("11.22/bmad-dev-story", "s2", 6_000_000, 2),
      rec("11.22/decider-gate-x-1", "s3", 1_000_000, 0.3),
      rec("11.22/decider-review-question-y-2", "s4", 1_000_000, 0.3),
    ];
    const out = usageReport(records, { line: "- orchestrator (session abc): requests=40", tokens: 2_000_000 }).join("\n");
    assert.match(out, /children total \(create, dev, review, fix\): sessions=2 tokens=10.00M cost_usd=3.00/);
    assert.match(out, /deciders subtotal \(overhead\): calls=2 tokens=2.00M cost_usd=0.60/);
    assert.match(out, /overhead \(orchestrator \+ deciders\): tokens=4.00M; overhead \/ children = 0.40 \(target below 1\)/);
    assert.ok(!/children total.*tokens=12/.test(out));
  });

  it("counts a resumed session once, at its latest record", () => {
    const out = usageReport([rec("a/bmad-dev-story", "s1", 1_000_000, 1), rec("a/bmad-dev-story", "s1", 3_000_000, 2)], { line: "o", tokens: 0 }).join("\n");
    assert.match(out, /sessions=1 tokens=3.00M cost_usd=2.00/);
  });

  it("says the overhead is incomplete when the orchestrator is not measured", () => {
    const out = usageReport([rec("a/bmad-dev-story", "s1", 1_000_000, 1)], { line: "- orchestrator: not measured (no transcript)" }).join("\n");
    assert.match(out, /tokens=\?; overhead not complete: the orchestrator is not measured/);
  });

  it("survives no records and no deciders", () => {
    const out = usageReport([], { line: "o", tokens: 1_000_000 }).join("\n");
    assert.match(out, /children: no usage records/);
    assert.match(out, /deciders subtotal \(overhead\): calls=0 tokens=0.00M/);
    assert.match(out, /no children recorded/);
  });

  it("totalTokens adds input, cache write, cache read and output", () => {
    assert.equal(totalTokens({ m: { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4 } as never }), 10);
  });
});
