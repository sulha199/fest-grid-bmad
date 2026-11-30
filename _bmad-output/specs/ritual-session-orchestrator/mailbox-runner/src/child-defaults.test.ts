import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withChildNotes } from "./child-defaults.js";

describe("withChildNotes", () => {
  it("adds the note to a fresh code-review only, after the slash command", () => {
    const fresh = withChildNotes("/bmad-code-review 11.1", "bmad-code-review", false);
    assert.ok(fresh.startsWith("/bmad-code-review 11.1\n\n"));
    assert.match(fresh, /AskUserQuestion/);
    assert.equal(withChildNotes("go on", "11.1/bmad-code-review", true), "go on");
    assert.equal(withChildNotes("/bmad-dev-story 11.1", "bmad-dev-story", false), "/bmad-dev-story 11.1");
  });
});
