import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DecideRequest, Decision } from "./decider.js";
import { gateGranted, parseDecisions } from "./decisions-context.js";
import { ledgerPath, usagePath } from "./slice-ledger.js";
import { reviewPath } from "./slice-review.js";
import {
  outsideTouched,
  runPipeline,
  startStep,
  storyIdOfPath,
  type ChildHooks,
  type ChildResult,
  type ChildSpec,
  type Deps,
  type GateAnswer,
  type PipelineState,
  type StoryInfo,
} from "./pipeline-core.js";
import type { StatusPrResult } from "./status-pr.js";
import type { StatusPrMergeOutcome } from "./status-pr-merge.js";

const DECISIONS = `# Decisions for batch b

## For every story in this batch

- Never merge. (owner)

## Story 1.1

- Use A. (owner)
`;

/** A fake world: sprint status, a dirty set, a decisions file, scripted children. No model, no git. */
function world(init: Record<string, string> = { "1.1": "backlog" }, opts: { decisions?: string | null } = {}) {
  const status: Record<string, string> = { ...init };
  let head = 0;
  let content = 0; // stands for the hash of the tree's content
  const dirty = new Set<string>(["unrelated.txt"]);
  let md: string | null = opts.decisions === undefined ? DECISIONS : opts.decisions;
  let saved: PipelineState | undefined;
  const w = {
    status,
    dirty,
    logs: [] as string[],
    specs: [] as ChildSpec[],
    commits: [] as { paths: string[]; message: string }[],
    pushes: 0,
    checks: [] as string[],
    gateAsks: 0,
    get md() {
      return md;
    },
    get saved() {
      return saved;
    },
    // scripted behaviour, overridable per test
    gateAnswers: [{ kind: "approve", by: "owner" }] as GateAnswer[],
    gateNotes: [] as (string | undefined)[],
    deciderCalls: [] as DecideRequest[],
    decider: undefined as undefined | ((r: DecideRequest) => Decision),
    deciderSideEffect: (_r: DecideRequest) => {},
    // only a dev child goes through the act script, which runs the tests itself
    childResult: (s: ChildSpec): ChildResult => ({ exitCode: 0, testsPassed: s.step === "dev" }),
    onChild: (_s: ChildSpec, _h: ChildHooks): Promise<void> => Promise.resolve(),
    skipEffects: (_s: ChildSpec) => false,
    checkResult: (_k: string) => ({ pass: true, summary: "" }),
    committedHead: () => head,
    editInPlace: () => void content++,
    files: new Map<string, string>(),
    changedCalls: [] as [string, string][],
    /** What the slice review of round 1 and 2 writes as its Result line; clean when not set. */
    sliceResults: [] as string[],
    changedFiles: [{ path: "apps/x/a.ts", status: "M" }] as { path: string; status: string }[],
    /** Per review run (first, then second): how many patch items it leaves open; 0 or unset = the story is done. */
    reviewLeaves: [] as number[],
    /** Open `[Review][Decision]` items a review leaves, per story. */
    decisionsLeft: {} as Record<string, number>,
    /** Open items after the follow-up child. */
    followupLeaves: 0,
    patches: {} as Record<string, number>,
    /** A status the child leaves a story in instead of the usual one (an owner rule that keeps a multi-part story in-progress). */
    statusAfter: {} as Partial<Record<string, string>>,
    /** Steps whose child commits its own work (dev-story and the follow-up do): HEAD moves and the story files are no longer dirty. */
    selfCommit: new Set<string>(),
    /** A resume without a prompt attaches to a child that already finished, like the real runChild: nothing runs again. */
    attachWhenFinished: false,
    finishedLabels: new Set<string>(),
  };
  const effect = (s: ChildSpec) => {
    if (w.skipEffects(s)) return;
    if (s.step === "slice-review") {
      const round = s.label.endsWith("review2") ? 2 : 1;
      const file = reviewPath(s.story, round);
      const result = w.sliceResults[round - 1] ?? "clean";
      w.files.set(file, `# review\n\nResult: ${result}\n`);
      dirty.add(file);
      return;
    }
    if (s.step === "slice-fix") {
      dirty.add("apps/x/fixed.ts");
      content++;
      return;
    }
    let next = { create: "ready-for-dev", dev: "review", review: "done", followup: "review", review2: "done", followup2: "review", review3: "done" }[s.step];
    if (s.step === "review" || s.step === "review2" || s.step === "review3") {
      const left = w.reviewLeaves.shift() ?? 0;
      w.patches[s.story] = left;
      if (left > 0 || (w.decisionsLeft[s.story] ?? 0) > 0) next = "in-progress";
    }
    if (s.step === "followup" || s.step === "followup2") w.patches[s.story] = w.followupLeaves;
    next = w.statusAfter[s.step] ?? next;
    status[s.story] = next;
    dirty.add(`story-${s.story}.md`).add("sprint-status.yaml");
  };
  const deps: Deps = {
    today: () => "2026-12-01",
    log: (l) => void w.logs.push(l),
    readStory: async (id): Promise<StoryInfo> => ({
      status: status[id],
      storyFile: status[id] && status[id] !== "backlog" ? `story-${id}.md` : undefined,
      title: `Title ${id}`,
      openPatches: w.patches[id] ?? 0,
      openDecisions: w.decisionsLeft[id] ?? 0,
    }),
    snapshot: async () => ({ head: String(head), dirty: [...dirty], diff: String(content) }),
    commit: async (paths, message) => {
      if (!paths.some((p) => dirty.has(p))) return false; // like git: nothing staged, nothing committed
      w.commits.push({ paths, message });
      paths.forEach((p) => dirty.delete(p));
      head++;
      return true;
    },
    push: async () => void w.pushes++,
    runChild: async (spec, hooks) => {
      w.specs.push(spec);
      if (w.attachWhenFinished && spec.resume && !spec.prompt && w.finishedLabels.has(spec.label)) return { exitCode: 0 };
      await w.onChild(spec, hooks);
      const r = w.childResult(spec);
      if (r.exitCode === 0) {
        const before = new Set(dirty);
        effect(spec);
        if (w.selfCommit.has(spec.step)) {
          for (const p of [...dirty]) if (!before.has(p)) dirty.delete(p);
          head++;
        }
        w.finishedLabels.add(spec.label);
      }
      return r;
    },
    askGate: async (_s, _i, note) => {
      w.gateAsks++;
      w.gateNotes.push(note);
      return w.gateAnswers.shift() ?? { kind: "stop" };
    },
    decide: undefined,
    runCheck: async (k) => {
      w.checks.push(k);
      return w.checkResult(k);
    },
    decisions:
      md === null
        ? undefined
        : {
            read: async () => md!,
            update: async (fn) => {
              const before = md!;
              md = fn(before);
              if (md !== before) dirty.add("decisions/b.md");
            },
            makeExtract: async (story, label) => `ctx/${story}-${label}.md`,
          },
    sprintRows: async () => ({ ...status }),
    sliceFiles: {
      readText: async (p) => w.files.get(p),
      update: async (p, fn) => {
        const before = w.files.get(p) ?? "";
        const after = fn(before);
        if (after !== before) {
          w.files.set(p, after);
          dirty.add(p);
        }
      },
      remove: async (p) => {
        if (w.files.delete(p)) dirty.add(p); // a committed file that is gone shows as a change
      },
      changedBetween: async (from, to) => {
        w.changedCalls.push([from, to]);
        return w.changedFiles;
      },
    },
    loadState: async () => saved,
    saveState: async (s) => void (saved = structuredClone(s)),
  };
  // the decider is wired only when a test sets one
  Object.defineProperty(deps, "decide", {
    get: () =>
      w.decider
        ? async (r: DecideRequest) => {
            w.deciderCalls.push(r);
            w.deciderSideEffect(r);
            return w.decider!(r);
          }
        : undefined,
  });
  return { w, deps };
}

const OPTS = { batch: "b", stories: ["1.1"], resume: false, push: false };

describe("startStep", () => {
  it("maps statuses to the first step", () => {
    assert.equal(startStep("backlog", false), "create");
    assert.equal(startStep("ready-for-dev", false), "gate");
    assert.equal(startStep("ready-for-dev", true), "dev");
    assert.equal(startStep("in-progress", false), "dev");
    assert.equal(startStep("review", false), "review");
    assert.equal(startStep("done", false), "skip");
    assert.throws(() => startStep("weird", false), /no pipeline step/);
    assert.throws(() => startStep(undefined, false), /missing/);
  });
});

describe("happy path", () => {
  it("runs create, gate, dev, review, then lint and build once, one commit per step", async () => {
    const { w, deps } = world();
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.deepEqual(w.specs.map((s) => s.skill), ["bmad-create-story", "bmad-dev-story", "bmad-code-review"]);
    assert.equal(w.gateAsks, 1);
    assert.deepEqual(w.checks, ["lint", "build"]);
    assert.equal(w.commits.length, 4); // create, gate (decisions file), dev, review
    assert.ok(w.commits.every((c) => !c.paths.includes("unrelated.txt")), "pre-existing dirty paths are never staged");
    assert.ok(w.commits[0].paths.includes("story-1.1.md") && w.commits[0].message.includes("Story 1.1 (Title 1.1)"));
    assert.deepEqual(w.commits[1].paths, ["decisions/b.md"]);
    assert.ok(w.logs.some((l) => /^DONE: 1 stories/.test(l)));
    assert.ok(gateGranted(w.md!, "1.1"), "the gate approval is written to the decisions file");
    assert.deepEqual(w.saved!.done["1.1"], ["create", "gate", "dev", "review"]);
    assert.equal(w.saved!.current, undefined);
  });

  it("gives every child its decisions extract", async () => {
    const { w, deps } = world();
    await runPipeline(OPTS, deps);
    assert.ok(w.specs.every((s) => s.decisions === `ctx/1.1-${s.label}.md`));
  });

  it("pushes after each commit only with --push", async () => {
    const a = world();
    await runPipeline(OPTS, a.deps);
    assert.equal(a.w.pushes, 0);
    const b = world();
    await runPipeline({ ...OPTS, push: true }, b.deps);
    assert.equal(b.w.pushes, 4);
  });

  it("runs several stories in order, one at a time", async () => {
    const { w, deps } = world({ "1.1": "backlog", "1.2": "backlog" });
    w.gateAnswers = [{ kind: "approve", by: "owner" }, { kind: "approve", by: "owner" }];
    await runPipeline({ ...OPTS, stories: ["1.1", "1.2"] }, deps);
    assert.deepEqual(w.specs.map((s) => `${s.story}:${s.step}`), ["1.1:create", "1.1:dev", "1.1:review", "1.2:create", "1.2:dev", "1.2:review"]);
    assert.deepEqual(w.checks, ["lint", "build"], "lint and build once, after the last story");
  });
});

describe("where it starts", () => {
  it("starts at the gate for a ready-for-dev story and skips it when the file grants it", async () => {
    const a = world({ "1.1": "ready-for-dev" });
    await runPipeline(OPTS, a.deps);
    assert.equal(a.w.gateAsks, 1);
    assert.equal(a.w.specs[0].step, "dev");

    const granted = world({ "1.1": "ready-for-dev" }, { decisions: DECISIONS.replace("- Use A. (owner)", "- Pre-Coding Approval Gate: approved by the owner on 2026-11-30.") });
    await runPipeline(OPTS, granted.deps);
    assert.equal(granted.w.gateAsks, 0);
    assert.equal(granted.w.specs[0].step, "dev");
  });

  it("skips a done story and still checks lint and build", async () => {
    const { w, deps } = world({ "1.1": "done" });
    await runPipeline(OPTS, deps);
    assert.equal(w.specs.length, 0);
    assert.deepEqual(w.checks, ["lint", "build"]);
  });

  it("asks the gate every time and records nothing without a decisions file", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" }, { decisions: null });
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.equal(w.specs[0].decisions, undefined);
  });
});

