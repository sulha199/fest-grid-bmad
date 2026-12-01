/**
 * The pipeline engine: create -> gate -> dev -> review for each story, one at a time, no model call
 * of its own (pipeline-design.md, Part 1). Everything that touches the outside world -- children,
 * git, the mailbox, the checks -- comes in through `Deps`, so the tests run it against a fake.
 *
 * It stops, and does not guess, when a child exits non-zero or hits a usage limit, when the status
 * after a step is not the expected one, when a step changed nothing even after one resume, and when
 * a check fails. The log carries one line per finished step, `QUESTION ...` lines (from Deps) and
 * `STOP: <reason>`; nothing else reaches the LLM that is watching.
 */

import {
  appendRelayedAnswer,
  gateGranted,
  listRelayedAnswers,
  recordGate,
  relayedEntries,
} from "./decisions-context.js";
import type { MailboxAnswer, PendingRequest } from "./mailbox.js";

export type Step = "create" | "gate" | "dev" | "review";
export type ChildStep = Exclude<Step, "gate">;

export const SKILL: Record<ChildStep, string> = {
  create: "bmad-create-story",
  dev: "bmad-dev-story",
  review: "bmad-code-review",
};
const EXPECTED_STATUS: Record<ChildStep, string> = { create: "ready-for-dev", dev: "review", review: "done" };

export class Stop extends Error {}

export interface StoryInfo {
  status?: string; // sprint-status.yaml value; undefined = not listed
  storyFile?: string;
  title?: string;
}

export interface Snapshot {
  head: string;
  dirty: string[];
}

export interface ChildSpec {
  story: string;
  step: ChildStep;
  skill: string;
  label: string;
  /** Continue the saved session of `label` instead of starting a fresh one. */
  resume: boolean;
  /** Text for a resumed session; a fresh child gets the skill's default prompt. */
  prompt?: string;
  /** Per-child extract of the decisions file (`--decisions`). */
  decisions?: string;
}

export interface ChildResult {
  exitCode: number;
  /** Set when the child hit a usage limit: the line that says when it resets. */
  usageLimit?: string;
  /** dev only: the act script ran the tests to a pass with no fix attempt, so the engine need not repeat them. */
  testsPassed?: boolean;
  /** dev only: the act script dispatched a bmad-quick-dev fix, which nobody has verified yet. */
  fixAttempted?: boolean;
}

export interface ChildHooks {
  onPending(req: PendingRequest): void;
  onAnswered(req: PendingRequest, ans: MailboxAnswer): Promise<void>;
}

export type GateAnswer = { kind: "approve"; by: string } | { kind: "stop" } | { kind: "change"; text: string; by: string };

export interface PipelineState {
  batch: string;
  stories: string[];
  current?: { story: string; step: Step; label: string };
  done: Record<string, Step[]>;
  relayed: string[]; // request ids written back to the decisions file
  startedAt: string;
}

export interface Deps {
  today(): string;
  log(line: string): void;
  readStory(id: string): Promise<StoryInfo>;
  snapshot(): Promise<Snapshot>;
  /** Stages exactly `paths` and commits; false when nothing was staged. */
  commit(paths: string[], message: string): Promise<boolean>;
  push(): Promise<void>;
  runChild(spec: ChildSpec, hooks: ChildHooks): Promise<ChildResult>;
  askGate(story: string, info: StoryInfo): Promise<GateAnswer>;
  runCheck(kind: "test" | "lint" | "build"): Promise<{ pass: boolean; summary: string }>;
  /** The decisions source file; absent when the batch has none. */
  decisions?: { read(): Promise<string>; update(fn: (md: string) => string): Promise<void>; makeExtract(story: string, label: string): Promise<string> };
  loadState(): Promise<PipelineState | undefined>;
  saveState(state: PipelineState): Promise<void>;
}

export interface Options {
  batch: string;
  stories: string[];
  resume: boolean;
  push: boolean;
}

export interface Outcome {
  ok: boolean;
  reason?: string;
  finished: string[];
}

const NOTHING_CHANGED =
  "You ended without changing anything. Do the work now: run the skill to completion for this story and leave the result in the repository. " +
  "If something blocks you, say what.";

export function startStep(status: string | undefined, gateOk: boolean): Step | "skip" {
  switch (status) {
    case "backlog":
      return "create";
    case "ready-for-dev":
      return gateOk ? "dev" : "gate";
    case "in-progress":
      return "dev";
    case "review":
      return "review";
    case "done":
      return "skip";
    default:
      throw new Stop(`status ${status === undefined ? "missing from sprint-status.yaml" : `"${status}"`} has no pipeline step`);
  }
}

