import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultPermissionMode, withChildNotes } from "./child-defaults.js";

describe("defaultPermissionMode", () => {
  it("keeps code-review on acceptEdits, by skill or by label, and everything else on auto", () => {
    assert.equal(defaultPermissionMode("bmad-code-review"), "acceptEdits");
    assert.equal(defaultPermissionMode("11.1/bmad-code-review-2"), "acceptEdits");
    assert.equal(defaultPermissionMode("bmad-dev-story"), "auto");
    assert.equal(defaultPermissionMode("11.1/bmad-quick-dev(test-fix)"), "auto");
  });
});

describe("withChildNotes", () => {
  it("adds the note to a fresh code-review only, after the slash command", () => {
    const fresh = withChildNotes("/bmad-code-review 11.1", "bmad-code-review", false);
    assert.ok(fresh.startsWith("/bmad-code-review 11.1\n\n"));
    assert.match(fresh, /AskUserQuestion/);
    assert.equal(withChildNotes("go on", "11.1/bmad-code-review", true), "go on");
    assert.equal(withChildNotes("/bmad-dev-story 11.1", "bmad-dev-story", false), "/bmad-dev-story 11.1");
  });
});
