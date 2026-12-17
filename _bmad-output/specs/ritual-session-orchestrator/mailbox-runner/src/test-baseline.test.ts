import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { formatVerdict, judgeAgainstBaseline, makeBaseline } from "./test-baseline.js";
import { summarizeTestOutput } from "./test-output-summary.js";

const run = (failing: string[], tasks = "Tasks:    10 successful, 11 total") =>
  [...failing.map((n, i) => `backend:test: not ok ${i + 1} - ${n}`), "backend:test: ok 9 - fine", tasks].join("\n");

describe("baseline", () => {
  const raw = run(["geocode cache", "ses mail"], "Tasks:    10 successful, 11 total");
  const baseline = makeBaseline(raw, { sha: "abc123", now: "t" });

  it("records the failures and the number of failed tasks, once each", () => {
    assert.deepEqual(baseline.failures, [{ package: "backend", description: "geocode cache" }, { package: "backend", description: "ses mail" }]);
    assert.equal(baseline.failedTasks, 1);
    assert.equal(makeBaseline(run(["a", "a"]), {}).failures.length, 1);
  });

  it("refuses a log with no turbo summary", () => {
    assert.throws(() => makeBaseline("backend:test: not ok 1 - x", {}), /no turbo summary/);
  });

  it("passes a run whose only failures are the baseline's", () => {
    const v = judgeAgainstBaseline(summarizeTestOutput(raw), baseline);
    assert.equal(v.pass, true);
    assert.equal(v.ignored, 2);
    assert.match(formatVerdict(v), /NO NEW FAILURES \(2 baseline failure\(s\) ignored\)/);
  });

  it("fails on a new failure and names only the new one", () => {
    const v = judgeAgainstBaseline(summarizeTestOutput(run(["geocode cache", "new thing"])), baseline);
    assert.equal(v.pass, false);
    assert.deepEqual(v.newFailures.map((f) => f.description), ["new thing"]);
    assert.match(formatVerdict(v), /1 new failure\(s\):\n {2}\[backend\] new thing/);
    assert.ok(!formatVerdict(v).includes("geocode cache"));
  });

  it("a failure in another package is new even with the same name", () => {
    const s = summarizeTestOutput(`@festgrid/ui:test: not ok 1 - geocode cache\nTasks:    10 successful, 11 total`);
    assert.equal(judgeAgainstBaseline(s, baseline).pass, false);
  });

  it("counts a failed task that lists no failure (crash, compile error) as new", () => {
    const s = summarizeTestOutput(run(["geocode cache"], "Tasks:    9 successful, 11 total"));
    const v = judgeAgainstBaseline(s, baseline);
    assert.equal(v.pass, false);
    assert.equal(v.unexplainedTasks, 1);
    assert.match(formatVerdict(v), /list no failure/);
  });

  it("fails when turbo's summary is missing", () => {
    assert.equal(judgeAgainstBaseline(summarizeTestOutput("backend:test: not ok 1 - geocode cache"), baseline).pass, false);
  });

  it("fewer failures than the baseline is still a pass", () => {
    assert.equal(judgeAgainstBaseline(summarizeTestOutput(run(["ses mail"])), baseline).pass, true);
  });
});

describe("run-check --baseline (end to end, fake test command)", () => {
  it("exits 0 for baseline failures and 1 for a new one", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "bl-"));
    try {
      const file = path.join(dir, "baseline.json");
      await writeFile(file, JSON.stringify(makeBaseline(run(["geocode cache"]), { sha: "abc" })), "utf-8");
      const go = (failing: string[]) => {
        const out = path.join(dir, "out.txt");
        writeFileSync(out, run(failing) + "\n");
        try {
          return { code: 0, out: execFileSync("npx", ["tsx", path.join(import.meta.dirname, "run-check.ts"), "--kind", "test", "--cwd", dir, "--command", `cat ${out}`, "--baseline", file], { encoding: "utf-8" }) };
        } catch (e) {
          const err = e as { status: number; stdout: string };
          return { code: err.status, out: err.stdout };
        }
      };
      const ok = go(["geocode cache"]);
      assert.equal(ok.code, 0);
      assert.match(ok.out, /NO NEW FAILURES \(1 baseline/);
      const bad = go(["geocode cache", "brand new"]);
      assert.equal(bad.code, 1);
      assert.match(bad.out, /brand new/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("baseline: a changing duration in the test name", () => {
  const vitest = (name: string, ms: number) =>
    [`web:test:      × ${name} ${ms}ms`, "web:test: ok", "Tasks:    10 successful, 11 total"].join("\n");

  it("still matches a baseline failure whose duration moved", () => {
    const baseline = makeBaseline(vitest("the cooldown cause shows the time", 12), { now: "t" });
    const v = judgeAgainstBaseline(summarizeTestOutput(vitest("the cooldown cause shows the time", 13)), baseline);
    assert.equal(v.pass, true);
    assert.equal(v.ignored, 1);
  });

  it("still reports a different test as new, whatever its duration", () => {
    const baseline = makeBaseline(vitest("the cooldown cause shows the time", 12), { now: "t" });
    const v = judgeAgainstBaseline(summarizeTestOutput(vitest("another test", 12)), baseline);
    assert.equal(v.pass, false);
    assert.equal(v.newFailures.length, 1);
  });
});
