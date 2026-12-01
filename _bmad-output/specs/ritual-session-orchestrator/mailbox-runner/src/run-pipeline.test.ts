import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { MailboxAnswer, PendingRequest } from "./mailbox.js";
import { childCommand, contentHash, findUsageLimit, makeDeps, parseArgs, parsePorcelainZ } from "./run-pipeline.js";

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
  it("uses dispatch-ritual for create and review", () => {
    assert.ok(childCommand({ ...base, step: "create", skill: "bmad-create-story" }, a)[1].endsWith("dispatch-ritual.ts"));
  });
});

describe("real git and sprint-status deps", () => {
  it("reads status, story file and title", async () => {
    const r = await repo();
    try {
      assert.deepEqual(await r.deps.readStory("1.1"), { status: "ready-for-dev", storyFile: "1-1-first-thing.md", title: "First thing" });
      assert.equal((await r.deps.readStory("9.9")).status, undefined);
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
      await seed(r, "[run-ritual] final result:\nusage limit reached, resets at 9am\n\n[exit code 1]\n");
      const res = await r.deps.runChild(spec, { onPending: () => undefined, onAnswered: async () => undefined });
      assert.equal(res.exitCode, 1);
      assert.match(res.usageLimit!, /resets at 9am/);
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
