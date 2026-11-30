/**
 * Commands that a child must never run on its own, whatever the permission mode or the allow
 * rules say: their effect leaves the machine. A PreToolUse hook answers "ask" for them, which
 * sends the call to canUseTool and so to the mailbox.
 *
 * This is a guardrail against an ordinary mistake, not a security boundary: a script that does
 * the same thing is not seen here.
 *
 * A hook rather than a `Bash(git push:*)` ask rule, because a prefix rule misses
 * `git -C <path> push`.
 */

import type { HookCallback } from "@anthropic-ai/claude-agent-sdk";

// git's global options may sit between `git` and the subcommand: -C <path>, -c k=v, --no-pager.
const GIT_PUSH = /\bgit(?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=\S+)?))*\s+push\b/;
const GH_REMOTE_ACTION = /\bgh\s+(?:pr\s+merge|workflow\s+run)\b/;

export function relayReason(toolName: string, toolInput: unknown): string | undefined {
  if (toolName !== "Bash" && toolName !== "PowerShell") return undefined;
  const command = (toolInput as { command?: unknown } | null)?.command;
  if (typeof command !== "string") return undefined;
  if (GIT_PUSH.test(command)) return "git push needs the owner's approval";
  if (GH_REMOTE_ACTION.test(command)) return "merging a PR or starting a workflow needs the owner's approval";
  return undefined;
}

export const guardHook: HookCallback = async (input) => {
  if (input.hook_event_name !== "PreToolUse") return {};
  const reason = relayReason(input.tool_name, input.tool_input);
  if (!reason) return {};
  return {
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason },
  };
};