describe("the gate", () => {
  it("'change this' resumes the create session with the text, then asks again", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.gateAnswers = [{ kind: "change", text: "make AC 3 smaller", by: "owner" }, { kind: "approve", by: "owner" }];
    await runPipeline(OPTS, deps);
    assert.equal(w.gateAsks, 2);
    const first = w.specs[0];
    assert.deepEqual([first.step, first.resume, first.prompt], ["create", true, "make AC 3 smaller"]);
    assert.ok(w.md!.includes("make AC 3 smaller"), "the change request is recorded");
  });

  it("stops when the owner stops", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.gateAnswers = [{ kind: "stop" }];
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /owner stopped at the gate of Story 1.1 \(Title 1.1\)/);
    assert.equal(w.specs.length, 0);
  });
});

describe("it stops, and does not guess", () => {
  it("on a child exit code", async () => {
    const { w, deps } = world();
    w.childResult = () => ({ exitCode: 3 });
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /1.1\/bmad-create-story exited 3/);
    assert.ok(w.logs.at(-1)!.startsWith("STOP: "));
    assert.equal(w.commits.length, 0);
    assert.equal(w.saved!.current?.step, "create", "state keeps the unfinished step for --resume");
  });

  it("on a usage limit, printing the reset time", async () => {
    const { w, deps } = world();
    w.childResult = () => ({ exitCode: 1, usageLimit: "resets at 3pm" });
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /usage limit.*resets at 3pm/);
  });

  it("when the status is not the expected one, naming open review items", async () => {
    const { w, deps } = world({ "1.1": "review" });
    w.skipEffects = () => false;
    const orig = deps.runChild;
    deps.runChild = async (s, h) => {
      const r = await orig(s, h);
      w.status["1.1"] = "in-progress"; // the review left action items
      return r;
    };
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /review of Story 1.1 \(Title 1.1\) left action items open \(status in-progress/);
    assert.equal(out.finished.length, 0);
  });

  it("when a step changes nothing: one automatic resume, then stop", async () => {
    const a = world();
    let n = 0;
    a.w.skipEffects = (s) => s.step === "create" && n++ === 0; // the first call does nothing
    const ok = await runPipeline(OPTS, a.deps);
    assert.equal(ok.ok, true);
    assert.deepEqual([a.w.specs[0].resume, a.w.specs[1].resume, a.w.specs[1].step], [false, true, "create"]);
    assert.match(a.w.specs[1].prompt!, /without changing anything/);

    const b = world();
    b.w.skipEffects = () => true;
    const stop = await runPipeline(OPTS, b.deps);
    assert.match(stop.reason!, /changed nothing, even after a resume/);
    assert.equal(b.w.specs.length, 2);
  });

  it("an edit of a file that was already dirty counts as a change: no 'changed nothing' resume", async () => {
    const { w, deps } = world();
    w.skipEffects = () => true; // no status change either, so the run stops on the status, not on 'nothing changed'
    w.onChild = async () => w.editInPlace();
    const out = await runPipeline(OPTS, deps);
    assert.equal(w.specs.length, 1, "the child was not resumed with the 'you changed nothing' nudge");
    assert.match(out.reason!, /after create of Story 1.1 .* the status is backlog/);
  });

  it("a resumed step commits the files the dead run had already dirtied, and counts them as its change", async () => {
    // run 1: the child edits story-1.1.md and the machine dies (exit 143) before the step finishes
    const first = world({ "1.1": "ready-for-dev" }, { decisions: DECISIONS.replace("- Use A.", "- Pre-Coding Approval Gate: approved.") });
    first.w.childResult = () => ({ exitCode: 143 });
    first.w.onChild = async () => void first.w.dirty.add("partial-edit.md");
    const stopped = await runPipeline(OPTS, first.deps);
    assert.match(stopped.reason!, /exited 143/);
    assert.deepEqual(first.w.saved!.current?.dirtyBefore, ["unrelated.txt"], "the dirty list of the first start is kept");

    // new container: partial-edit.md is still dirty; the resumed child finishes the step
    const second = world({ "1.1": "ready-for-dev" }, { decisions: DECISIONS.replace("- Use A.", "- Pre-Coding Approval Gate: approved.") });
    second.w.dirty.add("partial-edit.md");
    const state = first.w.saved!;
    second.deps.loadState = async () => state;
    const out = await runPipeline({ ...OPTS, resume: true }, second.deps);
    assert.equal(out.ok, true);
    const devCommit = second.w.commits.find((c) => /, dev/.test(c.message));
    assert.ok(devCommit?.paths.includes("partial-edit.md"), `committed: ${JSON.stringify(devCommit?.paths)}`);
    assert.ok(!devCommit?.paths.includes("unrelated.txt"), "what was dirty before the step is still left alone");
  });

  it("when tests fail after dev, naming the fix attempt", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" }, { decisions: DECISIONS.replace("- Use A.", "- Pre-Coding Approval Gate: approved.") });
    w.childResult = (s) => (s.step === "dev" ? { exitCode: 0, fixAttempted: true } : { exitCode: 0 });
    w.checkResult = (k) => ({ pass: k !== "test", summary: "3 failed" });
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /tests fail after dev of Story 1.1.*and its one bmad-quick-dev fix: 3 failed/);
    assert.deepEqual(w.checks, ["test"]);
  });

  it("skips its own test run when the act script already passed them", async () => {
    const { w, deps } = world();
    await runPipeline(OPTS, deps);
    assert.ok(!w.checks.includes("test"));
  });

  it("repeats the tests itself when a fix was attempted, and goes on when they now pass", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" }, { decisions: DECISIONS.replace("- Use A.", "- Pre-Coding Approval Gate: approved.") });
    w.childResult = (s) => (s.step === "dev" ? { exitCode: 0, fixAttempted: true } : { exitCode: 0 });
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.deepEqual(w.checks, ["test", "lint", "build"]);
  });

  it("when lint or build fails after the last story", async () => {
    const { w, deps } = world();
    w.checkResult = (k) => ({ pass: k !== "build", summary: "TS2322" });
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /build fails after the last story: TS2322/);
    assert.deepEqual(w.checks, ["lint", "build"]);
  });

  it("when the story is not in sprint-status.yaml", async () => {
    const { deps } = world({});
    await assert.rejects(runPipeline(OPTS, deps), /missing from sprint-status/);
  });
});

describe("staging", () => {
  it("never stages the two files the owner keeps out", async () => {
    const { w, deps } = world();
    const orig = deps.runChild;
    deps.runChild = async (s, h) => {
      w.dirty.add(".batch-snapshot-epic10-create-story.json").add("scripts/x-oneoff.ts");
      return orig(s, h);
    };
    await runPipeline(OPTS, deps);
    const all = w.commits.flatMap((c) => c.paths);
    assert.ok(!all.some((p) => p.includes("snapshot") || p.endsWith("-oneoff.ts")));
  });
});

describe("answers", () => {
  const req = { requestId: "q1", childLabel: "1.1/bmad-create-story", toolName: "AskUserQuestion", rawInput: {}, createdAt: "", questions: [{ question: "Type?", header: "Type", options: [], multiSelect: false }] };
  const ans = { requestId: "q1", answers: { "Type?": "text" }, answeredAt: "" };

  it("writes a relayed answer to the story's section once, and lists it at the end", async () => {
    const { w, deps } = world();
    w.onChild = async (s, h) => {
      if (s.step === "create") {
        await h.onAnswered(req, ans);
        await h.onAnswered(req, ans); // a repeat changes nothing
      }
    };
    await runPipeline(OPTS, deps);
    const sec = parseDecisions(w.md!).sections.find((s) => s.heading === "Story 1.1")!;
    assert.equal(sec.lines.filter((l) => l.startsWith("### Relayed answer")).length, 1);
    assert.deepEqual(w.saved!.relayed, ["q1"]);
    assert.ok(w.logs.some((l) => l.includes("ANSWERS appended")) && w.logs.some((l) => l.includes("Type? -> text")));
    assert.ok(w.commits[0].paths.includes("decisions/b.md"), "the decisions file is committed with the step");
  });
});

describe("--resume", () => {
  it("continues the unfinished child with its saved session", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", current: { story: "1.1", step: "dev", label: "1.1/bmad-dev-story" } });
    await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(w.specs[0].resume, true);
    assert.equal(w.specs[0].step, "dev");
  });

  it("without saved state it starts from sprint-status.yaml, as a new session does", async () => {
    const { w, deps } = world({ "1.1": "review" });
    await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(w.specs[0].resume, false);
    assert.equal(w.specs[0].step, "review");
    assert.ok(w.logs.some((l) => l.includes("no saved state")));
  });

  it("a fresh run starts every child fresh", async () => {
    const { w, deps } = world();
    await runPipeline(OPTS, deps);
    assert.ok(w.specs.every((s) => !s.resume));
  });
});

const SRC_OK = { kind: "approve", source: "docs/rules.md#Rules" } as const;

describe("setup before the first dev", () => {
  it("runs once per run, before dev and not before create", async () => {
    const { w, deps } = world({ "1.1": "backlog", "1.2": "backlog" });
    w.gateAnswers = [{ kind: "approve", by: "owner" }, { kind: "approve", by: "owner" }];
    const order: string[] = [];
    deps.beforeDev = async () => (order.push(`setup@${w.specs.length}`), "done");
    await runPipeline({ ...OPTS, stories: ["1.1", "1.2"] }, deps);
    assert.deepEqual(order, ["setup@1"], "after create of the first story, once");
    assert.ok(w.logs.includes("STEP setup: done"));
  });
  it("stops the pipeline when setup fails", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" }, { decisions: DECISIONS.replace("- Use A.", "- Pre-Coding Approval Gate: approved.") });
    const { Stop } = await import("./pipeline-core.js");
    deps.beforeDev = async () => {
      throw new Stop("setup failed: no postgres");
    };
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /no postgres/);
    assert.equal(w.specs.length, 0);
  });
});

