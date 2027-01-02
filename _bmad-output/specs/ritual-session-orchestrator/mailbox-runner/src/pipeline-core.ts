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
  gateDelegable,
  declaredStatus,
  gateGranted,
  listRelayedAnswers,
  recordGate,
  relayedEntries,
} from "./decisions-context.js";
import type { DecideRequest, Decision } from "./decider.js";
import type { MailboxAnswer, PendingRequest } from "./mailbox.js";
import { addLedgerEntry, ledgerEntry, ledgerPath, type FileChange } from "./slice-ledger.js";
import { devPrompt, followupPrompt, secondReviewPrompt } from "./story-followup.js";
import { rank, type StatusPrResult } from "./status-pr.js";
import type { StatusPrMergeOutcome } from "./status-pr-merge.js";
import { isReviewFile, parseSliceResult, reviewMayTouch, reviewPath, sliceFixPrompt, sliceReviewPrompt, type PromptStory } from "./slice-review.js";

/** `followup` and `review2` are the follow-up round after a review that left patches (root-consultant-spec.md, 11.1); `followup2` and `review3` are the one extra round the owner approves with `--extra-followup`. */
export type Step = "create" | "gate" | "dev" | "review" | "followup" | "review2" | "followup2" | "review3";
export type ChildStep = Exclude<Step, "gate">;

export const SKILL: Record<ChildStep, string> = {
  create: "bmad-create-story",
  dev: "bmad-dev-story",
  review: "bmad-code-review",
  followup: "bmad-dev-story",
  review2: "bmad-code-review",
  followup2: "bmad-dev-story",
  review3: "bmad-code-review",
};
const EXPECTED_STATUS: Record<ChildStep, string> = { create: "ready-for-dev", dev: "review", review: "done", followup: "review", review2: "done", followup2: "review", review3: "done" };

export class Stop extends Error {}

export interface StoryInfo {
  status?: string; // sprint-status.yaml value; undefined = not listed
  /** The sprint-status.yaml key (`11-4-port-...`); the early status PR needs it. */
  key?: string;
  storyFile?: string;
  title?: string;
  /** Unchecked `[Review][Patch]` / `[AI-Review]` items in the story file, and unchecked `[Review][Decision]` items. */
  openPatches?: number;
  openDecisions?: number;
}

export interface Snapshot {
  head: string;
  dirty: string[];
  /** Hash of the content of every tracked change and every untracked file; catches an edit of an already-dirty file. */
  diff?: string;
}

/** The end-of-slice children; `story` of their spec is the slice id. */
export type SliceChildStep = "slice-review" | "slice-fix";

export interface ChildSpec {
  story: string;
  step: ChildStep | SliceChildStep;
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
  /**
   * Review only: asks the decider before the question goes to the owner. An "answer" is written to the
   * mailbox by the caller as a delegate's answer; "escalate" sends the question on, with the reason.
   */
  decide?(req: PendingRequest): Promise<Decision>;
  onPending(req: PendingRequest): void;
  onAnswered(req: PendingRequest, ans: MailboxAnswer): Promise<void>;
}

export type GateAnswer = { kind: "approve"; by: string } | { kind: "stop" } | { kind: "change"; text: string; by: string };

export interface PipelineState {
  batch: string;
  stories: string[];
  /** `dirtyBefore`: the dirty paths when the step first started; a resume still measures from there, not from the dead run's edits. */
  current?: { story: string; step: Step; label: string; dirtyBefore?: string[]; /** HEAD when the step first started: a child that commits its own work (dev, follow-up) moves it, and a resume after a failed check must still see that move as the step's change. */ headBefore?: string; /** The child finished but a HOLD stopped the step before its commit; a resume does not run the child again. */ held?: boolean };
  done: Record<string, Step[]>;
  relayed: string[]; // request ids written back to the decisions file
  gateDelegations?: number;
  /** Stories whose gate was approved; a resume skips their gate even if the decisions file was lost with the container. */
  gateApproved?: string[];
  delegated?: string[]; // request ids the decider answered; each must reach `relayed` before a merge
  deciderCalls?: Record<string, number>;
  /** Set with --slice: the slice this batch runs and the hash of its manifest entry when it started (root-consultant-spec.md, section 2). */
  slice?: { id: string; hash: string };
  /** Dotted story id -> status of every sprint-status.yaml row as of the last commit; a step's change to a row outside the slice is measured against it. */
  sliceRows?: Record<string, string>;
  /** Stories outside the slice whose row or file the owner let a step commit (--accept-held); they are still never built. */
  heldAccepted?: string[];
  /** Per story of a slice run: HEAD when its first step started, and before its dev step (the second review's range starts there). */
  heads?: Record<string, { start: string; beforeDev?: string }>;
  /** The end-of-slice review: phases finished, the phase whose child is running, and the dirty paths when it started. */
  sliceReview?: { done: string[]; running?: string; dirtyBefore?: string[]; /** The running child finished and a HOLD stopped the phase before its commit. */ held?: boolean };
  /** Stories whose early `in-progress` PR was opened or found (or was not needed), with the PR number when there is one; `merged` once it is in master. */
  statusPrs?: Record<string, { pr?: number; masterStatus?: string; merged?: boolean }>;
  startedAt: string;
}

/**
 * The early status checkpoint (pipeline-design.md, "Status PRs and master sync"): before a story's first dev step its row
 * goes to `in-progress` in a commit of its own and a small PR carries story file and row to master, so no other session
 * starts it. Needs `--push`. The PR is merged by hand, unless `mergeWhenGreen` is wired (the pipeline wires it in every run).
 */
export interface ClaimDeps {
  /** The story's row on origin/master after a fetch; undefined when the row is not there. */
  masterStatus(story: string, info: StoryInfo): Promise<string | undefined>;
  /** Sets the row to `in-progress` in the working tree (expects `ready-for-dev`); the engine commits it. */
  mark(story: string, info: StoryInfo): Promise<void>;
  /** Opens, or finds, the PR from origin/master that holds the story file and the row. */
  openPr(story: string, info: StoryInfo): Promise<StatusPrResult>;
  /**
   * Waits until the PR's required checks are green and merges it; resolves with the outcome and never rejects. The engine starts it
   * without waiting (dev goes on meanwhile), starts it again on a resume for a PR not yet merged, and waits for it before `DONE`.
   */
  mergeWhenGreen?(story: string, info: StoryInfo, pr: number): Promise<StatusPrMergeOutcome>;
}

