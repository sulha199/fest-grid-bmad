/**
 * Runs one ritual prompt as a child Claude Agent SDK session. Any
 * AskUserQuestion or tool-approval request is relayed through a file-based
 * mailbox instead of a local terminal prompt, so a separate main Claude Code
 * session (a real, interactive, Remote-Control-paired session) can watch the
 * mailbox and relay the question through its own native AskUserQuestion --
 * see ../README.md's "Workaround: file-mailbox relay" section for the full
 * design and why this exists.
 *
 * Usage:
 *   tsx src/run-ritual.ts --mailbox ../mailbox --label "3.6h/bmad-create-story" \
 *       --cwd C:/projects/portfolio/festgrid/bmad --model claude-opus-5 \
 *       --prompt "/bmad-create-story 3.6h"
 *
 * Exits 0 with the final result printed on success; non-zero on failure or
 * mailbox timeout. Does not implement any dependency ordering, batching, or
 * verify-before-advance logic -- that's the caller's job, one invocation per
 * story, same division of responsibility as the manual batch this replaces.
 *
 * Session resume: this session's own `session_id` (confirmed present on the
 * real init `SDKSystemMessage`, required field) is captured and persisted to
 * `<mailbox>/sessions/<sanitized-label>.json` as soon as it's known -- before
 * the ritual does any real work -- specifically so it survives this process
 * being killed mid-flight (machine restart, an accidental kill, a crash while
 * genuinely waiting on a mailbox answer). Pass `--resume <session-id>` (or
 * `--resume-label <label>` to look it up from that file instead of requiring
 * the caller to already have the raw ID) to continue that exact conversation
 * via the SDK's documented `resume` option, rather than starting over. No
 * equivalent exists for run-ritual-cline.ts -- confirmed by reading @cline/sdk's
 * actual types that it has no session-resume-by-ID capability at all.
 */

import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { query, type PermissionMode } from "@anthropic-ai/claude-agent-sdk";
import { ensureMailboxDirs, writePendingRequest, pollForAnswer, markResolved } from "./mailbox.js";
import { getSkillConfig, knownSkills, setConfigOverride, activeConfigPath, type ClaudeEffort } from "./skill-config.js";
import { loadDotEnv } from "./load-env.js";
import { assertNotParentSession, childProcessEnv } from "./child-env.js";
import { appendUsageRecord, formatUsageLine, ritualSucceeded, type UsageSource } from "./usage.js";
import { guardHook } from "./guard.js";
import { withDecisions } from "./decisions.js";
import { withChildNotes } from "./child-defaults.js";
import { holdInputOpen } from "./held-input.js";

interface Args {
  prompt: string;
  mailbox: string;
  label: string;
  cwd: string;
  model?: string;
  effort?: ClaudeEffort;
  resume?: string;
  resumeLabel?: string;
  permissionMode: PermissionMode;
  /** The decider: file-editing tools are removed (Bash is not restricted; the pipeline checks its diff). */
  readOnly: boolean;
}

// No bypassPermissions or dontAsk here: neither relays anything to the mailbox.
const PERMISSION_MODES = ["auto", "acceptEdits", "default"] as const;

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };

  // --config selects a preset (bare name -> config-presets/<name>.json) or
  // literal path in place of the default ../ritual-config.json. Must be
  // applied before the --skill lookup below.
  const configFlag = get("--config");
  if (configFlag) setConfigOverride(configFlag);

  // --skill looks up the active config (routing/model/effort) and, with
  // --story, auto-composes --prompt/--label -- same convenience as the Cline
  // side. Any explicit flag below still wins over what --skill supplied.
  const skill = get("--skill");
  const story = get("--story");
  const skillConfig = skill ? getSkillConfig(skill) : undefined;
  if (skill && !skillConfig) {
    throw new Error(`Unknown --skill "${skill}" -- no entry in ${activeConfigPath()}. Known skills: ${knownSkills().join(", ")}`);
  }
  if (skillConfig && skillConfig.runtime !== "claude") {
    throw new Error(`--skill "${skill}" is configured for runtime "${skillConfig.runtime}" in ${activeConfigPath()}, not "claude" -- use run-ritual-cline.ts instead (or dispatch-ritual.ts, which reads this automatically).`);
  }

  const prompt = get("--prompt") ?? (skill && story ? `/${skill} ${story}` : undefined);
  const mailbox = get("--mailbox");
  const label = get("--label") ?? (skill && story ? `${story}/${skill}` : undefined);
  const cwd = get("--cwd") ?? process.cwd();
  loadDotEnv(cwd);
  const model = get("--model") ?? skillConfig?.model;
  const effort = (get("--effort") as ClaudeEffort | undefined) ?? skillConfig?.effort;
  const resume = get("--resume");
  const resumeLabel = get("--resume-label");
  const name = skill ?? label ?? "";
  const permissionMode = (get("--permission-mode") ?? "auto") as (typeof PERMISSION_MODES)[number];
  if (!PERMISSION_MODES.includes(permissionMode)) {
    throw new Error(`--permission-mode must be one of ${PERMISSION_MODES.join(", ")}, got "${permissionMode}"`);
  }
  if (!prompt || !mailbox || !label) {
    throw new Error(
      "Required: --mailbox <dir> --label <string> (or --skill <name> --story <id> to derive prompt/label), " +
        "[--cwd <path>] [--model <id>] [--effort <level>] " +
        "[--resume <session-id> | --resume-label <label, looked up from <mailbox>/sessions/>] " +
        "[--decisions <file>] [--permission-mode auto|acceptEdits|default] [--read-only]"
    );
  }
  if (resume && resumeLabel) {
    throw new Error("Pass either --resume <session-id> or --resume-label <label>, not both.");
  }
  return {
    prompt: withChildNotes(withDecisions(prompt, get("--decisions"), cwd), name, Boolean(resume || resumeLabel)),
    mailbox,
    label,
    cwd,
    model,
    effort,
    resume,
    resumeLabel,
    permissionMode,
    readOnly: argv.includes("--read-only"),
  };
}