describe("the decider", () => {
  it("approves the gate with a source, and the approval is recorded as a delegate's", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = () => SRC_OK;
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.equal(w.gateAsks, 0, "the owner is not asked");
    assert.ok(gateGranted(w.md!, "1.1"));
    assert.ok(w.md!.includes("approved by delegate: decider") && w.md!.includes("Source: docs/rules.md#Rules"));
    assert.ok(w.logs.some((l) => l.startsWith("DELEGATED gate of Story 1.1 (Title 1.1)")));
    assert.equal(out.delegations, 1);
  });

  it("escalates to the owner with the decider's reason", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = () => ({ kind: "escalate", reason: "AC 3 conflicts with the epic" });
    await runPipeline(OPTS, deps);
    assert.deepEqual(w.gateNotes, ["AC 3 conflicts with the epic"]);
    assert.equal(w.gateAsks, 1);
  });

  it("stops when the decider changed a file at the gate", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = () => SRC_OK;
    w.deciderSideEffect = () => void w.dirty.add("story-1.1.md");
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /decider changed the working tree while deciding the gate of Story 1.1/);
  });

  it("stops when the decider edits a file that was already dirty (content hash)", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = () => SRC_OK;
    w.deciderSideEffect = () => w.editInPlace();
    assert.match((await runPipeline(OPTS, deps)).reason!, /changed the working tree/);
  });

  it("stops when the decider moves HEAD", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = () => SRC_OK;
    const orig = deps.commit;
    w.deciderSideEffect = () => void (w.dirty.add("x"), orig(["x"], "sneaky commit"));
    assert.match((await runPipeline(OPTS, deps)).reason!, /changed the working tree/);
  });

  it("stops when the decider changes the tree while the review child waits on a question", async () => {
    const { w, deps } = world();
    w.decider = (r) => (r.kind === "gate" ? SRC_OK : { kind: "answer", answers: { "Type?": "x" }, source: "docs/rules.md#Rules" });
    w.deciderSideEffect = (r) => r.kind === "review-question" && w.dirty.add("apps/web/sneaky.ts");
    const req = { requestId: "rq1", childLabel: "1.1/bmad-code-review", toolName: "AskUserQuestion", rawInput: {}, createdAt: "", questions: [{ question: "Type?", header: "T", options: [{ label: "x", description: "" }], multiSelect: false }] };
    w.onChild = async (s, h) => {
      if (s.step === "review") await h.decide!(req);
    };
    const out = await runPipeline(OPTS, deps);
    assert.match(out.reason!, /decider changed the working tree while deciding the review question of Story 1.1/);
    assert.equal(out.ok, false);
  });

  it("lets a review question through when the tree is untouched", async () => {
    const { w, deps } = world();
    w.decider = () => SRC_OK;
    const req = { requestId: "rq1", childLabel: "1.1/bmad-code-review", toolName: "AskUserQuestion", rawInput: {}, createdAt: "", questions: [] };
    let got = "";
    w.onChild = async (s, h) => {
      if (s.step === "review") got = (await h.decide!(req)).kind;
    };
    assert.equal((await runPipeline(OPTS, deps)).ok, true);
    assert.equal(got, "approve");
  });

  it("after a change request the owner confirms; the decider is not asked again", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = (r) => (w.deciderCalls.length === 1 ? { kind: "escalate", reason: "x" } : SRC_OK);
    w.gateAnswers = [{ kind: "change", text: "smaller", by: "owner" }, { kind: "approve", by: "owner" }];
    await runPipeline(OPTS, deps);
    assert.equal(w.deciderCalls.length, 1);
    assert.equal(w.gateAsks, 2);
  });

  it("goes to the owner once a story has used up its decider calls", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", deciderCalls: { "1.1": 4 } });
    w.decider = () => SRC_OK;
    await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(w.deciderCalls.length, 0);
    assert.match(w.gateNotes[0]!, /called 4 times/);
  });

  it("is offered to the review child only", async () => {
    const { w, deps } = world();
    w.decider = () => SRC_OK;
    const seen: Record<string, boolean> = {};
    w.onChild = async (s, h) => void (seen[s.step] = !!h.decide);
    const out = await runPipeline(OPTS, deps);
    assert.deepEqual(seen, { create: false, dev: false, review: true });
    assert.equal(out.ok, true);
  });

  it("names delegated answers that never reached the decisions file", async () => {
    const { w, deps } = world();
    w.decider = (r) =>
      r.kind === "gate"
        ? SRC_OK
        : { kind: "answer", answers: { "Type?": "x" }, source: "docs/rules.md#Rules" };
    const req = { requestId: "rq1", childLabel: "1.1/bmad-code-review", toolName: "AskUserQuestion", rawInput: {}, createdAt: "", questions: [{ question: "Type?", header: "T", options: [{ label: "x", description: "" }], multiSelect: false }] };
    w.onChild = async (s, h) => {
      if (s.step === "review") await h.decide!(req);
    };
    const out = await runPipeline(OPTS, deps);
    assert.deepEqual(out.unrecorded, ["rq1"]);
    assert.equal(out.delegations, 2);
  });

  it("a delegated answer that was written back is not unrecorded", async () => {
    const { w, deps } = world();
    w.decider = (r) => (r.kind === "gate" ? SRC_OK : { kind: "answer", answers: { "Type?": "x" }, source: "docs/rules.md#Rules" });
    const req = { requestId: "rq1", childLabel: "1.1/bmad-code-review", toolName: "AskUserQuestion", rawInput: {}, createdAt: "", questions: [{ question: "Type?", header: "T", options: [{ label: "x", description: "" }], multiSelect: false }] };
    w.onChild = async (s, h) => {
      if (s.step === "review") {
        await h.decide!(req);
        await h.onAnswered(req, { requestId: "rq1", answers: { "Type?": "x" }, answeredAt: "", answeredBy: "delegate: decider", source: "docs/rules.md#Rules" });
      }
    };
    const out = await runPipeline(OPTS, deps);
    assert.deepEqual(out.unrecorded, []);
    assert.ok(w.md!.includes("(delegate: decider)") && w.md!.includes("- Source: docs/rules.md#Rules"));
  });
});

describe("the gate is not delegated", () => {
  const NOT_DELEGATED = DECISIONS.replace("- Never merge. (owner)", "- Never merge. (owner)\n- The Pre-Coding Approval Gate is NOT delegated: ask the owner (owner, 2026-12-01).");

  it("never calls the decider and asks the owner without a decider note", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" }, { decisions: NOT_DELEGATED });
    w.decider = () => SRC_OK;
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.equal(w.deciderCalls.length, 0);
    assert.deepEqual(w.gateNotes, [undefined]);
  });

  it("still goes to the decider when the file does not say so", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.decider = () => SRC_OK;
    await runPipeline(OPTS, deps);
    assert.equal(w.deciderCalls.length, 1);
  });
});

describe("the gate approval survives a restart", () => {
  it("is kept in the pipeline state, and a resume does not ask again even if the decisions file lost it", async () => {
    const first = world({ "1.1": "ready-for-dev" });
    first.w.gateAnswers = [{ kind: "approve", by: "owner" }];
    first.w.childResult = (s) => (s.step === "dev" ? { exitCode: 1 } : { exitCode: 0, testsPassed: true });
    await runPipeline(OPTS, first.deps);
    assert.deepEqual(first.w.saved!.gateApproved, ["1.1"]);

    // a new container: the status is still ready-for-dev, the decisions file has no gate line, the state file is there
    const second = world({ "1.1": "ready-for-dev" });
    const state = first.w.saved!;
    second.deps.loadState = async () => state;
    await runPipeline({ ...OPTS, resume: true }, second.deps);
    assert.equal(second.w.gateAsks, 0);
    assert.equal(second.w.specs[0].step, "dev");
  });

  it("commits the decisions file with the gate step even when it was dirty before", async () => {
    const { w, deps } = world({ "1.1": "ready-for-dev" });
    w.dirty.add("decisions/b.md");
    deps.decisions!.file = "decisions/b.md";
    await runPipeline(OPTS, deps);
    const gateCommit = w.commits.find((c) => /, gate/.test(c.message));
    assert.ok(gateCommit?.paths.includes("decisions/b.md"));
  });
});