export interface Deps {
  today(): string;
  log(line: string): void;
  readStory(id: string): Promise<StoryInfo>;
  snapshot(): Promise<Snapshot>;
  /** Stages exactly `paths` and commits; false when nothing was staged. */
  commit(paths: string[], message: string): Promise<boolean>;
  push(): Promise<void>;
  /** Merges origin/master into the branch ("pull master first"); a log line when it merged, undefined when master was already in. Throws when it cannot. */
  syncMaster?(): Promise<string | undefined>;
  /** The early status checkpoint; absent = none. */
  claim?: ClaimDeps;
  runChild(spec: ChildSpec, hooks: ChildHooks): Promise<ChildResult>;
  /** `note` carries the decider's reason when it escalated. */
  askGate(story: string, info: StoryInfo, note?: string): Promise<GateAnswer>;
  /** Runs once, before the first dev step of this run (cloud database setup); a throw stops the pipeline. */
  beforeDev?(): Promise<string>;
  /** One-shot decider child; absent = everything goes to the owner. */
  decide?(r: DecideRequest): Promise<Decision>;
  runCheck(kind: "test" | "lint" | "build"): Promise<{ pass: boolean; summary: string }>;
  /** The decisions source file; absent when the batch has none. */
  decisions?: { /** repo-relative path, staged with the gate step */ file?: string; read(): Promise<string>; update(fn: (md: string) => string): Promise<void>; makeExtract(story: string, label: string): Promise<string> };
  /** Dotted story id -> status of every story row of sprint-status.yaml in the working tree. Needed with `slice`; without it the guard cannot see a new row, so the run stops. */
  sprintRows?(): Promise<Record<string, string>>;
  /** Files of a slice run: the ledger and the reviews. Needed with `slice`. */
  sliceFiles?: SliceFiles;
  /**
   * Writes the token usage of this run to the slice's usage file and returns its repo-relative path; undefined when
   * nothing was recorded. The engine commits it, after each story and when the run ends. Absent = not recorded.
   */
  writeUsage?(slice: string): Promise<string | undefined>;
  loadState(): Promise<PipelineState | undefined>;
  saveState(state: PipelineState): Promise<void>;
}

export interface SliceFiles {
  readText(path: string): Promise<string | undefined>;
  /** Read-modify-write of a repo-relative file, created when missing. */
  update(path: string, fn: (text: string) => string): Promise<void>;
  /** Deletes a repo-relative file; nothing when it is not there. */
  remove(path: string): Promise<void>;
  /** `git diff --name-status from to`. */
  changedBetween(from: string, to: string): Promise<FileChange[]>;
}

export interface SliceGuard {
  id: string;
  /** `sliceHash()` of the manifest entry, from resolve-slice.ts. */
  hash: string;
  /** Every story id of the slice. */
  stories: string[];
  /** Repo-relative implementation-artifacts directory, where the story files are; the default of this repo when absent. */
  artifactsDir?: string;
}

export interface Options {
  batch: string;
  stories: string[];
  resume: boolean;
  push: boolean;
  /** Runs only this slice: refuses a story outside it, a changed manifest entry on resume, and holds the step that touches another story. */
  slice?: SliceGuard;
  /** Ids the owner lets a step commit although they are outside the slice (after a HOLD). */
  acceptHeld?: string[];
  /** Stories for which the owner approved ONE extra follow-up round after the second review (`--extra-followup`). Nothing runs it unasked. */
  extraFollowup?: string[];
  /** Skips the end-of-slice review that otherwise follows lint and build of a slice run. */
  noSliceReview?: boolean;
}

export interface Outcome {
  ok: boolean;
  reason?: string;
  finished: string[];
  /** Delegated answers not yet in the decisions file; a merge waits for none. */
  unrecorded: string[];
  /** Every delegated answer and gate approval, for the merge description. */
  delegations: number;
}

/** Decider calls allowed per story (gate plus review questions); beyond it the owner is asked. */
export const MAX_DECIDER_CALLS = 4;

/** Resumed slice children get this, not the default "/<skill> <id>" that dispatch-ritual would derive from the slice id. */
const SLICE_CONTINUE = "You were interrupted. Continue the same task from where you stopped, and leave the result in the repository.";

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

export const DEFAULT_ARTIFACTS = "_bmad-output/implementation-artifacts";

/**
 * The dotted story id of a story file path under implementation-artifacts ("11-4-slug.md" -> "11.4"), else undefined.
 * The epic part is at most three digits, so a date-named file ("2026-12-04-notes.md") is not read as a story.
 */
export function storyIdOfPath(p: string, dir = DEFAULT_ARTIFACTS): string | undefined {
  const d = `${dir.replace(/\/+$/, "")}/`;
  if (!p.startsWith(d)) return undefined;
  const m = /^(\d{1,3})-(i?\d+[a-z]*\d*)-[^/]*\.md$/.exec(p.slice(d.length));
  return m ? `${m[1]}.${m[2]}` : undefined;
}

/** Story ids outside the slice whose row is new or changed against `baseline`, or whose story file is in `paths`. */
export function outsideTouched(slice: string[], baseline: Record<string, string>, rows: Record<string, string>, paths: string[], accepted: string[], dir = DEFAULT_ARTIFACTS): { id: string; why: string }[] {
  const out = new Map<string, string>();
  const ok = (id: string) => slice.includes(id) || accepted.includes(id);
  for (const [id, status] of Object.entries(rows)) {
    if (ok(id)) continue;
    if (!(id in baseline)) out.set(id, `new row "${status}" in sprint-status.yaml`);
    else if (baseline[id] !== status) out.set(id, `row changed "${baseline[id]}" -> "${status}" in sprint-status.yaml`);
  }
  for (const id of Object.keys(baseline)) if (!(id in rows) && !ok(id)) out.set(id, "row removed from sprint-status.yaml");
  for (const p of paths) {
    const id = storyIdOfPath(p, dir);
    if (id && !ok(id) && !out.has(id)) out.set(id, `story file ${p} in the step's changes`);
  }
  return [...out].map(([id, why]) => ({ id, why }));
}

