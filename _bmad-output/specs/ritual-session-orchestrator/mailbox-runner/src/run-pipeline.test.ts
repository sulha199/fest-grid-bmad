import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import type { MailboxAnswer, PendingRequest } from "./mailbox.js";
import { DEFAULT_CONFIG, childCommand, contentHash, findUsageLimit, makeDeps, parseArgs, parsePorcelainZ, permissionModeWarnings, statusPrMergeWhenGreen } from "./run-pipeline.js";

const git = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf-8" });

async function repo() {
  const root = await mkdtemp(path.join(tmpdir(), "pipe-"));
  git(root, "init", "-q", "-b", "claude/t");
  git(root, "config", "user.email", "t@example.com");
  git(root, "config", "user.name", "t");
  const art = path.join(root, "_bmad-output", "implementation-artifacts");
  await mkdir(art, { recursive: true });
  await writeFile(path.join(art, "sprint-status.yaml"), "development_status:\n  1-1-first-thing: ready-for-dev\n", "utf-8");
  await writeFile(path.join(art, "1-1-first-thing.md"), "# Story 1.1: First thing\n", "utf-8");
  await writeFile(path.join(root, "keep.txt"), "x", "utf-8");
  git(root, "add", "."), git(root, "commit", "-q", "-m", "init");
  const mailbox = path.join(root, "mailbox");
  const args = parseArgs(["--batch", "t", "--stories", "1.1", "--cwd", root, "--mailbox", mailbox, "--poll-ms", "20"]);
  return { root, mailbox, deps: makeDeps(args), done: () => rm(root, { recursive: true, force: true }) };
}

describe("parsers", () => {
  it("parsePorcelainZ skips the old path of a rename", () => {
    assert.deepEqual(parsePorcelainZ(" M a.ts\0?? b c.ts\0R  new.ts\0old.ts\0"), ["a.ts", "b c.ts", "new.ts"]);
  });
  it("findUsageLimit reads the real 5-hour limit error (seen 2026-12-06: the run stopped with 'exited 1' and no reset time)", () => {
    const log = "[run-ritual] session_id=x\n[run-ritual] fatal error: Error: Claude Code returned an error result: You've hit your 5-hour limit · resets 5:30am (UTC)\n    at Yf.readMessages (file:///x.mjs:1:2)\n";
    assert.match(findUsageLimit(log)!, /5-hour limit · resets 5:30am \(UTC\)/);
    assert.equal(findUsageLimit("[run-ritual] fatal error: Error: ENOENT no such file\n    at x\n"), undefined);
  });
  it("findUsageLimit returns the line that says when it resets", () => {
    const log = "x\n[run-ritual] final result:\nYou've hit your usage limit. It resets at 3:00pm UTC.\n";
    assert.match(findUsageLimit(log)!, /resets at 3:00pm/);
    assert.equal(findUsageLimit("[run-ritual] final result:\nall good\n"), undefined);
  });
  it("uses `pnpm test -- --continue` with a baseline, plain `pnpm test` without", () => {
    const withB = parseArgs(["--batch", "x", "--stories", "1", "--cwd", "/r", "--baseline", "b.json"]);
    assert.deepEqual([withB.testCommand, withB.baseline], ["pnpm test -- --continue", path.resolve("/r", "b.json")]);
    const without = parseArgs(["--batch", "x", "--stories", "1", "--cwd", "/r"]);
    assert.equal(without.testCommand, without.baseline ? "pnpm test -- --continue" : "pnpm test");
    assert.equal(parseArgs(["--batch", "x", "--stories", "1", "--cwd", "/r", "--test-command", "mine"]).testCommand, "mine");
  });
  it("parseArgs requires batch, stories and cwd", () => {
    assert.throws(() => parseArgs(["--batch", "x"]), /Required/);
    const a = parseArgs(["--batch", "x", "--stories", "1.1, 1.2", "--cwd", "/r", "--resume", "--push"]);
    assert.deepEqual([a.stories, a.resume, a.push, a.merge], [["1.1", "1.2"], true, true, false]);
    assert.equal(parseArgs(["--batch", "x", "--stories", "1.1", "--cwd", "/r", "--merge"]).merge, true);
  });
  it("a slice run always merges its status PRs itself once their checks are green; a run with --stories does not (the owner's rule of 2026-12-20)", () => {
    const base = ["--batch", "x", "--cwd", "/r"];
    assert.equal(statusPrMergeWhenGreen(parseArgs([...base, "--slice", "C5", "--push"])), true);
    assert.equal(statusPrMergeWhenGreen(parseArgs([...base, "--slice", "C5"])), true, "not tied to another flag");
    assert.equal(statusPrMergeWhenGreen(parseArgs([...base, "--stories", "11.4", "--push"])), false);
    assert.equal(statusPrMergeWhenGreen(parseArgs([...base, "--stories", "11.4", "--push", "--merge"])), false, "--merge is the batch PR, not the status PR");
  });
  it("makeDeps wires the status PR merge only for a slice run", () => {
    const base = ["--batch", "x", "--cwd", "/r", "--mailbox", "/r/mb"];
    assert.equal(typeof makeDeps(parseArgs([...base, "--slice", "C5"])).claim?.mergeWhenGreen, "function");
    assert.equal(makeDeps(parseArgs([...base, "--stories", "11.4"])).claim?.mergeWhenGreen, undefined);
  });
  it("an argument the command does not know is refused: a mistyped guard flag must not run the pipeline unguarded", () => {
    const base = ["--batch", "x", "--stories", "11.4", "--cwd", "/r"];
    for (const bad of [["--slice=C5"], ["--slices", "C5"], ["--Slice", "C5"], ["--accept_held", "9.9"], ["--no-slice-reveiw"], ["stray"]]) {
      assert.throws(() => parseArgs([...base, ...bad]), /unknown argument/, bad.join(" "));
    }
    // a value that looks like a flag belongs to its flag
    assert.equal(parseArgs([...base, "--test-command", "pnpm test -- --continue"]).testCommand, "pnpm test -- --continue");
    assert.equal(parseArgs([...base, "--slice", "C5", "--runs-in", "local"]).runsIn, "local");
    assert.throws(() => parseArgs([...base, "--slice", "C5", "--runs-in", "moon"]), /--runs-in must be/);
  });
  it("--slice takes the place of --stories, and a guard flag without a value is refused, not ignored", () => {
    const a = parseArgs(["--batch", "x", "--slice", "C5", "--cwd", "/r", "--accept-held", "9.9, 9.8"]);
    assert.deepEqual([a.slice, a.stories, a.acceptHeld], ["C5", [], ["9.9", "9.8"]]);
    for (const bad of [
      ["--slice"],
      ["--slice", "--resume"],
      ["--slice", " "],
      ["--slice", "C5", "--accept-held"],
      ["--slice", "C5", "--accept-held", "--resume"],
      ["--accept-held", "9.9", "--stories", "1.1"], // no slice: nothing to accept into
      ["--slice", "C5", "--stories"],
      ["--slice", "C5", "--stories", ""],
    ]) assert.throws(() => parseArgs(["--batch", "x", "--cwd", "/r", ...bad]), /needs|only applies|Required/, bad.join(" "));
  });
});

