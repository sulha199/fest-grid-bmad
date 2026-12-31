import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { DEFAULT_SIGNAL } from "./detached.js";
import { totalLines, parseNumstat } from "./commit-lines.js";
import { appendUsageRecord, blendedRate, formatUsageLine, isDeciderLabel, ritualSucceeded, summarizeUsage, usageReport, totalTokens, type UsageRecord, type UsageSource } from "./usage.js";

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
    assert.match(lines[0], /11\.1\/dev \+ 11\.1\/dev-finish: turns=2 cost_usd=2\.24/);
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

  it("shows turns per session, adding the runs of a resumed one, and in the children total", () => {
    const run = (turns: number, tokens: number) => ({ ...rec("a/bmad-dev-story", "s1", tokens, 1), turns });
    const out = usageReport([run(40, 1_000_000), run(5, 1_200_000)], { line: "o", tokens: 0 }).join("\n");
    assert.match(out, /- a\/bmad-dev-story: turns=45 cost_usd=1\.00/);
    assert.match(out, /sessions=1 turns=45 tokens=1\.20M/);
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
    assert.match(out, /children total \(create, dev, review, fix\): sessions=2 turns=2 tokens=10.00M cost_usd=3.00/);
    assert.match(out, /deciders subtotal \(overhead\): calls=2 tokens=2.00M cost_usd=0.60/);
    assert.match(out, /overhead \(orchestrator \+ deciders\): tokens=4.00M; overhead \/ children = 0.40 \(target below 1\)/);
    assert.ok(!/children total.*tokens=12/.test(out));
  });

  it("counts a resumed session once, at its latest record", () => {
    const out = usageReport([rec("a/bmad-dev-story", "s1", 1_000_000, 1), rec("a/bmad-dev-story", "s1", 3_000_000, 2)], { line: "o", tokens: 0 }).join("\n");
    assert.match(out, /sessions=1 turns=2 tokens=3.00M cost_usd=2.00/);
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

describe("cost estimates and lines per token / per US$", () => {
  const rec = (label: string, sessionId: string, tokens: number, cost: number, isError = false): UsageRecord => ({
    label,
    sessionId,
    at: "t",
    turns: 1,
    isError,
    costUsd: cost,
    modelUsage: { m: { inputTokens: tokens, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, webSearchRequests: 0, costUSD: cost, contextWindow: 1, maxOutputTokens: 1 } },
  });

  it("blendedRate is cost over tokens of the sessions that report a cost, latest record per session", () => {
    const records = [rec("a", "s1", 1_000_000, 1), rec("a", "s1", 2_000_000, 2), rec("k", "s2", 5_000_000, 0, true)];
    assert.equal(blendedRate(records), 1e-6);
    assert.equal(blendedRate([rec("k", "s2", 5_000_000, 0, true)]), undefined);
    assert.equal(blendedRate([]), undefined);
  });

  it("estimates a killed run (tokens, cost 0) at the batch's rate and says so, in the line and in the total", () => {
    const records = [rec("1.1/bmad-dev-story", "s1", 4_000_000, 4), rec("1.1/bmad-dev-story-2", "s2", 2_000_000, 0, true)];
    const { lines, totalCostUsd, estimatedUsd, unpriced } = summarizeUsage(records, blendedRate(records));
    assert.equal(totalCostUsd, 4);
    assert.equal(estimatedUsd.toFixed(2), "2.00");
    assert.equal(unpriced, 1);
    assert.match(lines[1], /cost_usd=0\.00 \(cost not recorded: killed or errored run; estimated ~2\.00/);
    assert.ok(!/estimated/.test(lines[0]));
    const out = usageReport(records, { line: "o", tokens: 0 }).join("\n");
    assert.match(out, /cost_usd=4\.00 \(\+ ~2\.00 estimated for 1 run\(s\) with tokens and no recorded cost\)/);
    assert.match(out, /cost, recorded \+ estimated \(US\$\): children 6\.00/);
  });

  it("with no priced run there is no rate: the run is flagged, not given a cost", () => {
    const { lines, estimatedUsd } = summarizeUsage([rec("k", "s", 1_000_000, 0, true)], undefined);
    assert.equal(estimatedUsd, 0);
    assert.match(lines[0], /no rate to estimate it/);
  });

  it("estimates the orchestrator at the same rate, and gives overhead / children by cost", () => {
    const records = [rec("1.1/bmad-dev-story", "s1", 10_000_000, 10), rec("1.1/decider-gate-x-1", "s2", 1_000_000, 1)];
    const out = usageReport(records, { line: "o", tokens: 5_000_000 }).join("\n");
    assert.match(out, /orchestrator ~5\.00 \(estimate: its tokens at the batch's own rate of US\$1\.000 per M tokens/);
    assert.match(out, /all-in 16\.00; overhead \/ children by cost = 0\.60/);
  });

  it("prints lines per M tokens and per US$ from the commits, children and all-in", () => {
    const records = [rec("1.1/bmad-dev-story", "s1", 10_000_000, 10), rec("1.1/decider-gate-x-1", "s2", 2_000_000, 2)];
    const lines = totalLines(parseNumstat("@@@abc\tx\n600\t0\tapps/a.ts\n400\t0\tapps/a.test.ts\n900\t0\tdocs/x.md\n8000\t0\tpackages/database/drizzle/meta/1_snapshot.json"));
    const out = usageReport(records, { line: "o", tokens: 8_000_000 }, lines).join("\n");
    assert.match(out, /lines changed \(added \+ deleted, 1 commit\(s\)\): source=1,000 \(code 600, tests 400\); not counted: docs 900, generated 8,000/);
    assert.match(out, /lines per M tokens: children 100; all-in 50/);
    assert.match(out, /lines per US\$: children 100\.0; all-in 50\.0 \| US\$ per 1,000 lines: children 10\.00; all-in 20\.00/);
  });

  it("says so when the lines are not measured, and prints no ratio with no denominator", () => {
    assert.match(usageReport([rec("a/bmad-dev-story", "s", 1_000_000, 1)], { line: "o", tokens: 0 }).join("\n"), /lines changed: not measured \(give --batch or --since\)/);
    const out = usageReport([], { line: "o", tokens: 0 }, totalLines(parseNumstat("@@@abc\tx\n10\t0\ta.ts"))).join("\n");
    assert.match(out, /lines per M tokens: children \?; all-in \?/);
  });
});
