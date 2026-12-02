import assert from "node:assert/strict";
import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { logPaths } from "./detached.js";
import { PIPELINE_SIGNAL, diedWithRestart, waitForSignal } from "./wait-for-signal.js";

async function setup() {
  const mailbox = await mkdtemp(path.join(tmpdir(), "wfs-"));
  const p = logPaths(mailbox, "pipeline/b");
  await mkdir(p.dir, { recursive: true });
  await writeFile(p.log, "", "utf-8");
  return { mailbox, p, done: () => rm(mailbox, { recursive: true, force: true }) };
}
const fast = { pollMs: 10, settleMs: 10 };

describe("PIPELINE_SIGNAL", () => {
  it("matches the lines the pipeline prints and nothing else", () => {
    for (const l of ["QUESTION q1 [1.1/x]: ?", "STEP Story 1.1: dev done", "WARNING: bmad-dev-story runs on haiku", "STOP: tests fail", "DONE: 1 stories", "HOLD: migrations", "MERGE: enabled", "DEPLOY db-migrate: success", "[exit code 0]", "  Story 1.1, 2026-12-01, owner: Q -> A"]) {
      assert.ok(PIPELINE_SIGNAL.test(l), l);
    }
    for (const l of ["[run-ritual] usage", "some child output", "STEPS"]) assert.ok(!PIPELINE_SIGNAL.test(l), l);
  });
});

describe("waitForSignal", () => {
  it("returns the lines already waiting, and not again on the next call", async () => {
    const s = await setup();
    try {
      await appendFile(s.p.log, "noise\nSTEP Story 1.1: create done\nmore noise\n");
      const a = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 2000, ...fast });
      assert.deepEqual(a, { lines: ["STEP Story 1.1: create done"], reason: "signal" });
      const b = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 150, ...fast });
      assert.deepEqual(b, { lines: [], reason: "timeout" });
    } finally {
      await s.done();
    }
  });

  it("blocks until a line arrives, and batches the lines of one event", async () => {
    const s = await setup();
    try {
      setTimeout(() => void appendFile(s.p.log, "QUESTION q1 [1.1/gate]: ok?\nQUESTION q2 [1.1/x]: two\n"), 100);
      const t0 = Date.now();
      const r = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 5000, pollMs: 10, settleMs: 200 });
      assert.ok(Date.now() - t0 >= 90, "it waited");
      assert.equal(r.lines.length, 2);
    } finally {
      await s.done();
    }
  });

  it("does not return half a line", async () => {
    const s = await setup();
    try {
      await appendFile(s.p.log, "STEP Story 1.1: cre");
      setTimeout(() => void appendFile(s.p.log, "ate done\n"), 100);
      const r = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 3000, ...fast });
      assert.deepEqual(r.lines, ["STEP Story 1.1: create done"]);
    } finally {
      await s.done();
    }
  });

  it("returns on the exit line, even with no other signal", async () => {
    const s = await setup();
    try {
      await appendFile(s.p.log, "\n[exit code 1]\n");
      const r = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 2000, ...fast });
      assert.deepEqual(r, { lines: ["[exit code 1]"], reason: "exit" });
    } finally {
      await s.done();
    }
  });

  it("says gone when the process died without an exit line", async () => {
    const s = await setup();
    try {
      await writeFile(s.p.pid, String(2 ** 22 - 3), "utf-8");
      const r = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 2000, ...fast });
      assert.equal(r.reason, "gone");
      assert.match(r.cause ?? "", /ended with no exit line|restarted/);
    } finally {
      await s.done();
    }
  });

  it("times out quietly", async () => {
    const s = await setup();
    try {
      const r = await waitForSignal({ mailbox: s.mailbox, label: "pipeline/b", maxWaitMs: 120, ...fast });
      assert.deepEqual(r, { lines: [], reason: "timeout" });
    } finally {
      await s.done();
    }
  });
});

describe("diedWithRestart", () => {
  it("is true when the pid file is older than the last boot", () => {
    assert.equal(diedWithRestart(1_000, 100_000, 50), true); // boot at 50_000, pid file at 1_000
    assert.equal(diedWithRestart(60_000, 100_000, 50), false);
  });
});