describe("slice guard (root-consultant-spec.md, section 2)", () => {
  const SLICE = { id: "S1", hash: "a".repeat(64), stories: ["1.1", "1.2"] };
  const ART = "_bmad-output/implementation-artifacts";
  const run = (deps: Deps, extra: Partial<Parameters<typeof runPipeline>[0]> = {}) => runPipeline({ ...OPTS, slice: SLICE, ...extra }, deps);

  it("storyIdOfPath reads story files under implementation-artifacts only", () => {
    assert.equal(storyIdOfPath(`${ART}/11-4-slug.md`), "11.4");
    assert.equal(storyIdOfPath(`${ART}/3-6h-slug.md`), "3.6h");
    assert.equal(storyIdOfPath(`${ART}/0-i7a-slug.md`), "0.i7a");
    assert.equal(storyIdOfPath(`${ART}/2026-12-04-notes.md`), undefined);
    assert.equal(storyIdOfPath(`${ART}/sprint-status.yaml`), undefined);
    assert.equal(storyIdOfPath("docs/11-4-slug.md"), undefined);
  });

  it("outsideTouched ignores slice stories and accepted ids, reports new, changed and removed rows", () => {
    const base = { "1.1": "backlog", "2.1": "backlog", "2.2": "done" };
    const rows = { "1.1": "ready-for-dev", "1.2": "backlog", "2.1": "ready-for-dev", "9.9": "backlog", "7.7": "backlog" };
    const got = outsideTouched(["1.1", "1.2"], base, rows, [`${ART}/8-8-x.md`], ["7.7"]);
    assert.deepEqual(got.map((t) => t.id).sort(), ["2.1", "2.2", "8.8", "9.9"]);
  });

  it("refuses a story outside the slice before any child starts", async () => {
    const { w, deps } = world({ "1.1": "backlog", "3.3": "backlog" });
    const out = await run(deps, { stories: ["1.1", "3.3"] });
    assert.equal(out.ok, false);
    assert.match(out.reason!, /REFUSED: Story 3\.3 is not in slice S1/);
    assert.equal(w.specs.length, 0);
  });

  it("refuses to run without a way to see new rows", async () => {
    const { w, deps } = world();
    delete (deps as { sprintRows?: unknown }).sprintRows;
    const out = await run(deps);
    assert.match(out.reason!, /needs Deps\.sprintRows/);
    assert.equal(w.specs.length, 0);
  });

  it("stores the slice and the rows in the state, and a clean run finishes", async () => {
    const { w, deps } = world();
    const out = await run(deps);
    assert.equal(out.ok, true);
    assert.deepEqual(w.saved?.slice, { id: "S1", hash: SLICE.hash });
    assert.equal(w.saved?.sliceRows?.["1.1"], "done");
  });

  it("a story of the slice that is not in this batch is not a hold", async () => {
    const { w, deps } = world({ "1.1": "backlog", "1.2": "backlog" });
    w.onChild = async () => void (w.status["1.2"] = "ready-for-dev");
    const out = await run(deps);
    assert.equal(out.ok, true);
  });

  it("a resume with another manifest hash is refused, the scope changed mid-run", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: "b".repeat(64) } });
    const out = await run(deps, { resume: true });
    assert.match(out.reason!, /manifest entry of slice S1 changed/);
    assert.equal(w.specs.length, 0);
  });

  it("a resume for another slice, or without --slice, is refused", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: SLICE.hash } });
    assert.match((await run(deps, { resume: true, slice: { ...SLICE, id: "S2" } })).reason!, /started for slice S1, not S2/);
    assert.match((await runPipeline({ ...OPTS, resume: true }, deps)).reason!, /resume it with --slice S1/);
    assert.equal(w.specs.length, 0);
  });

  it("--accept-held without --slice is refused", async () => {
    const { deps } = world();
    assert.match((await runPipeline({ ...OPTS, acceptHeld: ["9.9"] }, deps)).reason!, /only applies to a run with --slice/);
  });

  it("a new row outside the slice holds the step: nothing committed, not added, state says held", async () => {
    const { w, deps } = world();
    w.onChild = async (s) => void (s.step === "create" && (w.status["9.9"] = "backlog"));
    const out = await run(deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /^HOLD: Story 1\.1.*create: Story 9\.9 \(new row "backlog"/);
    assert.match(out.reason!, /--accept-held 9\.9/);
    assert.equal(w.commits.length, 0);
    assert.deepEqual(w.specs.map((s) => s.story), ["1.1"]);
    assert.equal(w.saved?.current?.held, true);
    assert.ok(w.logs.some((l) => l.startsWith("STOP: HOLD:")));
  });

  it("a story file of another story in the step's changes holds it", async () => {
    const { w, deps } = world();
    w.onChild = async (s) => void (s.step === "create" && w.dirty.add(`${ART}/9-9-other.md`));
    const out = await run(deps);
    assert.match(out.reason!, /HOLD:.*Story 9\.9 \(story file/);
  });

  it("a changed row of another story holds it", async () => {
    const { w, deps } = world({ "1.1": "backlog", "2.1": "backlog" });
    w.onChild = async (s) => void (s.step === "create" && (w.status["2.1"] = "ready-for-dev"));
    const out = await run(deps);
    assert.match(out.reason!, /Story 2\.1 \(row changed "backlog" -> "ready-for-dev"/);
  });

  it("after a HOLD, a resume with the row reverted does not run the child again and finishes", async () => {
    const { w, deps } = world();
    w.onChild = async (s) => void (s.step === "create" && (w.status["9.9"] = "backlog"));
    await run(deps);
    delete w.status["9.9"];
    w.onChild = async () => {};
    const out = await run(deps, { resume: true });
    assert.equal(out.ok, true);
    assert.deepEqual(w.specs.filter((s) => !s.step.startsWith("slice")).map((s) => `${s.step}${s.resume ? "+r" : ""}`), ["create", "dev", "review"]);
    assert.ok(w.commits.some((c) => /create/.test(c.message)));
  });

  it("after a HOLD, a resume that leaves the row still holds", async () => {
    const { w, deps } = world();
    w.onChild = async (s) => void (s.step === "create" && (w.status["9.9"] = "backlog"));
    await run(deps);
    const out = await run(deps, { resume: true });
    assert.match(out.reason!, /^HOLD:/);
    assert.equal(w.specs.length, 1);
  });

  it("--accept-held lets the step commit the row, is remembered, and the story is still never built", async () => {
    const { w, deps } = world();
    w.onChild = async (s) => void (s.step === "create" && (w.status["9.9"] = "backlog"));
    await run(deps);
    w.onChild = async () => {};
    const out = await run(deps, { resume: true, acceptHeld: ["9.9"] });
    assert.equal(out.ok, true);
    assert.deepEqual(w.saved?.heldAccepted, ["9.9"]);
    assert.ok(w.specs.every((s) => s.story === "1.1" || s.step.startsWith("slice")));
    // a later resume need not repeat the flag
    const again = await run(deps, { resume: true });
    assert.deepEqual(again.ok, true);
  });

  it("a dev test run is repeated after a HOLD resume, the child's own result is not known", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    w.onChild = async () => void (w.status["9.9"] = "backlog");
    await run(deps);
    w.onChild = async () => {};
    await run(deps, { resume: true, acceptHeld: ["9.9"] });
    assert.ok(w.checks.includes("test"));
    assert.deepEqual(w.specs.filter((s) => !s.step.startsWith("slice")).map((s) => s.step), ["dev", "review"]);
  });
  it("records HEAD at the start of each story and before its dev step", async () => {
    const { w, deps } = world();
    await run(deps);
    const h = w.saved!.heads!["1.1"];
    assert.equal(typeof h.start, "string");
    assert.ok(Number(h.beforeDev) > Number(h.start), "create and gate commits come between the start and the dev step");
  });

  it("appends one ledger entry per finished story and commits it alone", async () => {
    const { w, deps } = world();
    w.changedFiles = [
      { path: "packages/database/migrations/0042_x.sql", status: "A" },
      { path: "apps/web/src/a.ts", status: "M" },
    ];
    await run(deps);
    const ledger = w.files.get(ledgerPath("S1"))!;
    assert.match(ledger, /^# Ledger of slice S1/);
    assert.match(ledger, /## Story 1\.1: Title 1\.1/);
    assert.match(ledger, /Added: packages\/database\/migrations\/0042_x\.sql/);
    assert.match(ledger, /Shared surfaces touched: database migrations/);
    const c = w.commits.find((x) => /ledger/.test(x.message))!;
    assert.deepEqual(c.paths, [ledgerPath("S1")]);
    assert.match(c.message, /ledger/);
    assert.ok(w.logs.some((l) => l.startsWith("LEDGER Story 1.1")));
  });

  it("a run that died before the ledger commit adds the entry on resume, once", async () => {
    const { w, deps } = world({ "1.1": "done" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: SLICE.hash }, heads: { "1.1": { start: "0" } } });
    await run(deps, { resume: true });
    await run(deps, { resume: true });
    assert.equal((w.files.get(ledgerPath("S1"))!.match(/## Story 1\.1:/g) ?? []).length, 1);
    assert.equal(w.commits.filter((c) => /ledger/.test(c.message)).length, 1);
  });

  it("a story that was already done and has no recorded start gets no entry", async () => {
    const { w, deps } = world({ "1.1": "done" });
    await run(deps);
    assert.equal(w.files.has(ledgerPath("S1")), false);
  });

  it("without a slice there is no ledger", async () => {
    const { w, deps } = world();
    await runPipeline(OPTS, deps);
    assert.equal(w.files.size, 0);
  });
  describe("usage file", () => {
    const FILE = usagePath("S1");
    const withUsage = (w: ReturnType<typeof world>["w"], deps: Deps) => {
      let writes = 0;
      deps.writeUsage = async () => {
        w.files.set(FILE, `write ${++writes}`);
        w.dirty.add(FILE);
        return FILE;
      };
    };
    const usageCommits = (w: ReturnType<typeof world>["w"]) => w.commits.filter((c) => /slice S1, usage$/.test(c.message));

    it("is committed alone after each story and before DONE", async () => {
      const { w, deps } = world({ "1.1": "backlog" });
      withUsage(w, deps);
      const out = await run(deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      assert.ok(usageCommits(w).length >= 2);
      for (const c of usageCommits(w)) assert.deepEqual(c.paths, [FILE]);
      const done = w.logs.findIndex((l) => l.startsWith("DONE:"));
      assert.ok(w.logs.slice(0, done).some((l) => l === `USAGE slice S1: written to ${FILE}`));
    });

    it("is committed when the run stops, and the resumed step does not take that commit as its own change", async () => {
      const { w, deps } = world({ "1.1": "ready-for-dev" }, { decisions: null });
      withUsage(w, deps);
      w.childResult = () => ({ exitCode: 1 });
      const out = await run(deps);
      assert.equal(out.ok, false);
      assert.equal(usageCommits(w).length, 1);
      assert.equal(w.saved!.current!.headBefore, String(w.committedHead()));
    });

    it("a write that fails does not fail the run", async () => {
      const { w, deps } = world({ "1.1": "backlog" });
      deps.writeUsage = async () => {
        throw new Error("disk full");
      };
      const out = await run(deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      assert.ok(w.logs.some((l) => l === "USAGE slice S1: not recorded (disk full)"));
    });

    it("without a slice nothing is written", async () => {
      const { w, deps } = world({ "1.1": "backlog" });
      withUsage(w, deps);
      await runPipeline(OPTS, deps);
      assert.equal(w.files.has(FILE), false);
    });
  });

  describe("end-of-slice review", () => {
    const sliceSpecs = (w: ReturnType<typeof world>["w"]) => w.specs.filter((x) => x.step.startsWith("slice"));
    const labels = (w: ReturnType<typeof world>["w"]) => sliceSpecs(w).map((x) => `${x.step}:${x.label}${x.resume ? "+r" : ""}`);

    it("a clean review is one fresh child over the whole branch, committed with its review file", async () => {
      const { w, deps } = world();
      const out = await run(deps);
      assert.equal(out.ok, true);
      assert.deepEqual(labels(w), ["slice-review:S1/review1"]);
      const spec = sliceSpecs(w)[0];
      assert.equal(spec.story, "S1");
      assert.equal(spec.skill, "bmad-code-review");
      assert.match(spec.prompt!, /git diff origin\/master\.\.\.HEAD/);
      assert.match(spec.prompt!, /Story 1\.1: Title 1\.1/);
      assert.deepEqual(w.commits.at(-1)!.paths, [reviewPath("S1", 1)]);
      assert.deepEqual(w.saved!.sliceReview!.done, ["review1"]);
      assert.ok(w.logs.includes("SLICE REVIEW S1: review 1 -> clean"));
      // lint and build ran before the review
      assert.ok(w.checks.indexOf("build") >= 0);
    });

    it("patches get one fix round and a second fresh review (a slice of several stories)", async () => {
      const { w, deps } = world({ "1.1": "done", "1.2": "done" });
      w.sliceResults = ["patches", "clean"];
      const out = await run(deps, { stories: ["1.1", "1.2"] });
      assert.equal(out.ok, true);
      assert.deepEqual(labels(w), ["slice-review:S1/review1", "slice-fix:S1/fix", "slice-review:S1/review2"]);
      assert.equal(sliceSpecs(w)[1].skill, "bmad-quick-dev");
      assert.match(sliceSpecs(w)[1].prompt!, /S1-review-1\.md/);
      assert.match(sliceSpecs(w)[2].prompt!, /WHOLE diff/);
      assert.ok(w.checks.includes("test"), "tests run after the fix round");
      assert.ok(w.commits.some((c) => /slice S1, fix/.test(c.message) && c.paths.includes("apps/x/fixed.ts")));
    });

    it("a slice of one story gets review 1 and the fix round, and no second review", async () => {
      const { w, deps } = world();
      w.sliceResults = ["patches", "patches"];
      const out = await run(deps);
      assert.equal(out.ok, true);
      assert.deepEqual(labels(w), ["slice-review:S1/review1", "slice-fix:S1/fix"]);
      assert.ok(w.checks.includes("test"), "tests still run after the fix round");
      assert.ok(w.logs.some((l) => /SLICE REVIEW S1: single-story slice, no second review/.test(l)));
      assert.deepEqual(w.saved!.sliceReview!.done, ["review1", "fix"]);
    });

    it("a slice of one story still stops for a decision, and a clean review 1 ends it", async () => {
      const a = world();
      a.w.sliceResults = ["decisions-needed"];
      const out = await run(a.deps);
      assert.equal(out.ok, false);
      assert.deepEqual(labels(a.w), ["slice-review:S1/review1"]);
      const b = world();
      assert.equal((await run(b.deps)).ok, true);
      assert.deepEqual(labels(b.w), ["slice-review:S1/review1"]);
    });

    it("a slice of one story that was resumed after its fix round also ends without review 2", async () => {
      const { w, deps } = world({ "1.1": "done" });
      w.files.set(reviewPath("S1", 1), "Result: patches\n");
      await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: SLICE.hash }, sliceReview: { done: ["review1", "fix"] } });
      const out = await run(deps, { resume: true });
      assert.equal(out.ok, true);
      assert.deepEqual(labels(w), []);
    });

    it("open items after the fix round stop the run: there is no third round", async () => {
      const { w, deps } = world({ "1.1": "done", "1.2": "done" });
      w.sliceResults = ["patches", "patches"];
      const out = await run(deps, { stories: ["1.1", "1.2"] });
      assert.equal(out.ok, false);
      assert.match(out.reason!, /still has open items after its fix round \(patches\).*S1-review-2\.md.*no third round/);
      assert.equal(sliceSpecs(w).length, 3);
    });

    it("a decision-needed result goes to the owner before any fix", async () => {
      const { w, deps } = world();
      w.sliceResults = ["decisions-needed"];
      const out = await run(deps);
      assert.match(out.reason!, /decisions only the owner can take: .*S1-review-1\.md/);
      assert.deepEqual(labels(w), ["slice-review:S1/review1"]);
    });

    it("a review without a Result line stops", async () => {
      const { w, deps } = world();
      w.sliceResults = ["unsure"];
      const out = await run(deps);
      assert.match(out.reason!, /wrote no Result line as the last line of .*S1-review-1\.md; resume to let the same child finish it/);
      assert.deepEqual(w.saved!.sliceReview!.done, [], "the phase is not marked done, so a resume runs the child again");
      assert.ok(!w.commits.some((c) => /slice S1, review1/.test(c.message)));
    });

    it("a review that changes code stops, and commits nothing", async () => {
      const { w, deps } = world();
      w.onChild = async (sp) => void (sp.step === "slice-review" && w.dirty.add("apps/web/src/sneaky.ts"));
      const out = await run(deps);
      assert.match(out.reason!, /changed apps\/web\/src\/sneaky\.ts; a review child writes only its review file/);
      assert.equal(w.commits.filter((c) => /slice S1/.test(c.message)).length, 0);
    });

    it("a fix round that changes nothing, or breaks the tests, stops", async () => {
      const a = world();
      a.w.sliceResults = ["patches"];
      a.w.skipEffects = (sp) => sp.step === "slice-fix";
      assert.match((await run(a.deps)).reason!, /S1\/fix changed nothing/);

      const b = world();
      b.w.sliceResults = ["patches"];
      b.w.checkResult = (k) => (k === "test" ? { pass: false, summary: "2 failed" } : { pass: true, summary: "" });
      assert.match((await run(b.deps)).reason!, /tests fail after the slice fix round of S1: 2 failed/);
    });

    it("a fix round that touches another story's row is a HOLD", async () => {
      const { w, deps } = world();
      w.sliceResults = ["patches"];
      w.onChild = async (sp) => void (sp.step === "slice-fix" && (w.status["9.9"] = "backlog"));
      const out = await run(deps);
      assert.match(out.reason!, /^HOLD: slice S1, fix: Story 9\.9/);
      assert.ok(!w.commits.some((c) => /slice S1, fix/.test(c.message)));
    });

    it("after the owner records the decisions and edits the Result line, a resume goes on without repeating review 1", async () => {
      const { w, deps } = world({ "1.1": "done", "1.2": "done" });
      w.sliceResults = ["decisions-needed"];
      await run(deps, { stories: ["1.1", "1.2"] });
      w.files.set(reviewPath("S1", 1), "Result: patches\n"); // the owner's edit
      w.dirty.add(reviewPath("S1", 1));
      w.sliceResults = ["patches", "clean"];
      const out = await run(deps, { resume: true, stories: ["1.1", "1.2"] });
      assert.equal(out.ok, true);
      assert.deepEqual(labels(w), ["slice-review:S1/review1", "slice-fix:S1/fix", "slice-review:S1/review2"]);
    });

    it("a review child that died is resumed with its session and a continue prompt, not the derived one", async () => {
      const { w, deps } = world({ "1.1": "done" });
      await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: SLICE.hash }, sliceReview: { done: [], running: "review1", dirtyBefore: [] } });
      await run(deps, { resume: true });
      const sp = sliceSpecs(w)[0];
      assert.equal(sp.resume, true);
      assert.match(sp.prompt!, /interrupted.*Continue the same task/);
    });

    it("--no-slice-review skips it, and a run that stopped earlier never gets there", async () => {
      const a = world();
      const out = await run(a.deps, { noSliceReview: true });
      assert.equal(out.ok, true);
      assert.equal(sliceSpecs(a.w).length, 0);
      assert.ok(a.w.logs.some((l) => /skipped \(--no-slice-review\)/.test(l)));

      const b = world();
      b.w.childResult = () => ({ exitCode: 1 });
      await run(b.deps);
      assert.equal(sliceSpecs(b.w).length, 0);
    });
  });
  describe("after the independent review of 2026-12-04", () => {
    const sliceSpecs = (w: ReturnType<typeof world>["w"]) => w.specs.filter((x) => x.step.startsWith("slice"));

    it("a stale review file with Result: clean does not pass a review that wrote nothing", async () => {
      const { w, deps } = world();
      w.files.set(reviewPath("S1", 1), "old\nResult: clean\n"); // committed by an earlier batch of the same slice
      w.skipEffects = (sp) => sp.step === "slice-review";
      const out = await run(deps);
      assert.equal(out.ok, false);
      assert.match(out.reason!, /wrote no .*S1-review-1\.md/);
    });

    it("a review child that commits by itself stops", async () => {
      const { w, deps } = world();
      w.onChild = async (sp) => {
        if (sp.step === "slice-review") {
          w.dirty.add("apps/x/y.ts");
          await deps.commit(["apps/x/y.ts"], "sneaky");
        }
      };
      assert.match((await run(deps)).reason!, /made a commit; a review child leaves its work uncommitted/);
    });

    it("a start without --resume over saved slice state is refused, and keeps the state", async () => {
      const { w, deps } = world();
      await run(deps);
      const before = structuredClone(w.saved);
      const out = await run(deps);
      assert.match(out.reason!, /already has saved state \(slice S1\); use --resume, or a new batch name/);
      assert.deepEqual(w.saved, before);
    });

    it("a held step whose status was reverted with the row runs its child again", async () => {
      const { w, deps } = world();
      w.onChild = async (s) => void (s.step === "create" && (w.status["9.9"] = "backlog"));
      await run(deps);
      delete w.status["9.9"];
      w.status["1.1"] = "backlog"; // git checkout of the whole file took this story's row back too
      w.onChild = async () => {};
      const out = await run(deps, { resume: true });
      assert.equal(out.ok, true);
      assert.equal(w.specs.filter((s) => s.step === "create").length, 2);
      assert.equal(w.specs.filter((s) => s.step === "create")[1].resume, true);
      assert.ok(w.logs.some((l) => /held create no longer has status ready-for-dev; running the child again/.test(l)));
    });

    it("once a hold is released, a failing test is the child's to fix: the next resume runs the dev child again", async () => {
      const { w, deps } = world({ "1.1": "in-progress" });
      w.onChild = async () => void (w.status["9.9"] = "backlog");
      await run(deps);
      w.onChild = async () => {};
      w.checkResult = (k) => (k === "test" ? { pass: false, summary: "1 failed" } : { pass: true, summary: "" });
      w.childResult = () => ({ exitCode: 0, testsPassed: false });
      assert.match((await run(deps, { resume: true, acceptHeld: ["9.9"] })).reason!, /tests fail after dev/);
      assert.equal(w.saved!.current!.held, undefined);
      const n = w.specs.length;
      w.checkResult = () => ({ pass: true, summary: "" });
      await run(deps, { resume: true });
      assert.equal(w.specs.slice(n)[0].step, "dev");
    });

    it("master merged into the branch between steps is not a hold", async () => {
      const { w, deps } = world({ "1.1": "backlog", "1.2": "backlog", "2.1": "backlog" });
      w.gateAnswers = [{ kind: "approve", by: "owner" }, { kind: "approve", by: "owner" }];
      const read = deps.readStory;
      let merged = false;
      deps.readStory = async (id) => {
        if (id === "1.2" && !merged) {
          merged = true;
          w.status["2.1"] = "done"; // a merge brought another slice's progress
        }
        return read(id);
      };
      const out = await runPipeline({ ...OPTS, stories: ["1.1", "1.2"], slice: { ...SLICE, stories: ["1.1", "1.2"] } }, deps);
      assert.equal(out.ok, true, out.reason);
    });

    it("a story file already dirty before the step is not a hold; one that became dirty in it is", async () => {
      const { w, deps } = world();
      w.dirty.add(`${ART}/9-9-other.md`);
      assert.equal((await run(deps)).ok, true);
      const b = world();
      b.w.onChild = async (s) => void (s.step === "create" && b.w.dirty.add(`${ART}/9-9-other.md`));
      assert.match((await run(b.deps)).reason!, /Story 9\.9 \(story file/);
    });

    it("a slice-phase HOLD does not run the child again after --accept-held", async () => {
      const { w, deps } = world();
      w.sliceResults = ["patches"];
      w.onChild = async (sp) => void (sp.step === "slice-fix" && (w.status["9.9"] = "backlog"));
      await run(deps);
      const fixes = () => w.specs.filter((s) => s.step === "slice-fix").length;
      assert.equal(fixes(), 1);
      w.onChild = async () => {};
      w.sliceResults = ["patches", "clean"];
      const out = await run(deps, { resume: true, acceptHeld: ["9.9"] });
      assert.equal(out.ok, true);
      assert.equal(fixes(), 1, "the fix child had finished");
      assert.ok(w.commits.some((c) => /slice S1, fix/.test(c.message)));
    });

    it("the owner's edit of a review file is committed with the next phase", async () => {
      const { w, deps } = world();
      w.sliceResults = ["decisions-needed"];
      await run(deps);
      w.files.set(reviewPath("S1", 1), "Result: patches\n");
      w.dirty.add(reviewPath("S1", 1));
      w.sliceResults = ["patches", "clean"];
      await run(deps, { resume: true });
      assert.ok(w.commits.some((c) => /slice S1, fix/.test(c.message) && c.paths.includes(reviewPath("S1", 1))));
    });

    it("a resumed slice phase keeps the dirty list of its first start", async () => {
      const { w, deps } = world({ "1.1": "done" });
      w.files.set(reviewPath("S1", 1), "Result: patches\n");
      await deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: SLICE.hash }, sliceReview: { done: ["review1"], running: "fix", dirtyBefore: ["unrelated.txt"] } });
      w.dirty.add("apps/x/dead-run.ts"); // the dead run's partial edit of the fix child
      w.sliceResults = ["patches", "clean"];
      await run(deps, { resume: true });
      const fix = w.commits.find((c) => /slice S1, fix/.test(c.message))!;
      assert.ok(fix.paths.includes("apps/x/dead-run.ts") && !fix.paths.includes("unrelated.txt"));
    });

    it("the slice review also runs when this session only did the last steps of the stories", async () => {
      const { w, deps } = world({ "1.1": "review" });
      const out = await run(deps);
      assert.equal(out.ok, true);
      assert.equal(sliceSpecs(w).length, 1);
    });

    it("never stages the files of NEVER_STAGE in a slice phase", async () => {
      const { w, deps } = world();
      w.onChild = async (sp) => void (sp.step === "slice-review" && w.dirty.add("x/.batch-snapshot-epic10-create-story.json"));
      const out = await run(deps);
      assert.equal(out.ok, true, "a file the pipeline never stages is not a change of the reviewer");
      assert.ok(w.commits.every((c) => !c.paths.some((p) => /batch-snapshot/.test(p))));
    });

    it("the ledger range runs from the story's start to HEAD, and a resume keeps the recorded start", async () => {
      const a = world();
      await run(a.deps);
      const h = a.w.saved!.heads!["1.1"];
      assert.deepEqual(a.w.changedCalls[0][0], h.start);
      assert.match(a.w.files.get(ledgerPath("S1"))!, new RegExp(`\\\`${h.start.slice(0, 9)}\\.\\.`));
      const b = world({ "1.1": "in-progress" });
      await b.deps.saveState({ batch: "b", stories: ["1.1"], done: {}, relayed: [], startedAt: "x", slice: { id: "S1", hash: SLICE.hash }, heads: { "1.1": { start: "recorded-start", beforeDev: "recorded-dev" } } });
      await run(b.deps, { resume: true });
      assert.deepEqual(b.w.saved!.heads!["1.1"], { start: "recorded-start", beforeDev: "recorded-dev" });
      assert.equal(b.w.changedCalls[0][0], "recorded-start");
    });
  });
});

