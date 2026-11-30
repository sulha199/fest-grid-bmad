import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  archivePreviousLog,
  DEFAULT_SIGNAL,
  EXIT_MARKER,
  isHeartbeat,
  logPaths,
  safeLabel,
  splitComplete,
} from "./detached.js";

describe("archivePreviousLog", () => {
  it("keeps every earlier run's log and does nothing when there is none", async () => {
    const mailbox = await mkdtemp(path.join(tmpdir(), "detached-"));
    try {
      const paths = logPaths(mailbox, "11.5/bmad-code-review");
      await mkdir(paths.dir, { recursive: true });
      assert.equal(await archivePreviousLog(paths), undefined);

      await writeFile(paths.log, "first run");
      const first = await archivePreviousLog(paths);
      await writeFile(paths.log, "second run");
      const second = await archivePreviousLog(paths);

      assert.equal(first, path.join(paths.dir, "11.5_bmad-code-review.run1.log"));
      assert.equal(second, path.join(paths.dir, "11.5_bmad-code-review.run2.log"));
      assert.equal(await readFile(first!, "utf-8"), "first run");
      assert.equal(await readFile(second!, "utf-8"), "second run");
      await assert.rejects(readFile(paths.log), { code: "ENOENT" });
    } finally {
      await rm(mailbox, { recursive: true, force: true });
    }
  });
});

describe("DEFAULT_SIGNAL", () => {
  it("wakes on mailbox requests, results, usage and failures", () => {
    for (const line of [
      "[run-ritual] canUseTool: Bash -> writing mailbox request 8d6b475b-a619",
      "[run-ritual] usage label=\"x\" turns=3 is_error=false",
      "[run-ritual] final result:",
      "[run-ritual] warning: permission mode is \"default\", not \"auto\"",
      "[run-act-with-checks] step 1/2: dispatching",
      "[run-check:test] finished in 60s, exit code 1",
      "[run-ritual] fatal error: Error: boom",
      "apps/web/x.ts(1,2): error TS2345: bad",
      "[exit code 0]",
    ]) {
      assert.ok(DEFAULT_SIGNAL.test(line), line);
    }
  });

  it("stays quiet on ordinary progress and on prose that merely mentions an error", () => {
    for (const line of [
      "[run-ritual] label=\"3.6u/bmad-dev-story\" model=(session default)",
      "[run-ritual] prompt: /bmad-dev-story 3.6u (+12 more lines, 2204 chars)",
      "[run-ritual] request 8d6b475b-a619 resolved",
      "the previous session died on an AbortError: Stream closed",
      "  at async Test.run (node:internal/test_runner/test:1054:7)",
    ]) {
      assert.equal(DEFAULT_SIGNAL.test(line), false, line);
    }
  });
});

describe("isHeartbeat", () => {
  it("drops run-check's progress lines but not its verdicts", () => {
    assert.ok(isHeartbeat("[run-check:test] still running (60s elapsed) -- last output: Tasks: 1 FAILED"));
    assert.equal(isHeartbeat("[run-check:test] finished in 60s, exit code 1"), false);
    assert.equal(isHeartbeat("[run-check:build] running \"pnpm build\""), false);
  });
});

describe("EXIT_MARKER", () => {
  it("matches only a whole exit-code line", () => {
    assert.equal(EXIT_MARKER.exec("[exit code 0]")?.[1], "0");
    assert.equal(EXIT_MARKER.exec("[exit code 143]")?.[1], "143");
    assert.equal(EXIT_MARKER.test("done [exit code 0]"), false);
  });
});

describe("splitComplete", () => {
  it("returns whole lines and holds back an unfinished tail", () => {
    assert.deepEqual(splitComplete("a\nb\npart"), { lines: ["a", "b"], rest: "part" });
    assert.deepEqual(splitComplete("a\nb\n"), { lines: ["a", "b"], rest: "" });
    assert.deepEqual(splitComplete("part"), { lines: [], rest: "part" });
  });
});

describe("logPaths / safeLabel", () => {
  it("keys every file by the sanitized label under <mailbox>/logs", () => {
    assert.equal(safeLabel("3.6u/bmad-dev-story"), "3.6u_bmad-dev-story");
    const p = logPaths("/m", "3.6u/bmad-dev-story");
    assert.equal(p.log, "/m/logs/3.6u_bmad-dev-story.log");
    assert.equal(p.pid, "/m/logs/3.6u_bmad-dev-story.pid");
    assert.equal(p.offset, "/m/logs/3.6u_bmad-dev-story.offset");
  });
});
