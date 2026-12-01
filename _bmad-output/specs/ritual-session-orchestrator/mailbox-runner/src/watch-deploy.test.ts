import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Gh } from "./merge.js";
import { evaluateJobs, watchDeploy } from "./watch-deploy.js";

const job = (name: string, status: string, conclusion: string | null = null) => ({ name, status, conclusion });

describe("evaluateJobs", () => {
  it("reports each finished tracked job once and ignores the others", () => {
    const seen = new Set<string>();
    const jobs = [job("Continuous Integration", "completed", "success"), job("Database Migrations", "completed", "success"), job("Deploy Infrastructure to AWS", "in_progress")];
    const a = evaluateJobs(jobs, seen);
    assert.deepEqual(a.lines, ["DEPLOY Database Migrations: success"]);
    assert.equal(a.allDone, false);
    assert.deepEqual(evaluateJobs(jobs, seen).lines, []);
  });
  it("flags a failure, but not a skipped job", () => {
    assert.equal(evaluateJobs([job("Database Migrations", "completed", "failure")], new Set()).failed.length, 1);
    assert.equal(evaluateJobs([job("Deploy Infrastructure to AWS", "completed", "skipped")], new Set()).failed.length, 0);
  });
  it("is not done with no tracked job yet", () => {
    assert.equal(evaluateJobs([job("Continuous Integration", "completed", "success")], new Set()).allDone, false);
  });
});

function fake(script: { pr: Array<Record<string, unknown>>; jobs: Array<Array<ReturnType<typeof job>>> }) {
  let t = 0;
  const gh: Gh = async (args) => {
    const p = args[1];
    if (/\/pulls\/\d+$/.test(p)) return JSON.stringify(script.pr[Math.min(t, script.pr.length - 1)]);
    if (p.includes("/actions/runs?")) return JSON.stringify({ workflow_runs: [{ id: 99, event: "push", head_sha: "abcdef1234567890" }] });
    if (p.includes("/jobs")) return JSON.stringify({ jobs: script.jobs[Math.min(t, script.jobs.length - 1)] });
    throw new Error(p);
  };
  return { gh, tick: () => void t++ };
}

async function run(script: Parameters<typeof fake>[0], extra: { timeoutMs?: number } = {}) {
  const f = fake(script);
  const logs: string[] = [];
  let clock = 0;
  const code = await watchDeploy({ repo: "o/r", pr: 5, timeoutMs: extra.timeoutMs ?? 1e9, pollMs: 10, gh: f.gh, log: (l) => logs.push(l), sleep: async (ms) => { clock += ms; f.tick(); }, now: () => clock });
  return { code, logs };
}

const merged = { merged_at: "t", state: "closed", merge_commit_sha: "abcdef1234567890" };

describe("watchDeploy", () => {
  it("waits for the merge, then reports the jobs and finishes green", async () => {
    const r = await run({ pr: [{ merged_at: null, state: "open", merge_commit_sha: null }, merged], jobs: [[job("Database Migrations", "in_progress")], [job("Database Migrations", "completed", "success"), job("Deploy Infrastructure to AWS", "completed", "success")]] });
    assert.equal(r.code, 0);
    assert.deepEqual(r.logs.filter((l) => l.startsWith("DEPLOY ")), ["DEPLOY merged as abcdef1234; watching its run", "DEPLOY Database Migrations: success", "DEPLOY Deploy Infrastructure to AWS: success"]);
    assert.match(r.logs.at(-1)!, /^DONE: deploy of abcdef1234 finished, 2 job/);
  });

  it("stops on a failed job and says there is no rollback", async () => {
    const r = await run({ pr: [merged], jobs: [[job("Database Migrations", "completed", "failure"), job("Deploy Infrastructure to AWS", "queued")]] });
    assert.equal(r.code, 1);
    assert.match(r.logs.at(-1)!, /^STOP: Database Migrations failure.*no rollback.*Owner decides/);
  });

  it("stops when the PR is closed without merging", async () => {
    const r = await run({ pr: [{ merged_at: null, state: "closed", merge_commit_sha: null }], jobs: [[]] });
    assert.equal(r.code, 1);
    assert.match(r.logs.at(-1)!, /closed without merging/);
  });

  it("stops at the time limit while the PR waits for its checks", async () => {
    const r = await run({ pr: [{ merged_at: null, state: "open", merge_commit_sha: null }], jobs: [[]] }, { timeoutMs: 100 });
    assert.match(r.logs.at(-1)!, /not merged within the time limit/);
  });
});
