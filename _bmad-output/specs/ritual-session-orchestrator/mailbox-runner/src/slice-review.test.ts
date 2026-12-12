import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSliceResult, reviewMayTouch, reviewPath, sliceFixPrompt, sliceReviewPrompt } from "./slice-review.js";

const A = "_bmad-output/implementation-artifacts";

describe("parseSliceResult", () => {
  it("takes the last Result line, case and spaces tolerated", () => {
    assert.equal(parseSliceResult("x\nResult: patches\nmore\nresult:   CLEAN  \n"), "clean");
    assert.equal(parseSliceResult("Result: decisions-needed"), "decisions-needed");
  });
  it("ignores backticks and bold around the line, and wants it to be the last line", () => {
    assert.equal(parseSliceResult("findings\n`Result: clean`\n"), "clean");
    assert.equal(parseSliceResult("findings\n**Result:** patches"), "patches");
    assert.equal(parseSliceResult("**Result: clean**"), "clean");
    assert.equal(parseSliceResult("Result: patches\n\nExample of the line: Result: clean is what you write when ok.\n"), undefined);
    assert.equal(parseSliceResult("Result: clean\n\nSee also the notes below.\n"), undefined);
  });
  it("is undefined when absent or unknown", () => {
    assert.equal(parseSliceResult(undefined), undefined);
    assert.equal(parseSliceResult("no line"), undefined);
    assert.equal(parseSliceResult("Result: fine"), undefined);
    assert.equal(parseSliceResult("the Result: clean here"), undefined);
  });
});

describe("reviewMayTouch", () => {
  it("allows the review files and the backlog path, never code", () => {
    for (const p of [reviewPath("C5", 1), reviewPath("C5", 2), `${A}/deferred-work.md`, `${A}/backlog.yaml`, `${A}/backlog/b-12-x.md`]) assert.equal(reviewMayTouch(p), true, p);
    for (const p of ["apps/web/a.ts", `${A}/sprint-status.yaml`, `${A}/11-4-x.md`, `${A}/slice-ledgers/C5.md`, `${A}/slice-ledgers/C5-review-3.md`]) assert.equal(reviewMayTouch(p), false, p);
  });
});

describe("prompts", () => {
  const stories = [{ id: "12.1", title: "Thing", storyFile: "12-1-thing.md" }];
  it("the first review names the diff, the ledger, the stories, the result line, and forbids patches", () => {
    const p = sliceReviewPrompt("C5", 1, stories);
    assert.match(p, /^\/bmad-code-review /);
    assert.match(p, /git diff origin\/master\.\.\.HEAD/);
    assert.match(p, /slice-ledgers\/C5\.md/);
    assert.match(p, /Story 12\.1: Thing \(_bmad-output\/implementation-artifacts\/12-1-thing\.md\)/);
    assert.match(p, /C5-review-1\.md/);
    assert.match(p, /Leave as action items/);
    assert.doesNotMatch(p, /first review wrote/);
  });
  it("the second review reads the whole diff again and writes its own file", () => {
    const p = sliceReviewPrompt("C5", 2, stories);
    assert.match(p, /first review wrote .*C5-review-1\.md.*WHOLE diff/s);
    assert.match(p, /C5-review-2\.md/);
  });
  it("the fix prompt applies the patches of review 1 only, inside the slice", () => {
    const p = sliceFixPrompt("C5", stories);
    assert.match(p, /^\/bmad-quick-dev .*C5-review-1\.md/);
    assert.match(p, /Story 12\.1/);
  });
});