/**
 * Commits the slice's usage file. It never fails a run. A step that stopped is resumed with the HEAD it first started
 * from, so that commit must not read as the step's own change: the saved `headBefore` moves along with it.
 */
async function recordUsage(opts: Options, deps: Deps): Promise<void> {
  const slice = opts.slice?.id;
  if (!slice || !deps.writeUsage) return;
  try {
    const file = await deps.writeUsage(slice);
    if (!file) return;
    const before = (await deps.snapshot()).head;
    if (!(await deps.commit([file], `pipeline(${opts.batch}): slice ${slice}, usage`))) return;
    const state = await deps.loadState();
    if (state?.current && state.current.headBefore === before) {
      state.current.headBefore = (await deps.snapshot()).head;
      await deps.saveState(state);
    }
    if (opts.push) await deps.push();
    deps.log(`USAGE slice ${slice}: written to ${file}`);
  } catch (err) {
    deps.log(`USAGE slice ${slice}: not recorded (${err instanceof Error ? err.message.split("\n")[0] : String(err)})`);
  }
}

export async function runPipeline(opts: Options, deps: Deps): Promise<Outcome> {
  const outcome = await runSteps(opts, deps);
  // A run that finished recorded it before its DONE line.
  if (!outcome.ok) await recordUsage(opts, deps);
  return outcome;
}