describe("the default preset and the auto-mode warning", () => {
  it("runs every ritual with all-claude-medium unless --config says otherwise", () => {
    assert.equal(DEFAULT_CONFIG, "all-claude-medium");
    assert.equal(parseArgs(["--batch", "x", "--stories", "1", "--cwd", "/r"]).config, "all-claude-medium");
    assert.equal(parseArgs(["--batch", "x", "--stories", "1", "--cwd", "/r", "--config", "ritual-config.json"]).config, "ritual-config.json");
  });
  it("the shipped all-claude-medium preset has no model that lacks auto mode", async () => {
    const { readFileSync } = await import("node:fs");
    const cfg = JSON.parse(readFileSync(new URL("../config-presets/all-claude-medium.json", import.meta.url), "utf-8")) as Record<string, { runtime?: string; model?: string }>;
    assert.deepEqual(permissionModeWarnings((s) => cfg[s]), []);
  });
  it("warns for a haiku step, and not for sonnet, opus or a Cline step", () => {
    const w = permissionModeWarnings((s) => (s === "bmad-dev-story" ? { runtime: "claude", model: "claude-haiku-4-5" } : s === "bmad-code-review" ? { runtime: "cline", model: "haiku" } : { runtime: "claude", model: "claude-sonnet-5-5" }));
    assert.equal(w.length, 1);
    assert.match(w[0], /^WARNING: bmad-dev-story runs on claude-haiku-4-5.*auto/);
  });
});

describe("childCommand", () => {
  const a = { mailbox: "/m", cwd: "/r", config: "all-claude-low", testCommand: "pnpm test", checkTimeoutMs: 5 };
  const base = { story: "1.1", step: "dev" as const, skill: "bmad-dev-story", label: "1.1/bmad-dev-story", resume: false };
  const has = (c: string[], ...xs: string[]) => xs.every((x) => c.includes(x));
  it("runs a fresh dev through the act script with the test check", () => {
    const c = childCommand({ ...base, decisions: "/m/context/x.md" }, a);
    assert.ok(c[1].endsWith("run-act-with-checks.ts"));
    assert.ok(has(c, "--checks", "test", "--decisions", "/m/context/x.md", "--config", "all-claude-low"));
    assert.ok(!c.includes("--label") && !c.includes("--resume-label"));
  });
  it("passes the baseline to the act script's test check", () => {
    const c = childCommand(base, { ...a, baseline: "/r/test-baseline.json" });
    assert.ok(has(c, "--baseline", "/r/test-baseline.json"));
    assert.ok(!childCommand(base, a).includes("--baseline"));
  });
  it("sends a resumed child through dispatch-ritual with its label and the prompt", () => {
    const c = childCommand({ ...base, resume: true, prompt: "do it" }, a);
    assert.ok(c[1].endsWith("dispatch-ritual.ts"));
    assert.ok(has(c, "--resume-label", "1.1/bmad-dev-story", "--prompt", "do it"));
    assert.ok(!c.includes("--checks"));
  });
  it("gives the end-of-slice children their own label and a prompt, so two reviews do not share a session", () => {
    const rev = childCommand({ ...base, story: "S1", step: "slice-review", skill: "bmad-code-review", label: "S1/review2", prompt: "/bmad-code-review x" }, a);
    assert.ok(rev[1].endsWith("dispatch-ritual.ts"));
    assert.ok(has(rev, "--label", "S1/review2", "--story", "S1", "--prompt", "/bmad-code-review x"));
    const resumed = childCommand({ ...base, story: "S1", step: "slice-fix", skill: "bmad-quick-dev", label: "S1/fix", resume: true, prompt: "continue" }, a);
    assert.ok(has(resumed, "--label", "S1/fix", "--resume-label", "S1/fix", "--prompt", "continue"));
  });
  it("gives the follow-up round its own label, so it does not resume the dev session or the first review", () => {
    const f = childCommand({ ...base, step: "followup", label: "1.1/followup", prompt: "/bmad-dev-story 1.1 ..." }, a);
    assert.ok(f[1].endsWith("dispatch-ritual.ts"), "never through the act script");
    assert.ok(has(f, "--label", "1.1/followup", "--prompt"));
    const r2 = childCommand({ ...base, step: "review2", skill: "bmad-code-review", label: "1.1/bmad-code-review-2", prompt: "/bmad-code-review 1.1 ..." }, a);
    assert.ok(has(r2, "--label", "1.1/bmad-code-review-2"));
    const resumed = childCommand({ ...base, step: "followup", label: "1.1/followup", resume: true }, a);
    assert.ok(has(resumed, "--label", "1.1/followup", "--resume-label", "1.1/followup"));
  });
  it("gives the extra round its own labels", () => {
    const f = childCommand({ ...base, step: "followup2", label: "1.1/followup-2", prompt: "x" }, a);
    assert.ok(f[1].endsWith("dispatch-ritual.ts") && has(f, "--label", "1.1/followup-2"));
    const r = childCommand({ ...base, step: "review3", skill: "bmad-code-review", label: "1.1/bmad-code-review-3", prompt: "y" }, a);
    assert.ok(has(r, "--label", "1.1/bmad-code-review-3"));
  });
  it("parseArgs reads --extra-followup, a list of story ids, and refuses an empty or flag-like value", () => {
    assert.deepEqual(parseArgs(["--batch", "x", "--stories", "1.1", "--cwd", "/r", "--extra-followup", "1.1, 2.2"]).extraFollowup, ["1.1", "2.2"]);
    assert.equal(parseArgs(["--batch", "x", "--stories", "1.1", "--cwd", "/r"]).extraFollowup, undefined);
    assert.throws(() => parseArgs(["--batch", "x", "--stories", "1.1", "--cwd", "/r", "--extra-followup"]), /needs a value/);
    assert.throws(() => parseArgs(["--batch", "x", "--stories", "1.1", "--cwd", "/r", "--extra-followup", "--resume"]), /needs a value/);
    assert.throws(() => parseArgs(["--batch", "x", "--stories", "1.1", "--cwd", "/r", "--extra-followup=1.1"]), /unknown/i);
  });
  it("parseArgs reads --no-slice-review", () => {
    assert.equal(parseArgs(["--batch", "x", "--slice", "C5", "--cwd", "/r", "--no-slice-review"]).noSliceReview, true);
    assert.equal(parseArgs(["--batch", "x", "--slice", "C5", "--cwd", "/r"]).noSliceReview, false);
  });
  it("uses dispatch-ritual for create and review", () => {
    assert.ok(childCommand({ ...base, step: "create", skill: "bmad-create-story" }, a)[1].endsWith("dispatch-ritual.ts"));
  });
});

