/**
 * The follow-up round after a story review (root-consultant-spec.md, section 11.1): the review leaves
 * `[Review][Patch]` items and the status `in-progress`; one `bmad-dev-story` child works through them; a second,
 * fresh review reads the whole story diff. Pure parts only: the item count and the two prompts. The engine
 * (pipeline-core.ts) runs the children and keeps the one-round rule.
 */

export interface OpenReviewItems {
  /** Unchecked `[Review][Patch]` and `[AI-Review]` lines: what the follow-up round has to fix. */
  patches: number;
  /** Unchecked `[Review][Decision]` lines: nobody may start fixing while one is open. */
  decisions: number;
}

/**
 * Counts the unchecked review items of a story file. `bmad-code-review` writes `- [ ] [Review][Patch] ...`
 * under "### Review Findings"; the older `bmad-dev-story` convention is `- [ ] [AI-Review][...] ...`. A checked
 * item (`[x]`) and a `[Review][Defer]` item never count.
 */
export function countOpenReviewItems(text: string | undefined): OpenReviewItems {
  const out: OpenReviewItems = { patches: 0, decisions: 0 };
  for (const line of (text ?? "").split(/\r?\n/)) {
    const m = /^\s*[-*]\s*\[ \]\s*\[(Review|AI-Review)\](?:\[([A-Za-z-]+)\])?/.exec(line);
    if (!m) continue;
    if (m[1] === "AI-Review") out.patches++;
    else if (/^patch$/i.test(m[2] ?? "")) out.patches++;
    else if (/^decision$/i.test(m[2] ?? "")) out.decisions++;
  }
  return out;
}

export interface FollowupStory {
  id: string;
  title?: string;
  /** Path of the story file under implementation-artifacts, as the pipeline knows it. */
  storyFile?: string;
}

/** Shared by the dev and the follow-up prompt: the story file is kept in line with the code, so the review has no drift to list. */
const RECONCILE =
  "reconcile the story file with the code and with recorded owner decisions: Status line, Acceptance Criteria text (never change an AC's meaning: where code and AC differ, record it as the story's own rules say), Tasks checkboxes, File List, Change Log, Dev Agent Record, Dev Notes, Completion Status, and every doc, walkthrough or code comment your change made stale.";

const where = (s: FollowupStory) => (s.storyFile ? ` (_bmad-output/implementation-artifacts/${s.storyFile})` : "");

/**
 * First message of the `dev` child: the skill's default message plus one line that keeps the story file in line with the code
 * before the status becomes `review` (round 1 of a review repeatedly listed Status, AC, File List and Dev Agent Record drift).
 */
export function devPrompt(s: FollowupStory): string {
  return [`/bmad-dev-story ${s.id}`, "", `Before you set the status to \`review\`, ${RECONCILE}`].join("\n");
}

/**
 * First message of the follow-up child. `bmad-dev-story` looks for a "Review Follow-ups (AI)" subsection, which
 * `bmad-code-review` does not write, so the message names the items it has to treat as that list.
 * `round` 2 is the one extra round the owner approved after the second review.
 */
export function followupPrompt(s: FollowupStory, patches: number, round: 1 | 2 = 1): string {
  const which = round === 1 ? `the one follow-up round after the code review of Story ${s.id}` : `the one extra follow-up round the owner approved after the second code review of Story ${s.id}`;
  const section = round === 1 ? `"### Review Findings"` : `"### Review Findings (round 2)"`;
  return [
    `/bmad-dev-story ${s.id}`,
    "",
    `This is ${which}${s.title ? ` (${s.title})` : ""}${where(s)}. There is no further round.`,
    `Review continuation: the ${patches} unchecked \`- [ ] [Review][Patch]\` lines under ${section} of the story file are your Review Follow-ups (AI). Do them before anything else, in order, and tick each \`[x]\` when fixed (a short note after it is welcome). You may tick them although they are outside the Tasks list.`,
    "Apart from other instances of the same cause (next line), fix only those items. Do not touch `[Review][Defer]` or dismissed items. Change no acceptance criterion, scope or architecture: if an item cannot be fixed without that, stop and ask, do not decide it.",
    "Fix the class, not the instance: for EACH patch, before editing, search the whole story diff and the files it touches for the same pattern or cause, and fix every instance. List the other places you fixed in the Dev Agent Record.",
    "Each fixed patch gets a test that FAILS without the fix (add or extend one), or one line in the Dev Agent Record saying why none is possible.",
    `Update the story text and the docs your fix touches in the same pass. Before you finish, ${RECONCILE} A fix round must not leave text that contradicts the code or an owner decision; the next review would list that again.`,
    "Follow the skill to its end: tests, lint and build pass, the File List and Dev Agent Record are updated, and the story status becomes `review`.",
  ].join("\n");
}

/**
 * First message of a later review (round 2 after the follow-up, round 3 after the owner-approved extra round). It is a
 * fresh session, and it reads the whole story diff, not only the follow-up: the range starts at the commit before the
 * story's `dev` step when the pipeline knows it.
 */
export function secondReviewPrompt(s: FollowupStory, beforeDev: string | undefined, round: 2 | 3 = 2): string {
  const range = beforeDev ? `\`git diff ${beforeDev}..HEAD\`` : "every commit of this story on the branch (`git log` and the story's File List)";
  const last = round === 2 ? "It is the last one: there is no third round." : "It is the third and last review: the owner approved one extra follow-up round and there is no further one.";
  return [
    `/bmad-code-review ${s.id}`,
    "",
    `This is review round ${round} of Story ${s.id}${s.title ? ` (${s.title})` : ""}${where(s)}, after a follow-up round. ${last}`,
    `Review the WHOLE story diff, not only the follow-up: ${range}. Do not trust earlier rounds' ticked items; check that each is really fixed.`,
    `Write this round under a new subsection "### Review Findings (round ${round})" of the story file; leave the earlier rounds' lines as they are.`,
    "You are the reviewer, not an author: change no code and apply no patch. If asked 'apply every patch or leave as action items', answer 'Leave as action items'.",
    "A decision that changes an acceptance criterion, scope or architecture is a question for the owner: ask it, do not settle it.",
    "Text that contradicts the code or an owner decision (story, Dev Notes, walkthrough, docs) is ONE finding that lists every place, not one finding per place. Do not raise the same wording problem again in a later round: check that it is fixed everywhere the earlier finding named.",
  ].join("\n");
}
