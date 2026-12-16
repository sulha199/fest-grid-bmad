import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";
import { rank, resolveSprintStatusConflicts, SPRINT_STATUS_FILE, syncMaster, type SyncIo } from "./sync-master.js";

const exec = promisify(execFile);
// The real file has about 2,500 lines between its header and the story rows; git joins two edits closer than a few lines into one conflict block.
const FILLER = Array.from({ length: 10 }, (_, i) => `# filler ${i}\n`).join("");
const FIXTURE = `last_updated: 2026-12-01T00:00:00Z\n${FILLER}development_status:\n  1-1-a: ready-for-dev\n  1-2-b: backlog\n`;
const block = (ours: string, theirs: string) => `<<<<<<< HEAD\n${ours}\n=======\n${theirs}\n>>>>>>> origin/master\n`;

describe("rank", () => {
  it("orders the lifecycle and knows nothing else", () => {
    assert.ok(rank("backlog") < rank("ready-for-dev") && rank("ready-for-dev") < rank("in-progress") && rank("in-progress") < rank("review") && rank("review") < rank("done"));
    assert.equal(rank("deferred"), -1);
    assert.equal(rank(undefined), -1);
  });
});

describe("resolveSprintStatusConflicts", () => {
  const T9 = "last_updated: 2026-12-16T09:00:00Z";
  const T10 = "last_updated: 2026-12-16T10:00:00Z";

  it("keeps the later last_updated line, whichever side holds it", () => {
    assert.equal(resolveSprintStatusConflicts(`x: 1\n${block(T10, T9)}y: 2\n`), `x: 1\n${T10}\ny: 2\n`);
    assert.equal(resolveSprintStatusConflicts(`x: 1\n${block(T9, T10)}y: 2\n`), `x: 1\n${T10}\ny: 2\n`);
  });

  it("returns text without markers unchanged", () => {
    assert.equal(resolveSprintStatusConflicts("a\nb\n"), "a\nb\n");
  });

  it("keeps the higher status of a row, whichever side holds it", () => {
    assert.equal(resolveSprintStatusConflicts(block("  11-4-x: review", "  11-4-x: in-progress")), "  11-4-x: review\n");
    assert.equal(resolveSprintStatusConflicts(block("  11-4-x: ready-for-dev", "  11-4-x: in-progress")), "  11-4-x: in-progress\n");
    assert.equal(resolveSprintStatusConflicts(block("  11-4-x: done", "  11-4-x: done")), "  11-4-x: done\n");
  });

  it("resolves neighbouring rows one by one, each to its own higher status", () => {
    assert.equal(resolveSprintStatusConflicts(block("  12-5-a: done\n  12-5a-b: ready-for-dev", "  12-5-a: review\n  12-5a-b: in-progress")), "  12-5-a: done\n  12-5a-b: in-progress\n");
  });

  it("resolves a block that holds the timestamp and rows together", () => {
    assert.equal(resolveSprintStatusConflicts(block(`${T9}\n  a: in-progress`, `${T10}\n  a: backlog`)), `${T10}\n  a: in-progress\n`);
  });

  it("keeps the trailing comment of the row it keeps", () => {
    assert.equal(resolveSprintStatusConflicts(block("  a: in-progress  # claimed", "  a: backlog")), "  a: in-progress  # claimed\n");
  });

  it("gives up on a status the lifecycle does not know", () => {
    assert.equal(resolveSprintStatusConflicts(block("  a: deferred", "  a: done")), undefined);
  });

  it("gives up when the two sides do not line up (different keys, different length)", () => {
    assert.equal(resolveSprintStatusConflicts(block("  a: done", "  b: done")), undefined);
    assert.equal(resolveSprintStatusConflicts(block("  a: done\n  b: done", "  a: done")), undefined);
    assert.equal(resolveSprintStatusConflicts(block("  a: done", "  a: done\n  b: done")), undefined, "a row only the other side has must not be dropped");
    assert.equal(resolveSprintStatusConflicts(block(T9, "  a: done")), undefined);
  });

  it("gives up when a block holds a line that is not a status row or the timestamp", () => {
    assert.equal(resolveSprintStatusConflicts(block("# a comment", "# another comment")), undefined);
    assert.equal(resolveSprintStatusConflicts(block(`${T9}\n# a comment`, `${T10}\n# another`)), undefined);
  });

  it("gives up when one resolvable block stands next to an unresolvable one", () => {
    assert.equal(resolveSprintStatusConflicts(block(T9, T10) + block("# x", "# y")), undefined);
  });

  it("gives up on a diff3 base section, an empty side and a block that never closes", () => {
    assert.equal(resolveSprintStatusConflicts(`<<<<<<< HEAD\n${T9}\n||||||| base\nlast_updated: 1\n=======\n${T10}\n>>>>>>> m\n`), undefined);
    assert.equal(resolveSprintStatusConflicts("<<<<<<< HEAD\n=======\n  a: done\n>>>>>>> m\n"), undefined);
    assert.equal(resolveSprintStatusConflicts(`<<<<<<< HEAD\n${T9}\n=======\n${T10}\n`), undefined);
  });

  it("resolves several blocks in one file", () => {
    const text = block("last_updated: 2026-12-16T09:00:00Z", "last_updated: 2026-12-16T11:00:00Z") + "mid\n" + block("  a: backlog", "  a: review");
    assert.equal(resolveSprintStatusConflicts(text), "last_updated: 2026-12-16T11:00:00Z\nmid\n  a: review\n");
  });
});

