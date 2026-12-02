import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { citationHolds, deciderPrompt, markdownHeadings, parseDecisionLine, resolveDecision, type DecideRequest } from "./decider.js";

const gate: DecideRequest = { kind: "gate", story: "1.1", title: "First thing", storyFile: "a/1-1.md" };
const rq: DecideRequest = {
  kind: "review-question",
  story: "1.1",
  req: {
    requestId: "q",
    childLabel: "1.1/bmad-code-review",
    toolName: "AskUserQuestion",
    questions: [{ question: "What next?", header: "n", multiSelect: false, options: [{ label: "Fix now", description: "" }, { label: "Defer", description: "" }] }],
    rawInput: {},
    createdAt: "",
  },
};

async function repo() {
  const root = await mkdtemp(path.join(tmpdir(), "dec-"));
  await mkdir(path.join(root, "docs"));
  await writeFile(
    path.join(root, "docs", "rules.md"),
    "# Rules\n\n## Review findings (2026-11-30)\n\nFix all HIGH. Escalation policy applies here.\n\n- Escalation policy item\n\n```\n# Hidden heading in code\n```\n",
    "utf-8",
  );
  return { root, done: () => rm(root, { recursive: true, force: true }) };
}

describe("prompt", () => {
  it("names the story, forbids edits and states the escalation rules and output line", () => {
    const p = deciderPrompt(gate);
    assert.ok(p.includes("Story 1.1 (First thing)") && p.includes("a/1-1.md"));
    assert.ok(p.includes("Never edit a file") && p.includes("Always escalate") && p.includes("DECISION: "));
    assert.ok(p.includes("any change to an acceptance criterion, scope or architecture"));
  });
  it("puts the question and its options in a review prompt", () => {
    const p = deciderPrompt(rq);
    assert.ok(p.includes("What next?") && p.includes("Fix now") && p.includes("exactly"));
  });
});

describe("parseDecisionLine", () => {
  it("takes the last DECISION line", () => {
    const t = 'text\nDECISION: {"decision":"escalate","reason":"a"}\nmore\nDECISION: {"decision":"approve","source":"x#y"}\n';
    assert.deepEqual(parseDecisionLine(t), { decision: "approve", source: "x#y" });
  });
  it("is undefined for no line or broken JSON", () => {
    assert.equal(parseDecisionLine("nothing"), undefined);
    assert.equal(parseDecisionLine("DECISION: {oops"), undefined);
  });
});

describe("citationHolds", () => {
  it("accepts an existing file with the heading, case-insensitively", async () => {
    const r = await repo();
    try {
      assert.equal(await citationHolds("docs/rules.md#review findings", r.root), true, "a long citation may be the start of a heading");
      assert.equal(await citationHolds("docs/rules.md#Nope", r.root), false);
      assert.equal(await citationHolds("docs/missing.md#Rules", r.root), false);
      assert.equal(await citationHolds("docs/rules.md", r.root), false, "a file alone is not a citation");
      assert.equal(await citationHolds("../x.md#a", r.root), false, "no leaving the repo");
      assert.equal(await citationHolds("/etc/passwd#root", r.root), false);
      assert.equal(await citationHolds(undefined, r.root), false);
    } finally {
      await r.done();
    }
  });
});

describe("citationHolds needs a heading line", () => {
  it("rejects text that is on a line but is not a Markdown heading", async () => {
    const r = await repo();
    try {
      assert.equal(await citationHolds("docs/rules.md#Fix all HIGH", r.root), false, "paragraph text");
      assert.equal(await citationHolds("docs/rules.md#Escalation policy item", r.root), false, "list item");
      assert.equal(await citationHolds("docs/rules.md#Hidden heading in code", r.root), false, "inside a code fence");
      assert.equal(await citationHolds("docs/rules.md#Escalation policy", r.root), false, "words of a paragraph");
    } finally {
      await r.done();
    }
  });
  it("rejects a heading that is too short, or only a short prefix of a longer one", async () => {
    const r = await repo();
    try {
      assert.equal(await citationHolds("docs/rules.md#Rul", r.root), false, "under 4 characters");
      assert.equal(await citationHolds("docs/rules.md#Review", r.root), false, "a short prefix is not the heading");
      assert.equal(await citationHolds("docs/rules.md#Rules", r.root), true, "an exact short heading is fine");
      assert.equal(await citationHolds("docs/rules.md## Rules", r.root), true, "the hashes of the citation are ignored");
    } finally {
      await r.done();
    }
  });
  it("markdownHeadings lists headings only, closing hashes removed", () => {
    assert.deepEqual(markdownHeadings("# A title #\ntext # not\n  ## Indented?\n###### Deep\n#nospace\n"), ["a title", "deep"]);
  });
});