describe("the follow-up round (root-consultant-spec.md, 11.1)", () => {
  const steps = (w: ReturnType<typeof world>["w"]) => w.specs.map((s) => s.step);

  it("a review that leaves patches is followed by one dev-story follow-up and a second, fresh review", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 0];
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup", "review2"]);
    const [, , , fu, r2] = w.specs;
    assert.equal(fu.skill, "bmad-dev-story");
    assert.equal(fu.label, "1.1/followup");
    assert.equal(fu.resume, false);
    assert.match(fu.prompt!, /^\/bmad-dev-story 1\.1\n/);
    assert.match(fu.prompt!, /2 unchecked/);
    assert.match(fu.prompt!, /same cause/, "the follow-up fixes the class of each finding");
    const dev = w.specs.find((x) => x.step === "dev")!;
    assert.match(dev.prompt!, /^\/bmad-dev-story 1\.1\n/, "a fresh dev child gets the dev prompt with the reconcile line");
    assert.match(dev.prompt!, /reconcile the story file/);
    assert.equal(r2.skill, "bmad-code-review");
    assert.equal(r2.label, "1.1/bmad-code-review-2");
    assert.match(r2.prompt!, /^\/bmad-code-review 1\.1\n/);
    assert.match(r2.prompt!, /WHOLE story diff/);
    // the whole story diff starts at the commit before dev, recorded without any slice
    const beforeDev = w.saved!.heads!["1.1"].beforeDev;
    assert.ok(beforeDev !== undefined);
    assert.ok(r2.prompt!.includes(`git diff ${beforeDev}..HEAD`));
    const msgs = w.commits.map((c) => c.message);
    assert.ok(msgs.some((m) => /review \(2 patch item\(s\) left for the follow-up round\)/.test(m)), msgs.join("\n"));
    assert.ok(msgs.some((m) => /, followup$/.test(m)));
    assert.ok(msgs.some((m) => /, review2$/.test(m)));
    assert.deepEqual(w.saved!.done["1.1"], ["create", "gate", "dev", "review", "followup", "review2"]);
    assert.ok(w.checks.includes("test"), "the engine repeats the tests after the follow-up (it did not go through the act script)");
    assert.equal(w.status["1.1"], "done");
  });

  it("a clean review has no follow-up", async () => {
    const { w, deps } = world();
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.deepEqual(steps(w), ["create", "dev", "review"]);
  });

  it("the review's questions and the second review's go to the decider alike", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [1, 0];
    w.decider = () => ({ kind: "escalate", reason: "x" });
    w.onChild = async (s, h) => {
      if (s.step === "review2") {
        const d = await h.decide!({ requestId: "q2", childLabel: s.label, toolName: "AskUserQuestion", questions: [], rawInput: {}, createdAt: "t" } as never);
        assert.equal(d.kind, "escalate");
      }
    };
    await runPipeline(OPTS, deps);
    const reviewQs = w.deciderCalls.filter((c) => c.kind === "review-question");
    assert.equal(reviewQs.length, 1);
  });

  it("an open decision stops the review as before: no patch is fixed while one is open", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2];
    w.decisionsLeft["1.1"] = 1;
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /left action items open.*1 decision\(s\) are still open/);
    assert.deepEqual(steps(w), ["create", "dev", "review"]);
  });

  it("in-progress with no patch item (an unresolved issue) stops as before", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [];
    w.skipEffects = () => false;
    w.onChild = async (s) => {
      if (s.step === "review") w.decisionsLeft["1.1"] = 0;
    };
    // the review sets in-progress only through leaves/decisions; script it directly
    const orig = deps.runChild;
    deps.runChild = async (spec, hooks) => {
      const r = await orig(spec, hooks);
      if (spec.step === "review") w.status["1.1"] = "in-progress";
      return r;
    };
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /left action items open \(status in-progress, expected done/);
    assert.ok(!steps(w).includes("followup"));
  });

  it("the follow-up leaving an item unchecked stops: there is no second follow-up", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2];
    w.followupLeaves = 1;
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /follow-up round of Story 1\.1.*left 1 review item\(s\) unchecked/);
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup"]);
  });

  it("a second review that leaves items stops with the follow-up rule, and no third round runs", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 1];
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /still has open items after its follow-up round/);
    assert.match(out.reason!, /resume with --extra-followup 1\.1/, "the stop says how the owner lets one more round run");
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup", "review2"]);
  });

  it("failing tests after the follow-up stop the story before its commit", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [1];
    w.checkResult = (k) => (k === "test" ? { pass: false, summary: "2 failed" } : { pass: true, summary: "" });
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /tests fail after followup of Story 1\.1.*2 failed/);
    assert.ok(!w.commits.some((c) => /, followup$/.test(c.message)));
  });

  it("a restart after the first review's commit goes to the follow-up, not back to dev", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    w.patches["1.1"] = 3;
    await deps.saveState({ batch: "b", stories: ["1.1"], done: { "1.1": ["create", "gate", "dev", "review"] }, relayed: [], delegated: [], deciderCalls: {}, gateApproved: ["1.1"], heads: { "1.1": { start: "s", beforeDev: "d0" } }, startedAt: "t" });
    const out = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["followup", "review2"]);
    assert.equal(w.specs[0].resume, false);
    assert.ok(w.specs[1].prompt!.includes("git diff d0..HEAD"));
  });

  it("a restart after the follow-up's commit goes to the second review", async () => {
    const { w, deps } = world({ "1.1": "review" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: { "1.1": ["create", "gate", "dev", "review", "followup"] }, relayed: [], delegated: [], deciderCalls: {}, gateApproved: ["1.1"], startedAt: "t" });
    const out = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(out.ok, true);
    assert.deepEqual(steps(w), ["review2"]);
  });

  it("a restart in the middle of the follow-up resumes that child, with no new prompt", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    w.patches["1.1"] = 2;
    await deps.saveState({
      batch: "b", stories: ["1.1"], done: { "1.1": ["create", "gate", "dev", "review"] }, relayed: [], delegated: [], deciderCalls: {}, gateApproved: ["1.1"],
      current: { story: "1.1", step: "followup", label: "1.1/followup", dirtyBefore: ["unrelated.txt"] }, startedAt: "t",
    });
    const out = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(w.specs[0].step, "followup");
    assert.equal(w.specs[0].resume, true);
    assert.equal(w.specs[0].prompt, undefined);
  });

  it("an in-progress story whose follow-up is already spent is not sent back to dev", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    await deps.saveState({ batch: "b", stories: ["1.1"], done: { "1.1": ["create", "gate", "dev", "review", "followup"] }, relayed: [], delegated: [], deciderCalls: {}, gateApproved: ["1.1"], startedAt: "t" });
    const out = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /still has open items after its follow-up round/);
    assert.equal(w.specs.length, 0);
  });

  it("with a slice the follow-up and second review are guarded and listed in one ledger entry", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [1, 0];
    const guard = { id: "S", hash: "h".repeat(64), stories: ["1.1"] };
    const out = await runPipeline({ ...OPTS, slice: guard, noSliceReview: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup", "review2"]);
    assert.equal((w.files.get(ledgerPath("S")) ?? "").split("Story 1.1").length - 1 >= 1, true);
  });

  it("a story row of another story changed by the follow-up is held, like any step", async () => {
    const { w, deps } = world({ "1.1": "backlog", "2.2": "backlog" });
    w.reviewLeaves = [1, 0];
    const guard = { id: "S", hash: "h".repeat(64), stories: ["1.1"] };
    w.onChild = async (s) => {
      if (s.step === "followup") w.status["2.2"] = "ready-for-dev";
    };
    const out = await runPipeline({ ...OPTS, slice: guard, noSliceReview: true }, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /^HOLD: Story 1\.1.*followup.*Story 2\.2/);
    assert.ok(!w.commits.some((c) => /, followup$/.test(c.message)));
  });
});