describe("real git and sprint-status deps", () => {
  it("reads status, story file and title", async () => {
    const r = await repo();
    try {
      assert.deepEqual(await r.deps.readStory("1.1"), { status: "ready-for-dev", key: "1-1-first-thing", storyFile: "1-1-first-thing.md", title: "First thing", openPatches: 0, openDecisions: 0 });
      assert.equal((await r.deps.readStory("9.9")).status, undefined);
    } finally {
      await r.done();
    }
  });

  it("readStory counts the unchecked review items of the story file", async () => {
    const r = await repo();
    try {
      const f = path.join(r.root, "_bmad-output", "implementation-artifacts", "1-1-first-thing.md");
      const before = await readFile(f, "utf-8");
      await writeFile(f, `${before}\n### Review Findings\n\n- [ ] [Review][Decision] pick one\n- [ ] [Review][Patch] fix a\n- [x] [Review][Patch] fixed b\n- [x] [Review][Defer] later\n`, "utf-8");
      const i = await r.deps.readStory("1.1");
      assert.equal(i.openPatches, 1);
      assert.equal(i.openDecisions, 1);
    } finally {
      await r.done();
    }
  });

  it("sprintRows lists story rows by dotted id and leaves epic rows out", async () => {
    const r = await repo();
    try {
      const f = path.join(r.root, "_bmad-output", "implementation-artifacts", "sprint-status.yaml");
      await writeFile(f, "development_status:\n  epic-1: in-progress\n  1-1-first-thing: review\n  3-6h-other: backlog\n  0-i7a-x: done\n  epic-1-retrospective: optional\n", "utf-8");
      assert.deepEqual(await r.deps.sprintRows!(), { "1.1": "review", "3.6h": "backlog", "0.i7a": "done" });
    } finally {
      await r.done();
    }
  });

  it("sliceFiles: changedBetween reads name-status, update creates the file and skips a no-op", async () => {
    const r = await repo();
    try {
      const from = git(r.root, "rev-parse", "HEAD").trim();
      await writeFile(path.join(r.root, "new file.ts"), "x", "utf-8");
      await writeFile(path.join(r.root, "keep.txt"), "changed", "utf-8");
      git(r.root, "add", "."), git(r.root, "commit", "-q", "-m", "two");
      const got = await r.deps.sliceFiles!.changedBetween(from, "HEAD");
      assert.deepEqual(got.sort((x, y) => x.path.localeCompare(y.path)), [{ status: "M", path: "keep.txt" }, { status: "A", path: "new file.ts" }]);
      await r.deps.sliceFiles!.update("a/b/c.md", (t) => t + "hi");
      assert.equal(await r.deps.sliceFiles!.readText("a/b/c.md"), "hi");
      assert.equal(await r.deps.sliceFiles!.readText("a/b/none.md"), undefined);
    } finally {
      await r.done();
    }
  });

  it("commits only the named paths and leaves other dirty files alone", async () => {
    const r = await repo();
    try {
      await writeFile(path.join(r.root, "keep.txt"), "changed before the step", "utf-8");
      const before = await r.deps.snapshot();
      await writeFile(path.join(r.root, "new file.ts"), "1", "utf-8");
      const after = await r.deps.snapshot();
      const paths = after.dirty.filter((p) => !before.dirty.includes(p));
      assert.deepEqual(paths, ["new file.ts"]);
      assert.equal(await r.deps.commit(paths, "step"), true);
      assert.deepEqual((await r.deps.snapshot()).dirty, ["keep.txt"]);
      assert.equal(git(r.root, "show", "--stat", "--format=", "HEAD").includes("keep.txt"), false);
      assert.equal(await r.deps.commit([], "empty"), false);
    } finally {
      await r.done();
    }
  });

  it("the snapshot's content hash changes when an already-dirty file is edited, or an untracked one", async () => {
    const r = await repo();
    try {
      await writeFile(path.join(r.root, "keep.txt"), "first", "utf-8");
      await writeFile(path.join(r.root, "new.ts"), "a", "utf-8");
      const s1 = await r.deps.snapshot();
      assert.equal((await r.deps.snapshot()).diff, s1.diff, "stable when nothing changes");
      await writeFile(path.join(r.root, "keep.txt"), "second", "utf-8");
      const s2 = await r.deps.snapshot();
      assert.deepEqual(s2.dirty, s1.dirty);
      assert.notEqual(s2.diff, s1.diff);
      await writeFile(path.join(r.root, "new.ts"), "b", "utf-8");
      assert.notEqual((await r.deps.snapshot()).diff, s2.diff);
      assert.equal(typeof (await contentHash(r.root, [])), "string");
    } finally {
      await r.done();
    }
  });

  it("refuses to push master", async () => {
    const r = await repo();
    try {
      git(r.root, "checkout", "-q", "-b", "master");
      await assert.rejects(r.deps.push(), /refuses to push master/);
    } finally {
      await r.done();
    }
  });
});

