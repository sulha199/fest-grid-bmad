import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { formatCommitLines, kindOf, newPath, parseNumstat, readCommitLines, totalLines } from "./commit-lines.js";

describe("kindOf", () => {
  it("sorts paths into generated, tests, docs and code", () => {
    assert.equal(kindOf("packages/database/drizzle/meta/0042_snapshot.json"), "generated");
    assert.equal(kindOf("pnpm-lock.yaml"), "generated");
    assert.equal(kindOf("apps/web/tsconfig.tsbuildinfo"), "generated");
    assert.equal(kindOf("apps/web/src/a.test.tsx"), "tests");
    assert.equal(kindOf("apps/web/e2e/login.ts"), "tests");
    assert.equal(kindOf("_bmad-output/specs/x/src/pipeline-core.test.ts"), "tests");
    assert.equal(kindOf("_bmad-output/implementation-artifacts/11-13.md"), "docs");
    assert.equal(kindOf("docs/infrastructure/3-database.md"), "docs");
    assert.equal(kindOf("apps/backend/src/lib/a.ts"), "code");
    assert.equal(kindOf("packages/database/drizzle/0042_x.sql"), "code");
  });
});

describe("newPath", () => {
  it("names the new path of a numstat rename", () => {
    assert.equal(newPath("src/{a => b}/f.ts"), "src/b/f.ts");
    assert.equal(newPath("src/{ => b}/f.ts"), "src/b/f.ts");
    assert.equal(newPath("a.ts => b.test.ts"), "b.test.ts");
    assert.equal(newPath("plain.ts"), "plain.ts");
  });
});

describe("parseNumstat", () => {
  const text = [
    "@@@aaaa1111\tpipeline(b): Story 1.1, dev",
    "10\t2\tapps/backend/src/a.ts",
    "5\t0\tapps/backend/src/a.test.ts",
    "3\t1\t_bmad-output/implementation-artifacts/1-1.md",
    "5000\t0\tpackages/database/drizzle/meta/0001_snapshot.json",
    "-\t-\tapps/web/public/logo.png",
    "",
    "@@@bbbb2222\tfix: with\ttab",
    "1\t1\tapps/web/src/b.ts",
  ].join("\n");

  it("counts added + deleted per kind and per commit; a binary file is a file and no lines", () => {
    const [a, b] = parseNumstat(text);
    assert.deepEqual({ ...a, sha: undefined }, { sha: undefined, subject: "pipeline(b): Story 1.1, dev", files: 5, generated: 5000, docs: 4, tests: 5, code: 12 });
    assert.equal(b.subject, "fix: with\ttab");
    assert.equal(b.code, 2);
  });

  it("totals: the source lines are code + tests, and neither docs nor generated", () => {
    const t = totalLines(parseNumstat(text));
    assert.deepEqual(t, { commits: 2, generated: 5000, docs: 4, tests: 5, code: 14, source: 19 });
    assert.deepEqual(totalLines([]), { commits: 0, generated: 0, docs: 0, tests: 0, code: 0, source: 0 });
  });

  it("formats one line per commit", () => {
    assert.match(formatCommitLines(parseNumstat(text)[0]), /^- aaaa1111 code=12 tests=5 docs=4 generated=5,000 files=5 \| pipeline\(b\): Story 1\.1, dev$/);
  });
});

describe("readCommitLines (real git)", () => {
  it("reads the commits after <since>, leaves a merged-in branch out", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "lines-"));
    const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: dir, encoding: "utf-8" }).trim();
    try {
      git("init", "-q", "-b", "main");
      await mkdir(path.join(dir, "src"), { recursive: true });
      await writeFile(path.join(dir, "src", "a.ts"), "1\n2\n3\n");
      git("add", "."); git("commit", "-q", "-m", "base");
      const since = git("rev-parse", "HEAD");
      git("checkout", "-q", "-b", "other");
      await writeFile(path.join(dir, "src", "other.ts"), "x\n".repeat(100));
      git("add", "."); git("commit", "-q", "-m", "other work");
      git("checkout", "-q", "main");
      await writeFile(path.join(dir, "src", "a.ts"), "1\n2\n3\n4\n5\n"); // +2
      git("add", "."); git("commit", "-q", "-m", "step one");
      git("merge", "-q", "--no-ff", "-m", "merge other", "other");
      await writeFile(path.join(dir, "src", "a.test.ts"), "t\n".repeat(7)); // +7 tests
      git("add", "."); git("commit", "-q", "-m", "step two");
      const commits = await readCommitLines(dir, since);
      assert.deepEqual(commits.map((c) => c.subject), ["step one", "step two"], "oldest first, no merge, nothing of the merged branch");
      assert.deepEqual(totalLines(commits), { commits: 2, generated: 0, docs: 0, tests: 7, code: 2, source: 9 });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
