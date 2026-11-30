import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { relayReason } from "./guard.js";

describe("relayReason", () => {
  it("relays pushes, merges and workflow runs, also inside compound commands", () => {
    for (const command of [
      "git push",
      "git push -u origin feature",
      "git -C /repo push",
      'git -C "C:/a b/repo" push origin x',
      "git -c core.hooksPath=/dev/null push",
      "git --no-pager push",
      "cd /repo && git push",
      "gh pr merge 12 --merge",
      "gh workflow run dedup-review-apply.yml",
    ]) {
      assert.ok(relayReason("Bash", { command }), command);
    }
    assert.ok(relayReason("PowerShell", { command: "git push" }));
  });

  it("leaves local git work and mentions of push alone", () => {
    for (const command of [
      "git status",
      "git stash push -m wip",
      'git commit -m "fix: push notification"',
      "git log --oneline -3",
      "gh pr view 12",
      "pnpm --filter web test",
    ]) {
      assert.equal(relayReason("Bash", { command }), undefined, command);
    }
  });

  it("ignores other tools and malformed input", () => {
    assert.equal(relayReason("Read", { command: "git push" }), undefined);
    assert.equal(relayReason("Bash", {}), undefined);
    assert.equal(relayReason("Bash", null), undefined);
  });
});