describe("watching a child through its log and the mailbox", () => {
  const req: PendingRequest = {
    requestId: "q1",
    childLabel: "1.1/bmad-create-story",
    toolName: "AskUserQuestion",
    questions: [{ question: "Type?", header: "T", options: [], multiSelect: false }],
    rawInput: {},
    createdAt: "",
  };
  const ans: MailboxAnswer = { requestId: "q1", answers: { "Type?": "text" }, answeredAt: "" };
  const spec = { story: "1.1", step: "create" as const, skill: "bmad-create-story", label: "1.1/bmad-create-story", resume: true };

  async function seed(r: Awaited<ReturnType<typeof repo>>, logText: string) {
    await mkdir(path.join(r.mailbox, "logs"), { recursive: true });
    await mkdir(path.join(r.mailbox, "resolved"), { recursive: true });
    await writeFile(path.join(r.mailbox, "logs", "1.1_bmad-create-story.log"), logText, "utf-8");
    await writeFile(path.join(r.mailbox, "resolved", "q1.pending.json"), JSON.stringify(req), "utf-8");
    await writeFile(path.join(r.mailbox, "resolved", "q1.answer.json"), JSON.stringify(ans), "utf-8");
  }

  it("takes the result of a child that already finished, and writes its answers back", async () => {
    const r = await repo();
    try {
      await seed(r, "[run-ritual] final result:\ndone\n\n[exit code 0]\n");
      // mark the question as seen: it was pending while the child ran
      await mkdir(path.join(r.mailbox, "pending"), { recursive: true });
      await writeFile(path.join(r.mailbox, "pending", "q1.json"), JSON.stringify(req), "utf-8");
      const got: string[] = [];
      const res = await r.deps.runChild(spec, { onPending: (q) => void got.push(`pending ${q.requestId}`), onAnswered: async (q) => void got.push(`answered ${q.requestId}`) });
      assert.equal(res.exitCode, 0);
      assert.deepEqual(got, ["pending q1", "answered q1"]);
    } finally {
      await r.done();
    }
  });

  it("reports a usage limit and the failed exit code", async () => {
    const r = await repo();
    try {
      // a child that is launched again (see the next test) and fails with the limit again
      const deps = makeDeps(parseArgs(["--batch", "t", "--stories", "1.1", "--cwd", r.root, "--mailbox", r.mailbox, "--poll-ms", "20"]), {
        launch: async () => void (await writeFile(path.join(r.mailbox, "logs", "1.1_bmad-create-story.log"), "[run-ritual] final result:\nusage limit reached, resets at 9am\n\n[exit code 1]\n", "utf-8")),
      });
      await seed(r, "[run-ritual] final result:\nusage limit reached, resets at 9am\n\n[exit code 1]\n");
      const res = await deps.runChild(spec, { onPending: () => undefined, onAnswered: async () => undefined });
      assert.equal(res.exitCode, 1);
      assert.match(res.usageLimit!, /resets at 9am/);
    } finally {
      await r.done();
    }
  });

  it("a resume after a failed child launches it again instead of re-reading the failure (usage limit, 2026-12-06)", async () => {
    const r = await repo();
    try {
      await seed(r, "[run-ritual] fatal error: You've hit your 5-hour limit · resets 5:30am (UTC)\n\n[exit code 1]\n");
      let launched = 0;
      const deps = makeDeps(parseArgs(["--batch", "t", "--stories", "1.1", "--cwd", r.root, "--mailbox", r.mailbox, "--poll-ms", "20"]), {
        launch: async () => {
          launched++;
          await writeFile(path.join(r.mailbox, "logs", "1.1_bmad-create-story.log"), "[run-ritual] final result:\ndone\n\n[exit code 0]\n", "utf-8");
        },
      });
      const res = await deps.runChild(spec, { onPending: () => undefined, onAnswered: async () => undefined });
      assert.equal(launched, 1);
      assert.equal(res.exitCode, 0);
    } finally {
      await r.done();
    }
  });

  it("flags a dev child whose tests passed with no fix, and one that needed a fix", async () => {
    const r = await repo();
    try {
      const dev = { ...spec, step: "dev" as const, skill: "bmad-dev-story", label: "1.1/bmad-dev-story" };
      await mkdir(path.join(r.mailbox, "logs"), { recursive: true });
      const f = path.join(r.mailbox, "logs", "1.1_bmad-dev-story.log");
      const hooks = { onPending: () => undefined, onAnswered: async () => undefined };
      await writeFile(f, "[run-act-with-checks] test passed.\n\n[exit code 0]\n", "utf-8");
      assert.deepEqual(await r.deps.runChild(dev, hooks), { exitCode: 0, usageLimit: undefined, fixAttempted: false, testsPassed: true });
      await writeFile(f, "[run-act-with-checks] bmad-quick-dev dispatched (exit 0)\n\n[exit code 0]\n", "utf-8");
      const fixed = await r.deps.runChild(dev, hooks);
      assert.deepEqual([fixed.fixAttempted, fixed.testsPassed], [true, false]);
    } finally {
      await r.done();
    }
  });

  it("lets the decider answer a review question: a whole answer file from a delegate, no QUESTION line", async () => {
    const r = await repo();
    try {
      const label = "1.1/bmad-code-review";
      const lp = path.join(r.mailbox, "logs", "1.1_bmad-code-review");
      await mkdir(path.join(r.mailbox, "logs"), { recursive: true });
      await mkdir(path.join(r.mailbox, "pending"), { recursive: true });
      await writeFile(`${lp}.log`, "[run-ritual] started\n", "utf-8");
      await writeFile(`${lp}.pid`, String(process.pid), "utf-8"); // alive: the runner attaches instead of launching
      await writeFile(path.join(r.mailbox, "pending", "q1.json"), JSON.stringify({ ...req, childLabel: label }), "utf-8");
      const lines: string[] = [];
      const log = console.log;
      console.log = (l: string) => void lines.push(String(l));
      const hooks = {
        decide: async () => ({ kind: "answer" as const, answers: { "Type?": "text" }, source: "docs/x.md#Rules" }),
        onPending: () => undefined,
        onAnswered: async () => undefined,
      };
      const run = r.deps.runChild({ ...spec, step: "review", skill: "bmad-code-review", label }, hooks);
      // the child consumes the answer, then exits
      const answerFile = path.join(r.mailbox, "answers", "q1.json");
      for (let i = 0; i < 200; i++) {
        const body = await readFile(answerFile, "utf-8").catch(() => "");
        if (body) {
          const a = JSON.parse(body) as MailboxAnswer;
          assert.deepEqual([a.answers, a.answeredBy, a.source], [{ "Type?": "text" }, "delegate: decider", "docs/x.md#Rules"]);
          await writeFile(`${lp}.log`, "[run-ritual] started\n\n[exit code 0]\n", "utf-8");
          break;
        }
        await new Promise((x) => setTimeout(x, 20));
      }
      const res = await run;
      console.log = log;
      assert.equal(res.exitCode, 0);
      assert.ok(lines.some((l) => l.startsWith("DELEGATED q1 [1.1/bmad-code-review]")));
      assert.ok(!lines.some((l) => l.startsWith("QUESTION")));
    } finally {
      await r.done();
    }
  });

  it("sends an escalated review question on to the owner, with the reason", async () => {
    const r = await repo();
    try {
      const label = "1.1/bmad-code-review";
      const lp = path.join(r.mailbox, "logs", "1.1_bmad-code-review");
      await mkdir(path.join(r.mailbox, "logs"), { recursive: true });
      await mkdir(path.join(r.mailbox, "pending"), { recursive: true });
      await writeFile(`${lp}.log`, "[run-ritual] final result:\nx\n\n[exit code 0]\n", "utf-8");
      await writeFile(path.join(r.mailbox, "pending", "q1.json"), JSON.stringify({ ...req, childLabel: label }), "utf-8");
      const lines: string[] = [];
      const log = console.log;
      console.log = (l: string) => void lines.push(String(l));
      await r.deps.runChild({ ...spec, step: "review", skill: "bmad-code-review", label }, { decide: async () => ({ kind: "escalate" as const, reason: "AC change" }), onPending: () => undefined, onAnswered: async () => undefined });
      console.log = log;
      assert.ok(lines.some((l) => l.startsWith("QUESTION q1") && l.includes("decider escalated: AC change")));
    } finally {
      await r.done();
    }
  });

  it("asks the gate through the mailbox and reads approve, stop and change", async () => {
    const r = await repo();
    try {
      const ask = async (answer: string) => {
        const p = r.deps.askGate("1.1", { status: "ready-for-dev", storyFile: "1-1-first-thing.md", title: "First thing" });
        // the pending question appears; answer it as the parent session would
        const dir = path.join(r.mailbox, "pending");
        let file: string | undefined;
        for (let i = 0; i < 100 && !file; i++) {
          file = (await readdir(dir).catch(() => [] as string[])).find((f) => f.startsWith("gate-1.1-"));
          if (!file) await new Promise((x) => setTimeout(x, 20));
        }
        const pending = JSON.parse(await readFile(path.join(dir, file!), "utf-8")) as PendingRequest;
        assert.match(pending.questions![0].question, /Story 1.1 \(First thing\)/);
        await mkdir(path.join(r.mailbox, "answers"), { recursive: true });
        await writeFile(
          path.join(r.mailbox, "answers", `${pending.requestId}.json`),
          JSON.stringify({ requestId: pending.requestId, answers: { [pending.questions![0].question]: answer }, answeredAt: "" }),
          "utf-8",
        );
        return p;
      };
      assert.deepEqual(await ask("Approve"), { kind: "approve", by: "the owner" });
      assert.deepEqual(await ask("Stop"), { kind: "stop" });
      assert.deepEqual(await ask("make AC 3 smaller"), { kind: "change", text: "make AC 3 smaller", by: "the owner" });
    } finally {
      await r.done();
    }
  });
});

