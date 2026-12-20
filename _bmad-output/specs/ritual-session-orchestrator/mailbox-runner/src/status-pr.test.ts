import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { enableStatusPrAutoMerge, masterStatusOf, openStatusPr, rank, SPRINT_STATUS_FILE, statusBranch, statusOfKey, statusPrBody, type StatusPrInput, type StatusPrIo } from "./status-pr.js";

const exec = promisify(execFile);
const REAL_TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../scripts/sprint-status-tool.py");

const YAML = "last_updated: 2026-12-01T00:00:00Z\ndevelopment_status:\n  epic-1: in-progress\n  1-1-a-story: backlog\n  1-2-next-story: ready-for-dev  # note\n  1-10-tenth: done\n";

describe("statusOfKey", () => {
  it("reads one row, with or without a trailing comment, and never a longer key that starts the same", () => {
    assert.equal(statusOfKey(YAML, "1-1-a-story"), "backlog");
    assert.equal(statusOfKey(YAML, "1-2-next-story"), "ready-for-dev");
    assert.equal(statusOfKey(YAML, "1-1"), undefined);
    assert.equal(statusOfKey(YAML, "1-10-tenth"), "done");
    assert.equal(statusOfKey(YAML, "missing"), undefined);
  });

  it("does not take a key from the middle of a line or a comment", () => {
    assert.equal(statusOfKey("# 1-1-a: done\nx: 1-1-a: done\n", "1-1-a"), undefined);
  });
});

