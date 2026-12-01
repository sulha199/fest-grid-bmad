import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { heldPaths, mergeBlocker, mergeStep, repoFromRemote, type Gh, type MergeInput } from "./merge.js";

const input: MergeInput = {
  repo: "o/r",
  branch: "claude/b",
  base: "master",
  batch: "b",
  stories: [{ id: "1.1", title: "First thing" }],
  finished: ["1.1"],
  unrecorded: [],
  delegations: 2,
  summary: ["lint and build passed"],
};

/** A fake gh: records calls, answers by path. */
function fakeGh(opts: { open?: number[]; files?: string[]; refuse?: boolean } = {}) {
  const calls: string[][] = [];
  const gh: Gh = async (args) => {
    calls.push(args);
    const p = args.find((a) => a.startsWith("repos/")) ?? "";
    if (p.includes("/files")) {
      const page = Number(/[?&]page=(\d+)/.exec(p)![1]);
      const all = opts.files ?? ["apps/web/src/a.ts"];
      return JSON.stringify(all.slice((page - 1) * 100, page * 100).map((filename) => ({ filename })));
    }
    if (p.includes("/ccr/auto_merge")) {
      if (opts.refuse) throw new Error("HTTP 422: Auto merge is not allowed for this repository");
      return "{}";
    }
    if (p.includes("/pulls?head=")) return JSON.stringify((opts.open ?? []).map((number) => ({ number })));
    if (p.endsWith("/pulls")) return JSON.stringify({ number: 7 });
    throw new Error(`unexpected ${args.join(" ")}`);
  };
  return { gh, calls };
}

describe("heldPaths", () => {
  it("holds migrations, infrastructure, workflows and auth code", () => {
    const held = heldPaths([
      "packages/database/migrations/0042_x.sql",
      "apps/infrastructure/lib/stack.ts",
      ".github/workflows/ci.yml",
      "apps/backend/src/lib/auth/verify-jwt.ts",
      "apps/backend/src/schema/auth.graphql",
      "apps/web/src/features/auth/use-require-moderator.ts",
      "apps/web/src/components/providers/auth-session-provider.tsx",
      "apps/web/src/app/auth/callback/route.ts",
      "apps/web/src/app/[locale]/login/page.tsx",
    ]);
    assert.equal(held.length, 9);
  });
  it("does not hold ordinary code, even a name that merely contains the letters", () => {
    assert.deepEqual(heldPaths(["apps/web/src/features/author-card.tsx", "packages/domain/src/title-rule.ts", "packages/database/src/schema.ts", "docs/infrastructure/architecture-diagram.md", "apps/backend/src/lib/authority/x.ts"]), []);
  });
});

describe("mergeBlocker", () => {
  it("names unfinished stories and unrecorded answers", () => {
    assert.match(mergeBlocker({ ...input, finished: [] })!, /1.1 left/);
    assert.match(mergeBlocker({ ...input, unrecorded: ["q"] })!, /1 delegated answer/);
    assert.equal(mergeBlocker(input), undefined);
  });
});

describe("mergeStep", () => {
  it("opens a PR and turns on auto-merge by REST, with merge as the method", async () => {
    const { gh, calls } = fakeGh();
    const logs: string[] = [];
    const r = await mergeStep(input, gh, (l) => logs.push(l));
    assert.deepEqual(r, { kind: "enabled", pr: 7 });
    const put = calls.find((c) => c.includes("PUT"))!;
    assert.deepEqual(put.slice(-3), ["repos/o/r/pulls/7/ccr/auto_merge", "-f", "merge_method=merge"]);
    assert.ok(!calls.some((c) => c.includes("merge") && c[0] === "pr"), "no gh pr (GraphQL)");
    const create = calls.find((c) => c.includes("title=pipeline(b): 1.1"))!;
    assert.ok(create.some((x) => x.startsWith("body=## What and why")) && create.includes("head=claude/b") && create.includes("base=master"));
    assert.ok(logs.at(-1)!.startsWith("MERGE: auto-merge enabled on o/r#7"));
  });

  it("reuses an open PR", async () => {
    const { gh, calls } = fakeGh({ open: [12] });
    assert.deepEqual(await mergeStep(input, gh, () => {}), { kind: "enabled", pr: 12 });
    assert.ok(!calls.some((c) => c.some((x) => x.startsWith("title="))));
  });

  it("holds, without enabling auto-merge, when a held path is touched (second page too)", async () => {
    const files = [...Array.from({ length: 100 }, (_, i) => `apps/web/f${i}.ts`), "packages/database/migrations/0043.sql"];
    const { gh, calls } = fakeGh({ files });
    const logs: string[] = [];
    const r = await mergeStep(input, gh, (l) => logs.push(l));
    assert.equal(r.kind, "held");
    assert.match((r as { reason: string }).reason, /0043.sql \(database migration\)/);
    assert.ok(!calls.some((c) => c.includes("PUT")));
    assert.ok(logs.at(-1)!.startsWith("HOLD: "));
  });

  it("does nothing when the batch is not clean", async () => {
    const { gh, calls } = fakeGh();
    const r = await mergeStep({ ...input, unrecorded: ["q9"] }, gh, () => {});
    assert.equal(r.kind, "held");
    assert.equal(calls.length, 0);
  });

  it("holds when GitHub refuses auto-merge (setting off)", async () => {
    const { gh } = fakeGh({ refuse: true });
    const r = await mergeStep(input, gh, () => {});
    assert.equal(r.kind, "held");
    assert.match((r as { reason: string }).reason, /auto-merge was refused on o\/r#7.*not allowed/);
  });
});

describe("repoFromRemote", () => {
  it("reads https and ssh origins", () => {
    assert.equal(repoFromRemote("https://github.com/sulha199/fest-grid-bmad\n"), "sulha199/fest-grid-bmad");
    assert.equal(repoFromRemote("git@github.com:o/r.git"), "o/r");
    assert.equal(repoFromRemote("https://example.com/o/r"), undefined);
  });
});
