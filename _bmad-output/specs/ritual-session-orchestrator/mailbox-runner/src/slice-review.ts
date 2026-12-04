/**
 * The end-of-slice review (root-consultant-spec.md, section 6): one fresh child reads the whole diff of the
 * branch against master with the ledger, then at most one fix round and one more fresh review. Pure parts only:
 * the prompts, the result line and the paths a review child may touch. The engine runs the children.
 */

import { LEDGER_DIR, ledgerPath } from "./slice-ledger.js";

export type SliceResult = "clean" | "patches" | "decisions-needed";

export const reviewPath = (slice: string, round: 1 | 2) => `${LEDGER_DIR}/${slice}-review-${round}.md`;

/**
 * The result of a review file: its LAST non-empty line must be `Result: clean|patches|decisions-needed`. Markdown
 * emphasis and backticks around it are ignored (`**Result:** clean`); a Result line anywhere else, such as in an
 * example further up, does not count. Undefined otherwise, which the engine treats as a stop.
 */
export function parseSliceResult(text: string | undefined): SliceResult | undefined {
  if (!text) return undefined;
  const last = text.split(/\r?\n/).map((l) => l.replace(/[*`]/g, "").trim()).filter(Boolean).pop();
  const m = last ? /^Result:\s*(clean|patches|decisions-needed)$/i.exec(last) : null;
  return m ? (m[1].toLowerCase() as SliceResult) : undefined;
}

export const isReviewFile = (p: string) => new RegExp(`^${LEDGER_DIR}/[^/]+-review-[12]\\.md$`).test(p);

/** A review child writes its review file and, by the existing path, deferred findings; never code. */
export function reviewMayTouch(p: string): boolean {
  return (
    /(^|\/)implementation-artifacts\/(deferred-work\.md|backlog[^/]*\.(yaml|md)|backlog\/[^/]+\.md)$/.test(p) ||
    isReviewFile(p)
  );
}

export interface PromptStory {
  id: string;
  title?: string;
  storyFile?: string;
}

const storyLines = (stories: PromptStory[]) => stories.map((s) => `- Story ${s.id}${s.title ? `: ${s.title}` : ""}${s.storyFile ? ` (_bmad-output/implementation-artifacts/${s.storyFile})` : ""}`).join("\n");

export function sliceReviewPrompt(slice: string, round: 1 | 2, stories: PromptStory[]): string {
  const file = reviewPath(slice, round);
  return [
    `/bmad-code-review Review the whole of slice ${slice} at once, not one story: the diff is \`git diff origin/master...HEAD\`.`,
    "",
    `Stories of the slice (their acceptance criteria are in the story files):`,
    storyLines(stories),
    "",
    `Read first: the ledger ${ledgerPath(slice)} (what each story changed and which shared surfaces it touched) and the decisions extract you were given.`,
    "Look across stories: a shared surface changed by one story and used by another, contradictions between stories, a mechanism built twice, tests that cover one story's view only.",
    "Per-story review has already run: do not repeat what it closed.",
    ...(round === 2
      ? [`A first review wrote ${reviewPath(slice, 1)} and a fix round followed. Review the WHOLE diff again from scratch and do not trust that file.`]
      : []),
    "",
    "You are the reviewer, not an author: change no code and apply no patch. If asked 'apply every patch or leave as action items', answer 'Leave as action items'.",
    "Findings that are not patches go to deferred-work.md and the backlog by the path that exists.",
    `Write your findings to ${file} with the sections Patches, Decisions needed, Deferred, Dismissed (each item: file:line, what, why). End the file with exactly one line:`,
    "`Result: clean` (no patch and no open decision), `Result: patches` (at least one patch, no open decision) or `Result: decisions-needed`.",
  ].join("\n");
}

export function sliceFixPrompt(slice: string, stories: PromptStory[]): string {
  return [
    `/bmad-quick-dev Apply every item under "Patches" in ${reviewPath(slice, 1)}, and nothing else.`,
    "Change no acceptance criterion, scope or architecture; if an item needs that, stop and ask.",
    `Touch only the stories of slice ${slice}:`,
    storyLines(stories),
    "Run the tests of the packages you touch before you finish.",
  ].join("\n");
}
