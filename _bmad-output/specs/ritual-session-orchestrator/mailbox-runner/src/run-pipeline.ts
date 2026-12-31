/**
 * Runs create -> gate -> dev -> review for a list of stories without an LLM in the loop
 * (pipeline-design.md). The engine is pipeline-core.ts; this file is the CLI and the real Deps.
 * It makes no model call itself: children are started with launch-detached and watched by their log.
 *
 *   tsx src/launch-detached.ts --mailbox ../mailbox --label pipeline/<batch> -- \
 *     tsx src/run-pipeline.ts --batch <batch> --stories 11.4,11.7 --cwd <root> --config <preset> \
 *       --decisions decisions/<batch>.md [--resume] [--push] [--test-command "<cmd>"]
 *
 * With --slice <id> (root-consultant-spec.md, section 2) the stories come from the slice manifest of
 * epic-11-12-execution-slices.md, and a step that touches a story outside the slice stops with HOLD:
 * (--accept-held <ids> on the resume lets it commit those rows). Every run with --push merges each story's early status PR itself
 * once its checks are green (STATUS PR MERGED / NOT MERGED lines; owner's rule of 2026-12-28).
 *
 * Its own log carries only: QUESTION lines, one STEP line per finished step, STOP: <reason>, DONE.
 * Child output stays in the child logs under <mailbox>/logs/.
 */

import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { deciderPrompt, parseDecisionLine, resolveDecision, type DecideRequest, type Decision } from "./decider.js";
import { getSkillConfig, setConfigOverride } from "./skill-config.js";
import { loadSprintStatus, findStatusEntry, findStoryFile, dashKeyToDotted } from "./bmad-artifacts.js";
import { resolveFromRepo } from "./resolve-slice.js";
import { logPaths, EXIT_MARKER, isOurProcess, safeLabel } from "./detached.js";
import { updateFile, writeExtract } from "./decisions-context.js";
import { ensureMailboxDirs, markResolved, pollForAnswer, writePendingRequest, type MailboxAnswer, type PendingRequest } from "./mailbox.js";
import { mergeStep, realGh, repoFromRemote } from "./merge.js";
import { masterStatusOf, openStatusPr, type StatusPrIo } from "./status-pr.js";
import { mergeStatusPrWhenGreen } from "./status-pr-merge.js";
import { syncMaster } from "./sync-master.js";
import { answeredWhileDown, findReusableAnswer, retireGateQuestions, retireStale, takeUnconsumedGateAnswer } from "./stale-requests.js";
import { recordKilledRun } from "./killed-run-usage.js";
import { countOpenReviewItems } from "./story-followup.js";
import { runPipeline, SKILL, Stop, type ChildHooks, type ChildResult, type ChildSpec, type Deps, type GateAnswer, type PipelineState, type SliceGuard, type StoryInfo } from "./pipeline-core.js";
import { setUsageSection, usagePath } from "./slice-ledger.js";
import { usageSection } from "./usage-report.js";
import { PIPELINE_ENV } from "./child-defaults.js";

const exec = promisify(execFile);
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const TSX_CLI = path.join(SRC_DIR, "..", "node_modules", "tsx", "dist", "cli.mjs");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The baseline file to use: --baseline, else test-baseline.json beside the runner's package.json when it exists. */
function baselineFile(flag: string | undefined, root: string): string | undefined {
  if (flag) return path.resolve(root, flag);
  const dflt = path.join(SRC_DIR, "..", "test-baseline.json");
  return existsSync(dflt) ? dflt : undefined;
}

/**
 * The preset every ritual runs with unless --config says otherwise. Without it the active `ritual-config.json`
 * applies, which sends dev to Cline/Gemini (not usable in the cloud). Pass `--config ritual-config.json` for that.
 */
export const DEFAULT_CONFIG = "all-claude-medium";

/**
 * One line per Claude step whose model cannot run in "auto" permission mode (haiku): the SDK then falls back to
 * "default" and every Bash command of that child is relayed to the owner, so the batch stalls (seen 2026-12-02).
 */
export function permissionModeWarnings(configOf: (skill: string) => { runtime?: string; model?: string } | undefined): string[] {
  return [...new Set(Object.values(SKILL))].flatMap((skill) => {
    const c = configOf(skill);
    return c?.runtime === "claude" && /haiku/i.test(c.model ?? "")
      ? [`WARNING: ${skill} runs on ${c.model}, which does not support the "auto" permission mode: every command of its child would be relayed to the owner. Use a sonnet or opus preset (all-claude-medium)`]
      : [];
  });
}

const VALUE_FLAGS = ["--batch", "--stories", "--cwd", "--mailbox", "--config", "--decisions", "--implementation-artifacts", "--baseline", "--test-command", "--check-timeout-ms", "--poll-ms", "--slice", "--accept-held", "--extra-followup", "--runs-in"];
const BOOL_FLAGS = ["--resume", "--push", "--merge", "--no-setup", "--no-slice-review"];