describe("syncMaster with a fake git", () => {
  function fake(answers: Record<string, string | Error>, files: Record<string, string> = {}) {
    const calls: string[] = [];
    const written: Record<string, string> = {};
    const io: SyncIo = {
      git: async (args) => {
        const k = args.join(" ");
        calls.push(k);
        const hit = Object.entries(answers).find(([p]) => k.startsWith(p));
        if (!hit) return "";
        if (hit[1] instanceof Error) throw hit[1];
        return hit[1];
      },
      readFile: async (p) => files[p] ?? "",
      writeFile: async (p, t) => void (written[p] = t),
    };
    return { io, calls, written };
  }
  const conflicted = { "merge-base": new Error("x"), "rev-list": "2\n", "merge --no-edit": new Error("conflict") };

  it("does nothing when the branch already contains master", async () => {
    const { io, calls } = fake({});
    assert.equal(await syncMaster(io, "claude/b"), undefined);
    assert.deepEqual(calls, ["fetch -q origin master", "merge-base --is-ancestor origin/master HEAD"]);
  });

  it("merges master and says how many commits it brought", async () => {
    const { io, calls } = fake({ "merge-base": new Error("exit 1"), "rev-list": "3\n" });
    assert.equal(await syncMaster(io, "claude/b"), "merged origin/master into claude/b (3 commits)");
    assert.ok(calls.includes("merge --no-edit origin/master"));
  });

  it("says commit, not commits, for one", async () => {
    const { io } = fake({ "merge-base": new Error("exit 1"), "rev-list": "1\n" });
    assert.match((await syncMaster(io, "claude/b"))!, /\(1 commit\)/);
  });

  it("resolves a conflict in sprint-status.yaml that the rule covers, and commits the merge", async () => {
    const { io, calls, written } = fake(
      { ...conflicted, "diff --name-only": `${SPRINT_STATUS_FILE}\n` },
      { [SPRINT_STATUS_FILE]: block("last_updated: 2026-12-16T09:00:00Z", "last_updated: 2026-12-16T10:00:00Z") },
    );
    const line = await syncMaster(io, "claude/b");
    assert.match(line!, /later last_updated and the higher status of each row won/);
    assert.equal(written[SPRINT_STATUS_FILE], "last_updated: 2026-12-16T10:00:00Z\n");
    assert.deepEqual(calls.slice(-2), [`add -- ${SPRINT_STATUS_FILE}`, "commit --no-edit"]);
    assert.ok(!calls.includes("merge --abort"));
  });

  it("aborts and refuses when sprint-status.yaml conflicts on a status the lifecycle does not know", async () => {
    const { io, calls, written } = fake({ ...conflicted, "diff --name-only": `${SPRINT_STATUS_FILE}\n` }, { [SPRINT_STATUS_FILE]: block("  11-4-x: deferred", "  11-4-x: done") });
    await assert.rejects(() => syncMaster(io, "claude/b"), /REFUSED: master cannot be merged into claude\/b \(conflicts in _bmad-output\/implementation-artifacts\/sprint-status\.yaml\)\. Merge origin\/master by hand, then resume with --resume/);
    assert.ok(calls.includes("merge --abort"));
    assert.deepEqual(written, {});
  });

  it("aborts and refuses when another file conflicts, even next to a resolvable sprint-status.yaml", async () => {
    const { io, calls } = fake({ ...conflicted, "diff --name-only": `${SPRINT_STATUS_FILE}\napps/x/a.ts\n` });
    await assert.rejects(() => syncMaster(io, "claude/b"), /conflicts in .*sprint-status\.yaml, apps\/x\/a\.ts/);
    assert.ok(calls.includes("merge --abort"));
  });

  it("names the git error when the merge fails without a conflict (a dirty tree)", async () => {
    const { io } = fake({ ...conflicted, "merge --no-edit": new Error("error: Your local changes to the following files would be overwritten by merge\nmore") });
    await assert.rejects(() => syncMaster(io, "claude/b"), /\(error: Your local changes to the following files would be overwritten by merge\)/);
  });
});

