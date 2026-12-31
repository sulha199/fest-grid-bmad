import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { setUsageSection } from "./slice-ledger.js";
import { usageSection } from "./usage-report.js";
import { appendUsageRecordRaw } from "./usage.js";

const record = (label: string, costUsd: number) => ({
  label,
  sessionId: label,
  at: "2026-12-31T00:00:00Z",
  turns: 1,
  isError: false,
  costUsd,
  modelUsage: { m: { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } as never },
});

describe("slice usage file", () => {
  it("a section is replaced for its mailbox and added for another one", () => {
    const first = setUsageSection("", "C1", "aaaa", "## Mailbox aaaa\n\nold\n");
    assert.match(first, /^# Usage of slice C1/);
    const again = setUsageSection(first, "C1", "aaaa", "## Mailbox aaaa\n\nnew\n");
    assert.match(again, /new/);
    assert.doesNotMatch(again, /old/);
    const two = setUsageSection(again, "C1", "bbbb", "## Mailbox bbbb\n\nother\n");
    assert.equal((two.match(/^## Mailbox /gm) ?? []).length, 2);
    assert.match(two, /new/);
  });

  it("nothing recorded gives no section; records give one with a mailbox id that stays", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "usage-report-"));
    const o = { mailbox: dir, batch: "s-C1", cwd: dir, date: "2026-12-31", session: "none-such-session" };
    try {
      assert.equal(await usageSection(o), undefined);
      await appendUsageRecordRaw(dir, record("1.1/bmad-dev-story", 1.5));
      const one = (await usageSection(o))!;
      assert.match(one.text, /1\.1\/bmad-dev-story: turns=1 cost_usd=1\.50/);
      assert.equal((await usageSection(o))!.id, one.id);
      await mkdir(path.join(dir, "pipeline"), { recursive: true });
      await writeFile(path.join(dir, "pipeline", "a.json"), "{}");
      await writeFile(path.join(dir, "pipeline", "b.json"), "{}");
      assert.match((await usageSection(o))!.text, /lines changed: not measured \(this mailbox holds more than one batch\)/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
