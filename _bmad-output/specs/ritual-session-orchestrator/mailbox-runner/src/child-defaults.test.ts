import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PIPELINE_ENV, withChildNotes } from "./child-defaults.js";

describe("withChildNotes", () => {
  it("adds the note to a fresh code-review only, after the slash command", () => {
    const fresh = withChildNotes("/bmad-code-review 11.1", "bmad-code-review", false);
    assert.ok(fresh.startsWith("/bmad-code-review 11.1\n\n"));
    assert.match(fresh, /AskUserQuestion/);
    assert.equal(withChildNotes("go on", "11.1/bmad-code-review", true), "go on");
    assert.equal(withChildNotes("/bmad-dev-story 11.1", "bmad-dev-story", false, {}), "/bmad-dev-story 11.1");
  });

  it("tells a fresh coding child of a pipeline run to run lint and build once, not per task", () => {
    const env = { [PIPELINE_ENV]: "1" };
    for (const name of ["bmad-dev-story", "bmad-quick-dev", "11.1/bmad-quick-dev(test-fix)"]) assert.match(withChildNotes("go", name, false, env), /lint and build once/);
    assert.equal(withChildNotes("go on", "bmad-dev-story", true, env), "go on");
    assert.equal(withChildNotes("/bmad-create-story 11.1", "bmad-create-story", false, env), "/bmad-create-story 11.1");
  });
});