describe("the extra follow-up round the owner approves (--extra-followup)", () => {
  const steps = (w: ReturnType<typeof world>["w"]) => w.specs.map((s) => s.step);
  const base = { batch: "b", stories: ["1.1"], done: {} as Record<string, string[]>, relayed: [] as string[], delegated: [] as string[], deciderCalls: {}, gateApproved: ["1.1"], startedAt: "t" };
  const EXTRA = { ...OPTS, extraFollowup: ["1.1"] };

  it("runs one more follow-up and a third review when the second review leaves patches", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 1, 0];
    const out = await runPipeline(EXTRA, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup", "review2", "followup2", "review3"]);
    const [, , , , , f2, r3] = w.specs;
    assert.equal(f2.label, "1.1/followup-2");
    assert.equal(f2.skill, "bmad-dev-story");
    assert.match(f2.prompt!, /extra follow-up round the owner approved/);
    assert.match(f2.prompt!, /Review Findings \(round 2\)/);
    assert.match(f2.prompt!, /same cause/);
    assert.match(f2.prompt!, /reconcile the story file/);
    assert.equal(r3.label, "1.1/bmad-code-review-3");
    assert.match(r3.prompt!, /review round 3/);
    assert.match(r3.prompt!, /Review Findings \(round 3\)/);
    assert.ok(r3.prompt!.includes(`git diff ${w.saved!.heads!["1.1"].beforeDev}..HEAD`));
    const msgs = w.commits.map((c) => c.message);
    assert.ok(msgs.some((m) => /review2 \(1 patch item\(s\) left; the owner approved one extra follow-up round/.test(m)), msgs.join("\n"));
    assert.ok(w.checks.filter((k) => k === "test").length >= 2, "the engine repeats the tests after each follow-up");
    assert.equal(w.status["1.1"], "done");
    assert.match(w.md!, /Run one extra follow-up round\?/, "the approval is written to the decisions file");
    assert.match(w.md!, /Request: extra-followup-1\.1/);
    assert.deepEqual(w.saved!.done["1.1"].slice(-4), ["followup", "review2", "followup2", "review3"]);
  });

  it("with the flag but a clean second review nothing extra runs and nothing is written", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 0];
    const out = await runPipeline(EXTRA, deps);
    assert.equal(out.ok, true);
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup", "review2"]);
    assert.ok(!/extra-followup/.test(w.md!));
  });

  it("the flag names a story: another story's flag does not allow it", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 1];
    const out = await runPipeline({ ...OPTS, extraFollowup: ["9.9"] }, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /resume with --extra-followup 1\.1/);
    assert.ok(!steps(w).includes("followup2"));
  });

  it("an open decision in the second review is not fixed by an extra round", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 1];
    const orig = deps.runChild;
    deps.runChild = async (spec, hooks) => {
      const r = await orig(spec, hooks);
      if (spec.step === "review2") w.decisionsLeft["1.1"] = 1;
      return r;
    };
    const out = await runPipeline(EXTRA, deps);
    assert.equal(out.ok, false);
    assert.ok(!steps(w).includes("followup2"));
  });

  it("there is no round after the extra one: a third review that leaves items stops", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 1, 1];
    const out = await runPipeline(EXTRA, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /still has open items after its extra follow-up round.*no further round/);
    assert.deepEqual(steps(w), ["create", "dev", "review", "followup", "review2", "followup2", "review3"]);
  });

  it("an extra follow-up that leaves an item unchecked stops before the third review", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 1];
    let n = 0;
    const orig = deps.runChild;
    deps.runChild = async (spec, hooks) => {
      const r = await orig(spec, hooks);
      if (spec.step === "followup" || spec.step === "followup2") w.patches["1.1"] = ++n === 2 ? 1 : 0;
      return r;
    };
    const out = await runPipeline(EXTRA, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /follow-up round of Story 1\.1.*left 1 review item/);
    assert.ok(!steps(w).includes("review3"));
  });

  it("a restart while the second review's stop is pending: the flag resumes that review and goes on", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    w.patches["1.1"] = 6;
    w.reviewLeaves = [6, 0]; // the resumed review ends as it did (6 items left), the third review is clean
    await deps.saveState({ ...base, done: { "1.1": ["create", "gate", "dev", "review", "followup"] }, current: { story: "1.1", step: "review2", label: "1.1/bmad-code-review-2", dirtyBefore: ["unrelated.txt"] } });
    const out = await runPipeline({ ...EXTRA, resume: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["review2", "followup2", "review3"]);
    assert.equal(w.specs[0].resume, true);
    assert.equal(w.specs[0].prompt, undefined);
  });

  it("the same restart without the flag stops with the hint and runs nothing", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    w.patches["1.1"] = 6;
    await deps.saveState({ ...base, done: { "1.1": ["create", "gate", "dev", "review", "followup"] }, current: { story: "1.1", step: "review2", label: "1.1/bmad-code-review-2" } });
    const out = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /resume with --extra-followup 1\.1/);
    assert.equal(w.specs.length, 0);
  });

  it("a restart after the second review's commit goes to the extra follow-up with the flag", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    w.patches["1.1"] = 3;
    await deps.saveState({ ...base, done: { "1.1": ["create", "gate", "dev", "review", "followup", "review2"] }, heads: { "1.1": { start: "s", beforeDev: "d0" } } });
    const out = await runPipeline({ ...EXTRA, resume: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["followup2", "review3"]);
    assert.equal(w.specs[0].resume, false);
    assert.ok(w.specs[1].prompt!.includes("git diff d0..HEAD"));
  });

  it("a restart after the extra follow-up's commit goes to the third review", async () => {
    const { w, deps } = world({ "1.1": "review" });
    await deps.saveState({ ...base, done: { "1.1": ["create", "gate", "dev", "review", "followup", "review2", "followup2"] } });
    const out = await runPipeline({ ...EXTRA, resume: true }, deps);
    assert.equal(out.ok, true);
    assert.deepEqual(steps(w), ["review3"]);
  });

  it("an in-progress story whose extra round is spent stops, flag or not", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    await deps.saveState({ ...base, done: { "1.1": ["create", "gate", "dev", "review", "followup", "review2", "followup2"] } });
    const out = await runPipeline({ ...EXTRA, resume: true }, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /extra follow-up round.*no further round/);
    assert.equal(w.specs.length, 0);
  });
});