describe("resolveDecision", () => {
  it("approves a gate only with a citation that checks out", async () => {
    const r = await repo();
    try {
      assert.deepEqual(await resolveDecision({ decision: "approve", source: "docs/rules.md#Rules" }, gate, r.root), { kind: "approve", source: "docs/rules.md#Rules" });
      const no = await resolveDecision({ decision: "approve", source: "docs/rules.md#Invented" }, gate, r.root);
      assert.equal(no.kind, "escalate");
      assert.equal((await resolveDecision({ decision: "approve" }, gate, r.root)).kind, "escalate");
    } finally {
      await r.done();
    }
  });

  it("passes an escalation through with its reason, and treats no decision as one", async () => {
    const r = await repo();
    try {
      assert.deepEqual(await resolveDecision({ decision: "escalate", reason: "AC 3 is ambiguous" }, gate, r.root), { kind: "escalate", reason: "AC 3 is ambiguous" });
      assert.match((await resolveDecision(undefined, gate, r.root) as { reason: string }).reason, /without a DECISION/);
    } finally {
      await r.done();
    }
  });

  it("accepts an answer that is an offered option, with a source", async () => {
    const r = await repo();
    try {
      const d = await resolveDecision({ decision: "answer", answers: { "What next?": "Fix now" }, source: "docs/rules.md#Review findings" }, rq, r.root);
      assert.deepEqual(d, { kind: "answer", answers: { "What next?": "Fix now" }, source: "docs/rules.md#Review findings" });
    } finally {
      await r.done();
    }
  });

  it("escalates an answer that is not an option, an unanswered question, or a multi-select question", async () => {
    const r = await repo();
    try {
      const src = "docs/rules.md#Rules";
      assert.equal((await resolveDecision({ decision: "answer", answers: { "What next?": "Ignore" }, source: src }, rq, r.root)).kind, "escalate");
      assert.equal((await resolveDecision({ decision: "answer", answers: {}, source: src }, rq, r.root)).kind, "escalate");
      const multi = structuredClone(rq) as Extract<DecideRequest, { kind: "review-question" }>;
      multi.req.questions![0].multiSelect = true;
      assert.equal((await resolveDecision({ decision: "answer", answers: { "What next?": "Fix now" }, source: src }, multi, r.root)).kind, "escalate");
    } finally {
      await r.done();
    }
  });

  it("a review answer without a checkable source is escalated", async () => {
    const r = await repo();
    try {
      const d = await resolveDecision({ decision: "answer", answers: { "What next?": "Fix now" } }, rq, r.root);
      assert.equal(d.kind, "escalate");
    } finally {
      await r.done();
    }
  });
});

describe("citationHolds with a tracked-file check", () => {
  it("refuses a file git does not track", async () => {
    const r = await repo();
    try {
      assert.equal(await citationHolds("docs/rules.md#Rules", r.root, async () => true), true);
      assert.equal(await citationHolds("docs/rules.md#Rules", r.root, async () => false), false);
      const seen: string[] = [];
      await citationHolds("docs/rules.md#Rules", r.root, async (rel) => (seen.push(rel), true));
      assert.deepEqual(seen, ["docs/rules.md"]);
      const d = await resolveDecision({ decision: "approve", source: "docs/rules.md#Rules" }, gate, r.root, async () => false);
      assert.equal(d.kind, "escalate");
    } finally {
      await r.done();
    }
  });
  it("tells the decider to cite tracked files only", () => {
    assert.ok(deciderPrompt(gate).includes("tracked in git"));
  });
});