/**
 * An argument this command does not know is refused. A flag that is ignored can switch a guard off:
 * `--slice=C5` or `--slices C5` would run the pipeline with no slice (found by the review of 2026-12-04).
 */
function refuseUnknownFlags(argv: string[]): void {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (VALUE_FLAGS.includes(a)) i++; // its value, whatever it looks like
    else if (!BOOL_FLAGS.includes(a)) throw new Error(`unknown argument "${a}". Flags: ${[...VALUE_FLAGS, ...BOOL_FLAGS].join(" ")}`);
  }
}

export function parseArgs(argv: string[]) {
  refuseUnknownFlags(argv);
  const get = (f: string) => {
    const i = argv.indexOf(f);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  /** A flag that guards the run must carry a value: ignoring `--slice` with no value would switch the guard off. */
  const guardValue = (f: string): string | undefined => {
    if (!argv.includes(f)) return undefined;
    const v = get(f);
    if (!v || v.startsWith("--") || !v.trim()) throw new Error(`${f} needs a value`);
    return v.trim();
  };
  const slice = guardValue("--slice");
  const runsIn = guardValue("--runs-in") ?? "cloud";
  if (runsIn !== "cloud" && runsIn !== "local") throw new Error(`--runs-in must be cloud or local, got "${runsIn}"`);
  const acceptHeld = guardValue("--accept-held")?.split(",").map((s) => s.trim()).filter(Boolean);
  if (argv.includes("--accept-held") && !acceptHeld?.length) throw new Error("--accept-held needs at least one story id");
  if (acceptHeld && !slice) throw new Error("--accept-held only applies to a run with --slice");
  const extraFollowup = guardValue("--extra-followup")?.split(",").map((s) => s.trim()).filter(Boolean);
  if (argv.includes("--extra-followup") && !extraFollowup?.length) throw new Error("--extra-followup needs at least one story id");
  const batch = get("--batch");
  const stories = get("--stories")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
  if (argv.includes("--stories") && !stories.length) throw new Error("--stories needs at least one story id");
  const cwd = get("--cwd");
  if (!batch || (!stories.length && !slice) || !cwd) {
    throw new Error(
      "Required: --batch <name> (--stories a,b | --slice <id>, which takes the whole slice) --cwd <repo-root> [--accept-held a,b, after a HOLD] [--extra-followup a,b, one more follow-up round the owner approved after the second review] [--no-slice-review] [--mailbox <dir>] [--config <preset>, default " + DEFAULT_CONFIG + "] [--decisions <file>] " +
        '[--implementation-artifacts <dir>] [--test-command "<cmd>"] [--check-timeout-ms N] [--resume] [--push] [--merge] [--no-setup]',
    );
  }
  const root = path.resolve(cwd);
  return {
    batch,
    stories,
    slice,
    runsIn: runsIn as "cloud" | "local",
    acceptHeld,
    extraFollowup,
    cwd: root,
    mailbox: path.resolve(get("--mailbox") ?? path.join(SRC_DIR, "..", "..", "mailbox")),
    config: get("--config") ?? DEFAULT_CONFIG,
    decisions: get("--decisions") ? path.resolve(root, get("--decisions")!) : undefined,
    artifacts: path.resolve(root, get("--implementation-artifacts") ?? "_bmad-output/implementation-artifacts"),
    // Baseline of failures on a clean master (test-baseline.ts); only new failures count. With one, turbo must
    // keep going past a failing task, or the failures of the other packages would never show.
    baseline: baselineFile(get("--baseline"), root),
    testCommand: get("--test-command") ?? (baselineFile(get("--baseline"), root) ? "pnpm test -- --continue" : "pnpm test"),
    checkTimeoutMs: Number(get("--check-timeout-ms") ?? 60 * 60 * 1000),
    resume: argv.includes("--resume"),
    noSliceReview: argv.includes("--no-slice-review"),
    push: argv.includes("--push"),
    merge: argv.includes("--merge"),
    setup: argv.includes("--no-setup") ? undefined : "scripts/cloud-db-setup.sh",
    pollMs: Number(get("--poll-ms") ?? 3000),
  };
}
type Args = ReturnType<typeof parseArgs>;

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await exec("git", args, { cwd, maxBuffer: 64 * 1024 * 1024 })).stdout;
}

/** A line that says when a usage limit lifts, from a child's closing text. */
export function findUsageLimit(log: string): string | undefined {
  const tail = log.split("[run-ritual] final result:").pop() ?? log;
  return tail.split(/\r?\n/).find((l) => /(usage|rate) limit|limit (reached|hit)|hit your .*limit|\d+-hour limit|weekly limit|resets? (at|in|on|\d)/i.test(l))?.trim().slice(0, 200);
}

/** Paths from `git status --porcelain -z`; a rename or copy lists its old path as a second entry, skipped here. */
export function parsePorcelainZ(raw: string): string[] {
  const parts = raw.split("\0").filter(Boolean);
  const paths: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    paths.push(parts[i].slice(3));
    if (/^[RC]/.test(parts[i])) i++;
  }
  return paths;
}