describe("a resume after a failed check keeps the step's start (a child that committed its own work)", () => {
  it("the follow-up commits itself, the tests fail, and the resume is not read as 'changed nothing'", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2, 0];
    w.selfCommit.add("followup");
    w.attachWhenFinished = true;
    let fail = true;
    w.checkResult = (k) => (k === "test" && fail ? { pass: false, summary: "flaky" } : { pass: true, summary: "" });
    w.childResult = (s) => ({ exitCode: 0, testsPassed: s.step === "dev" });
    const first = await runPipeline(OPTS, deps);
    assert.equal(first.ok, false);
    assert.match(first.reason!, /tests fail after followup/);
    assert.ok(w.saved!.current!.headBefore !== undefined, "the step's starting HEAD is saved");
    fail = false;
    const again = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.ok(!w.logs.some((l) => /followup changed nothing/.test(l)), "no 'changed nothing' round");
    assert.equal(w.specs.filter((s) => s.step === "followup" && !s.resume).length, 1, "the follow-up child is not started again; the resume only attaches to the finished one");
  });

  it("a child that really changed nothing is still caught after a resume", async () => {
    const { w, deps } = world();
    w.reviewLeaves = [2];
    w.skipEffects = (s) => s.step === "followup";
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /changed nothing, even after a resume/);
  });
});

describe("a story an owner rule keeps in-progress (FIND-261213-k3v)", () => {
  const withRule = (line: string) => DECISIONS.replace("- Use A. (owner)\n", `- Use A. (owner)\n- ${line}\n`);
  const steps = (w: ReturnType<typeof world>["w"]) => w.specs.map((s) => s.step);

  it("stops after a review that leaves the story in-progress with nothing open, and says which line to add", async () => {
    const { w, deps } = world();
    w.statusAfter = { review: "in-progress" };
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /status is in-progress, expected done|left action items open/);
    assert.match(out.reason!, /Status after review: in-progress/);
  });

  it("with the line in the decisions file, the review's in-progress ends the story and the run goes on to lint and build", async () => {
    const { w, deps } = world({ "1.1": "backlog" }, { decisions: withRule("Status after review: in-progress") });
    w.statusAfter = { review: "in-progress" };
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["create", "dev", "review"]);
    assert.deepEqual(w.checks, ["lint", "build"]);
    assert.equal(w.status["1.1"], "in-progress");
    assert.deepEqual(out.finished, ["1.1"]);
  });

  it("a resume of a story already reviewed under the rule runs no child and finishes it", async () => {
    const { w, deps } = world({ "1.1": "backlog" }, { decisions: withRule("Status after review: in-progress") });
    w.statusAfter = { review: "in-progress" };
    await runPipeline(OPTS, deps);
    const before = w.specs.length;
    const again = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(w.specs.length, before, "no child ran again");
    assert.deepEqual(again.finished, ["1.1"]);
  });

  it("still stops when a review decision is open, and the follow-up round still runs when patches are open", async () => {
    const a = world({ "1.1": "backlog" }, { decisions: withRule("Status after review: in-progress") });
    a.w.decisionsLeft = { "1.1": 1 };
    const stopped = await runPipeline(OPTS, a.deps);
    assert.equal(stopped.ok, false);
    assert.match(stopped.reason!, /left action items open/);
    const b = world({ "1.1": "backlog" }, { decisions: withRule("Status after review: in-progress") });
    b.w.reviewLeaves = [2, 0];
    b.w.statusAfter = { review2: "in-progress" };
    const out = await runPipeline(OPTS, b.deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(b.w), ["create", "dev", "review", "followup", "review2"]);
  });

  it("a rule for another story, or an unknown status, changes nothing", async () => {
    const other = world({ "1.1": "backlog" }, { decisions: DECISIONS + "\n## Story 9.9\n\n- Status after review: in-progress\n" });
    other.w.statusAfter = { review: "in-progress" };
    assert.equal((await runPipeline(OPTS, other.deps)).ok, false);
    const odd = world({ "1.1": "backlog" }, { decisions: withRule("Status after review: done") });
    odd.w.statusAfter = { review: "in-progress" };
    assert.equal((await runPipeline(OPTS, odd.deps)).ok, false);
  });

  it("a resume after a follow-up round still runs the second review; the rule does not end the story early", async () => {
    const { w, deps } = world({ "1.1": "backlog" }, { decisions: withRule("Status after dev: in-progress\n- Status after review: in-progress") });
    w.reviewLeaves = [2, 0];
    w.statusAfter = { followup: "in-progress", review2: "in-progress" };
    let failReview2 = true;
    w.childResult = (s) => (s.step === "review2" && failReview2 ? { exitCode: 1 } : { exitCode: 0, testsPassed: s.step === "dev" });
    const first = await runPipeline(OPTS, deps);
    assert.equal(first.ok, false);
    failReview2 = false;
    const again = await runPipeline({ ...OPTS, resume: true }, deps);
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(steps(w).filter((x) => x === "review2").length, 2, "review2 ran again after the resume");
    assert.deepEqual(w.saved!.done["1.1"], ["create", "gate", "dev", "review", "followup", "review2"]);
  });

  it("after dev: a story left in-progress by the rule goes on to review, on a resume too", async () => {
    const { w, deps } = world({ "1.1": "backlog" }, { decisions: withRule("Status after dev: in-progress") });
    w.statusAfter = { dev: "in-progress" };
    w.reviewLeaves = [0];
    // the review then finishes the story as usual
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(steps(w), ["create", "dev", "review"]);

    const b = world({ "1.1": "ready-for-dev" }, { decisions: withRule("Status after dev: in-progress") });
    b.w.statusAfter = { dev: "in-progress" };
    b.w.checkResult = (k) => (k === "lint" ? { pass: false, summary: "lint" } : { pass: true, summary: "" });
    const first = await runPipeline(OPTS, b.deps);
    assert.equal(first.ok, false);
    assert.match(first.reason!, /lint fails/);
    b.w.checkResult = () => ({ pass: true, summary: "" });
    b.w.statusAfter = {};
    const again = await runPipeline({ ...OPTS, resume: true }, b.deps);
    assert.equal(again.ok, true, JSON.stringify(again));
  });
});

