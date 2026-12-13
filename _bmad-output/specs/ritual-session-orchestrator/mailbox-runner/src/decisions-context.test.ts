import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  alsoRead,
  appendRelayedAnswer,
  buildExtract,
  declaredStatus,
  gateDelegable,
  gateGranted,
  listRelayedAnswers,
  parseDecisions,
  recordGate,
  relayedEntries,
  storyIdOfHeading,
  writeExtract,
} from "./decisions-context.js";

const SRC = `# Decisions for batch X

intro

## For every story in this batch

- Never merge. (owner, 2026-11-30)

## Shared references

- project-context.md, heading "Security"

## Story 11.4 (Title four)

- Use A. (owner)
- Pre-Coding Approval Gate: not approved yet.

### Story 11.4: round 2

- Pre-Coding Approval Gate: approved by the owner on 2026-11-30.

## Story 11.7, after review

Also read: Story 11.4

- Use B.

## Story 11.9 (Other)

- SECRET-OF-11.9

\`\`\`
## Story 99 inside a fence
\`\`\`
`;

describe("parsing", () => {
  it("reads story ids from headings", () => {
    assert.equal(storyIdOfHeading("Story 11.4 (Title)"), "11.4");
    assert.equal(storyIdOfHeading("Story 11.7, after review"), "11.7");
    assert.equal(storyIdOfHeading("Story 3.6h"), "3.6h");
    assert.equal(storyIdOfHeading("Story <id>"), undefined);
    assert.equal(storyIdOfHeading("For every story in this batch"), undefined);
  });

  it("ignores headings inside code fences", () => {
    const ids = parseDecisions(SRC).sections.map((s) => storyIdOfHeading(s.heading));
    assert.deepEqual(ids, [undefined, undefined, "11.4", "11.7", "11.9"]);
  });

  it("reads Also read lines, several ids", () => {
    const sec = { heading: "Story 1", lines: ["", "Also read: Story 2.1, Story 3a", "x"] };
    assert.deepEqual(alsoRead(sec), ["2.1", "3a"]);
    assert.deepEqual(alsoRead({ heading: "Story 1", lines: ["- Also read: Story 2"] }), []);
  });
});

