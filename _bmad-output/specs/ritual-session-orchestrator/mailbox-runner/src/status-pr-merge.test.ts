import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SPRINT_STATUS_FILE } from "./status-pr.js";
import { mergeStatusPrWhenGreen, type StatusPrMergeInput } from "./status-pr-merge.js";

const STORY = "_bmad-output/implementation-artifacts/1-1-a-story.md";
const input: StatusPrMergeInput = { repo: "o/r", pr: 41, files: [STORY], pollMs: 60_000, timeoutMs: 10 * 60_000 };

interface PrState {
  state?: string;
  merged?: boolean;
  draft?: boolean;
  mergeable_state: string;
  sha?: string;
  /** Check runs returned for the head sha at this poll. */
  checks?: Array<{ name: string; status: string; conclusion: string | null }>;
  /** Files of the PR at this poll. */
  files?: string[];
}

/** `polls[k]` is what GitHub says on the k-th read of the PR (the last one repeats). Time moves only by the fake `sleep`. */
function fake(polls: PrState[], o: { putFails?: string; filesFail?: boolean; readFailsAt?: number[] } = {}) {
  let t = 0;
  let k = -1;
  const calls: string[] = [];
  const sleeps: number[] = [];
  const cur = () => polls[Math.min(Math.max(k, 0), polls.length - 1)];
  const io = {
    now: () => t,
    sleep: async (ms: number) => void (sleeps.push(ms), (t += ms)),
    gh: async (args: string[]) => {
      calls.push(args.join(" "));
      const url = args[args[1] === "-X" ? 3 : 1];
      if (url === "repos/o/r/pulls/41") {
        k++;
        if (o.readFailsAt?.includes(k)) throw new Error("HTTP 502: bad gateway");
        const p = cur();
        return JSON.stringify({ state: p.state ?? "open", merged: p.merged ?? false, draft: p.draft, mergeable_state: p.mergeable_state, head: { sha: p.sha ?? "abc" } });
      }
      if (url.includes("/check-runs?")) return JSON.stringify({ check_runs: cur().checks ?? [] });
      if (url.includes("/files?")) {
        if (o.filesFail) throw new Error("HTTP 500");
        return JSON.stringify((cur().files ?? [STORY, SPRINT_STATUS_FILE]).map((filename) => ({ filename })));
      }
      if (url.endsWith("/merge")) {
        if (o.putFails) throw new Error(o.putFails);
        return JSON.stringify({ merged: true });
      }
      throw new Error(`unexpected gh call: ${args.join(" ")}`);
    },
  };
  return { io, calls, sleeps, now: () => t };
}

const PUT = "api -X PUT repos/o/r/pulls/41/merge -f merge_method=merge -f sha=abc";