describe("after a restart: stale questions, reused answers, cold cache, killed runs", () => {
  const LABEL = "1.1/bmad-create-story";
  const q = (id: string, label = LABEL): PendingRequest => ({
    requestId: id,
    childLabel: label,
    toolName: "AskUserQuestion",
    questions: [{ question: "Which way?", header: "W", multiSelect: false, options: [{ label: "A", description: "" }, { label: "B", description: "" }] }],
    rawInput: {},
    createdAt: "2026-12-01T00:00:00Z",
  });
  const put = (dir: string, name: string, v: unknown) => writeFile(dir + path.sep + name, typeof v === "string" ? v : JSON.stringify(v), "utf-8");
  const FINISHED = "[run-ritual] final result:\ndone\n\n[exit code 0]\n";
  const hooks = { onPending: () => undefined, onAnswered: async () => undefined };
  const noop = { onPending: () => undefined, onAnswered: async () => undefined };
  const spec = (over: object) => ({ story: "1.1", step: "create" as const, skill: "bmad-create-story", label: LABEL, resume: true, ...over });

  async function dirs(root: string) {
    const d = { logs: path.join(root, "mailbox", "logs"), pending: path.join(root, "mailbox", "pending"), answers: path.join(root, "mailbox", "answers"), resolved: path.join(root, "mailbox", "resolved") };
    for (const x of Object.values(d)) await mkdir(x, { recursive: true });
    return d;
  }
  async function captured<T>(fn: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
    const lines: string[] = [];
    const orig = console.log;
    console.log = (...x: unknown[]) => void lines.push(x.join(" "));
    try {
      return { value: await fn(), lines };
    } finally {
      console.log = orig;
    }
  }
  const withLaunch = (r: Awaited<ReturnType<typeof repo>>, launch: (label: string, args: string[]) => Promise<void>) =>
    makeDeps(parseArgs(["--batch", "t", "--stories", "1.1", "--cwd", r.root, "--mailbox", r.mailbox, "--poll-ms", "20"]), { launch });

  it("answers a repeated question from the answer already given, with no QUESTION line", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      await put(d.logs, "1.1_bmad-create-story.log", FINISHED);
      await put(d.resolved, "old.pending.json", q("old"));
      await put(d.resolved, "old.answer.json", { requestId: "old", answers: { "Which way?": "B" }, answeredAt: "2026-12-01T01:00:00Z", answeredBy: "owner" });
      await put(d.pending, "new.json", q("new"));
      const { value, lines } = await captured(() => r.deps.runChild(spec({}), hooks));
      assert.equal(value.exitCode, 0);
      const written = JSON.parse(await readFile(path.join(d.answers, "new.json"), "utf-8")) as MailboxAnswer;
      assert.deepEqual([written.requestId, written.answers, written.answeredBy], ["new", { "Which way?": "B" }, "owner"]);
      assert.match(written.source ?? "", /answered as request old/);
      assert.ok(lines.some((l) => l.startsWith("REUSED new")), lines.join("\n"));
      assert.ok(!lines.some((l) => l.startsWith("QUESTION")));
    } finally {
      await r.done();
    }
  });

  it("still asks a question nobody answered before", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      await put(d.logs, "1.1_bmad-create-story.log", FINISHED);
      await put(d.pending, "new.json", q("new"));
      const { lines } = await captured(() => r.deps.runChild(spec({}), hooks));
      assert.ok(lines.some((l) => l.startsWith("QUESTION new")));
      assert.deepEqual(await readdir(d.answers), []);
    } finally {
      await r.done();
    }
  });

  it("retires the dead run's pending questions before a new process starts, and says the cache is cold after a long idle", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      const log = path.join(d.logs, "1.1_bmad-create-story.log");
      await put(d.logs, "1.1_bmad-create-story.log", "old run\n");
      const old = new Date(Date.now() - 2 * 3600_000);
      await utimes(log, old, old);
      await put(d.pending, "dead1.json", q("dead1"));
      await put(d.pending, "other.json", q("other", "2.2/bmad-dev-story"));
      let launched = 0;
      const deps = withLaunch(r, async () => {
        launched++;
        assert.deepEqual(await readdir(d.pending), ["other.json"], "the stale question is gone before the launch");
        await put(d.logs, "1.1_bmad-create-story.log", FINISHED);
      });
      const { value, lines } = await captured(() => deps.runChild(spec({ prompt: "continue" }), noop));
      assert.equal(value.exitCode, 0);
      assert.equal(launched, 1);
      assert.deepEqual((await readdir(d.resolved)).sort(), ["dead1.pending.json"]);
      assert.ok(lines.some((l) => /1 stale question/.test(l)));
      assert.ok(lines.some((l) => /^NOTE 1\.1\/bmad-create-story: resumed after 1[12]\d min idle; the prompt cache is cold/.test(l)), lines.join("\n"));
    } finally {
      await r.done();
    }
  });

  it("no cold-cache note for a fresh start or a short pause", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      await put(d.logs, "1.1_bmad-create-story.log", "recent\n");
      const deps = withLaunch(r, async () => put(d.logs, "1.1_bmad-create-story.log", FINISHED));
      const { lines } = await captured(() => deps.runChild(spec({ prompt: "continue" }), noop));
      assert.ok(!lines.some((l) => l.startsWith("NOTE")));
    } finally {
      await r.done();
    }
  });

  it("a child killed without an exit line is a failure, and its tokens come from its transcript", async () => {
    const r = await repo();
    const prev = process.env.CLAUDE_CONFIG_DIR;
    try {
      const d = await dirs(r.root);
      const cfg = path.join(r.root, "claude-config");
      process.env.CLAUDE_CONFIG_DIR = cfg;
      await mkdir(path.join(cfg, "projects", "p"), { recursive: true });
      await mkdir(path.join(r.mailbox, "sessions"), { recursive: true });
      await put(path.join(r.mailbox, "sessions"), "1.1_bmad-create-story.json", { sessionId: "sess-9" });
      await put(
        path.join(cfg, "projects", "p"),
        "sess-9.jsonl",
        JSON.stringify({ type: "assistant", message: { id: "m1", model: "claude-x", usage: { input_tokens: 2, cache_creation_input_tokens: 50, cache_read_input_tokens: 0, output_tokens: 4 } } }),
      );
      const deps = withLaunch(r, async () => {
        await put(d.logs, "1.1_bmad-create-story.log", "started\n");
        await put(d.logs, "1.1_bmad-create-story.pid", String(2 ** 22 - 3)); // a pid nobody has
      });
      const { value, lines } = await captured(() => deps.runChild(spec({ resume: false }), noop));
      assert.equal(value.exitCode, 143);
      const rec = JSON.parse((await readFile(path.join(r.mailbox, "usage.jsonl"), "utf-8")).trim());
      assert.equal(rec.sessionId, "sess-9");
      assert.equal(rec.modelUsage["claude-x"].cacheCreationInputTokens, 50);
      assert.ok(lines.some((l) => /killed run's tokens were recorded/.test(l)));
    } finally {
      if (prev === undefined) delete process.env.CLAUDE_CONFIG_DIR;
      else process.env.CLAUDE_CONFIG_DIR = prev;
      await r.done();
    }
  });

  it("a resume over a log with no exit line records the dead run's tokens (pipeline and child died together)", async () => {
    const r = await repo();
    const prev = process.env.CLAUDE_CONFIG_DIR;
    try {
      const d = await dirs(r.root);
      const cfg = path.join(r.root, "claude-config");
      process.env.CLAUDE_CONFIG_DIR = cfg;
      await mkdir(path.join(cfg, "projects", "p"), { recursive: true });
      await mkdir(path.join(r.mailbox, "sessions"), { recursive: true });
      await put(path.join(r.mailbox, "sessions"), "1.1_bmad-create-story.json", { sessionId: "sess-7" });
      await put(path.join(cfg, "projects", "p"), "sess-7.jsonl", JSON.stringify({ type: "assistant", message: { id: "m1", model: "claude-x", usage: { input_tokens: 1, cache_creation_input_tokens: 70, cache_read_input_tokens: 0, output_tokens: 2 } } }));
      await put(d.logs, "1.1_bmad-create-story.log", "started, then the machine restarted\n");
      const deps = withLaunch(r, async () => put(d.logs, "1.1_bmad-create-story.log", FINISHED));
      const { lines } = await captured(() => deps.runChild(spec({ prompt: "continue" }), noop));
      const rec = JSON.parse((await readFile(path.join(r.mailbox, "usage.jsonl"), "utf-8")).trim());
      assert.equal(rec.sessionId, "sess-7");
      assert.equal(rec.modelUsage["claude-x"].cacheCreationInputTokens, 70);
      assert.ok(lines.some((l) => /killed run's tokens were recorded/.test(l)));
    } finally {
      if (prev === undefined) delete process.env.CLAUDE_CONFIG_DIR;
      else process.env.CLAUDE_CONFIG_DIR = prev;
      await r.done();
    }
  });

  it("tells a resumed child the answer given to its open question while it was down, and writes it to the decisions", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      await put(d.logs, "1.1_bmad-create-story.log", "started, then the machine restarted\n");
      await put(d.pending, "dead.json", q("dead"));
      await put(d.answers, "dead.json", { requestId: "dead", answers: { "Which way?": "B" }, answeredAt: "", answeredBy: "the owner" });
      let args: string[] = [];
      const deps = withLaunch(r, async (_label, a) => {
        args = a;
        await put(d.logs, "1.1_bmad-create-story.log", FINISHED);
      });
      const got: string[] = [];
      const { lines } = await captured(() => deps.runChild(spec({}), { onPending: () => undefined, onAnswered: async (rq, an) => void got.push(`${rq.requestId}=${JSON.stringify(an.answers)}`) }));
      const prompt = args[args.indexOf("--prompt") + 1];
      assert.match(prompt, /answered while the session was down/);
      assert.ok(prompt.includes('"Which way?" -> B'));
      assert.deepEqual(got, ['dead={"Which way?":"B"}']);
      assert.ok(lines.some((l) => /answer to the open question is passed to the resumed child/.test(l)));
    } finally {
      await r.done();
    }
  });

  it("takes the owner's unread answer to an old gate question instead of asking again", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      const id = "gate-1.1-100-1";
      await put(d.pending, `${id}.json`, { ...q(id, "1.1/gate"), questions: [{ question: "Gate?", header: "Gate", multiSelect: false, options: [{ label: "Approve", description: "" }] }] });
      await put(d.answers, `${id}.json`, { requestId: id, answers: { "Gate?": "Approve" }, answeredAt: "", answeredBy: "the owner" });
      const { value, lines } = await captured(() => r.deps.askGate("1.1", { status: "ready-for-dev", title: "First thing" }));
      assert.deepEqual(value, { kind: "approve", by: "the owner" });
      assert.ok(lines.some((l) => l.startsWith(`REUSED ${id}`)));
      assert.ok(!lines.some((l) => l.startsWith("QUESTION")));
      assert.deepEqual(await readdir(d.pending), [], "no new gate question was written");
      assert.deepEqual((await readdir(d.resolved)).sort(), [`${id}.answer.json`, `${id}.pending.json`]);
    } finally {
      await r.done();
    }
  });

  it("moves an unanswered old gate question to resolved/ and asks one new question", async () => {
    const r = await repo();
    try {
      const d = await dirs(r.root);
      await put(d.pending, "gate-1.1-100-1.json", q("gate-1.1-100-1", "1.1/gate"));
      const p = r.deps.askGate("1.1", { status: "ready-for-dev", title: "First thing" });
      let fresh: string | undefined;
      for (let i = 0; i < 100 && !fresh; i++) {
        fresh = (await readdir(d.pending)).find((f) => f.startsWith("gate-1.1-") && f !== "gate-1.1-100-1.json");
        if (!fresh) await new Promise((x) => setTimeout(x, 20));
      }
      assert.ok(fresh, "a new gate question appears");
      assert.deepEqual((await readdir(d.pending)).filter((f) => f.startsWith("gate-")), [fresh], "the old one is gone from pending/");
      assert.ok((await readdir(d.resolved)).includes("gate-1.1-100-1.pending.json"));
      const id = fresh!.replace(/\.json$/, "");
      await put(d.answers, fresh!, { requestId: id, answers: { x: "Stop" }, answeredAt: "" });
      assert.deepEqual(await p, { kind: "stop" });
    } finally {
      await r.done();
    }
  });
});