describe("buildExtract", () => {
  it("holds batch sections and this story only", () => {
    const x = buildExtract(SRC, "11.4");
    assert.ok(x.includes("Never merge") && x.includes("Shared references") && x.includes("Use A."));
    assert.ok(x.includes("round 2"), "subsections stay with their story");
    assert.ok(!x.includes("Use B.") && !x.includes("SECRET-OF-11.9"));
  });

  it("adds a story named by Also read, and only that one", () => {
    const x = buildExtract(SRC, "11.7");
    assert.ok(x.includes("Use B.") && x.includes("Use A."));
    assert.ok(!x.includes("SECRET-OF-11.9"));
  });

  it("is much smaller than the source for a large file", () => {
    const big = SRC + Array.from({ length: 40 }, (_, i) => `## Story 20.${i}\n\n${"- filler\n".repeat(30)}`).join("\n");
    assert.ok(buildExtract(big, "11.4").length < big.length / 3);
  });

  it("writes the extract under mailbox/context/<label>.md", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "ctx-"));
    try {
      await writeFile(path.join(dir, "d.md"), SRC, "utf-8");
      const out = await writeExtract({ source: path.join(dir, "d.md"), mailbox: dir, label: "11.4/bmad-dev-story", storyId: "11.4" });
      assert.equal(out, path.join(dir, "context", "11.4_bmad-dev-story.md"));
      assert.ok((await readFile(out, "utf-8")).includes("Use A."));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("gateGranted", () => {
  it("uses the last gate line of the story", () => {
    assert.equal(gateGranted(SRC, "11.4"), true);
    assert.equal(gateGranted(SRC.replace("approved by the owner on 2026-11-30.", "not approved."), "11.4"), false);
  });
  it("is false with no gate line, and not borrowed from another story", () => {
    assert.equal(gateGranted(SRC, "11.7"), false);
    assert.equal(gateGranted(SRC, "11.9"), false);
  });
  it("accepts a batch-level grant that holds for every story", () => {
    const md = SRC.replace("- Never merge.", "- Pre-Coding Approval Gate: delegated to the pipeline.\n- Never merge.");
    assert.equal(gateGranted(md, "11.7"), true);
  });
  it("recordGate makes the gate granted", () => {
    assert.equal(gateGranted(recordGate(SRC, "11.7", "the owner", "2026-12-01"), "11.7"), true);
  });
});

describe("write-back", () => {
  const entry = { requestId: "r1", question: "Which type?\nline", answer: "text", by: "owner", date: "2026-12-01" };

  it("appends to the end of the story's last section and leaves the rest alone", () => {
    const out = appendRelayedAnswer(SRC, "11.7", entry);
    assert.ok(out.includes("### Relayed answer 2026-12-01 (owner)"));
    assert.ok(out.includes("- Question: Which type? line"));
    const sec = parseDecisions(out).sections.find((s) => storyIdOfHeading(s.heading) === "11.7")!;
    assert.ok(sec.lines.join("\n").includes("Request: r1"));
    assert.ok(out.includes("SECRET-OF-11.9") && out.includes("Use A."));
    const other = parseDecisions(out).sections.find((s) => storyIdOfHeading(s.heading) === "11.9")!;
    assert.ok(!other.lines.join("\n").includes("Relayed"));
  });

  it("is idempotent per request id", () => {
    const once = appendRelayedAnswer(SRC, "11.7", entry);
    assert.equal(appendRelayedAnswer(once, "11.7", entry), once);
  });

  it("creates the story section when there is none", () => {
    const out = appendRelayedAnswer(SRC, "12.1", entry);
    assert.deepEqual(parseDecisions(out).sections.at(-1)!.heading, "Story 12.1");
  });

  it("refuses a delegate without a source and records one with it", () => {
    assert.throws(() => appendRelayedAnswer(SRC, "11.7", { ...entry, by: "delegate: decider" }), /source/);
    const out = appendRelayedAnswer(SRC, "11.7", { ...entry, by: "delegate: decider", source: "epics.md, Story 11.7" });
    assert.ok(out.includes("- Source: epics.md, Story 11.7") && out.includes("(delegate: decider)"));
  });

  it("lists what was appended, for the end-of-batch report", () => {
    let md = appendRelayedAnswer(SRC, "11.7", entry);
    md = appendRelayedAnswer(md, "11.4", { ...entry, requestId: "r2", question: "Q2", answer: "A2" });
    const l = listRelayedAnswers(md);
    assert.deepEqual(l.map((x) => [x.storyId, x.requestId, x.answer]), [["11.4", "r2", "A2"], ["11.7", "r1", "text"]]);
  });

  it("changes nothing but the appended block (line diff)", () => {
    const out = appendRelayedAnswer(SRC, "11.7", entry);
    const before = SRC.split("\n");
    const added = out.split("\n").filter((l) => l.trim() && !before.includes(l));
    assert.equal(added.length, 4, `unexpected diff: ${added.join("|")}`);
    for (const l of before.filter((x) => x.trim())) assert.ok(out.includes(l));
  });
});

describe("relayedEntries", () => {
  const req = {
    requestId: "q1",
    childLabel: "11.4/bmad-create-story",
    toolName: "AskUserQuestion",
    questions: [
      { question: "Type?", header: "Type", options: [], multiSelect: false },
      { question: "Which?", header: "Which", options: [], multiSelect: true },
    ],
    rawInput: {},
    createdAt: "",
  };
  it("turns each answered question into an entry, owner by default", () => {
    const e = relayedEntries(req, { requestId: "q1", answers: { "Type?": "text", "Which?": ["a", "b"] }, answeredAt: "" }, "2026-12-01");
    assert.deepEqual(e.map((x) => [x.requestId, x.answer, x.by]), [["q1#1", "text", "owner"], ["q1#2", "a, b", "owner"]]);
  });
  it("carries a named delegate and its source", () => {
    const e = relayedEntries(req, { requestId: "q1", answers: { "Type?": "x" }, answeredAt: "", answeredBy: "delegate: decider", source: "f.md#H" }, "d");
    assert.deepEqual([e[0].by, e[0].source], ["delegate: decider", "f.md#H"]);
  });
  it("skips tool approvals", () => {
    assert.deepEqual(relayedEntries({ ...req, toolName: "Bash" }, { requestId: "q1", approve: true, answeredAt: "" }, "d"), []);
  });
});

describe("the committed trial file decisions/p-11-22.md", () => {
  it("hands Story 11.22's context to its children, with the gate not delegated and approved by the owner", async () => {
    const md = await readFile(path.join(import.meta.dirname, "..", "..", "decisions", "p-11-22.md"), "utf-8");
    const extract = buildExtract(md, "11.22");
    assert.ok(extract.includes("Traps found by reading the code") && extract.includes("Shared references") && extract.includes("run WITHOUT `--merge`"));
    // The file was a trial before the batch ran; the pipeline then recorded the owner's approval in it (2026-12-01).
    assert.equal(gateDelegable(md, "11.22"), false, "the gate stays the owner's");
    assert.equal(gateGranted(md, "11.22"), true);
    assert.ok(md.includes("Pre-Coding Approval Gate: approved by the owner on 2026-12-01."));
    assert.ok(!buildExtract(md, "11.1").includes("Traps found"), "another story does not get it");
  });
});

describe("gateDelegable", () => {
  const md = (line: string, where = "For every story in this batch") => `# D\n\n## ${where}\n\n- ${line}\n`;
  it("is false when a batch or story section says the gate is NOT delegated", () => {
    assert.equal(gateDelegable(md("The Pre-Coding Approval Gate is NOT delegated: ask the owner."), "1.1"), false);
    assert.equal(gateDelegable(md("The Pre-Coding Approval Gate is not delegated.", "Story 1.1"), "1.1"), false);
  });
  it("is true otherwise, and another story's line does not count", () => {
    assert.equal(gateDelegable(md("Use A."), "1.1"), true);
    assert.equal(gateDelegable(md("The Pre-Coding Approval Gate is NOT delegated.", "Story 2.2"), "1.1"), true);
  });
});

describe("the extract names its tracked source", () => {
  it("only when asked", () => {
    assert.ok(buildExtract(SRC, "11.4", "a/decisions/x.md").includes("a/decisions/x.md"));
    assert.ok(!buildExtract(SRC, "11.4").includes("Tracked source"));
  });
});

describe("declaredStatus (FIND-261213-k3v)", () => {
  const md = (body: string) => `# D\n\n## For every story in this batch\n\n- Never merge.\n\n## Story 11.4 (Title)\n\n${body}\n\n## Story 11.7\n\n- Status after review: in-progress\n`;
  it("reads the line of the story's own section, in plain or bold form", () => {
    assert.equal(declaredStatus(md("- Status after review: in-progress"), "11.4", "review"), "in-progress");
    assert.equal(declaredStatus(md("- **Status after review:** `in-progress`"), "11.4", "review"), "in-progress");
    assert.equal(declaredStatus(md("- Status after dev: in-progress"), "11.4", "dev"), "in-progress");
  });
  it("keeps dev and review apart, and a story's line apart from another's", () => {
    assert.equal(declaredStatus(md("- Status after dev: in-progress"), "11.4", "review"), undefined);
    assert.equal(declaredStatus(md("- Never merge."), "11.4", "review"), undefined);
    assert.equal(declaredStatus(md("- Never merge."), "11.7", "review"), "in-progress");
  });
  it("the last line wins, and only in-progress counts", () => {
    assert.equal(declaredStatus(md("- Status after review: in-progress\n- Status after review: done"), "11.4", "review"), undefined);
    assert.equal(declaredStatus(md("- Status after review: done"), "11.4", "review"), undefined);
  });
  it("a batch-level line holds for every story", () => {
    const batch = md("- Never merge.").replace("- Never merge.\n", "- Never merge.\n- Status after review: in-progress\n");
    assert.equal(declaredStatus(batch, "11.4", "review"), "in-progress");
    assert.equal(declaredStatus(batch, "11.9", "review"), "in-progress");
  });
});