/**
 * The command of one child, after `launch-detached.ts ... --`. dev runs through the act script (tests
 * included); a resumed dev goes through dispatch-ritual and the engine repeats the tests itself. The
 * label is left to the child's default, "<story>/<skill>", which is what spec.label holds.
 */
export function childCommand(spec: ChildSpec, a: Pick<Args, "mailbox" | "cwd" | "config" | "testCommand" | "checkTimeoutMs"> & { baseline?: string }): string[] {
  const viaAct = spec.step === "dev" && !spec.resume;
  return [
    TSX_CLI,
    path.join("src", viaAct ? "run-act-with-checks.ts" : "dispatch-ritual.ts"),
    "--skill", spec.skill, "--story", spec.story,
    "--mailbox", a.mailbox, "--cwd", a.cwd,
    ...(a.config ? ["--config", a.config] : []),
    ...(spec.decisions ? ["--decisions", spec.decisions] : []),
    ...(viaAct ? ["--checks", "test", "--test-command", a.testCommand, "--check-timeout-ms", String(a.checkTimeoutMs), ...(a.baseline ? ["--baseline", a.baseline] : [])] : []),
    // The end-of-slice children and the follow-up round are not the default "<story>/<skill>": two reviews share one skill, and so do dev and its follow-up.
    ...(spec.step === "slice-review" || spec.step === "slice-fix" || spec.step === "followup" || spec.step === "review2" || spec.step === "followup2" || spec.step === "review3" ? ["--label", spec.label] : []),
    ...(spec.resume ? ["--resume-label", spec.label] : []),
    ...(spec.prompt ? ["--prompt", spec.prompt] : []),
  ];
}

/** sha1 of `git diff HEAD` and of each untracked file's content, so an edit of an already-dirty file shows. */
export async function contentHash(cwd: string, dirty: string[]): Promise<string> {
  const h = createHash("sha1");
  h.update(await git(cwd, "diff", "HEAD", "--no-ext-diff", "--binary"));
  const untracked = (await git(cwd, "ls-files", "-o", "--exclude-standard", "-z")).split("\0").filter(Boolean).sort();
  for (const f of untracked) h.update(`${f}\0${await readFile(path.join(cwd, f)).then((b) => createHash("sha1").update(b).digest("hex"), () => "gone")}\0`);
  return h.update(String(dirty.length)).digest("hex");
}

/** How often a status PR is read while its checks run, and how long the script waits before it leaves the PR to the owner. */
export const STATUS_PR_POLL_MS = 60_000;
export const STATUS_PR_TIMEOUT_MS = 60 * 60_000;

