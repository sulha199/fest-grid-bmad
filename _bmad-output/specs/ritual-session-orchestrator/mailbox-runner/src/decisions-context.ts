/**
 * Decisions file, per-child extract and answer write-back (pipeline-design.md, Part 2).
 *
 * The source file `decisions/<batch>.md` has `##` sections:
 *   For every story in this batch / Shared references / Story <id> [(title)] ...
 * `buildExtract` makes the disposable per-child copy (batch sections, this story's sections and any
 * story named by an "Also read: Story <id>" first line). `appendRelayedAnswer` records an answered
 * question in that story's section so nothing depends on the orchestrator's chat history.
 * No model call anywhere in this file.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { safeLabel } from "./detached.js";
import type { MailboxAnswer, PendingRequest } from "./mailbox.js";

export interface Section {
  heading: string; // text after "## "
  lines: string[]; // body lines, "###" subsections included, up to the next "##"
}

export interface Parsed {
  preamble: string[];
  sections: Section[];
}

const STORY_ID = "[A-Za-z0-9]+(?:\\.[A-Za-z0-9]+)*";
const HEADING_STORY = new RegExp(`^Story\\s+(${STORY_ID})(?![A-Za-z0-9]|\\.[A-Za-z0-9])`);

export function parseDecisions(md: string): Parsed {
  const preamble: string[] = [];
  const sections: Section[] = [];
  let fenced = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const h = !fenced && /^## (.*\S)\s*$/.exec(line);
    if (h) sections.push({ heading: h[1], lines: [] });
    else (sections.length ? sections[sections.length - 1].lines : preamble).push(line);
  }
  return { preamble, sections };
}

/** The story id a `## Story <id> ...` heading belongs to; undefined for batch-level sections. */
export function storyIdOfHeading(heading: string): string | undefined {
  return HEADING_STORY.exec(heading.trim())?.[1];
}

/** Ids named by an "Also read: Story a, Story b" first line of a section body. Not transitive. */
export function alsoRead(section: Section): string[] {
  const first = section.lines.find((l) => l.trim() !== "");
  const m = first && /^Also read:\s*(.+)$/i.exec(first.trim());
  if (!m) return [];
  return [...m[1].matchAll(new RegExp(`Story\\s+(${STORY_ID})`, "gi"))].map((x) => x[1]);
}

function render(sections: Section[]): string {
  return sections.map((s) => `## ${s.heading}\n${s.lines.join("\n").replace(/\s+$/, "")}\n`).join("\n");
}

/** Sections handed to the child of `storyId`: batch-level ones first, then its own, then "Also read". */
export function selectSections(parsed: Parsed, storyId: string): Section[] {
  const batch = parsed.sections.filter((s) => storyIdOfHeading(s.heading) === undefined);
  const own = parsed.sections.filter((s) => storyIdOfHeading(s.heading) === storyId);
  const extra = [...new Set(own.flatMap(alsoRead))].filter((id) => id !== storyId);
  const alsoSections = parsed.sections.filter((s) => extra.includes(storyIdOfHeading(s.heading) ?? ""));
  return [...batch, ...own, ...alsoSections];
}

export function buildExtract(md: string, storyId: string, sourceName?: string): string {
  const parsed = parseDecisions(md);
  const title = parsed.preamble.find((l) => l.startsWith("# "))?.slice(2) ?? "decisions";
  const head =
    `# Decisions for Story ${storyId} (extract of: ${title})\n\n` +
    `Disposable copy made for this child. A story section wins over a batch section. ` +
    `A conflict with a permanent document (project rules, epics, architecture, story file) is asked, not resolved. ` +
    `Sections of other stories appear only where this story's section says "Also read".\n\n` +
    (sourceName ? `Tracked source (cite this file, never this extract, which is not in git): ${sourceName}\n\n` : "");
  return head + render(selectSections(parsed, storyId));
}

