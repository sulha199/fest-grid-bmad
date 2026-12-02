/**
 * Shared bits for running a child detached from whatever is watching it.
 *
 * Why this exists (found 2026-10-04, Wave 4A): a child launched *inside* a `Monitor` call
 * dies when that Monitor expires (30 minutes at most) -- the watch and the run share one
 * lifetime. Here the child runs under its own session (setsid) and writes to a log file;
 * the watcher only tails that file, so it can expire and be re-armed any number of times
 * without touching the child. See launch-detached.ts and watch-log.ts.
 *
 * Files, all under <mailbox>/logs/ and keyed by the sanitized label:
 *   <label>.log      combined stdout+stderr of the child, ending with "[exit code N]"
 *   <label>.runN.log earlier runs under the same label, oldest first
 *   <label>.pid      pid of the child's process group leader
 *   <label>.offset   byte offset the watcher has already delivered
 */

import { readFileSync, statSync } from "node:fs";
import { uptime } from "node:os";
import { rename, stat } from "node:fs/promises";
import path from "node:path";

/** The line the wrapper appends when the child exits; the watcher stops on it. */
export const EXIT_MARKER = /^\[exit code (-?\d+)\]$/;

/**
 * The lines worth waking the orchestrator for -- the same signal set the Monitor
 * grep used to carry. Anchored where it can be so a prompt that merely mentions
 * "Error" in its own text does not match. A "request <id> resolved" line is left out
 * on purpose: the orchestrator wrote that answer itself, so waking on it costs a turn
 * (two where a stop hook follows every turn) and tells it nothing.
 */
export const DEFAULT_SIGNAL =
  /writing mailbox request|session ended|final result|\[run-act-with-checks\]|\[run-check|HALT|^\s*(Error|ERROR)\b|\[run-ritual\] (fatal|result subtype|usage|warning)|error TS[0-9]|Failed:|FAILED|Tasks:|\[exit code/;

/**
 * run-check's "still running" line, printed every 30 seconds. It matches DEFAULT_SIGNAL (and can
 * quote a failing line of output), but waking on it costs the orchestrator turns for nothing.
 */
export function isHeartbeat(line: string): boolean {
  return /^\[run-check[^\]]*\] still running\b/.test(line);
}

export function safeLabel(label: string): string {
  return label.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export interface LogPaths {
  dir: string;
  log: string;
  pid: string;
  offset: string;
}

export function logPaths(mailboxDir: string, label: string): LogPaths {
  const dir = path.join(mailboxDir, "logs");
  const safe = safeLabel(label);
  return {
    dir,
    log: path.join(dir, `${safe}.log`),
    pid: path.join(dir, `${safe}.pid`),
    offset: path.join(dir, `${safe}.offset`),
  };
}

const exists = (file: string): Promise<boolean> =>
  stat(file).then(
    () => true,
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return false;
      throw err;
    },
  );

/**
 * Moves an earlier run's log aside, so a resume or re-dispatch under the same label does not erase
 * its usage and denial lines. The current log stays one run long, which is what the watcher expects.
 * Returns the archive path, or undefined when there was no earlier log.
 */
export async function archivePreviousLog(paths: LogPaths): Promise<string | undefined> {
  if (!(await exists(paths.log))) return undefined;
  const stem = paths.log.replace(/\.log$/, "");
  let run = 1;
  while (await exists(`${stem}.run${run}.log`)) run++;
  const archive = `${stem}.run${run}.log`;
  await rename(paths.log, archive);
  return archive;
}

/** True when a process with this pid is alive (signal 0 only probes). */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * When a process started, from /proc (Linux); undefined where there is none. Clock ticks are 100 per second on
 * every Linux build in use.
 */
export function processStartMs(pid: number, nowMs = Date.now(), uptimeS = uptime()): number | undefined {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf-8");
    const ticks = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]); // field 22 of stat
    return Number.isFinite(ticks) ? nowMs - uptimeS * 1000 + ticks * 10 : undefined;
  } catch {
    return undefined;
  }
}

/** A process that started after the pid file was written is not the one the file names (the pid was reused). */
export function startedAfterPidFile(startMs: number | undefined, pidFileMtimeMs: number, graceMs = 5000): boolean {
  return startMs !== undefined && startMs > pidFileMtimeMs + graceMs;
}

/**
 * True when `pid` is alive AND is the process the pid file was written for. After a container restart the pids
 * of the dead processes are handed out again (seen 2026-12-02: the dead child's pid was the new pipeline's own
 * `sh`), and a bare isAlive() then waits for a child that does not exist.
 */
export function isOurProcess(pid: number, pidFile: string): boolean {
  if (!isAlive(pid)) return false;
  try {
    return !startedAfterPidFile(processStartMs(pid), statSync(pidFile).mtimeMs);
  } catch {
    return true;
  }
}

/**
 * Splits freshly read text into complete lines, returning the unfinished tail so the
 * next read can complete it. Keeps a half-written line from being matched (or
 * missed) by the filter.
 */
export function splitComplete(buffered: string): { lines: string[]; rest: string } {
  const parts = buffered.split("\n");
  const rest = parts.pop() ?? "";
  return { lines: parts, rest };
}
