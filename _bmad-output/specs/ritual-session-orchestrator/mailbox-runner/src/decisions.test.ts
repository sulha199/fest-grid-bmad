import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { withDecisions } from "./decisions.js";

describe("withDecisions", () => {
  it("leaves the prompt alone without a file", () => {
    assert.equal(withDecisions("/bmad-dev-story 1.1", undefined, "."), "/bmad-dev-story 1.1");
  });

  it("keeps the slash command first and names the resolved file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "decisions-"));
    try {
      await writeFile(path.join(dir, "d.md"), "- use A\n", "utf-8");
      const prompt = withDecisions("/bmad-dev-story 1.1", "d.md", dir);
      assert.ok(prompt.startsWith("/bmad-dev-story 1.1\n\n"));
      assert.ok(prompt.includes(path.join(dir, "d.md")));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("refuses a missing file", () => {
    assert.throws(() => withDecisions("p", "nope.md", tmpdir()), /no file at/);
  });
});