export async function writeExtract(opts: {
  source: string; // decisions/<batch>.md
  mailbox: string;
  label: string;
  storyId: string;
  /** Repo-relative path of `source`, named in the extract so a citation points at the tracked file. */
  sourceName?: string;
}): Promise<string> {
  const md = await readFile(opts.source, "utf-8");
  const out = path.join(opts.mailbox, "context", `${safeLabel(opts.label)}.md`);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, buildExtract(md, opts.storyId, opts.sourceName), "utf-8");
  return path.resolve(out);
}

// ---- gate -----------------------------------------------------------------

const GATE_LINE = /Pre-Coding Approval Gate[^:\n]*:\s*(.*)$/i;

function lastGateLine(sections: Section[]): string | undefined {
  let found: string | undefined;
  for (const s of sections) for (const l of s.lines) found = GATE_LINE.exec(l)?.[1] ?? found;
  return found;
}

/**
 * True when the decisions file grants this story's gate: the last "Pre-Coding Approval Gate: ..." line
 * of the story's sections (else of the batch sections, which then hold for every story) begins with
 * "approved" or "delegated". "not approved" does not match.
 */
export function gateGranted(md: string, storyId: string): boolean {
  const parsed = parseDecisions(md);
  const own = parsed.sections.filter((s) => storyIdOfHeading(s.heading) === storyId);
  const batch = parsed.sections.filter((s) => storyIdOfHeading(s.heading) === undefined);
  const line = lastGateLine(own) ?? lastGateLine(batch);
  return line !== undefined && /^(approved|delegated)\b/i.test(line.trim());
}

/**
 * False when the decisions file says the gate is not delegated ("The Pre-Coding Approval Gate is NOT
 * delegated ..."), in a batch section or in this story's: the decider is then never called for it.
 */
export function gateDelegable(md: string, storyId: string): boolean {
  const parsed = parseDecisions(md);
  const sections = parsed.sections.filter((s) => { const id = storyIdOfHeading(s.heading); return id === undefined || id === storyId; });
  return !sections.some((s) => s.lines.some((l) => /Pre-Coding Approval Gate[^\n]*\bNOT\s+delegated/i.test(l)));
}

// ---- declared status ------------------------------------------------------

const STATUS_LINE = /^\W*Status after (dev|review)\W*[:=]\W*([a-z-]+)/i;

/**
 * The status the owner's rule leaves a multi-part story in after its dev or its review, from a line
 * "Status after review: in-progress" of the story's sections (else of the batch sections, which then hold
 * for every story); the last such line wins. Only `in-progress` counts: it is the one status that differs
 * from what the pipeline expects (FIND-261213-k3v). Anything else is ignored, so the default stays strict.
 */
export function declaredStatus(md: string, storyId: string, when: "dev" | "review"): "in-progress" | undefined {
  const parsed = parseDecisions(md);
  const last = (sections: Section[]): string | undefined => {
    let found: string | undefined;
    for (const s of sections) for (const l of s.lines) {
      const m = STATUS_LINE.exec(l.trim());
      if (m && m[1].toLowerCase() === when) found = m[2].toLowerCase();
    }
    return found;
  };
  const own = parsed.sections.filter((s) => storyIdOfHeading(s.heading) === storyId);
  const batch = parsed.sections.filter((s) => storyIdOfHeading(s.heading) === undefined);
  return (last(own) ?? last(batch)) === "in-progress" ? "in-progress" : undefined;
}

// ---- write-back -------------------------------------------------------------

export interface RelayedAnswer {
  requestId: string;
  question: string;
  answer: string;
  by: string; // "owner", or "delegate: <name>"
  date: string; // YYYY-MM-DD
  source?: string; // citation, required for a delegate
}

const one = (s: string) => s.replace(/\s+/g, " ").trim();

function entryLines(e: RelayedAnswer): string[] {
  return [
    `### Relayed answer ${e.date} (${one(e.by)})`,
    "",
    `- Question: ${one(e.question)}`,
    `- Answer: ${one(e.answer)}`,
    ...(e.source ? [`- Source: ${one(e.source)}`] : []),
    `- Request: ${e.requestId}`,
  ];
}

