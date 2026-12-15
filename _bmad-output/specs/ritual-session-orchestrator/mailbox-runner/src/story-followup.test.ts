import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countOpenReviewItems, devPrompt, followupPrompt, secondReviewPrompt } from "./story-followup.js";

describe("countOpenReviewItems", () => {
  it("counts unchecked patch and decision items and ignores checked, deferred and dismissed ones", () => {
    const text = [
      "### Review Findings",
      "- [ ] [Review][Decision] pick A or B",
      "- [ ] [Review][Patch] fix one [a.ts:1]",
      "  - [ ] [Review][Patch] indented patch",
      "* [ ] [Review][Patch] star bullet",
      "- [x] [Review][Patch] already fixed",
      "- [x] [Review][Defer] later, pre-existing",
      "- [ ] [AI-Review][High] old convention",
      "- [ ] a plain task",
      "Result: [ ] [Review][Patch] not a list item",
    ].join("\n");
    assert.deepEqual(countOpenReviewItems(text), { patches: 4, decisions: 1 });
  });
  it("is zero for a missing file or one without findings", () => {
    assert.deepEqual(countOpenReviewItems(undefined), { patches: 0, decisions: 0 });
    assert.deepEqual(countOpenReviewItems("# Story\n- [ ] Task 1\n"), { patches: 0, decisions: 0 });
  });
  it("does not count an unchecked deferred item as a patch", () => {
    assert.deepEqual(countOpenReviewItems("- [ ] [Review][Defer] x\n- [ ] [Review][Dismiss] y\n"), { patches: 0, decisions: 0 });
  });
});

describe("prompts", () => {
  const s = { id: "0.57", title: "Trusted IP", storyFile: "0-57-x.md" };
  it("the follow-up names its skill, the items it treats as review follow-ups, and the limits", () => {
    const p = followupPrompt(s, 8);
    assert.ok(p.startsWith("/bmad-dev-story 0.57\n"));
    assert.match(p, /8 unchecked/);
    assert.match(p, /\[Review\]\[Patch\]/);
    assert.match(p, /Review Follow-ups \(AI\)/);
    assert.match(p, /0-57-x\.md/);
    assert.match(p, /no further round/);
    assert.match(p, /acceptance criterion, scope or architecture/);
    assert.match(p, /same pass/, "the fix updates the story text and docs it touches in the same round");
  });
  it("the follow-up fixes the class of each finding, adds a failing test per fix and reconciles the story file (rounds 1 and 2)", () => {
    for (const round of [1, 2] as const) {
      const p = followupPrompt(s, 3, round);
      assert.match(p, /for EACH patch, before editing, search the whole story diff and the files it touches for the same pattern or cause, and fix every instance/, `round ${round}: class search`);
      assert.match(p, /List the other places you fixed in the Dev Agent Record/, `round ${round}: other places recorded`);
      assert.match(p, /test that FAILS without the fix/, `round ${round}: failing test`);
      assert.match(p, /saying why none is possible/, `round ${round}: no-test escape`);
      assert.match(p, /Before you finish, reconcile the story file with the code and with recorded owner decisions: Status line, Acceptance Criteria text/, `round ${round}: reconcile`);
      assert.ok(p.includes("Tasks checkboxes, File List, Change Log, Dev Agent Record, Dev Notes, Completion Status"), `round ${round}: the reconcile list`);
      assert.ok(p.includes("code comment your change made stale"), `round ${round}: stale comments`);
      assert.match(p, /never change an AC's meaning/, `round ${round}: AC meaning is kept`);
      // The existing guarantees stay.
      assert.match(p, /tick each `\[x\]` when fixed/);
      assert.match(p, /Do not touch `\[Review\]\[Defer\]` or dismissed items/);
      assert.match(p, /the story status becomes `review`/);
      assert.match(p, /There is no further round/);
    }
  });
  it("the dev prompt keeps the skill's default first line and adds the reconcile line", () => {
    const p = devPrompt(s);
    assert.ok(p.startsWith("/bmad-dev-story 0.57\n"));
    assert.match(p, /Before you set the status to `review`, reconcile the story file with the code and with recorded owner decisions/);
    assert.ok(p.includes("Status line, Acceptance Criteria text"));
    assert.ok(p.includes("Tasks checkboxes, File List, Change Log, Dev Agent Record, Dev Notes, Completion Status"));
    assert.match(p, /never change an AC's meaning/);
    assert.ok(!/Review Follow-ups/.test(p), "it is not a follow-up prompt");
  });
  it("the second review is fresh, reads the whole story diff from the commit before dev, and applies no patch", () => {
    const p = secondReviewPrompt(s, "abc123");
    assert.ok(p.startsWith("/bmad-code-review 0.57\n"));
    assert.match(p, /git diff abc123\.\.HEAD/);
    assert.match(p, /WHOLE story diff/);
    assert.match(p, /Leave as action items/);
    assert.match(p, /round 2/);
    assert.match(p, /no third round/);
    assert.match(p, /ONE finding that lists every place/, "text drift is reported once, with every place");
  });
  it("the extra round and the third review say which round they are", () => {
    const f = followupPrompt(s, 6, 2);
    assert.match(f, /extra follow-up round the owner approved after the second code review/);
    assert.match(f, /Review Findings \(round 2\)/);
    const r = secondReviewPrompt(s, "abc123", 3);
    assert.match(r, /review round 3/);
    assert.match(r, /Review Findings \(round 3\)/);
    assert.match(r, /third and last review/);
    assert.match(r, /git diff abc123\.\.HEAD/);
  });
  it("falls back to the story's commits when the commit before dev is unknown", () => {
    assert.ok(!/git diff/.test(secondReviewPrompt(s, undefined)));
    assert.match(secondReviewPrompt(s, undefined), /File List/);
  });
});
