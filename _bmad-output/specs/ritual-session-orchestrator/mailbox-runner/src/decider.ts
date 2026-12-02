/**
 * The "decider": a one-shot child with a fresh context that answers a gate or a review question from
 * the context files, or escalates (pipeline-design.md, Autonomy). This file holds what needs no
 * model: the prompt, reading the decision line, and the rules the script enforces on it. The script
 * does not trust the model on the two things that matter: an answer needs a citation that checks out
 * (the file exists and contains the heading), and an answer must be one of the offered options.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PendingRequest } from "./mailbox.js";

export type DecideRequest =
  | { kind: "gate"; story: string; title?: string; storyFile?: string }
  | { kind: "review-question"; story: string; title?: string; req: PendingRequest };

export type Decision =
  | { kind: "approve"; source: string }
  | { kind: "answer"; answers: Record<string, string>; source: string }
  | { kind: "escalate"; reason: string };

const ESCALATE_ALWAYS =
  "Cite only a file that is tracked in git, with its heading (the decisions source file named in the extract, never the extract under mailbox/context/). Always escalate: a decision with no source you can cite; any change to an acceptance criterion, scope or architecture; " +
  "deleting or rewriting production data; a review layer that did not run or did not read its rules; anything the files leave open.";

const READ_LIST =
  "Read, as far as this decision needs: the decisions extract named below; _bmad-output/project-context.md and the area files in " +
  "_bmad-output/project-rules/ that it lists for the paths in scope; the story file and the story's entry in epics.md; " +
  "the architecture and PRD sections the story names (grep for them, do not read the PRD whole); the diff and the code you need.";

const PROTOCOL =
  "You decide alone and ask nobody. Never edit a file, never commit. End your reply with exactly one line starting with `DECISION: ` " +
  "followed by one JSON object:\n";

export function deciderPrompt(r: DecideRequest): string {
  const who = `Story ${r.story}${r.title ? ` (${r.title})` : ""}`;
  if (r.kind === "gate") {
    return (
      `You are the decider for the Pre-Coding Approval Gate of ${who}. ${READ_LIST}\n\n` +
      `${r.storyFile ? `The story file is ${r.storyFile}. ` : ""}Approve only if the story's scope, acceptance criteria, architecture and testing plan are ` +
      `consistent with the epic, the project rules and the decisions extract, and nothing in it is left open. ${ESCALATE_ALWAYS}\n\n` +
      PROTOCOL +
      `{"decision":"approve","source":"<file>#<heading that the approval rests on>"}\n` +
      `or {"decision":"escalate","reason":"<the one question the owner must answer, in one or two sentences>"}`
    );
  }
  const qs = JSON.stringify(r.req.questions ?? [], null, 1);
  return (
    `You are the decider for a question raised while reviewing ${who}. ${READ_LIST}\n\n` +
    `The question, as the review asked it:\n${qs}\n\n` +
    `Answer only with one of the offered option labels per question, and only where a file settles it. ${ESCALATE_ALWAYS}\n\n` +
    PROTOCOL +
    `{"decision":"answer","answers":{"<question text, exactly>":"<option label, exactly>"},"source":"<file>#<heading that settles it>"}\n` +
    `or {"decision":"escalate","reason":"<what the owner must decide>"}`
  );
}

/** The JSON of the last `DECISION: {...}` line in a child's closing text. */
export function parseDecisionLine(text: string): unknown | undefined {
  const lines = text.split(/\r?\n/).filter((l) => l.startsWith("DECISION: "));
  const last = lines.at(-1);
  if (!last) return undefined;
  try {
    return JSON.parse(last.slice("DECISION: ".length));
  } catch {
    return undefined;
  }
}

const escalate = (reason: string): Decision => ({ kind: "escalate", reason: reason.replace(/\s+/g, " ").slice(0, 400) });

/** Shortest heading text accepted as a citation, and shortest for a prefix match. */
export const MIN_HEADING = 4;
export const MIN_PREFIX_HEADING = 8;

const norm = (t: string) => t.replace(/[`*_]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** The text of every Markdown heading line (`#` to `######`), outside code fences. */
export function markdownHeadings(text: string): string[] {
  const out: string[] = [];
  let fenced = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const m = !fenced && /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (m && m[1]) out.push(norm(m[1]));
  }
  return out;
}

/**
 * `file#heading` -> true when the file is inside the repo and one of its Markdown heading lines is
 * that text: equal to it, or starting with it when the citation is long enough (8 characters) not to
 * match by accident. The same words in a paragraph, a list item or a code block do not count.
 */
export async function citationHolds(source: unknown, repoRoot: string, isTracked?: (relPath: string) => Promise<boolean>): Promise<boolean> {
  if (typeof source !== "string") return false;
  const hash = source.indexOf("#");
  if (hash <= 0) return false;
  const file = source.slice(0, hash).trim();
  const heading = norm(source.slice(hash + 1).replace(/^#+\s*/, ""));
  if (!file || heading.length < MIN_HEADING) return false;
  const resolved = path.resolve(repoRoot, file);
  const rel = path.relative(repoRoot, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return false;
  // A source that git does not track (mailbox/context/ is gitignored) is lost with the container and cannot be checked from the repo.
  if (isTracked && !(await isTracked(rel.split(path.sep).join("/")))) return false;
  const text = await readFile(resolved, "utf-8").catch(() => undefined);
  if (text === undefined) return false;
  return markdownHeadings(text).some((h) => h === heading || (heading.length >= MIN_PREFIX_HEADING && h.startsWith(heading)));
}

export async function resolveDecision(raw: unknown, r: DecideRequest, repoRoot: string, isTracked?: (relPath: string) => Promise<boolean>): Promise<Decision> {
  if (!raw || typeof raw !== "object") return escalate("the decider ended without a DECISION line");
  const d = raw as Record<string, unknown>;
  if (d.decision === "escalate") return escalate(typeof d.reason === "string" && d.reason ? d.reason : "the decider escalated without a reason");

  const source = d.source as string;
  if (!(await citationHolds(source, repoRoot, isTracked))) return escalate(`the decider's source does not check out (${String(d.source).slice(0, 120)}); no answer without a citable file (tracked in git) and heading`);

  if (r.kind === "gate") {
    return d.decision === "approve" ? { kind: "approve", source } : escalate("the decider gave no approval for the gate");
  }
  if (d.decision !== "answer" || !d.answers || typeof d.answers !== "object") return escalate("the decider gave no answer");
  const given = d.answers as Record<string, unknown>;
  const answers: Record<string, string> = {};
  for (const q of r.req.questions ?? []) {
    if (q.multiSelect) return escalate("a multi-select question is left to the owner");
    const a = given[q.question];
    if (typeof a !== "string" || !q.options.some((o) => o.label === a)) return escalate(`the answer to "${q.question.slice(0, 80)}" is not one of the offered options`);
    answers[q.question] = a;
  }
  if (!Object.keys(answers).length) return escalate("the request has no question the decider could answer");
  return { kind: "answer", answers, source };
}