describe("statusBranch and statusPrBody", () => {
  it("names a claude/ branch with the dots of the story id turned into dashes", () => {
    assert.equal(statusBranch("s-c6a", "12.5", "in-progress"), "claude/s-c6a-status-12-5-in-progress");
    assert.equal(statusBranch("b", "0.57", "ready-for-dev"), "claude/b-status-0-57-ready-for-dev");
  });

  it("says what the PR holds and that it is not a finished story, in the template's two sections", () => {
    const body = statusPrBody({ batch: "b", story: "1.1", title: "A story", status: "in-progress", files: ["x/1-1-a.md"] });
    assert.match(body, /^## What and why\n/);
    assert.match(body, /\n## Checks\n/);
    assert.match(body, /Story 1\.1 \(A story\): status `in-progress` on `master`/);
    assert.match(body, /Changes only `x\/1-1-a\.md` and the story's row/);
    assert.match(body, /not a statement that the story is finished/);
    assert.ok(!/auto-merge/.test(body), "no word about auto-merge unless it was asked for");
  });

  it("says the pipeline turns on auto-merge, and what to do if it was refused, only when it was asked for", () => {
    const body = statusPrBody({ batch: "b", story: "1.1", status: "in-progress", files: ["x/1-1-a.md"], autoMerge: true });
    assert.match(body, /turns on auto-merge for it, so GitHub merges it when the required checks pass; if that was refused, merge it by hand/);
  });
});

describe("rank is the one from sync-master", () => {
  it("orders statuses", () => assert.ok(rank("in-progress") > rank("ready-for-dev")));
});

describe("openStatusPr with a fake git", () => {
  const input: StatusPrInput = { repo: "o/r", batch: "b", story: "1.1", title: "A story", key: "1-1-a-story", status: "in-progress", files: ["_bmad-output/implementation-artifacts/1-1-a-story.md"], headRef: "abc123" };

  function fake(o: { master?: string; open?: number[]; failOn?: string; prFiles?: string[]; putFails?: string } = {}) {
    const calls: string[] = [];
    const writes: Record<string, string> = {};
    let removed: string | undefined;
    const io: StatusPrIo = {
      git: async (args, cwd) => {
        const k = `${cwd ? "[wt] " : ""}${args.join(" ")}`;
        calls.push(k);
        if (o.failOn && k.startsWith(o.failOn)) throw new Error("boom");
        if (args[0] === "show" && args[1] === `origin/master:${SPRINT_STATUS_FILE}`) return o.master === "missing" ? "x: 1\n" : `development_status:\n  1-1-a-story: ${o.master ?? "backlog"}\n`;
        if (args[0] === "show") return "# Story 1.1: A story\nbody\n";
        return "";
      },
      gh: async (args) => {
        calls.push(`gh ${args.map((a) => (a.startsWith("body=") ? "body=<text>" : a)).join(" ")}`);
        if (args[1].includes("/pulls?head=")) return JSON.stringify((o.open ?? []).map((number) => ({ number })));
        if (args[1].includes("/files?")) return JSON.stringify((o.prFiles ?? [input.files[0], SPRINT_STATUS_FILE]).map((filename) => ({ filename })));
        if (args[1] === "-X") {
          if (o.putFails) throw new Error(o.putFails);
          return "";
        }
        return JSON.stringify({ number: 41 });
      },
      tool: async (cwd, args) => {
        calls.push(`tool ${args.join(" ")}`);
        return "";
      },
      mktemp: async () => "/tmp/wt",
      writeFile: async (p, t) => void (writes[p] = t),
      rm: async (p) => void (removed = p),
    };
    return { io, calls, writes, removed: () => removed };
  }

  it("builds the PR from a fresh origin/master in a throwaway worktree, with the story file from the batch commit", async () => {
    const { io, calls, writes, removed } = fake();
    const r = await openStatusPr(input, io);
    assert.deepEqual(r, { kind: "opened", pr: 41, branch: "claude/b-status-1-1-in-progress" });
    assert.deepEqual(calls, [
      "fetch -q origin master",
      `show origin/master:${SPRINT_STATUS_FILE}`,
      "gh api repos/o/r/pulls?head=o:claude/b-status-1-1-in-progress&state=open",
      "worktree add -q --detach /tmp/wt origin/master",
      "[wt] checkout -q -b claude/b-status-1-1-in-progress",
      `show abc123:${input.files[0]}`,
      "tool set 1-1-a-story in-progress --expect backlog --no-timestamp",
      `[wt] add -- ${input.files[0]} ${SPRINT_STATUS_FILE}`,
      "[wt] commit -q -m pipeline(b): Story 1.1, in-progress (early status checkpoint)",
      "[wt] push -q -u origin claude/b-status-1-1-in-progress",
      "gh api repos/o/r/pulls -f title=pipeline(b): Story 1.1 in-progress -f head=claude/b-status-1-1-in-progress -f base=master -f body=<text>",
      "worktree remove --force /tmp/wt",
    ]);
    assert.equal(writes[`/tmp/wt/${input.files[0]}`], "# Story 1.1: A story\nbody\n");
    assert.equal(removed(), "/tmp/wt");
  });

  it("expects the status master has now, so a row that moved in between is refused by the tool", async () => {
    const { io, calls } = fake({ master: "ready-for-dev" });
    await openStatusPr(input, io);
    assert.ok(calls.includes("tool set 1-1-a-story in-progress --expect ready-for-dev --no-timestamp"));
  });

  for (const master of ["in-progress", "review", "done"]) {
    it(`opens nothing when master already shows ${master}`, async () => {
      const { io, calls } = fake({ master });
      assert.deepEqual(await openStatusPr(input, io), { kind: "behind", masterStatus: master });
      assert.ok(!calls.some((c) => c.startsWith("worktree") || c.startsWith("gh")), calls.join("\n"));
    });
  }

  it("finds an open PR for the branch and opens no second one", async () => {
    const { io, calls } = fake({ open: [40] });
    assert.deepEqual(await openStatusPr(input, io), { kind: "exists", pr: 40, branch: "claude/b-status-1-1-in-progress" });
    assert.ok(!calls.some((c) => c.startsWith("worktree")));
  });

  describe("with autoMerge (a slice run)", () => {
    const auto: StatusPrInput = { ...input, autoMerge: true };
    const PUT = "gh api -X PUT repos/o/r/pulls/41/ccr/auto_merge -f merge_method=merge";

    it("turns on auto-merge on the PR it just opened, after checking that the PR holds the story file and the row only", async () => {
      const { io, calls } = fake();
      assert.deepEqual(await openStatusPr(auto, io), { kind: "opened", pr: 41, branch: "claude/b-status-1-1-in-progress", autoMerge: { enabled: true } });
      const tail = calls.slice(calls.findIndex((c) => c.startsWith("gh api repos/o/r/pulls -f title=")));
      assert.deepEqual(tail.slice(1), ["gh api repos/o/r/pulls/41/files?per_page=100", PUT, "worktree remove --force /tmp/wt"]);
    });

    it("turns it on for an open PR it finds again (a resume), and opens no second one", async () => {
      const { io, calls } = fake({ open: [40] });
      assert.deepEqual(await openStatusPr(auto, io), { kind: "exists", pr: 40, branch: "claude/b-status-1-1-in-progress", autoMerge: { enabled: true } });
      assert.ok(calls.includes("gh api -X PUT repos/o/r/pulls/40/ccr/auto_merge -f merge_method=merge"), calls.join("\n"));
      assert.ok(!calls.some((c) => c.startsWith("worktree")));
    });

    it("does nothing at all when master already shows the status: there is no PR to merge", async () => {
      const { io, calls } = fake({ master: "in-progress" });
      assert.deepEqual(await openStatusPr(auto, io), { kind: "behind", masterStatus: "in-progress" });
      assert.ok(!calls.some((c) => c.startsWith("gh")), calls.join("\n"));
    });

    it("does not enable auto-merge when the PR changes anything beyond the story file and the row, and says which file", async () => {
      const { io, calls } = fake({ prFiles: [input.files[0], SPRINT_STATUS_FILE, "apps/backend/src/x.ts"] });
      const r = await openStatusPr(auto, io);
      assert.equal(r.kind, "opened");
      assert.deepEqual((r as { autoMerge?: unknown }).autoMerge, { enabled: false, reason: "pull request 41 changes more than the story file and its row (apps/backend/src/x.ts)" });
      assert.ok(!calls.some((c) => c.includes("auto_merge")), calls.join("\n"));
    });

    it("a refusal from GitHub is reported, never thrown: the PR was opened and stays open for the owner", async () => {
      const { io } = fake({ putFails: "HTTP 405: Pull request is not\nin the right state" });
      const r = await openStatusPr(auto, io);
      assert.equal(r.kind, "opened");
      assert.deepEqual((r as { autoMerge?: unknown }).autoMerge, { enabled: false, reason: "auto-merge was refused on pull request 41: HTTP 405: Pull request is not in the right state" });
    });

    it("a story file whose name says auth or login is not held: it is not code", async () => {
      const authInput: StatusPrInput = { ...auto, files: ["_bmad-output/implementation-artifacts/3-1-auth-login-flow.md"] };
      const { io } = fake({ prFiles: [authInput.files[0], SPRINT_STATUS_FILE] });
      assert.deepEqual((await openStatusPr(authInput, io) as { autoMerge?: unknown }).autoMerge, { enabled: true });
    });

    it("enableStatusPrAutoMerge refuses a rename from outside the allowed files", async () => {
      const gh = async (args: string[]) => (args[1].includes("/files?") ? JSON.stringify([{ filename: input.files[0], previous_filename: "apps/old.ts" }]) : "");
      const r = await enableStatusPrAutoMerge(input, 7, { gh });
      assert.deepEqual(r, { enabled: false, reason: "pull request 7 changes more than the story file and its row (apps/old.ts)" });
    });
  });

  it("without autoMerge it makes no call about auto-merge or the PR's files (any run but a slice run)", async () => {
    const { io, calls } = fake();
    assert.deepEqual(await openStatusPr(input, io), { kind: "opened", pr: 41, branch: "claude/b-status-1-1-in-progress" });
    assert.ok(!calls.some((c) => c.includes("auto_merge") || c.includes("/files?")), calls.join("\n"));
  });

  it("refuses when the row is not on master", async () => {
    const { io } = fake({ master: "missing" });
    await assert.rejects(() => openStatusPr(input, io), /REFUSED: the row 1-1-a-story is not in sprint-status\.yaml on origin\/master/);
  });

  for (const failOn of ["[wt] push", "[wt] commit", "worktree add"]) {
    it(`removes the worktree and its directory when ${failOn} fails, and reports the failure`, async () => {
      const { io, calls, removed } = fake({ failOn });
      await assert.rejects(() => openStatusPr(input, io), /boom/);
      assert.ok(calls.includes("worktree remove --force /tmp/wt"), calls.join("\n"));
      assert.equal(removed(), "/tmp/wt");
    });
  }
});

describe("openStatusPr against real repositories", () => {
  async function setup() {
    const root = await mkdtemp(path.join(tmpdir(), "status-pr-"));
    const git = async (cwd: string, ...args: string[]) => (await exec("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd })).stdout;
    const origin = path.join(root, "origin.git");
    await git(root, "init", "-q", "--bare", "-b", "master", origin);
    const work = path.join(root, "work");
    await git(root, "clone", "-q", origin, work);
    await git(work, "checkout", "-q", "-b", "master");
    await mkdir(path.join(work, "scripts"), { recursive: true });
    await mkdir(path.join(work, "_bmad-output", "implementation-artifacts"), { recursive: true });
    await writeFile(path.join(work, "scripts", "sprint-status-tool.py"), await readFile(REAL_TOOL, "utf-8"));
    await writeFile(path.join(work, SPRINT_STATUS_FILE), YAML);
    await git(work, "add", "-A");
    await git(work, "commit", "-q", "-m", "base");
    await git(work, "push", "-q", "-u", "origin", "master");
    await git(work, "checkout", "-q", "-b", "claude/b");
    const storyFile = "_bmad-output/implementation-artifacts/1-1-a-story.md";
    await writeFile(path.join(work, storyFile), "# Story 1.1: A story\n\nStatus: ready-for-dev\n");
    await writeFile(path.join(work, "unrelated.ts"), "code\n");
    await git(work, "add", "-A");
    await git(work, "commit", "-q", "-m", "create");
    const headRef = (await git(work, "rev-parse", "HEAD")).trim();
    const ghCalls: string[][] = [];
    const io: StatusPrIo = {
      git: (args, cwd) => git(cwd ?? work, ...args),
      gh: async (args) => {
        ghCalls.push(args);
        return args[1].includes("/pulls?head=") ? "[]" : JSON.stringify({ number: 9 });
      },
      tool: async (cwd, args) => (await exec("python3", [path.join(cwd, "scripts", "sprint-status-tool.py"), ...args], { cwd })).stdout,
      mktemp: () => mkdtemp(path.join(root, "wt-")),
      writeFile: (f, t) => writeFile(f, t),
      rm: (d) => rm(d, { recursive: true, force: true }),
    };
    const input: StatusPrInput = { repo: "o/r", batch: "b", story: "1.1", title: "A story", key: "1-1-a-story", status: "in-progress", files: [storyFile], headRef };
    return { root, work, git, io, ghCalls, input, origin, storyFile };
  }

  it("pushes a branch that differs from master by the story file and the one row, and nothing else", async () => {
    const r = await setup();
    try {
      const res = await openStatusPr(r.input, r.io);
      assert.deepEqual(res, { kind: "opened", pr: 9, branch: "claude/b-status-1-1-in-progress" });
      // the push from the throwaway worktree updated this repository's remote-tracking ref
      const tip = "origin/claude/b-status-1-1-in-progress";
      const changed = (await r.git(r.work, "diff", "--name-only", "origin/master", tip)).split("\n").filter(Boolean).sort();
      assert.deepEqual(changed, [SPRINT_STATUS_FILE, r.storyFile].sort());
      const sprint = await r.git(r.work, "show", `${tip}:${SPRINT_STATUS_FILE}`);
      assert.equal(sprint, YAML.replace("1-1-a-story: backlog", "1-1-a-story: in-progress"), "one row changed, the timestamp and every other line untouched");
      assert.equal(await r.git(r.work, "show", `origin/claude/b-status-1-1-in-progress:${r.storyFile}`), "# Story 1.1: A story\n\nStatus: ready-for-dev\n");
      const opened = r.ghCalls.find((c) => c[1] === "repos/o/r/pulls")!;
      assert.ok(opened.includes("head=claude/b-status-1-1-in-progress") && opened.includes("base=master"));
    } finally {
      await rm(r.root, { recursive: true, force: true });
    }
  });

  it("leaves the batch tree, its branch and its worktree list as they were", async () => {
    const r = await setup();
    try {
      const before = { head: await r.git(r.work, "rev-parse", "HEAD"), status: await r.git(r.work, "status", "--porcelain"), branch: await r.git(r.work, "branch", "--show-current") };
      await openStatusPr(r.input, r.io);
      assert.equal(await r.git(r.work, "rev-parse", "HEAD"), before.head);
      assert.equal(await r.git(r.work, "status", "--porcelain"), before.status);
      assert.equal(await r.git(r.work, "branch", "--show-current"), before.branch);
      const trees = (await r.git(r.work, "worktree", "list", "--porcelain")).split("\n").filter((l) => l.startsWith("worktree "));
      assert.equal(trees.length, 1, trees.join("\n"));
    } finally {
      await rm(r.root, { recursive: true, force: true });
    }
  });

  it("takes the story file from the batch commit, not from the working tree", async () => {
    const r = await setup();
    try {
      await writeFile(path.join(r.work, r.storyFile), "# edited after the commit\n");
      await openStatusPr(r.input, r.io);
      assert.equal(await r.git(r.work, "show", `origin/claude/b-status-1-1-in-progress:${r.storyFile}`), "# Story 1.1: A story\n\nStatus: ready-for-dev\n");
    } finally {
      await rm(r.root, { recursive: true, force: true });
    }
  });

  it("is behind, and pushes nothing, once master shows the story as in-progress", async () => {
    const r = await setup();
    try {
      await r.git(r.work, "checkout", "-q", "master");
      await writeFile(path.join(r.work, SPRINT_STATUS_FILE), YAML.replace("1-1-a-story: backlog", "1-1-a-story: in-progress"));
      await r.git(r.work, "commit", "-q", "-am", "claimed");
      await r.git(r.work, "push", "-q", "origin", "master");
      await r.git(r.work, "checkout", "-q", "claude/b");
      assert.deepEqual(await openStatusPr(r.input, r.io), { kind: "behind", masterStatus: "in-progress" });
      assert.equal((await r.git(r.work, "ls-remote", "--heads", r.origin, "claude/b-status-*")).trim(), "");
    } finally {
      await rm(r.root, { recursive: true, force: true });
    }
  });

  it("masterStatusOf fetches first, so a claim pushed a moment ago is seen", async () => {
    const r = await setup();
    try {
      assert.equal(await masterStatusOf(r.io, "1-1-a-story"), "backlog");
      await r.git(r.work, "checkout", "-q", "master");
      await writeFile(path.join(r.work, SPRINT_STATUS_FILE), YAML.replace("1-1-a-story: backlog", "1-1-a-story: review"));
      await r.git(r.work, "commit", "-q", "-am", "x");
      await r.git(r.work, "push", "-q", "origin", "master");
      await r.git(r.work, "checkout", "-q", "claude/b");
      assert.equal(await masterStatusOf(r.io, "1-1-a-story"), "review");
    } finally {
      await rm(r.root, { recursive: true, force: true });
    }
  });
});
