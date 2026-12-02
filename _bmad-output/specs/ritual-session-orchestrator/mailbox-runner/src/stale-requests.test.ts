import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { ensureMailboxDirs, type MailboxAnswer, type PendingRequest } from "./mailbox.js";
import { answeredWhileDown, findReusableAnswer, retireGateQuestions, retireStale, sameQuestions, takeUnconsumedGateAnswer } from "./stale-requests.js";

const req = (id: string, label = "1.1/bmad-create-story", q = "Which option?", opts = ["A", "B"]): PendingRequest => ({
  requestId: id,
  childLabel: label,
  toolName: "AskUserQuestion",
  questions: [{ question: q, header: "h", multiSelect: false, options: opts.map((label) => ({ label, description: "" })) }],
  rawInput: {},
  createdAt: "2026-12-01T00:00:00Z",
});
const answer = (id: string, a = "A"): MailboxAnswer => ({ requestId: id, answers: { "Which option?": a }, answeredAt: "2026-12-01T01:00:00Z", answeredBy: "owner" });

async function box() {
  const mailbox = await mkdtemp(path.join(tmpdir(), "stale-"));
  await ensureMailboxDirs(mailbox);
  const put = (dir: string, name: string, v: unknown) => writeFile(path.join(mailbox, dir, name), JSON.stringify(v), "utf-8");
  return { mailbox, put, ls: (d: string) => readdir(path.join(mailbox, d)), done: () => rm(mailbox, { recursive: true, force: true }) };
}

describe("sameQuestions", () => {
  it("needs the same question text and the same option labels", () => {
    assert.equal(sameQuestions(req("a"), req("b")), true);
    assert.equal(sameQuestions(req("a"), req("b", undefined, "  which   OPTION? ")), true);
    assert.equal(sameQuestions(req("a"), req("b", undefined, "Other?")), false);
    assert.equal(sameQuestions(req("a"), req("b", undefined, undefined, ["A", "C"])), false);
    assert.equal(sameQuestions({ ...req("a"), toolName: "Bash" }, { ...req("b"), toolName: "Bash" }), false);
  });
});

describe("retireStale", () => {
  it("moves the label's pending requests to resolved/, with an answer already written, and leaves others", async () => {
    const b = await box();
    try {
      await b.put("pending", "old.json", req("old"));
      await b.put("answers", "old.json", answer("old"));
      await b.put("pending", "other.json", req("other", "2.2/bmad-dev-story"));
      const moved = await retireStale(b.mailbox, "1.1/bmad-create-story");
      assert.deepEqual(moved.map((m) => m.id), ["old"]);
      assert.equal(moved[0].answer?.answers?.["Which option?"], "A", "the answer written to it is returned");
      assert.deepEqual(await b.ls("pending"), ["other.json"]);
      assert.deepEqual((await b.ls("resolved")).sort(), ["old.answer.json", "old.pending.json"]);
    } finally {
      await b.done();
    }
  });
});

describe("findReusableAnswer", () => {
  it("finds the answer given to the same question of the same child, newest first", async () => {
    const b = await box();
    try {
      await b.put("resolved", "r1.pending.json", req("r1"));
      await b.put("resolved", "r1.answer.json", answer("r1", "A"));
      await b.put("resolved", "r2.pending.json", req("r2"));
      await b.put("resolved", "r2.answer.json", { ...answer("r2", "B"), answeredAt: "2026-12-01T05:00:00Z" });
      const f = await findReusableAnswer(b.mailbox, req("new"));
      assert.equal(f?.id, "r2");
      assert.equal(f?.answer.answers?.["Which option?"], "B");
    } finally {
      await b.done();
    }
  });

  it("also takes an answer written to a retired request after it was moved", async () => {
    const b = await box();
    try {
      await b.put("resolved", "r1.pending.json", req("r1"));
      await b.put("answers", "r1.json", answer("r1"));
      assert.equal((await findReusableAnswer(b.mailbox, req("new")))?.id, "r1");
    } finally {
      await b.done();
    }
  });

  it("ignores another child, another question, and a request with no answer", async () => {
    const b = await box();
    try {
      await b.put("resolved", "x.pending.json", req("x", "9.9/bmad-dev-story"));
      await b.put("resolved", "x.answer.json", answer("x"));
      await b.put("resolved", "y.pending.json", req("y", undefined, "Different?"));
      await b.put("resolved", "y.answer.json", answer("y"));
      await b.put("resolved", "z.pending.json", req("z"));
      assert.equal(await findReusableAnswer(b.mailbox, req("new")), undefined);
    } finally {
      await b.done();
    }
  });
});

describe("gate questions", () => {
  it("takes an unconsumed answer and retires the old questions", async () => {
    const b = await box();
    try {
      await b.put("pending", "gate-1.1-100-1.json", req("gate-1.1-100-1", "1.1/gate"));
      await b.put("pending", "gate-1.1-200-2.json", req("gate-1.1-200-2", "1.1/gate"));
      await b.put("answers", "gate-1.1-200-2.json", answer("gate-1.1-200-2", "Approve"));
      const t = await takeUnconsumedGateAnswer(b.mailbox, "1.1");
      assert.equal(t?.id, "gate-1.1-200-2");
      await retireGateQuestions(b.mailbox, "1.1");
      assert.deepEqual(await b.ls("pending"), []);
      assert.equal((await b.ls("resolved")).length, 3);
      assert.equal(await takeUnconsumedGateAnswer(b.mailbox, "1.1"), undefined);
    } finally {
      await b.done();
    }
  });
});

describe("answeredWhileDown", () => {
  it("names each answered question for the resumed child, and is empty without an answer", () => {
    const t = answeredWhileDown([{ id: "o", req: req("o"), answer: answer("o", "B") }]);
    assert.match(t, /answered while the session was down/);
    assert.ok(t.includes('"Which option?" -> B'));
    assert.equal(answeredWhileDown([{ id: "o", req: req("o") }]), "");
    assert.equal(answeredWhileDown([{ id: "o", req: { ...req("o"), toolName: "Bash" }, answer: answer("o") }]), "");
  });
});
