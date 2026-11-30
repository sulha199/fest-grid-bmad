import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { findTranscripts, readTranscripts, sumTranscript } from "./orchestrator-usage.js";

const line = (id: string, output: number, model = "claude-sonnet-5-5") =>
  JSON.stringify({
    type: "assistant",
    message: {
      id,
      model,
      usage: { input_tokens: 1, cache_creation_input_tokens: 10, cache_read_input_tokens: 100, output_tokens: output },
    },
  });

describe("sumTranscript", () => {
  it("counts a streamed message once, with its fullest usage, and skips non-requests", () => {
    const usage = sumTranscript([
      line("a", 2),
      line("a", 50),
      line("b", 7),
      line("c", 9, "<synthetic>"),
      JSON.stringify({ type: "user", message: { content: "hi" } }),
      "{half-written",
      "",
    ]);
    assert.equal(usage.requests, 2);
    assert.equal(usage.avgContext, 111);
    assert.deepEqual(usage.models["claude-sonnet-5-5"], { input: 2, cacheWrite: 20, cacheRead: 200, output: 57 });
  });
});

describe("findTranscripts", () => {
  it("finds the session and its subagents, and no other session", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "projects-"));
    try {
      await mkdir(path.join(dir, "repo", "s1", "subagents"), { recursive: true });
      await writeFile(path.join(dir, "repo", "s1.jsonl"), `${line("a", 1)}\n`);
      await writeFile(path.join(dir, "repo", "s1", "subagents", "agent-x.jsonl"), `${line("b", 1)}\n`);
      await writeFile(path.join(dir, "repo", "child.jsonl"), `${line("c", 1)}\n`);
      const files = await findTranscripts("s1", dir);
      assert.equal(files.length, 2);
      assert.equal((await readTranscripts(files)).requests, 2);
      assert.deepEqual(await findTranscripts("nope", dir), []);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