describe("the early in-progress checkpoint and pull master first (CLAUDE.md section 6)", () => {
  const PUSH = { ...OPTS, push: true };
  const opened: StatusPrResult = { kind: "opened", pr: 41, branch: "claude/b-status-1-1-in-progress" };
  /** Wires a fake `claim`; `calls` records the order of everything it and the children did. */
  function withClaim(w: ReturnType<typeof world>["w"], deps: Deps, o: { master?: string; result?: StatusPrResult; openFails?: boolean; merge?: (pr: number) => Promise<StatusPrMergeOutcome> } = {}) {
    const calls: string[] = [];
    deps.claim = {
      masterStatus: async () => {
        calls.push("masterStatus");
        return o.master ?? "backlog";
      },
      mark: async (story) => {
        calls.push("mark");
        w.status[story] = "in-progress";
        w.dirty.add("sprint-status.yaml");
      },
      openPr: async () => {
        calls.push("openPr");
        if (o.openFails) throw new Error("HTTP 422: validation failed");
        return o.result ?? opened;
      },
    };
    if (o.merge) {
      deps.claim.mergeWhenGreen = async (_story, _info, pr) => {
        calls.push(`mergeWhenGreen:${pr}`);
        return o.merge!(pr);
      };
    }
    w.onChild = async (s) => void calls.push(`child:${s.step}`);
    return calls;
  }

  it("marks the story in-progress in its own commit and opens the status PR before the dev child starts", async () => {
    const { w, deps } = world();
    const calls = withClaim(w, deps);
    const out = await runPipeline(PUSH, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.deepEqual(calls, ["child:create", "masterStatus", "mark", "openPr", "child:dev", "child:review"]);
    const claimIdx = w.commits.findIndex((c) => /in-progress \(early checkpoint\)/.test(c.message));
    assert.ok(claimIdx > w.commits.findIndex((c) => /, gate/.test(c.message)), "after the gate");
    assert.ok(claimIdx < w.commits.findIndex((c) => /, dev/.test(c.message)), "before the dev commit");
    assert.deepEqual(w.commits[claimIdx].paths, ["sprint-status.yaml"]);
    assert.ok(w.logs.some((l) => /STATUS PR Story 1\.1 .*in-progress opened as pull request 41/.test(l)), w.logs.join("\n"));
    assert.deepEqual(w.saved!.statusPrs, { "1.1": { pr: 41 } });
  });

  it("pushes the claim commit, so the batch branch shows the story as taken too", async () => {
    const { w, deps } = world();
    let pushesAtOpen = -1;
    withClaim(w, deps);
    const openPr = deps.claim!.openPr;
    deps.claim!.openPr = async (s, i) => {
      pushesAtOpen = w.pushes;
      return openPr(s, i);
    };
    await runPipeline(PUSH, deps);
    // create, gate and the claim commit were pushed before the PR was opened
    assert.equal(pushesAtOpen, 3);
  });

  it("does nothing without --push: no claim commit, no PR", async () => {
    const { w, deps } = world();
    const calls = withClaim(w, deps);
    const out = await runPipeline(OPTS, deps);
    assert.equal(out.ok, true);
    assert.ok(!calls.includes("mark") && !calls.includes("openPr") && !calls.includes("masterStatus"), calls.join(","));
    assert.ok(!w.commits.some((c) => /early checkpoint/.test(c.message)));
  });

  it("without a claim dependency the pipeline runs as before", async () => {
    const { w, deps } = world();
    const out = await runPipeline(PUSH, deps);
    assert.equal(out.ok, true);
    assert.ok(!w.commits.some((c) => /early checkpoint/.test(c.message)));
  });

  for (const taken of ["in-progress", "review", "done"]) {
    it(`stops when master already shows the story as ${taken}: another session has taken it`, async () => {
      const { w, deps } = world();
      const calls = withClaim(w, deps, { master: taken });
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, false);
      assert.match(out.reason!, new RegExp(`REFUSED: master already shows Story 1\\.1 .* as ${taken}, so another session has taken it`));
      assert.ok(!calls.includes("mark") && !calls.includes("openPr") && !calls.includes("child:dev"), calls.join(","));
      assert.equal(w.status["1.1"], "ready-for-dev");
    });
  }

  for (const fine of ["backlog", "ready-for-dev"]) {
    it(`goes on when master still shows the story as ${fine}`, async () => {
      const { w, deps } = world();
      withClaim(w, deps, { master: fine });
      assert.equal((await runPipeline(PUSH, deps)).ok, true);
    });
  }

  it("a story already in-progress (a restart after the claim commit) is not marked or committed again, but its PR is still opened", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    const calls = withClaim(w, deps);
    const out = await runPipeline({ ...PUSH, resume: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.ok(!calls.includes("mark") && !calls.includes("masterStatus"), calls.join(","));
    assert.ok(calls.includes("openPr"));
    assert.ok(!w.commits.some((c) => /early checkpoint/.test(c.message)));
  });

  it("master already showing the status needs no PR and does not stop the run", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    withClaim(w, deps, { result: { kind: "behind", masterStatus: "in-progress" } });
    const out = await runPipeline({ ...PUSH, resume: true }, deps);
    assert.equal(out.ok, true);
    assert.ok(w.logs.some((l) => /master already shows in-progress; no PR needed/.test(l)));
    assert.deepEqual(w.saved!.statusPrs, { "1.1": { masterStatus: "in-progress" } });
  });

  describe("a slice run merges the status PR itself once its checks are green (claim.mergeWhenGreen)", () => {
    const merged: StatusPrMergeOutcome = { merged: true, by: "script" };
    const later = <T,>(v: T, ms = 15) => new Promise<T>((r) => setTimeout(() => r(v), ms));

    it("starts the merge right after the PR is opened, does not wait for it before dev, and says so in the STATUS PR line", async () => {
      const { w, deps } = world();
      let release!: (o: StatusPrMergeOutcome) => void;
      const calls = withClaim(w, deps, { merge: () => new Promise((r) => (release = r)) });
      w.onChild = async (s) => {
        calls.push(`child:${s.step}`);
        if (s.step === "dev") release(merged); // the checks go green while dev runs
      };
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      assert.deepEqual(calls, ["child:create", "masterStatus", "mark", "openPr", "mergeWhenGreen:41", "child:dev", "child:review"]);
      assert.match(w.logs.find((l) => l.startsWith("STATUS PR Story"))!, /\(branch claude\/b-status-1-1-in-progress\); the script merges it when its required checks are green$/);
      assert.ok(w.logs.some((l) => /^STATUS PR MERGED Story 1\.1 .*: pull request 41 is in master$/.test(l)), w.logs.join("\n"));
    });

    it("waits for a merge still running before DONE, and saves that the PR is merged", async () => {
      const { w, deps } = world();
      withClaim(w, deps, { merge: () => later(merged) });
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, true);
      const iMerged = w.logs.findIndex((l) => l.startsWith("STATUS PR MERGED"));
      const iDone = w.logs.findIndex((l) => l.startsWith("DONE"));
      assert.ok(iMerged >= 0 && iMerged < iDone, w.logs.join("\n"));
      assert.deepEqual(w.saved!.statusPrs, { "1.1": { pr: 41, merged: true } });
    });

    it("says when somebody else merged it first", async () => {
      const { w, deps } = world();
      withClaim(w, deps, { merge: async () => ({ merged: true, by: "other" }) });
      await runPipeline(PUSH, deps);
      assert.ok(w.logs.some((l) => /pull request 41 is in master \(merged by someone else\)$/.test(l)));
    });

    it("a PR that could not be merged is reported with the reason and left to the owner; the run still finishes", async () => {
      const { w, deps } = world();
      withClaim(w, deps, { merge: async () => ({ merged: false, reason: "a check failed (Lint and Build: failure)" }) });
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      assert.ok(w.logs.some((l) => /^STATUS PR NOT MERGED Story 1\.1 .*: pull request 41: a check failed \(Lint and Build: failure\); merge it by hand so master shows the story as taken$/.test(l)), w.logs.join("\n"));
      assert.deepEqual(w.saved!.statusPrs, { "1.1": { pr: 41 } });
    });

    it("a merge that rejects (a bug in the wiring) is reported the same way and never stops the run", async () => {
      const { w, deps } = world();
      withClaim(w, deps, { merge: async () => { throw new Error("boom"); } });
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      assert.ok(w.logs.some((l) => /STATUS PR NOT MERGED .*pull request 41: boom;/.test(l)));
    });

    it("a run that stops does not wait for the merge: a resume starts it again", async () => {
      const { w, deps } = world();
      withClaim(w, deps, { merge: () => new Promise<StatusPrMergeOutcome>(() => undefined) }); // never settles
      w.childResult = (s) => (s.step === "dev" ? { exitCode: 1 } : { exitCode: 0, testsPassed: false });
      const out = await Promise.race([runPipeline(PUSH, deps), later("hung" as const, 300)]);
      assert.notEqual(out, "hung", "the stopped run waited for the status PR merge");
      assert.equal((out as { ok: boolean }).ok, false);
    });

    it("a resume waits again for a PR opened by the dead run and not yet merged, and opens no second PR", async () => {
      const { w, deps } = world();
      const calls = withClaim(w, deps, { merge: () => new Promise<StatusPrMergeOutcome>(() => undefined) });
      w.childResult = (s) => (s.step === "dev" ? { exitCode: 1 } : { exitCode: 0, testsPassed: false });
      await runPipeline(PUSH, deps);
      assert.deepEqual(w.saved!.statusPrs, { "1.1": { pr: 41 } });
      calls.length = 0;
      deps.claim!.mergeWhenGreen = async (_s, _i, pr) => {
        calls.push(`mergeWhenGreen:${pr}`);
        return merged;
      };
      w.childResult = (s) => ({ exitCode: 0, testsPassed: s.step === "dev" });
      const out = await runPipeline({ ...PUSH, resume: true }, deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      assert.ok(!calls.includes("openPr"), calls.join(","));
      assert.equal(calls.filter((c) => c === "mergeWhenGreen:41").length, 1);
      assert.deepEqual(w.saved!.statusPrs, { "1.1": { pr: 41, merged: true } });
    });

    it("a resume does not wait for a PR already recorded as merged, nor for a story that needed no PR", async () => {
      const { w, deps } = world({ "1.1": "in-progress" });
      const calls = withClaim(w, deps, { result: { kind: "behind", masterStatus: "in-progress" }, merge: async () => merged });
      await runPipeline({ ...PUSH, resume: true }, deps);
      assert.ok(!calls.some((c) => c.startsWith("mergeWhenGreen")), calls.join(","));
      assert.ok(!w.logs.some((l) => /STATUS PR (NOT )?MERGED/.test(l)));
    });

    it("an open PR found again is waited for too", async () => {
      const { w, deps } = world({ "1.1": "in-progress" });
      const calls = withClaim(w, deps, { result: { kind: "exists", pr: 40, branch: "claude/b-status-1-1-in-progress" }, merge: async () => merged });
      await runPipeline({ ...PUSH, resume: true }, deps);
      assert.ok(calls.includes("mergeWhenGreen:40"), calls.join(","));
    });

    it("without --push there is no PR and nothing to wait for", async () => {
      const { w, deps } = world();
      const calls = withClaim(w, deps, { merge: async () => merged });
      await runPipeline(OPTS, deps);
      assert.ok(!calls.some((c) => c.startsWith("mergeWhenGreen")));
    });
  });

  it("a run that does not merge status PRs (no mergeWhenGreen) keeps the old line and starts nothing", async () => {
    const { w, deps } = world();
    withClaim(w, deps);
    await runPipeline(PUSH, deps);
    assert.match(w.logs.find((l) => l.startsWith("STATUS PR "))!, /\(branch claude\/b-status-1-1-in-progress\); merge it so master shows the story as taken$/);
    assert.ok(!w.logs.some((l) => /STATUS PR (NOT )?MERGED/.test(l)));
  });

  it("an open PR is reported as already open", async () => {
    const { w, deps } = world({ "1.1": "in-progress" });
    withClaim(w, deps, { result: { kind: "exists", pr: 40, branch: "claude/b-status-1-1-in-progress" } });
    await runPipeline({ ...PUSH, resume: true }, deps);
    assert.ok(w.logs.some((l) => /already open as pull request 40/.test(l)));
  });

  it("a resume after the dev child failed does not open the PR a second time", async () => {
    const { w, deps } = world();
    const calls = withClaim(w, deps);
    w.childResult = (s) => (s.step === "dev" ? { exitCode: 1 } : { exitCode: 0, testsPassed: false });
    assert.equal((await runPipeline(PUSH, deps)).ok, false);
    w.childResult = (s) => ({ exitCode: 0, testsPassed: s.step === "dev" });
    const out = await runPipeline({ ...PUSH, resume: true }, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.equal(calls.filter((c) => c === "openPr").length, 1);
    assert.equal(calls.filter((c) => c === "mark").length, 1);
  });

  it("a story that already ran dev gets no new claim (the status only goes up once)", async () => {
    const { w, deps } = world({ "1.1": "review" });
    const calls = withClaim(w, deps);
    const out = await runPipeline(PUSH, deps);
    assert.equal(out.ok, true, JSON.stringify(out));
    assert.ok(!calls.includes("openPr") && !calls.includes("mark"), calls.join(","));
  });

  it("stops, without running dev, when the PR cannot be opened, and says how to go on", async () => {
    const { w, deps } = world();
    const calls = withClaim(w, deps, { openFails: true });
    const out = await runPipeline(PUSH, deps);
    assert.equal(out.ok, false);
    assert.match(out.reason!, /early in-progress checkpoint of Story 1\.1 .* failed: HTTP 422.*--resume/);
    assert.ok(!calls.includes("child:dev"));
  });

  it("works inside a slice run (the claim changes only the slice's own row)", async () => {
    const SLICE = { id: "S1", hash: "a".repeat(64), stories: ["1.1"] };
    const { w, deps } = world();
    withClaim(w, deps);
    const out = await runPipeline({ ...PUSH, slice: SLICE, noSliceReview: true }, deps);
    assert.equal(out.ok, true, out.reason);
    assert.ok(w.commits.some((c) => /early checkpoint/.test(c.message)));
  });

  describe("pull master first", () => {
    it("merges master after lint, build and the slice review, then pushes the merge", async () => {
      const { w, deps } = world();
      const order: string[] = [];
      deps.syncMaster = async () => {
        order.push(`sync after checks ${w.checks.join("+")} with ${w.pushes} pushes`);
        return "merged origin/master into claude/b (3 commits)";
      };
      const push = deps.push;
      deps.push = async () => {
        await push();
        order.push(`push ${w.pushes}`);
      };
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, true, JSON.stringify(out));
      const syncAt = order.findIndex((o) => o.startsWith("sync"));
      assert.match(order[syncAt], /after checks lint\+build/);
      assert.equal(order.length, syncAt + 2, "one push after the merge and nothing after it");
      assert.ok(w.logs.some((l) => l === "MASTER merged origin/master into claude/b (3 commits)"));
    });

    it("pushes nothing extra when master was already in the branch", async () => {
      const { w, deps } = world();
      deps.syncMaster = async () => undefined;
      await runPipeline(PUSH, deps);
      const base = world();
      await runPipeline(PUSH, base.deps);
      assert.equal(w.pushes, base.w.pushes);
      assert.ok(!w.logs.some((l) => l.startsWith("MASTER")));
    });

    it("waits for the slice review, so the review ranges stay the batch's own", async () => {
      const { w, deps } = world();
      let stepsSeen: string[] = [];
      deps.syncMaster = async () => {
        stepsSeen = w.specs.map((s) => s.step);
        return undefined;
      };
      const out = await runPipeline({ ...PUSH, slice: { id: "S1", hash: "a".repeat(64), stories: ["1.1"] } }, deps);
      assert.equal(out.ok, true, out.reason);
      assert.ok(stepsSeen.includes("slice-review"), stepsSeen.join(","));
    });

    it("is not called without --push", async () => {
      const { deps } = world();
      let called = 0;
      deps.syncMaster = async () => void called++;
      await runPipeline(OPTS, deps);
      assert.equal(called, 0);
    });

    it("stops, with the reason, when master cannot be merged", async () => {
      const { w, deps } = world();
      deps.syncMaster = async () => {
        throw new Error("REFUSED: master cannot be merged into claude/b (conflicts in apps/x/a.ts). Merge origin/master by hand, then resume with --resume");
      };
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, false);
      assert.match(out.reason!, /REFUSED: master cannot be merged into claude\/b/);
      assert.ok(w.logs.some((l) => l.startsWith("STOP: REFUSED: master cannot be merged")));
    });

    it("is not asked for before a story fails: a stopped run is not handed over", async () => {
      const { w, deps } = world();
      let called = 0;
      deps.syncMaster = async () => void called++;
      w.childResult = () => ({ exitCode: 1 });
      const out = await runPipeline(PUSH, deps);
      assert.equal(out.ok, false);
      assert.equal(called, 0);
    });
  });
});