describe("syncMaster against a real repository", () => {
  async function repo() {
    const root = await mkdtemp(path.join(tmpdir(), "sync-master-"));
    const git = async (cwd: string, ...args: string[]) => (await exec("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd })).stdout;
    const origin = path.join(root, "origin.git");
    await git(root, "init", "-q", "--bare", "-b", "master", origin);
    const work = path.join(root, "work");
    await git(root, "clone", "-q", origin, work);
    await git(work, "checkout", "-q", "-b", "master");
    await mkdir(path.dirname(path.join(work, SPRINT_STATUS_FILE)), { recursive: true });
    await writeFile(path.join(work, SPRINT_STATUS_FILE), FIXTURE);
    await writeFile(path.join(work, "code.ts"), "one\n");
    await git(work, "add", "-A");
    await git(work, "commit", "-q", "-m", "base");
    await git(work, "push", "-q", "-u", "origin", "master");
    await git(work, "checkout", "-q", "-b", "claude/b");
    const io: SyncIo = { git: (args) => git(work, ...args), readFile: (f) => readFile(path.join(work, f), "utf-8"), writeFile: (f, t) => writeFile(path.join(work, f), t) };
    const commit = async (message: string) => {
      await git(work, "add", "-A");
      await git(work, "commit", "-q", "-m", message);
    };
    const onMaster = async (fn: () => Promise<void>, message: string) => {
      await git(work, "checkout", "-q", "master");
      await fn();
      await commit(message);
      await git(work, "push", "-q", "origin", "master");
      await git(work, "checkout", "-q", "claude/b");
    };
    const onBranch = async (fn: () => Promise<void>, message: string) => {
      await fn();
      await commit(message);
    };
    const sprint = path.join(work, SPRINT_STATUS_FILE);
    /** Replaces text in sprint-status.yaml and sets the timestamp. */
    const edit = (changes: Array<[string, string]>, stamp: string) => async () => {
      let t = await readFile(sprint, "utf-8");
      for (const [from, to] of changes) t = t.replace(from, to);
      await writeFile(sprint, t.replace(/last_updated: \S+/, `last_updated: ${stamp}`));
    };
    return { root, work, git, io, onMaster, onBranch, sprint, edit };
  }
  const clean = async (r: Awaited<ReturnType<typeof repo>>) => rm(r.root, { recursive: true, force: true });

  it("is a no-op when master has nothing new", async () => {
    const r = await repo();
    try {
      assert.equal(await syncMaster(r.io, "claude/b"), undefined);
    } finally {
      await clean(r);
    }
  });

  it("merges new master commits without a conflict and keeps the batch's own commit", async () => {
    const r = await repo();
    try {
      await r.onBranch(() => writeFile(path.join(r.work, "mine.ts"), "mine\n"), "batch work");
      await r.onMaster(() => writeFile(path.join(r.work, "theirs.ts"), "theirs\n"), "master work");
      assert.equal(await syncMaster(r.io, "claude/b"), "merged origin/master into claude/b (1 commit)");
      assert.equal(await readFile(path.join(r.work, "theirs.ts"), "utf-8"), "theirs\n");
      assert.equal(await readFile(path.join(r.work, "mine.ts"), "utf-8"), "mine\n");
      assert.equal(await syncMaster(r.io, "claude/b"), undefined, "a second call finds master already in");
    } finally {
      await clean(r);
    }
  });

  it("resolves the two conflicts two branches always have: the timestamp and the neighbouring rows", async () => {
    const r = await repo();
    try {
      await r.onBranch(r.edit([["1-1-a: ready-for-dev", "1-1-a: in-progress"]], "2026-12-16T09:00:00Z"), "batch claims 1.1");
      await r.onMaster(r.edit([["1-2-b: backlog", "1-2-b: ready-for-dev"]], "2026-12-16T11:00:00Z"), "master readies 1.2");
      const line = await syncMaster(r.io, "claude/b");
      assert.match(line!, /later last_updated and the higher status of each row won/);
      assert.equal(await readFile(r.sprint, "utf-8"), `last_updated: 2026-12-16T11:00:00Z\n${FILLER}development_status:\n  1-1-a: in-progress\n  1-2-b: ready-for-dev\n`);
      assert.equal((await r.git(r.work, "status", "--porcelain")).trim(), "", "the merge is committed and the tree clean");
      assert.equal(await syncMaster(r.io, "claude/b"), undefined);
    } finally {
      await clean(r);
    }
  });

  it("keeps the higher status when both branches moved the same row (batch at review, master at the claim)", async () => {
    const r = await repo();
    try {
      await r.onBranch(r.edit([["1-1-a: ready-for-dev", "1-1-a: review"]], "2026-12-16T09:00:00Z"), "batch reviews 1.1");
      await r.onMaster(r.edit([["1-1-a: ready-for-dev", "1-1-a: in-progress"]], "2026-12-16T11:00:00Z"), "master claims 1.1");
      await syncMaster(r.io, "claude/b");
      assert.match(await readFile(r.sprint, "utf-8"), /1-1-a: review\n/);
    } finally {
      await clean(r);
    }
  });

  it("aborts a merge that conflicts on a line the rule does not cover, and leaves the branch as it was", async () => {
    const r = await repo();
    try {
      await r.onBranch(r.edit([["# filler 3", "# batch comment"]], "2026-12-16T09:00:00Z"), "batch");
      await r.onMaster(r.edit([["# filler 3", "# master comment"]], "2026-12-16T11:00:00Z"), "master");
      const headBefore = (await r.git(r.work, "rev-parse", "HEAD")).trim();
      await assert.rejects(() => syncMaster(r.io, "claude/b"), /REFUSED: master cannot be merged into claude\/b \(conflicts in/);
      assert.equal((await r.git(r.work, "rev-parse", "HEAD")).trim(), headBefore);
      assert.equal((await r.git(r.work, "status", "--porcelain")).trim(), "", "no merge in progress, no conflict markers left");
      assert.match(await readFile(r.sprint, "utf-8"), /# batch comment/);
    } finally {
      await clean(r);
    }
  });

  it("aborts a conflict in a code file too", async () => {
    const r = await repo();
    try {
      await r.onBranch(() => writeFile(path.join(r.work, "code.ts"), "branch\n"), "batch");
      await r.onMaster(() => writeFile(path.join(r.work, "code.ts"), "master\n"), "master");
      await assert.rejects(() => syncMaster(r.io, "claude/b"), /conflicts in code\.ts/);
      assert.equal(await readFile(path.join(r.work, "code.ts"), "utf-8"), "branch\n");
    } finally {
      await clean(r);
    }
  });
});
