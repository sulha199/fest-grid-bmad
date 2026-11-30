/**
 * Keeps a child's input open until its background work is done.
 *
 * Given a plain string prompt, the Agent SDK closes the child's control stream at the first result.
 * A subagent still running in the background then cannot get an answer to its PreToolUse hook
 * ("PreToolUse SDK callback hook cancelled (control stream closed)"), so every one of its tool calls
 * is refused, with denials=0 and nothing in the mailbox (found 2026-11-30, cloud code-review).
 * An input stream that has not ended keeps the control stream open, so this one ends only when:
 *   - a turn has finished and no background task is left, after a short quiet gap; or
 *   - a result is an error; or
 *   - nothing at all has happened for a long time (a background task that never ends).
 * It never ends while an answer from the mailbox is awaited.
 */

import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";

/** The fields of an SDK message that matter here. */
export interface ObservedMessage {
  type: string;
  subtype?: string;
  is_error?: boolean;
  parent_tool_use_id?: string | null;
  task_id?: string;
  is_backgrounded?: boolean;
  ambient?: boolean;
  tasks?: { task_id: string; ambient?: boolean }[];
}

export interface HeldInput {
  /** Pass as query()'s prompt. */
  stream: AsyncIterable<SDKUserMessage>;
  /** Call with every message the query yields. */
  observe(message: ObservedMessage): void;
  /** Wraps a wait for an answer; the input stays open however long it takes. */
  whileWaiting<T>(work: () => Promise<T>): Promise<T>;
  close(): void;
}

export interface HeldInputOptions {
  /** Quiet time after a finished turn with no task left: a queued task notice starts another turn. */
  graceMs?: number;
  /** Quiet time after which a task that is still listed is given up on. */
  silenceMs?: number;
  onSilenceClose?: (pendingTasks: number) => void;
}

export function holdInputOpen(prompt: string, options: HeldInputOptions = {}): HeldInput {
  const { graceMs = 15_000, silenceMs = 30 * 60_000, onSilenceClose } = options;
  const tasks = new Set<string>();
  let turnFinished = false;
  let waiting = 0;
  let closed = false;
  let timer: NodeJS.Timeout | undefined;
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));

  const close = (): void => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    release();
  };

  // Restarted by every event, so both delays measure quiet time.
  const arm = (): void => {
    clearTimeout(timer);
    if (closed || waiting > 0 || !turnFinished) return;
    if (tasks.size === 0) {
      timer = setTimeout(close, graceMs);
      return;
    }
    timer = setTimeout(() => {
      onSilenceClose?.(tasks.size);
      close();
    }, silenceMs);
  };

  async function* stream(): AsyncGenerator<SDKUserMessage> {
    yield { type: "user", message: { role: "user", content: prompt }, parent_tool_use_id: null };
    await released;
  }

  return {
    stream: stream(),
    observe(message) {
      const { type, subtype } = message;
      if (type === "result") {
        if (message.is_error || subtype !== "success") return close();
        turnFinished = true;
      } else if ((type === "assistant" || type === "user") && !message.parent_tool_use_id) {
        turnFinished = false; // the main thread is working again
      } else if (type === "system") {
        if (subtype === "init") turnFinished = false;
        if (subtype === "task_started" && message.task_id && message.is_backgrounded !== false && !message.ambient) {
          tasks.add(message.task_id);
        }
        if (subtype === "task_notification" && message.task_id) tasks.delete(message.task_id);
        if (subtype === "background_tasks_changed" && message.tasks) {
          // The full list of live background tasks: replace, so a missed notice cannot leave one behind.
          tasks.clear();
          for (const task of message.tasks) if (!task.ambient) tasks.add(task.task_id);
        }
      }
      arm();
    },
    async whileWaiting(work) {
      waiting++;
      clearTimeout(timer);
      try {
        return await work();
      } finally {
        waiting--;
        arm();
      }
    },
    close,
  };
}