describe("the early checkpoint and pull master first, wired to real git", () => {
  const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../scripts/sprint-status-tool.py");
  const SPRINT = "_bmad-output/implementation-artifacts/sprint-status.yaml";
  const YAML = "last_updated: 2026-12-01T00:00:00Z\ndevelopment_status:\n  1-1-first-thing: ready-for-dev\n  1-2-second-thing: backlog\n";

  /** A batch tree on `claude/t` with a bare origin, master pushed, and the real sprint-status tool in scripts/. */
  async function withOrigin() {
    const root = await mkdtemp(path.join(tmpdir(), "pipe-claim-"));
    const origin = path.join(root, "origin.git");
    const work = path.join(root, "work");
    await mkdir(work, { recursive: true });
    git(root, "init", "-q", "--bare", "-b", "master", origin);
    git(work, "init", "-q", "-b", "master");
    git(work, "config", "user.email", "t@example.com");
    git(work, "config", "user.name", "t");
    await mkdir(path.join(work, "scripts"), { recursive: true });
    await mkdir(path.join(work, "_bmad-output", "implementation-artifacts"), { recursive: true });
    await writeFile(path.join(work, "scripts", "sprint-status-tool.py"), await readFile(TOOL, "utf-8"));
    await writeFile(path.join(work, SPRINT), YAML);
    await writeFile(path.join(work, "_bmad-output", "implementation-artifacts", "1-1-first-thing.md"), "# Story 1.1: First thing\n");
    git(work, "add", "."), git(work, "commit", "-q", "-m", "init");
    git(work, "remote", "add", "origin", origin);
    git(work, "push", "-q", "-u", "origin", "master");
    git(work, "checkout", "-q", "-b", "claude/t");
    const args = parseArgs(["--batch", "t", "--stories", "1.1", "--cwd", work, "--mailbox", path.join(work, "mailbox"), "--poll-ms", "20"]);
    return { root, work, deps: makeDeps(args), done: () => rm(root, { recursive: true, force: true }) };
  }

  it("readStory gives the sprint-status key the checkpoint needs", async () => {
    const r = await withOrigin();
    try {
      const info = await r.deps.readStory("1.1");
      assert.equal(info.key, "1-1-first-thing");
      assert.equal(info.status, "ready-for-dev");
    } finally {
      await r.done();
    }
  });

  it("claim.mark moves only that row to in-progress, expects ready-for-dev, and leaves last_updated alone", async () => {
    const r = await withOrigin();
    try {
      const info = await r.deps.readStory("1.1");
      await r.deps.claim!.mark("1.1", info);
      assert.equal(await readFile(path.join(r.work, SPRINT), "utf-8"), YAML.replace("1-1-first-thing: ready-for-dev", "1-1-first-thing: in-progress"));
      await assert.rejects(() => r.deps.claim!.mark("1.1", info), /expected `1-1-first-thing` to be `ready-for-dev` but it is `in-progress`|exited|Command failed/, "a second mark is refused, not silently repeated");
    } finally {
      await r.done();
    }
  });

  it("claim.masterStatus reads the row on origin/master after a fetch", async () => {
    const r = await withOrigin();
    try {
      const info = await r.deps.readStory("1.1");
      assert.equal(await r.deps.claim!.masterStatus("1.1", info), "ready-for-dev");
      git(r.work, "checkout", "-q", "master");
      await writeFile(path.join(r.work, SPRINT), YAML.replace("1-1-first-thing: ready-for-dev", "1-1-first-thing: in-progress"));
      git(r.work, "commit", "-q", "-am", "someone claims it"), git(r.work, "push", "-q", "origin", "master");
      git(r.work, "checkout", "-q", "claude/t");
      assert.equal(await r.deps.claim!.masterStatus("1.1", info), "in-progress");
    } finally {
      await r.done();
    }
  });

  it("claim.openPr refuses an origin that is not a github.com remote, before it touches anything", async () => {
    const r = await withOrigin();
    try {
      const info = await r.deps.readStory("1.1");
      await assert.rejects(() => r.deps.claim!.openPr("1.1", info), /origin is not a github\.com remote/);
      assert.equal(git(r.work, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("worktree ")).length, 1);
    } finally {
      await r.done();
    }
  });

  it("syncMaster merges what master gained, and says so once", async () => {
    const r = await withOrigin();
    try {
      git(r.work, "checkout", "-q", "master");
      await writeFile(path.join(r.work, "new-on-master.txt"), "x");
      git(r.work, "add", "."), git(r.work, "commit", "-q", "-m", "master moves"), git(r.work, "push", "-q", "origin", "master");
      git(r.work, "checkout", "-q", "claude/t");
      assert.match((await r.deps.syncMaster!())!, /^merged origin\/master into claude\/t \(1 commit\)$/);
      assert.equal(await readFile(path.join(r.work, "new-on-master.txt"), "utf-8"), "x");
      assert.equal(await r.deps.syncMaster!(), undefined);
    } finally {
      await r.done();
    }
  });
});
