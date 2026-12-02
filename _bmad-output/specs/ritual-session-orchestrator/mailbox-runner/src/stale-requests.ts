/**
 * Mailbox requests of a child that no longer runs (container restart, kill). Without this, every
 * `--resume` printed the dead child's old questions again as QUESTION, and the resumed child asked the
 * same thing under a new request id, so the owner's answer had to be written again. Here the old
 * requests are moved to `resolved/`, and an answer already given to the same question is reused.
 * No model call in this file.
 */

import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { markResolved, type MailboxAnswer, type PendingRequest } from "./mailbox.js";

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Both are an AskUserQuestion with the same questions and the same option labels, in the same order. */
export function sameQuestions(a: PendingRequest, b: PendingRequest): boolean {
  if (a.toolName !== "AskUserQuestion" || b.toolName !== "AskUserQuestion") return false;
  const qa = a.questions ?? [];
  const qb = b.questions ?? [];
  if (!qa.length || qa.length !== qb.length) return false;
  return qa.every((q, i) => norm(q.question) === norm(qb[i].question) && q.options.map((o) => norm(o.label)).join("|") === qb[i].options.map((o) => norm(o.label)).join("|"));
}

async function readJson<T>(file: string): Promise<T | undefined> {
  return readFile(file, "utf-8").then((t) => JSON.parse(t) as T, () => undefined);
}

export interface RetiredRequest {
  id: string;
  req: PendingRequest;
  /** The answer that had been written to it, when there was one: the dead child never read it. */
  answer?: MailboxAnswer;
}

/** Moves every pending request of `childLabel` (and an answer already written to it) into resolved/. */
export async function retireStale(mailbox: string, childLabel: string, keep: ReadonlySet<string> = new Set()): Promise<RetiredRequest[]> {
  const dir = path.join(mailbox, "pending");
  const moved: RetiredRequest[] = [];
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    if (!f.endsWith(".json")) continue;
    const req = await readJson<PendingRequest>(path.join(dir, f));
    if (!req || req.childLabel !== childLabel || keep.has(req.requestId)) continue;
    const answer = await readJson<MailboxAnswer>(path.join(mailbox, "answers", `${req.requestId}.json`));
    await markResolved(mailbox, req.requestId);
    moved.push({ id: req.requestId, req, answer });
  }
  return moved;
}

/**
 * What a resumed child must be told: the questions it had open when it died were answered, and a resumed session does
 * not ask them again, so without this the answer never reaches it. Empty when no retired question has an answer.
 */
export function answeredWhileDown(retired: RetiredRequest[]): string {
  const lines = retired.flatMap(({ req, answer }) =>
    req.toolName === "AskUserQuestion" && answer?.answers
      ? (req.questions ?? []).flatMap((q) => {
          const a = answer.answers![q.question] ?? answer.answers![q.header];
          return a === undefined ? [] : [`- "${q.question.replace(/\s+/g, " ").slice(0, 300)}" -> ${Array.isArray(a) ? a.join(", ") : a}`];
        })
      : [],
  );
  return lines.length ? `Your open question(s) were answered while the session was down; use the answer(s) and continue where you stopped:\n${lines.join("\n")}` : "";
}

/**
 * An answer already given to the same question of the same child: from a retired request (resolved/) or a
 * request whose answer the dead child never read (answers/). Newest first.
 */
export async function findReusableAnswer(mailbox: string, req: PendingRequest): Promise<{ id: string; answer: MailboxAnswer } | undefined> {
  const found: { id: string; at: string; answer: MailboxAnswer }[] = [];
  const resolved = path.join(mailbox, "resolved");
  for (const f of await readdir(resolved).catch(() => [] as string[])) {
    const m = /^(.+)\.pending\.json$/.exec(f);
    if (!m || m[1] === req.requestId) continue;
    const old = await readJson<PendingRequest>(path.join(resolved, f));
    if (!old || old.childLabel !== req.childLabel || !sameQuestions(old, req)) continue;
    const answer = (await readJson<MailboxAnswer>(path.join(resolved, `${m[1]}.answer.json`))) ?? (await readJson<MailboxAnswer>(path.join(mailbox, "answers", `${m[1]}.json`)));
    if (answer?.answers) found.push({ id: m[1], at: answer.answeredAt ?? old.createdAt, answer });
  }
  found.sort((x, y) => y.at.localeCompare(x.at));
  return found[0] && { id: found[0].id, answer: found[0].answer };
}

/** The answer written to a gate question of this story that nobody consumed (the pipeline died before reading it). */
export async function takeUnconsumedGateAnswer(mailbox: string, safeStory: string): Promise<{ id: string; answer: MailboxAnswer } | undefined> {
  const pending = path.join(mailbox, "pending");
  for (const f of (await readdir(pending).catch(() => [] as string[])).sort().reverse()) {
    if (!f.startsWith(`gate-${safeStory}-`)) continue;
    const id = f.replace(/\.json$/, "");
    const file = path.join(mailbox, "answers", `${id}.json`);
    if (!existsSync(file)) continue;
    const answer = await readJson<MailboxAnswer>(file);
    if (answer) return { id, answer };
  }
  return undefined;
}

/** Retires every gate question of this story left in pending/ (their answers go along). */
export async function retireGateQuestions(mailbox: string, safeStory: string): Promise<void> {
  const pending = path.join(mailbox, "pending");
  for (const f of await readdir(pending).catch(() => [] as string[])) {
    if (f.startsWith(`gate-${safeStory}-`) && f.endsWith(".json")) await markResolved(mailbox, f.replace(/\.json$/, ""));
  }
}
