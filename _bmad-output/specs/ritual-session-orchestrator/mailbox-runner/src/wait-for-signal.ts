/**
 * One blocking call that returns on the next signal line of a detached log, or after a limit.
 * It replaces `Monitor` for the pipeline: a Monitor ends after 30 minutes and has to be re-armed,
 * while a tool call that blocks keeps the turn open, so the stop hook ("uncommitted changes") does
 * not fire between signals (pipeline-design.md, Part 1b).
 *
 *   tsx src/wait-for-signal.ts --mailbox ../mailbox --label pipeline/<batch> [--max-wait-s 570] [--poll-ms 1000]
 *
 * Prints the new signal lines, then `[wait-for-signal] signal|timeout|exit|gone`. Exit 0, except 4
 * when the process is gone without an exit line (killed). The read position is saved beside the log
 * (its own file, so watch-log.ts keeps its own), so the next call continues where this one stopped.
 * A timeout is not an error: call again. The default is under ten minutes because a single tool call
 * may not run longer.
 */

import { open, readFile, stat, writeFile } from "node:fs/promises";
import { uptime } from "node:os";
import { EXIT_MARKER, isOurProcess, logPaths, splitComplete } from "./detached.js";

/** What the pipeline log says that is worth a turn. Child output never appears in it. */
export const PIPELINE_SIGNAL = /^(QUESTION|DELEGATED|STEP|CHECK|ANSWERS|STOP|DONE|HOLD|MERGE|DEPLOY|WARNING)\b|^\s+Story \S|^\[exit code /;

export interface WaitResult {
  lines: string[];
  reason: "signal" | "timeout" | "exit" | "gone";
  /** For "gone": the likely cause, when it can be told. */
  cause?: string;
}

/** The pid file is older than the last boot of the machine: the process died with a container restart, not by itself. */
export function diedWithRestart(pidFileMtimeMs: number, nowMs = Date.now(), uptimeS = uptime()): boolean {
  return pidFileMtimeMs < nowMs - uptimeS * 1000;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function readFrom(file: string, offset: number): Promise<{ text: string; size: number }> {
  const size = await stat(file).then((s) => s.size, () => 0);
  if (size <= offset) return { text: "", size: offset };
  const fh = await open(file, "r");
  try {
    const buf = Buffer.alloc(size - offset);
    await fh.read(buf, 0, buf.length, offset);
    return { text: buf.toString("utf-8"), size };
  } finally {
    await fh.close();
  }
}

export async function waitForSignal(opts: {
  mailbox: string;
  label: string;
  maxWaitMs?: number;
  pollMs?: number;
  settleMs?: number;
  fromStart?: boolean;
}): Promise<WaitResult> {
  const paths = logPaths(opts.mailbox, opts.label);
  const offsetFile = paths.offset.replace(/\.offset$/, ".waitoffset");
  const pollMs = opts.pollMs ?? 1000;
  const deadline = Date.now() + (opts.maxWaitMs ?? 570_000);
  let offset = opts.fromStart ? 0 : Number.parseInt(await readFile(offsetFile, "utf-8").catch(() => "0"), 10) || 0;
  // A new run under the same label starts a new, shorter log.
  if (offset > (await stat(paths.log).then((s) => s.size, () => 0))) offset = 0;

  let carry = "";
  const matched: string[] = [];
  let exited = false;
  const pull = async () => {
    const { text, size } = await readFrom(paths.log, offset);
    offset = size;
    const { lines, rest } = splitComplete(carry + text);
    carry = rest;
    for (const l of lines) {
      if (EXIT_MARKER.test(l)) exited = true;
      if (PIPELINE_SIGNAL.test(l)) matched.push(l);
    }
  };
  const save = async () => {
    // Lines read but still half-written stay unread: step back over the unfinished tail.
    await writeFile(offsetFile, String(offset - Buffer.byteLength(carry)), "utf-8");
  };

  for (;;) {
    await pull();
    if (matched.length || exited) {
      if (!exited) {
        await sleep(opts.settleMs ?? 1000); // let the lines of one event arrive together
        await pull();
      }
      await save();
      return { lines: matched, reason: exited ? "exit" : "signal" };
    }
    const pid = Number.parseInt(await readFile(paths.pid, "utf-8").catch(() => ""), 10);
    if (Number.isFinite(pid) && !isOurProcess(pid, paths.pid)) {
      await pull();
      await save();
      if (exited || matched.length) return { lines: matched, reason: exited ? "exit" : "signal" };
      const born = await stat(paths.pid).then((s) => s.mtimeMs, () => undefined);
      const cause = born !== undefined && diedWithRestart(born) ? "the machine restarted after the process started (container restart); run it again with --resume" : "the process ended with no exit line (killed or crashed); see its log";
      return { lines: matched, reason: "gone", cause };
    }
    if (Date.now() >= deadline) {
      await save();
      return { lines: [], reason: "timeout" };
    }
    await sleep(pollMs);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const get = (n: string) => {
    const i = argv.indexOf(n);
    return i === -1 ? undefined : argv[i + 1];
  };
  const mailbox = get("--mailbox");
  const label = get("--label");
  if (!mailbox || !label) throw new Error("Usage: wait-for-signal.ts --mailbox <dir> --label <label> [--max-wait-s N] [--poll-ms N] [--from-start]");
  const r = await waitForSignal({
    mailbox,
    label,
    maxWaitMs: Number(get("--max-wait-s") ?? 570) * 1000,
    pollMs: Number(get("--poll-ms") ?? 1000),
    fromStart: argv.includes("--from-start"),
  });
  for (const l of r.lines) console.log(l);
  if (r.cause) console.log(`[wait-for-signal] cause: ${r.cause}`);
  console.log(`[wait-for-signal] ${r.reason}`);
  process.exitCode = r.reason === "gone" ? 4 : 0;
}

if (process.argv[1] && process.argv[1].endsWith("wait-for-signal.ts")) {
  main().catch((err) => {
    console.error(`[wait-for-signal] ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  });
}