async function runSteps(opts: Options, deps: Deps): Promise<Outcome> {
  const finished: string[] = [];
  /** Status PR merges in flight (`claim.mergeWhenGreen`); each promise resolves once its outcome is logged. */
  const merges: Promise<void>[] = [];
  let skippedDone = false;
  let setupDone = false;
  let state: PipelineState = {
    batch: opts.batch,
    stories: opts.stories,
    done: {},
    relayed: [],
    delegated: [],
    deciderCalls: {},
    gateApproved: [],
    startedAt: deps.today(),
  };
  if (opts.resume) {
    const saved = await deps.loadState();
    if (saved) state = { ...saved, stories: opts.stories, delegated: saved.delegated ?? [], deciderCalls: saved.deciderCalls ?? {}, gateApproved: saved.gateApproved ?? [] };
    else deps.log(`resume: no saved state for ${opts.batch}; starting from sprint-status.yaml`);
  }

  const guard = opts.slice;
  if (guard) {
    const outside = opts.stories.filter((id) => !guard.stories.includes(id));
    if (outside.length) return stopped(`REFUSED: ${outside.map((id) => `Story ${id}`).join(", ")} ${outside.length === 1 ? "is" : "are"} not in slice ${guard.id}`, [], deps);
    if (!deps.sprintRows || !deps.sliceFiles) return stopped(`REFUSED: slice ${guard.id} needs Deps.sprintRows (new stories) and Deps.sliceFiles (ledger); not wired`, [], deps);
    if (state.slice && (state.slice.id !== guard.id || state.slice.hash !== guard.hash)) {
      return stopped(
        state.slice.id !== guard.id
          ? `REFUSED: batch ${opts.batch} was started for slice ${state.slice.id}, not ${guard.id}`
          : `REFUSED: the manifest entry of slice ${guard.id} changed since this batch started (hash ${state.slice.hash.slice(0, 12)} -> ${guard.hash.slice(0, 12)}); the scope changed mid-run, the owner decides`,
        [], deps,
      );
    }
    if (!opts.resume) {
      // A start without --resume would drop the slice, the held-story list, the recorded heads and the review phases.
      const saved = await deps.loadState();
      if (saved && (saved.slice || saved.current || Object.keys(saved.done).length)) {
        return stopped(`REFUSED: batch ${opts.batch} already has saved state (slice ${saved.slice?.id ?? "none"}); use --resume, or a new batch name`, [], deps);
      }
    }
    state.slice = { id: guard.id, hash: guard.hash };
    state.heldAccepted = [...new Set([...(state.heldAccepted ?? []), ...(opts.acceptHeld ?? [])])];
  } else if (state.slice) {
    return stopped(`REFUSED: batch ${opts.batch} was started for slice ${state.slice.id}; resume it with --slice ${state.slice.id}, the guard cannot be dropped`, [], deps);
  } else if (opts.acceptHeld?.length) {
    return stopped("REFUSED: --accept-held only applies to a run with --slice", [], deps);
  }
  const save = () => deps.saveState(state);
  if (guard && !state.sliceRows) {
    state.sliceRows = await deps.sprintRows!();
    await save();
  }
  // dev and followup share a skill, review and review2 too: their sessions must not share a label.
  const label = (story: string, step: ChildStep) =>
    step === "followup" ? `${story}/followup` : step === "followup2" ? `${story}/followup-2` : step === "review2" ? `${story}/${SKILL[step]}-2` : step === "review3" ? `${story}/${SKILL[step]}-3` : `${story}/${SKILL[step]}`;
  /** The owner approved one extra round for this story. It runs once because the steps run once, in order; a restart is mapped by `state.done`. */
  const extraAllowed = (story: string) => (opts.extraFollowup ?? []).includes(story);
  /** After the first review: patches are left and no decision is open. The one-round rule is the step order: review runs once, then followup, then review2 (a restart is mapped by `state.done`). */
  const followupDue = (i: StoryInfo) =>
    i.status === "in-progress" && (i.openPatches ?? 0) > 0 && !(i.openDecisions ?? 0);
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

  /** Calls the decider within its per-story cap; the owner is asked when there is no decider or the cap is spent. */
  const decide = async (r: DecideRequest): Promise<Decision> => {
    if (!deps.decide) return { kind: "escalate", reason: "no decider" };
    const calls = (state.deciderCalls![r.story] = (state.deciderCalls![r.story] ?? 0) + 1);
    await save();
    if (calls > MAX_DECIDER_CALLS) return { kind: "escalate", reason: `the decider has been called ${MAX_DECIDER_CALLS} times for this story; the owner decides` };
    // Nothing else runs while it works: at the gate no child exists, and the review child is blocked on
    // its question. So any change to HEAD, the status or the content of the tree is the decider's (Bash
    // is not restricted for it), and it must never edit.
    const before = await deps.snapshot();
    const d = await deps.decide(r);
    if (!sameTree(before, await deps.snapshot())) {
      throw new Stop(`the decider changed the working tree while deciding the ${r.kind === "gate" ? "gate" : "review question"} of Story ${r.story}; it must never edit`);
    }
    return d;
  };

  /** Runs one child and applies the stop rules; returns its result once the step is verified. */
  const runChildStep = async (story: string, step: ChildStep, info: StoryInfo, resume: boolean, prompt?: string) => {
    const lab = label(story, step);
    // A resumed step keeps the dirty list of its first start: the dead run's partial edits are part of this step's work,
    // and must be committed with it and count as its change (seen 2026-12-02: they were left out of the commit).
    // A fresh child starts from the tree as it is: a merge of master or a commit of the owner since the last
    // pipeline commit is not this step's change. A resumed child keeps the saved baseline.
    if (guard && !resume) state.sliceRows = await deps.sprintRows!();
    const first = await deps.snapshot();
    const kept = resume && state.current?.story === story && state.current.step === step ? state.current.dirtyBefore : undefined;
    let resumingHold = resume && state.current?.story === story && state.current.step === step && state.current.held === true;
    // An owner rule can keep a multi-part story `in-progress` after dev or after review ("Status after review: in-progress" in the decisions file,
    // FIND-261213-k3v). After a review that holds only when no review item is open; anything else still stops.
    const when = step === "dev" || step === "followup" || step === "followup2" ? "dev" : step === "review" || step === "review2" || step === "review3" ? "review" : undefined;
    const declared = when && deps.decisions ? declaredStatus(await deps.decisions.read(), story, when) : undefined;
    const keptByRule = (i: StoryInfo) => declared === "in-progress" && i.status === "in-progress" && (when === "dev" || (!(i.openPatches ?? 0) && !(i.openDecisions ?? 0)));
    const statusOk = (i: StoryInfo) => i.status === EXPECTED_STATUS[step] || keptByRule(i) || (step === "review" && followupDue(i)) || (step === "review2" && extraAllowed(story) && followupDue(i));
    if (resumingHold && !statusOk(await deps.readStory(story))) {
      // The owner reverted more than the other story's row (the status of this one went with it): the child has to finish again.
      deps.log(`${titled(story, info)}: held ${step} no longer has status ${EXPECTED_STATUS[step]}; running the child again`);
      resumingHold = false;
    }
    const keptHead = kept ? state.current?.headBefore : undefined;
    state.current = { story, step, label: lab, dirtyBefore: kept ?? first.dirty, headBefore: keptHead ?? first.head, ...(resumingHold ? { held: true } : {}) };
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
      decide:
        step === "review" || step === "review2" || step === "review3"
          ? async (req) => {
              const d = await decide({ kind: "review-question", story, title: info.title, req });
              if (d.kind === "answer") {
                state.delegated!.push(req.requestId);
                await save();
              }
              return d;
            }
          : undefined,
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

    const before: Snapshot = kept ? { ...first, dirty: kept, head: keptHead ?? first.head } : first;
    // After a HOLD the child had finished; its work is in the tree, so it is not run again (the dev tests are repeated below).
    let result: ChildResult = { exitCode: 0, testsPassed: false };
    let after = await deps.snapshot();
    if (!resumingHold) {
      result = await run(resume, prompt);
      after = await deps.snapshot();
      if (!changed(before, after)) {
        deps.log(`${titled(story, info)}: ${step} changed nothing; resuming once`);
        result = await run(true, NOTHING_CHANGED);
        after = await deps.snapshot();
        if (!changed(before, after)) throw new Stop(`${lab} changed nothing, even after a resume`);
      }
    }

    const now = await deps.readStory(story);
    if (!statusOk(now)) {
      throw new Stop(
        step === "review3"
          ? `review of ${titled(story, info)} still has open items after its extra follow-up round (status ${now.status ?? "missing"}, expected done); there is no further round, the owner decides`
          : step === "review2"
          ? `review of ${titled(story, info)} still has open items after its follow-up round (status ${now.status ?? "missing"}, expected done)${followupDue(now) ? `; to let one more follow-up round fix them, resume with --extra-followup ${story}` : ""}`
          : step === "review"
            ? `review of ${titled(story, info)} left action items open (status ${now.status ?? "missing"}, expected done${(now.openDecisions ?? 0) > 0 ? `; ${now.openDecisions} decision(s) are still open, the follow-up round starts only when none is` : ""}${now.status === "in-progress" && !(now.openPatches ?? 0) && !(now.openDecisions ?? 0) && !declared ? `; if an owner rule keeps this story in-progress, add the line "Status after review: in-progress" to its section of the decisions file and resume` : ""})`
            : `after ${step} of ${titled(story, info)} the status is ${now.status ?? "missing"}, expected ${EXPECTED_STATUS[step]}${now.status === "in-progress" && when && !declared ? `; if an owner rule keeps this story in-progress, add the line "Status after ${when}: in-progress" to its section of the decisions file and resume` : ""}`,
      );
    }
    if ((step === "followup" || step === "followup2") && (now.openPatches ?? 0) > 0) {
      throw new Stop(`the follow-up round of ${titled(story, info)} left ${now.openPatches} review item(s) unchecked; there is no second follow-up, the owner decides`);
    }
    if (step === "create" && !now.storyFile) throw new Stop(`create of ${titled(story, info)} left no story file`);

    // Slice guard: another story's row or file in this step's changes is held for the owner, never committed or added.
    if (guard) {
      const touched = outsideTouched(guard.stories, state.sliceRows ?? {}, await deps.sprintRows!(), after.dirty.filter((p) => !before.dirty.includes(p)), state.heldAccepted ?? [], guard.artifactsDir);
      if (touched.length) {
        state.current = { ...state.current!, held: true };
        await save();
        throw new Stop(
          `HOLD: ${titled(story, info)}, ${step}: ${touched.map((t) => `Story ${t.id} (${t.why})`).join("; ")} outside slice ${guard.id}. Nothing was committed and the story is not added to the batch. ` +
            `Revert it and resume, or accept that the step commits it: resume with --accept-held ${touched.map((t) => t.id).join(",")}`,
        );
      }
      if (state.current?.held) {
        // Released: from here a failing test or check is the child's to fix, so a resume runs the child again.
        state.current = { ...state.current, held: undefined };
        await save();
      }
    }

    if ((step === "dev" || step === "followup" || step === "followup2") && !(result.testsPassed && !result.fixAttempted)) {
      const t = await deps.runCheck("test");
      if (!t.pass) throw new Stop(`tests fail after ${step} of ${titled(story, info)}${result.fixAttempted ? " and its one bmad-quick-dev fix" : ""}: ${t.summary}`);
    }
    return before;
  };

  /** Stages only what became dirty during the step, commits, and pushes with --push. */
  const finishStep = async (story: string, step: Step, info: StoryInfo, before: Snapshot, detail?: string) => {
    const now = await deps.snapshot();
    const paths = now.dirty.filter((p) => !before.dirty.includes(p) && !NEVER_STAGE.some((re) => re.test(p)));
    // The gate approval is written into the decisions file; when that file was already dirty it is not "new", yet it must be committed.
    const decisionsFile = deps.decisions?.file;
    if (step === "gate" && decisionsFile && now.dirty.includes(decisionsFile) && !paths.includes(decisionsFile)) paths.push(decisionsFile);
    const made = await deps.commit(paths, `pipeline(${opts.batch}): ${titled(story, info)}, ${step}${detail ? ` (${detail})` : ""}`);
    if (made && opts.push) await deps.push();
    (state.done[story] ??= []).push(step);
    state.current = undefined;
    if (guard) state.sliceRows = await deps.sprintRows!();
    await save();
    deps.log(`STEP ${titled(story, info)}: ${step} done${made ? "" : " (nothing to commit)"}${detail ? ` -- ${detail}` : ""}`);
  };

  const gateStep = async (story: string, info: StoryInfo) => {
    let ownerAsked = false; // after a change request the owner, not the decider, confirms the revised story
    for (;;) {
      const md = deps.decisions ? await deps.decisions.read() : "";
      if (md && gateGranted(md, story)) {
        deps.log(`STEP ${titled(story, info)}: gate granted in the decisions file`);
        return;
      }
      if (state.gateApproved!.includes(story)) {
        deps.log(`STEP ${titled(story, info)}: gate approved earlier in this batch (pipeline state)`);
        return;
      }
      const before = await deps.snapshot();
      let note: string | undefined;
      // The decisions file may say the gate is not delegated: then the decider is not called, and the owner is asked without a note.
      const delegable = !md || gateDelegable(md, story);
      const d: Decision = ownerAsked
        ? { kind: "escalate", reason: "the story was revised at the owner's request; the owner confirms" }
        : !delegable
          ? { kind: "escalate", reason: "the decisions file says the gate is not delegated" }
          : await decide({ kind: "gate", story, title: info.title, storyFile: info.storyFile });
      if (d.kind === "approve") {
        const by = "delegate: decider";
        await deps.decisions?.update((m) => recordGate(m, story, by, deps.today(), `Source: ${d.source}`));
        deps.log(`DELEGATED gate of ${titled(story, info)}: approved (source ${d.source})`);
        state.gateDelegations = (state.gateDelegations ?? 0) + 1;
        state.gateApproved!.push(story);
        await finishStep(story, "gate", info, before, `approved by ${by}, source ${d.source}`);
        return;
      }
      if (d.kind === "escalate" && delegable && (deps.decide || ownerAsked)) note = d.reason;
      const a = await deps.askGate(story, info, note);
      if (a.kind === "stop") throw new Stop(`owner stopped at the gate of ${titled(story, info)}`);
      if (a.kind === "approve") {
        await deps.decisions?.update((m) => recordGate(m, story, a.by, deps.today()));
        state.gateApproved!.push(story);
        await finishStep(story, "gate", info, before, `approved by ${a.by}`);
        return;
      }
      ownerAsked = true;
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

  /** One ledger entry per finished story of a slice run, built from its git range and committed on its own. */
  const appendLedger = async (story: string, info: StoryInfo) => {
    const file = ledgerPath(guard!.id);
    const h = state.heads?.[story];
    const to = (await deps.snapshot()).head;
    const files = h ? await deps.sliceFiles!.changedBetween(h.start, to) : undefined;
    const entry = ledgerEntry({ story, batch: opts.batch, title: info.title, date: deps.today(), from: h?.start, to, files });
    await deps.sliceFiles!.update(file, (t) => addLedgerEntry(t, guard!.id, story, opts.batch, entry));
    const made = await deps.commit([file], `pipeline(${opts.batch}): ${titled(story, info)}, ledger`);
    if (made && opts.push) await deps.push();
    deps.log(`LEDGER ${titled(story, info)}: entry ${made ? "added" : "already there"} in ${file}`);
    await recordUsage(opts, deps);
  };

  /**
   * Before a story's first dev step: the row goes to `in-progress` in its own commit and a small PR carries it to master.
   * Only with --push. A story master already shows as in-progress or later while this branch still has it ready-for-dev was
   * taken by another session: stop, the owner decides.
   */
  const claimStory = async (story: string, info: StoryInfo) => {
    const claim = deps.claim!;
    if (info.status === "ready-for-dev") {
      const master = await claim.masterStatus(story, info);
      if (rank(master) >= rank("in-progress")) {
        throw new Stop(`REFUSED: master already shows ${titled(story, info)} as ${master}, so another session has taken it. The owner decides; resume only when the row on master is ready-for-dev again or this batch drops the story`);
      }
      const before = await deps.snapshot();
      await claim.mark(story, info);
      const now = await deps.snapshot();
      const paths = now.dirty.filter((p) => !before.dirty.includes(p) && !NEVER_STAGE.some((re) => re.test(p)));
      const made = await deps.commit(paths, `pipeline(${opts.batch}): ${titled(story, info)}, in-progress (early checkpoint)`);
      if (made) await deps.push();
    }
    const r = await claim.openPr(story, info);
    (state.statusPrs ??= {})[story] = r.kind === "behind" ? { masterStatus: r.masterStatus } : { pr: r.pr };
    await save();
    deps.log(
      r.kind === "behind"
        ? `STATUS ${titled(story, info)}: master already shows ${r.masterStatus}; no PR needed`
        : `STATUS PR ${titled(story, info)}: in-progress ${r.kind === "opened" ? "opened" : "already open"} as pull request ${r.pr} (branch ${r.branch}); ` +
          (claim.mergeWhenGreen ? "the script merges it when its required checks are green" : "merge it so master shows the story as taken"),
    );
    if (r.kind !== "behind") watchMerge(story, info, r.pr);
  };

  /** Starts the merge of a status PR in the background; its outcome is one log line, and a refusal never stops the run. */
  const watchMerge = (story: string, info: StoryInfo, pr: number) => {
    const watch = deps.claim?.mergeWhenGreen;
    if (!watch) return;
    merges.push(
      watch(story, info, pr)
        .catch((err): StatusPrMergeOutcome => ({ merged: false, reason: err instanceof Error ? err.message : String(err) }))
        .then((o) => {
          if (o.merged) {
            const rec = state.statusPrs?.[story];
            if (rec) rec.merged = true; // saved with the next state write; a resume that misses it finds the PR merged and says so
            deps.log(`STATUS PR MERGED ${titled(story, info)}: pull request ${pr} is in master${o.by === "other" ? " (merged by someone else)" : ""}`);
          } else {
            deps.log(`STATUS PR NOT MERGED ${titled(story, info)}: pull request ${pr}: ${o.reason}; merge it by hand so master shows the story as taken`);
          }
        }),
    );
  };

  const savedCurrent = opts.resume ? state.current : undefined;

  /** The owner's flag is the approval; it is written to the decisions file once, so the next session can see it. */
  const recordExtraRound = async (story: string) => {
    const id = `extra-followup-${story}`;
    if (!deps.decisions || state.relayed.includes(id)) return;
    await deps.decisions.update((md) =>
      appendRelayedAnswer(md, story, {
        requestId: id,
        question: "The second review left patch items. Run one extra follow-up round?",
        answer: "Yes, one extra follow-up round and a third review, then stop (owner, --extra-followup).",
        by: "owner",
        date: deps.today(),
      }),
    );
    state.relayed.push(id);
    await save();
  };

  // A resume: a status PR opened by the dead run and not yet merged is waited for again (the claim step is skipped for it).
  if (opts.push && deps.claim?.mergeWhenGreen) {
    for (const story of opts.stories) {
      const rec = state.statusPrs?.[story];
      if (rec?.pr && !rec.merged) watchMerge(story, await deps.readStory(story), rec.pr);
    }
  }

  for (const story of opts.stories) {
    let info = await deps.readStory(story);
    const md = deps.decisions ? await deps.decisions.read() : "";
    let step = startStep(info.status, (!!md && gateGranted(md, story)) || state.gateApproved!.includes(story));
    if (step === "skip") {
      deps.log(`${titled(story, info)}: already done, skipped`);
      // A run that died between the review commit and the ledger commit left no entry; the append is idempotent.
      if (guard && state.heads?.[story]) await appendLedger(story, info);
      skippedDone = true;
      finished.push(story);
      continue;
    }
    // A restart between two steps of the review rounds: `state.done` says where the story stands. A step that was running
    // when the process died (`inFlight`) is resumed whatever the status says.
    const doneSteps = state.done[story] ?? [];
    const has = (x: Step) => doneSteps.includes(x);
    const inFlight = savedCurrent && savedCurrent.story === story && savedCurrent.step !== "gate" ? savedCurrent.step : undefined;
    // A story an owner rule keeps `in-progress` (FIND-261213-k3v): the status no longer says where it stands, `state.done` does.
    if (step === "dev" && info.status === "in-progress" && deps.decisions && !(info.openPatches ?? 0) && !(info.openDecisions ?? 0)) {
      const mdNow = await deps.decisions.read();
      // The last finished step decides: a follow-up round still needs its next review.
      const lastDone = doneSteps[doneSteps.length - 1];
      const lastReview = lastDone === "review" || lastDone === "review2" || lastDone === "review3" ? lastDone : undefined;
      if (lastReview && declaredStatus(mdNow, story, "review") === "in-progress") {
        deps.log(`${titled(story, info)}: ${lastReview} done and the decisions file keeps the story in-progress; nothing left to run`);
        if (guard && state.heads?.[story]) await appendLedger(story, info);
        finished.push(story);
        continue;
      }
    }
    if (step === "dev" && info.status === "in-progress" && has("dev") && deps.decisions && declaredStatus(await deps.decisions.read(), story, "dev") === "in-progress") {
      if (has("followup2") && !has("review3")) step = "review3";
      else if (has("followup") && !has("review2")) step = "review2";
      else if (!has("review")) step = "review";
    }
    if (step === "dev" && info.status === "in-progress" && has("review")) {
      if (!has("followup")) step = "followup";
      else if (has("followup2")) return stopped(`review of ${titled(story, info)} still has open items after its extra follow-up round (status in-progress); there is no further round, the owner decides`, finished, deps);
      else if (extraAllowed(story) && (has("review2") || inFlight === "review2")) step = has("review2") ? "followup2" : "review2";
      else return stopped(`review of ${titled(story, info)} still has open items after its follow-up round (status in-progress); to let one more follow-up round fix them, resume with --extra-followup ${story}`, finished, deps);
    } else if (step === "review") {
      if (has("followup2")) step = "review3";
      else if (has("followup")) step = "review2";
    }
    if (inFlight) step = inFlight;
    deps.log(`${titled(story, info)}: starts at ${step}`);
    // Recorded for every run: the ledger needs `start`, and the second review needs `beforeDev` (the story's whole diff).
    state.heads ??= {};
    state.heads[story] ??= { start: (await deps.snapshot()).head };
    await save();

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
        if (deps.beforeDev && !setupDone) {
          setupDone = true;
          deps.log(`STEP setup: ${await deps.beforeDev()}`);
        }
        if (opts.push && deps.claim && !state.statusPrs?.[story]) {
          try {
            await claimStory(story, info);
          } catch (err) {
            if (err instanceof Stop) throw err;
            throw new Stop(`the early in-progress checkpoint of ${titled(story, info)} failed: ${(err instanceof Error ? err.message : String(err)).slice(0, 300)}. Fix it, then resume with --resume`);
          }
          info = await deps.readStory(story);
        }
        state.heads![story].beforeDev ??= (await deps.snapshot()).head;
        await save();
        const devResumed = savedCurrent?.story === story && savedCurrent.step === "dev";
        const b = await runChildStep(story, "dev", info, devResumed, devResumed ? undefined : devPrompt({ id: story, title: info.title, storyFile: info.storyFile }));
        await finishStep(story, "dev", info, b);
        step = "review";
      }
      if (step === "review") {
        const b = await runChildStep(story, "review", info, savedCurrent?.story === story && savedCurrent.step === "review");
        const post = await deps.readStory(story);
        const due = followupDue(post);
        await finishStep(story, "review", info, b, due ? `${post.openPatches} patch item(s) left for the follow-up round` : undefined);
        step = due ? "followup" : "skip"; // "skip": nothing left to run for this story
      }
      if (step === "followup") {
        info = await deps.readStory(story);
        const resumed = savedCurrent?.story === story && savedCurrent.step === "followup";
        const b = await runChildStep(story, "followup", info, resumed, resumed ? undefined : followupPrompt({ id: story, title: info.title, storyFile: info.storyFile }, info.openPatches ?? 0));
        await finishStep(story, "followup", info, b);
        step = "review2";
      }
      if (step === "review2") {
        info = await deps.readStory(story);
        const resumed = savedCurrent?.story === story && savedCurrent.step === "review2";
        const b = await runChildStep(story, "review2", info, resumed, resumed ? undefined : secondReviewPrompt({ id: story, title: info.title, storyFile: info.storyFile }, state.heads?.[story]?.beforeDev));
        const post = await deps.readStory(story);
        const extra = extraAllowed(story) && followupDue(post);
        await finishStep(story, "review2", info, b, extra ? `${post.openPatches} patch item(s) left; the owner approved one extra follow-up round (--extra-followup)` : undefined);
        step = extra ? "followup2" : "skip";
      }
      if (step === "followup2") {
        info = await deps.readStory(story);
        const resumed = savedCurrent?.story === story && savedCurrent.step === "followup2";
        await recordExtraRound(story);
        const b = await runChildStep(story, "followup2", info, resumed, resumed ? undefined : followupPrompt({ id: story, title: info.title, storyFile: info.storyFile }, info.openPatches ?? 0, 2));
        await finishStep(story, "followup2", info, b);
        step = "review3";
      }
      if (step === "review3") {
        info = await deps.readStory(story);
        const resumed = savedCurrent?.story === story && savedCurrent.step === "review3";
        const b = await runChildStep(story, "review3", info, resumed, resumed ? undefined : secondReviewPrompt({ id: story, title: info.title, storyFile: info.storyFile }, state.heads?.[story]?.beforeDev, 3));
        await finishStep(story, "review3", info, b);
      }
      if (guard) await appendLedger(story, info);
      finished.push(story);
    } catch (err) {
      if (err instanceof Stop) return stopped(err.message, finished, deps);
      throw err;
    }
  }

  /** One fresh review of the whole branch, one fix round, one more fresh review; then the owner (root-consultant-spec.md, section 6). */
  const sliceReviewStep = async () => {
    const id = guard!.id;
    const sr = (state.sliceReview ??= { done: [] });
    const stories: PromptStory[] = [];
    for (const sid of opts.stories) {
      const i = await deps.readStory(sid);
      stories.push({ id: sid, title: i.title, storyFile: i.storyFile });
    }
    const phase = async (name: "review1" | "fix" | "review2", step: SliceChildStep, skill: string, prompt: string) => {
      if (sr.done.includes(name)) return;
      const resume = sr.running === name;
      const skipChild = resume && sr.held === true; // the child had finished; only the hold check and the commit are left
      const file = name === "review2" ? reviewPath(id, 2) : reviewPath(id, 1);
      if (!resume) {
        // A fresh child starts from the tree as it is, and from no review file of an earlier run (a part batch shares the slice id).
        state.sliceRows = await deps.sprintRows!();
        if (step === "slice-review") await deps.sliceFiles!.remove(file);
      }
      const first = await deps.snapshot();
      sr.dirtyBefore = resume && sr.dirtyBefore ? sr.dirtyBefore : first.dirty;
      sr.running = name;
      await save();
      const before: Snapshot = { ...first, dirty: sr.dirtyBefore };
      const label = `${id}/${name}`;
      if (!skipChild) {
        const spec: ChildSpec = { story: id, step, skill, label, resume, prompt: resume ? SLICE_CONTINUE : prompt, decisions: deps.decisions ? await deps.decisions.makeExtract(id, label) : undefined };
        const hooks: ChildHooks = { onPending: () => undefined, onAnswered: (req, ans) => writeBack(id, req, ans) };
        const res = await deps.runChild(spec, hooks);
        if (res.exitCode !== 0) {
          throw new Stop(res.usageLimit ? `usage limit hit in ${label}; ${res.usageLimit}. Say "resume" after the reset` : `${label} exited ${res.exitCode}`);
        }
      }
      const after = await deps.snapshot();
      // What became dirty during the phase, plus a review file the owner edited since (a Result line changed by hand is committed too).
      const fresh = after.dirty.filter((p) => (!before.dirty.includes(p) || isReviewFile(p)) && !NEVER_STAGE.some((re) => re.test(p)));
      if (step === "slice-review") {
        if (after.head !== first.head) throw new Stop(`the slice review ${name} of ${id} made a commit; a review child leaves its work uncommitted`);
        const bad = fresh.filter((p) => !reviewMayTouch(p));
        if (bad.length) throw new Stop(`the slice review ${name} of ${id} changed ${bad.join(", ")}; a review child writes only its review file and the backlog files`);
        if (!fresh.includes(file)) throw new Stop(`the slice review ${name} of ${id} wrote no ${file}`);
        if (!parseSliceResult(await deps.sliceFiles!.readText(file))) {
          throw new Stop(`the slice review ${name} of ${id} wrote no Result line as the last line of ${file}; resume to let the same child finish it`);
        }
      }
      const touched = outsideTouched(guard!.stories, state.sliceRows ?? {}, await deps.sprintRows!(), fresh, state.heldAccepted ?? [], guard!.artifactsDir);
      if (touched.length) {
        sr.held = true;
        await save();
        throw new Stop(`HOLD: slice ${id}, ${name}: ${touched.map((t) => `Story ${t.id} (${t.why})`).join("; ")} outside slice ${id}. Nothing was committed. Revert it and resume, or resume with --accept-held ${touched.map((t) => t.id).join(",")}`);
      }
      if (sr.held) {
        sr.held = undefined;
        await save();
      }
      if (step === "slice-fix") {
        if (!changed(before, after)) throw new Stop(`${label} changed nothing; the patches of ${reviewPath(id, 1)} are still open`);
        const t = await deps.runCheck("test");
        if (!t.pass) throw new Stop(`tests fail after the slice fix round of ${id}: ${t.summary}`);
      }
      const made = await deps.commit(fresh, `pipeline(${opts.batch}): slice ${id}, ${name}`);
      if (made && opts.push) await deps.push();
      state.sliceRows = await deps.sprintRows!();
      sr.done.push(name);
      sr.running = undefined;
      sr.dirtyBefore = undefined;
      await save();
      deps.log(`STEP slice ${id}: ${name} done${made ? "" : " (nothing to commit)"}`);
    };
    const resultOf = async (n: 1 | 2) => parseSliceResult(await deps.sliceFiles!.readText(reviewPath(id, n)));

    await phase("review1", "slice-review", "bmad-code-review", sliceReviewPrompt(id, 1, stories));
    const r1 = await resultOf(1);
    deps.log(`SLICE REVIEW ${id}: review 1 -> ${r1 ?? "no Result line"}`);
    if (!r1) throw new Stop(`the slice review of ${id} wrote no Result line in ${reviewPath(id, 1)}`);
    if (r1 === "clean") return;
    if (r1 === "decisions-needed") {
      throw new Stop(`the slice review of ${id} raised decisions only the owner can take: ${reviewPath(id, 1)}. Record them in the decisions file, change its Result line to patches or clean, and resume`);
    }
    await phase("fix", "slice-fix", "bmad-quick-dev", sliceFixPrompt(id, stories));
    // A slice of one story has no cross-story view: review 2 would read the same diff the story's own reviews read, and the spike on Story 0.57
    // (slice C8) showed those rounds never converge (6, then 7 items). The fix round and its tests are the end of it; the open count is logged.
    if (opts.stories.length === 1) {
      deps.log(`SLICE REVIEW ${id}: single-story slice, no second review; the fix round and its tests close it (the fixes were not re-reviewed)`);
      return;
    }
    await phase("review2", "slice-review", "bmad-code-review", sliceReviewPrompt(id, 2, stories));
    const r2 = await resultOf(2);
    deps.log(`SLICE REVIEW ${id}: review 2 -> ${r2 ?? "no Result line"}`);
    if (r2 !== "clean") {
      throw new Stop(`the slice review of ${id} still has open items after its fix round (${r2 ?? "no Result line"}): ${reviewPath(id, 2)}. There is no third round; the owner decides`);
    }
  };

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

  if (guard) {
    if (opts.noSliceReview) deps.log(`SLICE REVIEW ${guard.id}: skipped (--no-slice-review)`);
    else {
      try {
        await sliceReviewStep();
      } catch (err) {
        if (err instanceof Stop) return stopped(err.message, finished, deps);
        throw err;
      }
    }
  }

  // Pull master first: the branch the owner opens a pull request from contains master. After the slice review, so the review ranges stay the batch's own.
  if (opts.push && deps.syncMaster) {
    try {
      const merged = await deps.syncMaster();
      if (merged) {
        deps.log(`MASTER ${merged}`);
        await deps.push();
      }
    } catch (err) {
      return stopped(err instanceof Error ? err.message : String(err), finished, deps);
    }
  }

  // The status PRs of the slice are merged by now in the usual run (dev takes longer than their checks); wait for any that is not.
  if (merges.length) {
    await Promise.all(merges);
    await save();
  }

  await reportAnswers(state, deps);
  await recordUsage(opts, deps);
  const unrecorded = state.delegated!.filter((id) => !state.relayed.includes(id));
  deps.log(`DONE: ${finished.length} stories finished (${finished.join(", ")})${unrecorded.length ? `; ${unrecorded.length} delegated answers not recorded` : ""}`);
  return { ok: true, finished, unrecorded, delegations: state.delegated!.length + (state.gateDelegations ?? 0) };
}

/** HEAD, the set of dirty paths and the content hash are all equal. */
export function sameTree(a: Snapshot, b: Snapshot): boolean {
  return a.head === b.head && a.diff === b.diff && a.dirty.length === b.dirty.length && a.dirty.every((p) => b.dirty.includes(p));
}

/**
 * HEAD moved, a path became dirty, or the content of the tree changed. The content hash matters after a resume: the
 * dead run's partial edits are already dirty when the step starts, so a resumed child that only finishes editing
 * those files adds no new path (seen 2026-12-02: a review was wrongly nudged with "you changed nothing").
 */
function changed(a: Snapshot, b: Snapshot): boolean {
  return a.head !== b.head || b.dirty.some((p) => !a.dirty.includes(p)) || (a.diff !== undefined && b.diff !== undefined && a.diff !== b.diff);
}

function stopped(reason: string, finished: string[], deps: Deps): Outcome {
  deps.log(`STOP: ${reason}`);
  return { ok: false, reason, finished, unrecorded: [], delegations: 0 };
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
