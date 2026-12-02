import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { recordKilledRun, toModelUsage } from "./killed-run-usage.js";

const line = (id: string, usage: object) => JSON.stringify({ type: "assistant", message: { id, model: "claude-x", usage } });

describe("recordKilledRun", () => {
  it("writes the transcript's tokens under the child's session id, and nothing when there is no transcript", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "killed-"));
    try {
      const mailbox = path.join(root, "mailbox");
      const projects = path.join(root, "projects");
      await mkdir(path.join(mailbox, "sessions"), { recursive: true });
      await mkdir(path.join(projects, "p"), { recursive: true });
      await writeFile(path.join(mailbox, "sessions", "1.1_bmad-create-story.json"), JSON.stringify({ sessionId: "sess-1" }));
      assert.equal(await recordKilledRun(mailbox, "1.1/bmad-create-story", projects), false);

      await writeFile(
        path.join(projects, "p", "sess-1.jsonl"),
        [line("m1", { input_tokens: 5, cache_creation_input_tokens: 100, cache_read_input_tokens: 0, output_tokens: 7 }), line("m2", { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 100, output_tokens: 3 })].join("\n"),
      );
      assert.equal(await recordKilledRun(mailbox, "1.1/bmad-create-story", projects), true);
      const rec = JSON.parse((await readFile(path.join(mailbox, "usage.jsonl"), "utf-8")).trim());
      assert.equal(rec.sessionId, "sess-1");
      assert.equal(rec.isError, true);
      assert.equal(rec.modelUsage["claude-x"].cacheCreationInputTokens, 100);
      assert.equal(rec.modelUsage["claude-x"].outputTokens, 10);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("returns false with no saved session", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "killed-"));
    try {
      assert.equal(await recordKilledRun(root, "x/y", root), false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("toModelUsage", () => {
  it("maps the four counters", () => {
    const m = toModelUsage({ requests: 1, avgContext: 1, models: { a: { input: 1, cacheWrite: 2, cacheRead: 3, output: 4 } } });
    assert.deepEqual([m.a.inputTokens, m.a.cacheCreationInputTokens, m.a.cacheReadInputTokens, m.a.outputTokens], [1, 2, 3, 4]);
  });
});