function appendToStory(md: string, storyId: string, block: string[]): string {
  const parsed = parseDecisions(md);
  let idx = -1;
  parsed.sections.forEach((s, i) => {
    if (storyIdOfHeading(s.heading) === storyId) idx = i;
  });
  if (idx < 0) parsed.sections.push({ heading: `Story ${storyId}`, lines: [] });
  const target = parsed.sections[idx < 0 ? parsed.sections.length - 1 : idx];
  while (target.lines.length && target.lines[target.lines.length - 1].trim() === "") target.lines.pop();
  target.lines.push("", ...block);
  const pre = parsed.preamble.join("\n").replace(/\s+$/, "");
  return `${pre}\n\n${render(parsed.sections)}`;
}

/** Appends the answered question to the story's (last) section; idempotent per requestId. */
export function appendRelayedAnswer(md: string, storyId: string, e: RelayedAnswer): string {
  if (md.includes(`- Request: ${e.requestId}\n`) || md.endsWith(`- Request: ${e.requestId}`)) return md;
  if (e.by.startsWith("delegate") && !e.source) throw new Error("a delegate's answer needs a source (file and heading)");
  return appendToStory(md, storyId, entryLines(e));
}

/** Records a gate approval so a new session skips the gate (it is not a sprint-status value). */
export function recordGate(md: string, storyId: string, by: string, date: string, note?: string): string {
  const line = `- Pre-Coding Approval Gate: approved by ${one(by)} on ${date}.${note ? ` ${one(note)}` : ""}`;
  return appendToStory(md, storyId, [`### Gate approval ${date}`, "", line]);
}

export async function updateFile(file: string, fn: (md: string) => string): Promise<void> {
  const before = await readFile(file, "utf-8");
  const after = fn(before);
  if (after !== before) await writeFile(file, after, "utf-8");
}

/** Turns a relayed AskUserQuestion and its answer into entries; tool approvals are not decisions. */
export function relayedEntries(req: PendingRequest, ans: MailboxAnswer, date: string): RelayedAnswer[] {
  if (req.toolName !== "AskUserQuestion" || !req.questions || !ans.answers) return [];
  const by = ans.answeredBy ?? "owner";
  return req.questions.flatMap((q, i): RelayedAnswer[] => {
    const raw = ans.answers![q.question] ?? ans.answers![q.header];
    if (raw === undefined) return [];
    return [
      {
        requestId: req.questions!.length > 1 ? `${req.requestId}#${i + 1}` : req.requestId,
        question: q.question,
        answer: Array.isArray(raw) ? raw.join(", ") : raw,
        by,
        date,
        source: ans.source,
      },
    ];
  });
}

/** Every relayed answer in the file, for the end-of-batch list the owner picks from. */
export function listRelayedAnswers(md: string): Array<RelayedAnswer & { storyId: string }> {
  const out: Array<RelayedAnswer & { storyId: string }> = [];
  for (const s of parseDecisions(md).sections) {
    const storyId = storyIdOfHeading(s.heading);
    if (!storyId) continue;
    let cur: Partial<RelayedAnswer> | undefined;
    const flush = () => {
      if (cur?.question !== undefined) out.push({ storyId, requestId: "", answer: "", by: "owner", date: "", ...cur } as never);
      cur = undefined;
    };
    for (const l of s.lines) {
      const h = /^### Relayed answer (\S+) \((.+)\)$/.exec(l);
      if (h) {
        flush();
        cur = { date: h[1], by: h[2] };
      } else if (l.startsWith("### ")) flush();
      else if (cur) {
        const f = /^- (Question|Answer|Source|Request): (.*)$/.exec(l);
        if (f) cur[({ Question: "question", Answer: "answer", Source: "source", Request: "requestId" } as const)[f[1] as "Question"]] = f[2];
      }
    }
    flush();
  }
  return out;
}