function sessionFilePath(mailboxDir: string, label: string): string {
  const safe = label.replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(mailboxDir, "sessions", `${safe}.json`);
}

async function loadSessionId(mailboxDir: string, label: string): Promise<string> {
  const filePath = sessionFilePath(mailboxDir, label);
  const raw = await readFile(filePath, "utf-8").catch(() => {
    throw new Error(`No saved session found for --resume-label "${label}" (expected ${filePath}). Use --resume <session-id> directly if you have it from the run's own log output.`);
  });
  const { sessionId } = JSON.parse(raw) as { sessionId: string };
  assertNotParentSession(sessionId, `Saved session file ${filePath}`);
  return sessionId;
}

async function saveSessionId(mailboxDir: string, label: string, sessionId: string): Promise<void> {
  const filePath = sessionFilePath(mailboxDir, label);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify({ label, sessionId, savedAt: new Date().toISOString() }, null, 2), "utf-8");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  await ensureMailboxDirs(args.mailbox);

  const resumeSessionId = args.resume ?? (args.resumeLabel ? await loadSessionId(args.mailbox, args.resumeLabel) : undefined);
  // A fresh run names its own session id up front. Left to auto-generate, a child spawned from inside a
  // Claude Code session reports the ORCHESTRATOR's id (verified 2026-10-04: dropping the env var is not
  // enough, an explicit sessionId is) -- see child-env.ts. Knowing the id in advance also lets it be
  // saved before the child does any work.
  const freshSessionId = resumeSessionId ? undefined : randomUUID();

  console.log(`[run-ritual] label="${args.label}" model=${args.model ?? "(session default)"} effort=${args.effort ?? "(default)"} permissionMode=${args.permissionMode} cwd=${args.cwd}`);
  // First line only: a long multi-line prompt echoed in full also trips any grep-based
  // watcher on words like "Error" that merely appear in the prompt's own context text.
  const promptLines = args.prompt.split("\n");
  console.log(`[run-ritual] prompt: ${promptLines[0]}${promptLines.length > 1 ? ` (+${promptLines.length - 1} more lines, ${args.prompt.length} chars)` : ""}`);
  if (resumeSessionId) console.log(`[run-ritual] resuming session_id=${resumeSessionId}`);

  if (freshSessionId) {
    assertNotParentSession(freshSessionId, "The generated session id");
    await saveSessionId(args.mailbox, args.label, freshSessionId);
    console.log(`[run-ritual] session_id=${freshSessionId} (saved for --resume-label "${args.label}")`);
  }

  let sessionId: string | undefined;
  let finalText = "";
  let exitedCleanly = false;
  // Totals are cumulative per query(), so only the latest result is kept.
  let lastResult: UsageSource | undefined;
  const reportUsage = async () => {
    if (!lastResult) return;
    console.log(formatUsageLine(args.label, lastResult));
    // Bookkeeping only: a failed write must not turn a finished ritual into a failed one.
    await appendUsageRecord(args.mailbox, args.label, lastResult).catch((err) =>
      console.log(`[run-ritual] usage record not saved: ${err?.message ?? err}`),
    );
  };

  // A string prompt would close the control stream at the first result and refuse every tool call of a
  // subagent still running in the background (held-input.ts).
  const held = holdInputOpen(args.prompt, {
    onSilenceClose: (pending) =>
      console.log(`[run-ritual] warning: closing input after a long silence with ${pending} background task(s) unfinished`),
  });

  try {
    for await (const message of query({
      prompt: held.stream,
      options: {
        cwd: args.cwd,
        // The child must mint its own session id; see child-env.ts.
        env: childProcessEnv(),
        ...(args.model ? { model: args.model } : {}),
        ...(args.effort ? { effort: args.effort } : {}),
        ...(resumeSessionId ? { resume: resumeSessionId } : { sessionId: freshSessionId }),
        // "auto": a classifier approves routine calls, so only what it cannot settle, questions,
        // and the guarded commands (guard.ts) reach the mailbox.
        permissionMode: args.permissionMode,
        ...(args.readOnly ? { disallowedTools: ["Edit", "Write", "NotebookEdit"] } : {}),
        hooks: { PreToolUse: [{ hooks: [guardHook] }] },
        canUseTool: async (toolName, input) => {
          const requestId = randomUUID();
          const isQuestion = toolName === "AskUserQuestion";

          console.log(`[run-ritual] canUseTool: ${toolName} -> writing mailbox request ${requestId}`);

          await writePendingRequest(args.mailbox, {
            requestId,
            childLabel: args.label,
            toolName,
            questions: isQuestion ? (input as any).questions : undefined,
            rawInput: input as Record<string, unknown>,
            createdAt: new Date().toISOString(),
          });

          const answer = await held.whileWaiting(() => pollForAnswer(args.mailbox, requestId));
          await markResolved(args.mailbox, requestId);

          console.log(`[run-ritual] request ${requestId} resolved`);

          if (isQuestion) {
            return {
              behavior: "allow" as const,
              updatedInput: { questions: (input as any).questions, answers: answer.answers ?? {} },
            };
          }
          return answer.approve
            ? { behavior: "allow" as const, updatedInput: input }
            : { behavior: "deny" as const, message: answer.denyMessage ?? "Denied via mailbox relay" };
        },
      },
    })) {
      held.observe(message);
      // Captured from the init message, not just the final result: this is
      // what makes resume actually useful for a process that gets killed
      // mid-flight -- by the time a "result" message would arrive, it's too
      // late to have saved anything.
      if (message.type === "system" && message.subtype === "init" && !sessionId) {
        sessionId = message.session_id;
        assertNotParentSession(sessionId, "The child's init message");
        const expected = freshSessionId ?? resumeSessionId;
        if (expected && sessionId !== expected) {
          throw new Error(`The child's init message reports session ${sessionId}, expected ${expected}; refusing to save a mismatched id.`);
        }
        if (!freshSessionId) console.log(`[run-ritual] session_id=${sessionId} (resumed)`);
        // A model or account that cannot use "auto" would leave every command to be relayed.
        if (message.permissionMode !== args.permissionMode) {
          console.log(`[run-ritual] warning: permission mode is "${message.permissionMode}", not "${args.permissionMode}"`);
        }
      }
      // Calls refused without reaching the mailbox, subagents' included. Not a watch-log signal:
      // the usage line's denials=N says whether there is anything to look up.
      if (message.type === "system" && message.subtype === "permission_denied") {
        console.log(
          `[run-ritual] denied tool=${message.tool_name} agent=${message.agent_id ?? "main"} ` +
            `type=${message.decision_reason_type ?? "?"} reason=${(message.decision_reason ?? message.message).replace(/\s+/g, " ").slice(0, 300)}`,
        );
      }
      if (message.type === "result") {
        sessionId = message.session_id;
        lastResult = message;
        exitedCleanly = ritualSucceeded(message);
        // Kept even on an error result: it carries the reason, e.g. the usage-limit reset time.
        // With background subagents there are several results and the last one can be empty.
        if (message.subtype === "success" && message.result.trim()) finalText = message.result;
        if (!exitedCleanly) {
          console.error(`[run-ritual] result subtype: ${message.subtype} is_error=${message.is_error}`);
        }
      }
    }
  } catch (err) {
    console.error(`[run-ritual] fatal error:`, err);
    await reportUsage();
    process.exitCode = 1;
    return;
  } finally {
    held.close(); // clears the timer so the process can exit
  }

  await reportUsage();
  console.log(`\n[run-ritual] session_id=${sessionId}`);
  console.log(`[run-ritual] final result:\n${finalText}`);
  process.exitCode = exitedCleanly ? 0 : 1;
}

main();