/** `overrides.launch` replaces the detached child launch (tests only). */
export function makeDeps(a: Args, overrides: { launch?: (label: string, childArgs: string[]) => Promise<void> } = {}): Deps {
  const stateFile = path.join(a.mailbox, "pipeline", `${safeLabel(a.batch)}.json`);
  const dirs = { pending: path.join(a.mailbox, "pending"), resolved: path.join(a.mailbox, "resolved") };
  const out = (line: string) => console.log(line);

  const readStory = async (id: string): Promise<StoryInfo> => {
    const { devStatus } = await loadSprintStatus(a.artifacts);
    const entry = findStatusEntry(devStatus, id);
    const file = await findStoryFile(a.artifacts, id);
    let title: string | undefined;
    if (file) {
      const head = (await readFile(path.join(a.artifacts, file), "utf-8")).split(/\r?\n/).find((l) => l.startsWith("# "));
      title = head?.replace(/^#\s*Story\s+[\w.]+[:.\s-]*/i, "").trim() || undefined;
    }
    const open = file ? countOpenReviewItems(await readFile(path.join(a.artifacts, file), "utf-8")) : undefined;
    return { status: entry?.status, key: entry?.key, storyFile: file, title, openPatches: open?.patches, openDecisions: open?.decisions };
  };

  /** Starts a detached child under `label`; it keeps running whatever happens to this process. */
  const launch = overrides.launch ?? (async (label: string, childArgs: string[]) => {
    const r = await exec(process.execPath, [TSX_CLI, path.join("src", "launch-detached.ts"), "--mailbox", a.mailbox, "--label", label, "--", process.execPath, ...childArgs], {
      cwd: path.join(SRC_DIR, ".."),
    }).catch((e) => ({ stdout: "", stderr: String(e.stderr ?? e) }));
    if (r.stderr && /already running/.test(r.stderr)) out(`${label}: attached to the running child`);
    else if (r.stderr) throw new Error(`launch failed for ${label}: ${r.stderr.trim().slice(0, 300)}`);
  });

  /** A delegate's answer, written whole in one rename so the child never reads half of it. */
  const writeAnswer = async (req: PendingRequest, body: MailboxAnswer) => {
    const file = path.join(a.mailbox, "answers", `${req.requestId}.json`);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(body, null, 2), "utf-8");
    await rename(`${file}.tmp`, file);
  };
  const writeDelegateAnswer = (req: PendingRequest, answers: Record<string, string>, source: string) =>
    writeAnswer(req, { requestId: req.requestId, answers, answeredAt: new Date().toISOString(), answeredBy: "delegate: decider", source });

  /** True when git tracks the file: a decider's source must be in the repo, not in the gitignored mailbox. */
  const isTracked = (rel: string) =>
    exec("git", ["ls-files", "--error-unmatch", "--", rel], { cwd: a.cwd }).then(() => true, () => false);

  /** Runs the one-shot decider child to its end and applies the script's own rules to what it says. */
  let deciderSeq = 0;
  const decide = async (r: DecideRequest): Promise<Decision> => {
    const cfg = getSkillConfig("bmad-code-review"); // the decider runs at the review's model tier
    if (!cfg || cfg.runtime !== "claude") return { kind: "escalate", reason: "the decider needs a claude config for bmad-code-review" };
    const label = `${r.story}/decider-${r.kind}-${Date.now().toString(36)}-${++deciderSeq}`;
    const extract = a.decisions ? await writeExtract({ source: a.decisions, mailbox: a.mailbox, label, storyId: r.story, sourceName: path.relative(a.cwd, a.decisions).split(path.sep).join("/") }) : undefined;
    await launch(label, [
      TSX_CLI, path.join("src", "run-ritual.ts"),
      "--prompt", deciderPrompt(r), "--label", label, "--mailbox", a.mailbox, "--cwd", a.cwd,
      "--model", cfg.model, ...(cfg.effort ? ["--effort", cfg.effort] : []),
      "--read-only", ...(extract ? ["--decisions", extract] : []),
    ]);
    const lp = logPaths(a.mailbox, label);
    for (;;) {
      const text = await readFile(lp.log, "utf-8").catch(() => "");
      const m = EXIT_MARKER.exec(text.trimEnd().split(/\r?\n/).pop() ?? "");
      if (m) {
        if (m[1] !== "0") return { kind: "escalate", reason: `the decider exited ${m[1]}${findUsageLimit(text) ? `: ${findUsageLimit(text)}` : ""}` };
        return resolveDecision(parseDecisionLine(text.split("[run-ritual] final result:").pop() ?? ""), r, a.cwd, isTracked);
      }
      const pid = Number.parseInt(await readFile(lp.pid, "utf-8").catch(() => ""), 10);
      if (Number.isFinite(pid) && !isOurProcess(pid, lp.pid)) return { kind: "escalate", reason: "the decider process died" };
      await sleep(a.pollMs);
    }
  };
  if (a.config) setConfigOverride(a.config);

  /** Starts (or re-attaches to) one child and waits for its log's exit marker, relaying its mailbox. */
  const runChild = async (spec: ChildSpec, hooks: ChildHooks): Promise<ChildResult> => {
    const lp = logPaths(a.mailbox, spec.label);
    const alive = async () => {
      const pid = Number.parseInt(await readFile(lp.pid, "utf-8").catch(() => ""), 10);
      return Number.isFinite(pid) && isOurProcess(pid, lp.pid);
    };
    /** The log of a child that printed its exit line, with that code. */
    const exitedLog = async () => {
      const text = await readFile(lp.log, "utf-8").catch(() => "");
      const m = EXIT_MARKER.exec(text.trimEnd().split(/\r?\n/).pop() ?? "");
      return m ? { text, code: Number(m[1]) } : undefined;
    };
    /** Only a child that ended well is taken as it is: after a failure, a resume is a request to try again (seen 2026-12-06:
     *  a resume after a usage limit re-read the failed log and stopped again, however long the owner waited). */
    const finishedLog = async () => {
      const e = await exitedLog();
      return e && e.code === 0 ? e.text : undefined;
    };

    // --resume after a worker restart: attach to a live child, or take a finished one's result.
    const attach = spec.resume && !spec.prompt;
    if (!(attach && (await alive())) && !(attach && (await finishedLog()))) {
      // A restart kills the pipeline and its child together, so nobody saw the child die: a resume over a log with no exit line
      // is the first and only chance to take the dead run's tokens from its transcript (it printed no `result`).
      if (spec.resume && existsSync(lp.log) && !(await exitedLog()) && (await recordKilledRun(a.mailbox, spec.label))) {
        out(`${spec.label}: the killed run's tokens were recorded from its transcript`);
      }
      // A new process starts: whatever the earlier one left in pending/ is stale, and would be shown again as a QUESTION.
      const stale = await retireStale(a.mailbox, spec.label);
      if (stale.length) out(`${spec.label}: ${stale.length} stale question(s) of the earlier run moved to resolved/ (${stale.map((s) => s.id.slice(0, 8)).join(", ")})`);
      // An answer given to a question the dead child never read: tell the resumed child, and write it to the decisions file.
      let toLaunch = spec;
      const told = spec.resume ? answeredWhileDown(stale) : "";
      if (told) {
        toLaunch = { ...spec, prompt: [spec.prompt, told].filter(Boolean).join("\n\n") };
        for (const s of stale) if (s.answer?.answers) await hooks.onAnswered(s.req, s.answer);
        out(`${spec.label}: the owner's answer to the open question is passed to the resumed child`);
      }
      if (spec.resume) {
        // The prompt cache lives about an hour: a resume after a longer pause writes the whole context again.
        const idleMin = await stat(lp.log).then((s) => Math.round((Date.now() - s.mtimeMs) / 60_000), () => 0);
        if (idleMin > 55) out(`NOTE ${spec.label}: resumed after ${idleMin} min idle; the prompt cache is cold and the first turn rewrites the whole context`);
      }
      await launch(spec.label, childCommand(toLaunch, a));
    }

    const seen = new Set<string>();
    const answered = new Set<string>();
    for (;;) {
      for (const f of await readdir(dirs.pending).catch(() => [] as string[])) {
        const req = JSON.parse(await readFile(path.join(dirs.pending, f), "utf-8")) as PendingRequest;
        if (req.childLabel !== spec.label || seen.has(req.requestId)) continue;
        seen.add(req.requestId);
        hooks.onPending(req);
        const q = (req.questions?.[0]?.question ?? `${req.toolName} ${JSON.stringify(req.rawInput).slice(0, 120)}`).replace(/\s+/g, " ").slice(0, 200);
        const reuse = await findReusableAnswer(a.mailbox, req);
        if (reuse) {
          await writeAnswer(req, {
            ...reuse.answer,
            requestId: req.requestId,
            answeredAt: new Date().toISOString(),
            source: reuse.answer.source ?? `reused: the same question of ${spec.label} was answered as request ${reuse.id}`,
          });
          await markResolved(a.mailbox, reuse.id);
          out(`REUSED ${req.requestId} [${spec.label}]: ${q} -> the answer already given to request ${reuse.id} (${reuse.answer.answeredBy ?? "owner"})`);
          continue;
        }
        let note = "";
        if (hooks.decide && req.toolName === "AskUserQuestion") {
          const d = await hooks.decide(req);
          if (d.kind === "answer") {
            await writeDelegateAnswer(req, d.answers, d.source);
            out(`DELEGATED ${req.requestId} [${spec.label}]: ${q} -> ${Object.values(d.answers).join(" | ").slice(0, 120)} (source ${d.source})`);
            continue;
          }
          note = d.kind === "escalate" ? ` (decider escalated: ${d.reason})` : "";
        }
        out(`QUESTION ${req.requestId} [${spec.label}]: ${q}${note}`);
      }
      for (const id of seen) {
        if (answered.has(id)) continue;
        const p = path.join(dirs.resolved, `${id}.pending.json`);
        const an = path.join(dirs.resolved, `${id}.answer.json`);
        if (existsSync(p) && existsSync(an)) {
          answered.add(id);
          await hooks.onAnswered(JSON.parse(await readFile(p, "utf-8")), JSON.parse(await readFile(an, "utf-8")));
        }
      }
      const exited = await exitedLog(); // any exit line ends the wait; only the attach above skips a failed one
      if (exited) {
        const { text: done, code } = exited;
        // answers resolved in the last poll interval
        for (const id of seen) {
          const p = path.join(dirs.resolved, `${id}.pending.json`);
          const an = path.join(dirs.resolved, `${id}.answer.json`);
          if (!answered.has(id) && existsSync(p) && existsSync(an)) await hooks.onAnswered(JSON.parse(await readFile(p, "utf-8")), JSON.parse(await readFile(an, "utf-8")));
        }
        const fixAttempted = /bmad-quick-dev dispatched/.test(done);
        return {
          exitCode: code,
          usageLimit: code !== 0 ? findUsageLimit(done) : undefined,
          fixAttempted,
          testsPassed: spec.step === "dev" && code === 0 && !fixAttempted && /\[run-act-with-checks\] test passed/.test(done),
        };
      }
      if (!(await alive())) {
        // killed without an exit line (worker restart): take it as a failure, --resume continues it.
        // Its tokens would be lost (no result line), so they are taken from its transcript.
        if (await recordKilledRun(a.mailbox, spec.label)) out(`${spec.label}: the killed run's tokens were recorded from its transcript`);
        return { exitCode: 143 };
      }
      await sleep(a.pollMs);
    }
  };

  const gateAnswerOf = (ans: MailboxAnswer, question: string | undefined): GateAnswer => {
    const raw = (question !== undefined ? ans.answers?.[question] : undefined) ?? Object.values(ans.answers ?? {})[0];
    const text = (Array.isArray(raw) ? raw.join(", ") : raw ?? "").trim();
    const by = ans.answeredBy ?? "the owner";
    if (/^approve$/i.test(text)) return { kind: "approve", by };
    if (/^stop$/i.test(text) || !text) return { kind: "stop" };
    return { kind: "change", text, by };
  };

  let gateSeq = 0;
  const askGate = async (story: string, info: StoryInfo, note?: string): Promise<GateAnswer> => {
    await ensureMailboxDirs(a.mailbox);
    // An answer written to an earlier gate question that the dead pipeline never read still counts; the other old ones are retired.
    const left = await takeUnconsumedGateAnswer(a.mailbox, safeLabel(story));
    await retireGateQuestions(a.mailbox, safeLabel(story));
    if (left) {
      out(`REUSED ${left.id} [${story}/gate]: the owner's answer to the gate question of the earlier run`);
      return gateAnswerOf(left.answer, undefined);
    }
    const requestId = `gate-${safeLabel(story)}-${Date.now()}-${++gateSeq}`;
    const file = info.storyFile ? path.relative(a.cwd, path.join(a.artifacts, info.storyFile)) : "(no story file)";
    const question =
      `Pre-Coding Approval Gate for Story ${story}${info.title ? ` (${info.title})` : ""}. Read ${file}, then approve it to start bmad-dev-story.` +
      (note ? ` The decider did not approve: ${note}` : "");
    const req: PendingRequest = {
      requestId,
      childLabel: `${story}/gate`,
      toolName: "AskUserQuestion",
      questions: [
        {
          question,
          header: "Gate",
          multiSelect: false,
          options: [
            { label: "Approve", description: "Scope, architecture and testing plan are approved as written; start dev." },
            { label: "Stop", description: "Stop the pipeline here." },
          ],
        },
      ],
      rawInput: {},
      createdAt: new Date().toISOString(),
    };
    await writePendingRequest(a.mailbox, req);
    out(`QUESTION ${requestId} [${story}/gate]: ${question} (any other text = a change request for the create session)`);
    const ans: MailboxAnswer = await pollForAnswer(a.mailbox, requestId, { pollIntervalMs: a.pollMs });
    await markResolved(a.mailbox, requestId);
    return gateAnswerOf(ans, question);
  };

  const runCheck = async (kind: "test" | "lint" | "build") => {
    const logFile = path.join(a.mailbox, `${kind}-pipeline-${safeLabel(a.batch)}-${Date.now()}.log`);
    const r = await new Promise<{ code: number; out: string }>((resolve) => {
      const p = spawn(process.execPath, [TSX_CLI, path.join(SRC_DIR, "run-check.ts"), "--kind", kind, "--cwd", a.cwd, "--timeout-ms", String(a.checkTimeoutMs), "--log-file", logFile, ...(kind === "test" ? ["--command", a.testCommand, ...(a.baseline ? ["--baseline", a.baseline] : [])] : [])], { stdio: ["ignore", "pipe", "pipe"] });
      let text = "";
      p.stdout.on("data", (c) => (text += c));
      p.stderr.on("data", (c) => (text += c));
      p.on("exit", (code) => resolve({ code: code ?? 1, out: text }));
    });
    // summary: the lines after the last blank line, which run-check prints as its verdict
    const summary = r.out.trim().split(/\n\s*\n/).pop()!.replace(/\s+/g, " ").slice(0, 400) + ` (log ${logFile})`;
    return { pass: r.code === 0, summary };
  };

  return {
    today: () => new Date().toISOString().slice(0, 10),
    log: out,
    readStory,
    snapshot: async () => {
      const head = (await git(a.cwd, "rev-parse", "HEAD")).trim();
      const dirty = parsePorcelainZ(await git(a.cwd, "status", "--porcelain", "-z", "--untracked-files=all"));
      return { head, dirty, diff: await contentHash(a.cwd, dirty) };
    },
    commit: async (paths, message) => {
      if (!paths.length) return false;
      await git(a.cwd, "add", "--", ...paths); // named paths only
      const staged = (await git(a.cwd, "diff", "--cached", "--name-only", "-z")).split("\0").filter(Boolean);
      if (!staged.length) return false;
      await git(a.cwd, "commit", "-m", message, "--", ...paths);
      return true;
    },
    push: async () => {
      const branch = (await git(a.cwd, "rev-parse", "--abbrev-ref", "HEAD")).trim();
      if (/^(master|main)$/.test(branch)) throw new Error(`--push refuses to push ${branch}`);
      await git(a.cwd, "push", "-u", "origin", branch);
    },
    // "Pull master first": merged once, when the pipeline hands the branch over (pipeline-design.md, "Status PRs and master sync").
    syncMaster: async () =>
      syncMaster(
        {
          git: (args) => git(a.cwd, ...args),
          readFile: (f) => readFile(path.join(a.cwd, f), "utf-8"),
          writeFile: (f, text) => writeFile(path.join(a.cwd, f), text),
        },
        (await git(a.cwd, "rev-parse", "--abbrev-ref", "HEAD")).trim(),
      ),
    // The early in-progress checkpoint; the engine uses it only with --push.
    claim: {
      masterStatus: async (_story, info) => masterStatusOf({ git: (args) => git(a.cwd, ...args) }, info.key!),
      mark: async (_story, info) => {
        await exec("python3", ["scripts/sprint-status-tool.py", "--path", path.join(a.artifacts, "sprint-status.yaml"), "set", info.key!, "in-progress", "--expect", "ready-for-dev", "--no-timestamp"], { cwd: a.cwd });
      },
      // Every run merges its status PRs (owner's rule of 2026-12-28): the PR holds the story file and one row, never code.
      mergeWhenGreen: async (_story, info, pr) => {
        const repo = repoFromRemote(await git(a.cwd, "remote", "get-url", "origin"));
        if (!repo || !info.storyFile) return { merged: false, reason: "origin is not a github.com remote, or the story has no file" };
        return mergeStatusPrWhenGreen(
          { repo, pr, files: [path.relative(a.cwd, path.join(a.artifacts, info.storyFile)).split(path.sep).join("/")], pollMs: STATUS_PR_POLL_MS, timeoutMs: STATUS_PR_TIMEOUT_MS },
          { gh: realGh, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), now: () => Date.now() },
        );
      },
      openPr: async (story, info) => {
        const repo = repoFromRemote(await git(a.cwd, "remote", "get-url", "origin"));
        if (!repo) throw new Error("origin is not a github.com remote");
        if (!info.storyFile || !info.key) throw new Error(`no story file or sprint-status key for Story ${story}`);
        const io: StatusPrIo = {
          git: (args, cwd) => git(cwd ?? a.cwd, ...args),
          gh: realGh,
          tool: async (cwd, args) => (await exec("python3", [path.join(cwd, "scripts", "sprint-status-tool.py"), ...args], { cwd })).stdout,
          mktemp: () => mkdtemp(path.join(tmpdir(), "status-pr-")),
          writeFile: (f, text) => writeFile(f, text),
          rm: (d) => rm(d, { recursive: true, force: true }),
        };
        return openStatusPr(
          {
            repo, batch: a.batch, story, title: info.title, key: info.key, status: "in-progress",
            files: [path.relative(a.cwd, path.join(a.artifacts, info.storyFile)).split(path.sep).join("/")],
            headRef: (await git(a.cwd, "rev-parse", "HEAD")).trim(),
            mergedByPipeline: true,
          },
          io,
        );
      },
    },
    runChild,
    askGate,
    decide,
    beforeDev: async () => {
      if (!a.setup || !existsSync(path.join(a.cwd, a.setup))) return "no setup script, skipped";
      try {
        await exec("bash", [a.setup], { cwd: a.cwd, maxBuffer: 64 * 1024 * 1024 });
      } catch (e) {
        const err = e as { stderr?: string; stdout?: string; message: string };
        throw new Stop(`${a.setup} failed: ${(err.stderr || err.stdout || err.message).trim().split("\n").slice(-3).join(" ").slice(0, 300)}`);
      }
      // apps/infrastructure bundles apps/backend with esbuild, which needs these two packages built (dist/): without them
      // 30+ infrastructure tests fail with 'Could not resolve "@festgrid/database"' on a fresh checkout, a failure no story caused.
      try {
        await exec("pnpm", ["--filter", "@festgrid/database", "--filter", "@festgrid/graphql-select", "build"], { cwd: a.cwd, maxBuffer: 64 * 1024 * 1024 });
      } catch (e) {
        const err = e as { stderr?: string; stdout?: string; message: string };
        throw new Stop(`building packages/database and packages/graphql-select failed: ${(err.stderr || err.stdout || err.message).trim().split("\n").slice(-3).join(" ").slice(0, 300)}`);
      }
      return `${a.setup} done, database and graphql-select built`;
    },
    runCheck,
    decisions: a.decisions
      ? {
          file: path.relative(a.cwd, a.decisions).startsWith("..") ? undefined : path.relative(a.cwd, a.decisions).split(path.sep).join("/"),
          read: () => readFile(a.decisions!, "utf-8"),
          update: (fn) => updateFile(a.decisions!, fn),
          makeExtract: (story, label) => writeExtract({ source: a.decisions!, mailbox: a.mailbox, label, storyId: story, sourceName: path.relative(a.cwd, a.decisions!).split(path.sep).join("/") }),
        }
      : undefined,
    sliceFiles: {
      readText: (p) => readFile(path.join(a.cwd, p), "utf-8").then((t) => t, () => undefined),
      update: async (p, fn) => {
        const file = path.join(a.cwd, p);
        const before = await readFile(file, "utf-8").then((t) => t, () => "");
        const after = fn(before);
        if (after !== before) {
          await mkdir(path.dirname(file), { recursive: true });
          await writeFile(file, after, "utf-8");
        }
      },
      remove: (p) => rm(path.join(a.cwd, p), { force: true }),
      changedBetween: async (from, to) => {
        const parts = (await git(a.cwd, "diff", "--name-status", "-z", "--no-renames", from, to)).split("\0").filter(Boolean);
        const out: { path: string; status: string }[] = [];
        for (let i = 0; i + 1 < parts.length; i += 2) out.push({ status: parts[i], path: parts[i + 1] });
        return out;
      },
    },
    writeUsage: async (slice) => {
      const section = await usageSection({ mailbox: a.mailbox, batch: a.batch, cwd: a.cwd, date: new Date().toISOString().slice(0, 10) });
      if (!section) return undefined;
      const rel = usagePath(slice);
      const file = path.join(a.cwd, rel);
      const before = await readFile(file, "utf-8").then((t) => t, () => "");
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, setUsageSection(before, slice, section.id, section.text), "utf-8");
      return rel;
    },
    sprintRows: async () => {
      const { devStatus } = await loadSprintStatus(a.artifacts);
      return Object.fromEntries(Object.entries(devStatus).filter(([k]) => /^\d+-i?\d+[a-z]*\d*-/.test(k)).map(([k, v]) => [dashKeyToDotted(k), v]));
    },
    loadState: async () => readFile(stateFile, "utf-8").then((t) => JSON.parse(t) as PipelineState, () => undefined),
    saveState: async (s) => {
      await mkdir(path.dirname(stateFile), { recursive: true });
      await writeFile(stateFile, JSON.stringify(s, null, 2), "utf-8");
    },
  };
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  process.env[PIPELINE_ENV] = "1"; // every child of this run inherits it (child-defaults.ts)
  const branch = (await git(a.cwd, "rev-parse", "--abbrev-ref", "HEAD")).trim();
  if (/^(master|main)$/.test(branch)) throw new Error(`refusing to run on ${branch}: the pipeline commits after every step; use a claude/<batch> branch`);
  await ensureMailboxDirs(a.mailbox);
  // The slice guard (root-consultant-spec.md, section 2): resolved before any child starts; the engine holds the rest.
  let stories = a.stories;
  let slice: SliceGuard | undefined;
  if (a.slice) {
    const res = await resolveFromRepo({ slice: a.slice, runsIn: a.runsIn, stories: a.stories.length ? a.stories : undefined, cwd: a.cwd });
    if (!res.ok) throw new Error(`REFUSED: ${res.refusals.join("; ")}`);
    slice = { id: res.slice.id, hash: res.hash, stories: res.stories, artifactsDir: path.relative(a.cwd, a.artifacts).split(path.sep).join("/") };
    if (!stories.length) stories = res.stories;
    if (!stories.length) throw new Error(`REFUSED: slice ${res.slice.id} has no story steps for the pipeline`);
    const skills = res.slice.steps.flatMap((st) => ("skill" in st ? [`${st.skill} (epic ${st.epic})`] : []));
    if (skills.length) console.log(`NOTE: slice ${res.slice.id} also has steps this pipeline does not run: ${skills.join(", ")}`);
  }
  console.log(`[run-pipeline] batch=${a.batch} branch=${branch} stories=${stories.join(",")}${slice ? ` slice=${slice.id} hash=${slice.hash.slice(0, 12)}` : ""} resume=${a.resume} push=${a.push}`);
  const deps = makeDeps(a);
  for (const w of permissionModeWarnings((s) => getSkillConfig(s))) console.log(w);
  const outcome = await runPipeline({ batch: a.batch, stories, resume: a.resume, push: a.push || a.merge, slice, acceptHeld: a.acceptHeld, extraFollowup: a.extraFollowup, noSliceReview: a.noSliceReview }, deps);
  process.exitCode = outcome.ok ? 0 : 1;
  // A stopped run ends now: a status PR still being waited for is left to a `--resume`, which waits for it again, instead of keeping this process alive for an hour.
  if (!outcome.ok) process.exit();
  if (!a.merge) return;

  // --merge: push the branch, open the PR and turn on auto-merge. No model is involved.
  const repo = repoFromRemote(await git(a.cwd, "remote", "get-url", "origin"));
  if (!repo) throw new Error("--merge: origin is not a github.com remote");
  await git(a.cwd, "push", "-u", "origin", branch);
  const titles = await Promise.all(stories.map(async (id) => ({ id, title: (await deps.readStory(id)).title })));
  const result = await mergeStep(
    {
      repo, branch, base: "master", batch: a.batch, stories: titles, finished: outcome.finished,
      unrecorded: outcome.unrecorded, delegations: outcome.delegations,
      summary: ["every step finished, no review item open", "lint and build passed after the last story", "tests passed per story (run-act-with-checks)"],
    },
    realGh,
    (l) => console.log(l),
  );
  if (result.kind === "enabled") console.log(`MERGE: next, watch the deploy: tsx src/watch-deploy.ts --repo ${repo} --pr ${result.pr}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.log(`STOP: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
    process.exit(); // as above: nothing waits on a status PR after a stop
  });
}