describe("mergeStatusPrWhenGreen", () => {
  it("merges at once when the PR is already clean, with a merge commit, pinned to the head it checked", async () => {
    const { io, calls, sleeps } = fake([{ mergeable_state: "clean" }]);
    assert.deepEqual(await mergeStatusPrWhenGreen(input, io), { merged: true, by: "script" });
    assert.ok(calls.includes(PUT), calls.join("\n"));
    assert.deepEqual(sleeps, []);
  });

  it("waits while the required checks run (blocked), and merges on the poll where GitHub says clean", async () => {
    const running = { name: "Backend tests", status: "in_progress", conclusion: null };
    const { io, calls, sleeps } = fake([
      { mergeable_state: "blocked", checks: [running] },
      { mergeable_state: "blocked", checks: [running] },
      { mergeable_state: "clean", checks: [{ name: "Backend tests", status: "completed", conclusion: "success" }] },
    ]);
    assert.deepEqual(await mergeStatusPrWhenGreen(input, io), { merged: true, by: "script" });
    assert.deepEqual(sleeps, [60_000, 60_000]);
    assert.equal(calls.filter((c) => c === PUT).length, 1);
  });

  it("does not merge a PR that is blocked, however long it waits, and says what GitHub reported", async () => {
    const { io, calls, now } = fake([{ mergeable_state: "blocked" }]);
    const r = await mergeStatusPrWhenGreen(input, io);
    assert.deepEqual(r, { merged: false, reason: "the checks were not green after 10 minutes (GitHub says blocked)" });
    assert.ok(!calls.some((c) => c.includes("/merge")), calls.join("\n"));
    assert.ok(now() >= input.timeoutMs);
  });

  it("stops at the first failed check, without waiting for the rest, and names it", async () => {
    const { io, sleeps } = fake([{ mergeable_state: "blocked", checks: [{ name: "Lint and Build", status: "completed", conclusion: "failure" }, { name: "E2E", status: "in_progress", conclusion: null }] }]);
    assert.deepEqual(await mergeStatusPrWhenGreen(input, io), { merged: false, reason: "a check failed (Lint and Build: failure)" });
    assert.deepEqual(sleeps, []);
  });

  for (const conclusion of ["cancelled", "timed_out", "action_required"]) {
    it(`a ${conclusion} check counts as failed`, async () => {
      const { io } = fake([{ mergeable_state: "blocked", checks: [{ name: "X", status: "completed", conclusion }] }]);
      assert.match((await mergeStatusPrWhenGreen(input, io) as { reason: string }).reason, new RegExp(`X: ${conclusion}`));
    });
  }

  it("skipped and neutral checks are not failures", async () => {
    const { io } = fake([{ mergeable_state: "clean", checks: [{ name: "Supabase Preview", status: "completed", conclusion: "skipped" }, { name: "N", status: "completed", conclusion: "neutral" }] }]);
    assert.deepEqual(await mergeStatusPrWhenGreen(input, io), { merged: true, by: "script" });
  });

  it("reports a conflict with master at once", async () => {
    const { io } = fake([{ mergeable_state: "dirty" }]);
    assert.deepEqual(await mergeStatusPrWhenGreen(input, io), { merged: false, reason: "it conflicts with master" });
  });

  it("reports a PR somebody closed, and one somebody merged by hand (it is then done, not an error)", async () => {
    assert.deepEqual(await mergeStatusPrWhenGreen(input, fake([{ state: "closed", mergeable_state: "unknown" }]).io), { merged: false, reason: "pull request 41 was closed without a merge" });
    assert.deepEqual(await mergeStatusPrWhenGreen(input, fake([{ state: "closed", merged: true, mergeable_state: "unknown" }]).io), { merged: true, by: "other" });
  });

  it("a draft is never merged, even when GitHub calls it clean", async () => {
    const { io, calls } = fake([{ mergeable_state: "clean", draft: true }]);
    assert.equal((await mergeStatusPrWhenGreen({ ...input, timeoutMs: 120_000 }, io)).merged, false);
    assert.ok(!calls.some((c) => c.includes("/merge")));
  });

  it("refuses to merge a PR that holds anything but the story file and the sprint-status row", async () => {
    const { io, calls } = fake([{ mergeable_state: "clean", files: [STORY, SPRINT_STATUS_FILE, "apps/backend/src/x.ts"] }]);
    assert.deepEqual(await mergeStatusPrWhenGreen(input, io), { merged: false, reason: "it changes more than the story file and its row (apps/backend/src/x.ts)" });
    assert.ok(!calls.some((c) => c.includes("/merge")), calls.join("\n"));
  });

  it("waits through a single failed read, and gives up after three failures in a row", async () => {
    const one = fake([{ mergeable_state: "clean" }], { readFailsAt: [0] });
    assert.deepEqual(await mergeStatusPrWhenGreen(input, one.io), { merged: true, by: "script" });
    const three = fake([{ mergeable_state: "clean" }], { readFailsAt: [0, 1, 2] });
    const r = await mergeStatusPrWhenGreen(input, three.io);
    assert.equal(r.merged, false);
    assert.match((r as { reason: string }).reason, /GitHub could not be read or refused the merge: HTTP 502: bad gateway/);
  });

  it("a merge call GitHub refuses (the branch moved, so the pinned sha no longer matches) is tried on the next polls, then reported", async () => {
    const { io, calls } = fake([{ mergeable_state: "clean" }], { putFails: "HTTP 409: Head branch was modified.\nReview and try the merge again." });
    const r = await mergeStatusPrWhenGreen(input, io);
    assert.deepEqual(r, { merged: false, reason: "GitHub could not be read or refused the merge: HTTP 409: Head branch was modified. Review and try the merge again." });
    assert.equal(calls.filter((c) => c === PUT).length, 3, "a failing merge call does not reset the failure count");
  });

  it("never throws", async () => {
    const io = { now: () => 0, sleep: async () => undefined, gh: async (): Promise<string> => { throw new Error("no network"); } };
    assert.equal((await mergeStatusPrWhenGreen(input, io)).merged, false);
  });
});