const NEVER_STAGE = [/(^|\/)\.batch-snapshot-epic10-create-story\.json$/, /-oneoff\.ts$/];

export async function runPipeline(opts: Options, deps: Deps): Promise<Outcome> {
  const finished: string[] = [];
  let skippedDone = false;
  let state: PipelineState = {
    batch: opts.batch,
    stories: opts.stories,
    done: {},
    relayed: [],
    startedAt: deps.today(),
  };
  if (opts.resume) {
    const saved = await deps.loadState();
    if (saved) state = { ...saved, stories: opts.stories };
    else deps.log(`resume: no saved state for ${opts.batch}; starting from sprint-status.yaml`);
  }

  const save = () => deps.saveState(state);
  const label = (story: string, step: ChildStep) => `${story}/${SKILL[step]}`;
  const titled = (id: string, info: StoryInfo) => `Story ${id}${info.title ? ` (${info.title})` : ""}`;

  /** Writes the relayed answers back to the decisions file; idempotent per request. */
  const writeBack = async (story: string, req: PendingRequest, ans: MailboxAnswer) => {
    if (!deps.decisions) return;
    const entries = relayedEntries(req, ans, deps.today()).filter((e) => !state.relayed.includes(e.requestId));
    if (!entries.length) return;
    await deps.decisions.update((md) => entries.reduce((acc, e) => appendRelayedAnswer(acc, story, e), md));
    state.relayed.push(...entries.map((e) => e.requestId));
    await save();
  };

  /** Runs one child and applies the stop rules; returns its result once the step is verified. */
  const runChildStep = async (story: string, step: ChildStep, info: StoryInfo, resume: boolean, prompt?: string) => {
    const lab = label(story, step);
    state.current = { story, step, label: lab };
    await save();
    const spec = async (r: boolean, p?: string): Promise<ChildSpec> => ({
      story,
      step,
      skill: SKILL[step],
      label: lab,
      resume: r,
      prompt: p,
      decisions: deps.decisions ? await deps.decisions.makeExtract(story, lab) : undefined,
    });
    const hooks: ChildHooks = {
      onPending: () => undefined, // the real Deps print the QUESTION line themselves
      onAnswered: (req, ans) => writeBack(story, req, ans),
    };
    const run = async (r: boolean, p?: string): Promise<ChildResult> => {
      const res = await deps.runChild(await spec(r, p), hooks);
      if (res.exitCode !== 0) {
        throw new Stop(res.usageLimit ? `usage limit hit in ${lab}; ${res.usageLimit}. Say "resume" after the reset` : `${lab} exited ${res.exitCode}`);
      }
      return res;
    };

    const before = await deps.snapshot();
    let result = await run(resume, prompt);
    let after = await deps.snapshot();
    if (!changed(before, after)) {
      deps.log(`${titled(story, info)}: ${step} changed nothing; resuming once`);
      result = await run(true, NOTHING_CHANGED);
      after = await deps.snapshot();
      if (!changed(before, after)) throw new Stop(`${lab} changed nothing, even after a resume`);
    }

    const now = await deps.readStory(story);
    if (now.status !== EXPECTED_STATUS[step]) {
      throw new Stop(
        step === "review"
          ? `review of ${titled(story, info)} left action items open (status ${now.status ?? "missing"}, expected done)`
          : `after ${step} of ${titled(story, info)} the status is ${now.status ?? "missing"}, expected ${EXPECTED_STATUS[step]}`,
      );
    }
    if (step === "create" && !now.storyFile) throw new Stop(`create of ${titled(story, info)} left no story file`);

    if (step === "dev" && !(result.testsPassed && !result.fixAttempted)) {
      const t = await deps.runCheck("test");
      if (!t.pass) throw new Stop(`tests fail after dev of ${titled(story, info)}${result.fixAttempted ? " and its one bmad-quick-dev fix" : ""}: ${t.summary}`);
    }
    return before;
  };

  /** Stages only what became dirty during the step, commits, and pushes with --push. */
  const finishStep = async (story: string, step: Step, info: StoryInfo, before: Snapshot, detail?: string) => {
    const now = await deps.snapshot();
    const paths = now.dirty.filter((p) => !before.dirty.includes(p) && !NEVER_STAGE.some((re) => re.test(p)));
    const made = await deps.commit(paths, `pipeline(${opts.batch}): ${titled(story, info)}, ${step}${detail ? ` (${detail})` : ""}`);
    if (made && opts.push) await deps.push();
    (state.done[story] ??= []).push(step);
    state.current = undefined;
    await save();
    deps.log(`STEP ${titled(story, info)}: ${step} done${made ? "" : " (nothing to commit)"}${detail ? ` -- ${detail}` : ""}`);
  };

  const gateStep = async (story: string, info: StoryInfo) => {
    for (;;) {
      const md = deps.decisions ? await deps.decisions.read() : "";
      if (md && gateGranted(md, story)) {
        deps.log(`STEP ${titled(story, info)}: gate granted in the decisions file`);
        return;
      }
      const before = await deps.snapshot();
      const a = await deps.askGate(story, info);
      if (a.kind === "stop") throw new Stop(`owner stopped at the gate of ${titled(story, info)}`);
      if (a.kind === "approve") {
        await deps.decisions?.update((m) => recordGate(m, story, a.by, deps.today()));
        await finishStep(story, "gate", info, before, `approved by ${a.by}`);
        return;
      }
      // "change this": the create session gets the text, then the gate is asked again.
      await deps.decisions?.update((m) =>
        appendRelayedAnswer(m, story, {
          requestId: `gate-${story}-${state.relayed.length + 1}`,
          question: "Pre-Coding Approval Gate: change requested",
          answer: a.text,
          by: a.by,
          date: deps.today(),
        }),
      );
      const b = await runChildStep(story, "create", info, true, a.text);
      await finishStep(story, "create", info, b, "revised after the gate");
    }
  };

  const savedCurrent = opts.resume ? state.current : undefined;

  for (const story of opts.stories) {
    let info = await deps.readStory(story);
    const md = deps.decisions ? await deps.decisions.read() : "";
    let step = startStep(info.status, !!md && gateGranted(md, story));
    if (step === "skip") {
      deps.log(`${titled(story, info)}: already done, skipped`);
      skippedDone = true;
      finished.push(story);
      continue;
    }
    if (savedCurrent && savedCurrent.story === story && savedCurrent.step !== "gate") step = savedCurrent.step;
    deps.log(`${titled(story, info)}: starts at ${step}`);

    try {
      if (step === "create") {
        const b = await runChildStep(story, "create", info, savedCurrent?.story === story && savedCurrent.step === "create");
        info = await deps.readStory(story);
        await finishStep(story, "create", info, b);
        step = "gate";
      }
      if (step === "gate") {
        info = await deps.readStory(story);
        await gateStep(story, info);
        step = "dev";
      }
      if (step === "dev") {
        info = await deps.readStory(story);
        const b = await runChildStep(story, "dev", info, savedCurrent?.story === story && savedCurrent.step === "dev");
        await finishStep(story, "dev", info, b);
        step = "review";
      }
      if (step === "review") {
        const b = await runChildStep(story, "review", info, savedCurrent?.story === story && savedCurrent.step === "review");
        await finishStep(story, "review", info, b);
      }
      finished.push(story);
    } catch (err) {
      if (err instanceof Stop) return stopped(err.message, finished, deps);
      throw err;
    }
  }

  // Lint and build run once, after the last story and before any merge.
  // A story skipped as done went through dev in an earlier session, so it counts too.
  const ranDev = skippedDone || Object.values(state.done).some((s) => s.includes("dev"));
  if (ranDev) {
    for (const kind of ["lint", "build"] as const) {
      const r = await deps.runCheck(kind);
      if (!r.pass) return stopped(`${kind} fails after the last story: ${r.summary}`, finished, deps);
      deps.log(`CHECK ${kind} passed`);
    }
  }

  await reportAnswers(state, deps);
  deps.log(`DONE: ${finished.length} stories finished (${finished.join(", ")})`);
  return { ok: true, finished };
}

function changed(a: Snapshot, b: Snapshot): boolean {
  return a.head !== b.head || b.dirty.some((p) => !a.dirty.includes(p));
}

function stopped(reason: string, finished: string[], deps: Deps): Outcome {
  deps.log(`STOP: ${reason}`);
  return { ok: false, reason, finished };
}

/** The answers appended during this batch, for the owner to pick the ones that must outlive it. */
async function reportAnswers(state: PipelineState, deps: Deps): Promise<void> {
  if (!deps.decisions) return;
  const all = listRelayedAnswers(await deps.decisions.read());
  const mine = all.filter((a) => state.relayed.includes(a.requestId));
  if (!mine.length) return;
  deps.log(`ANSWERS appended to the decisions file (pick the ones that must outlive the batch):`);
  for (const a of mine) deps.log(`  Story ${a.storyId}, ${a.date}, ${a.by}: ${a.question.slice(0, 120)} -> ${a.answer.slice(0, 120)}`);
}
