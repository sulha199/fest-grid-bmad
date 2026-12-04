import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ManifestError,
  outsideSlice,
  parseManifest,
  resolveSlice,
  sliceHash,
  statusOfFrom,
  storyIds,
  type Manifest,
} from "./resolve-slice.js";

const fence = "```";
const doc = (yaml: string, marker = "# slice-manifest") => `# Registry\n\nprose\n\n${fence}yaml\n${marker}\n${yaml}\n${fence}\n\nmore prose\n`;

const GOOD = `slices:
  C1:
    where: cloud
    needs: []
    steps:
      - { story: "11.9" }
      - { story: "11.19" }
  L1:
    where: local
    needs: [C1]
    steps:
      - { story: "11.20" }
  C5:
    where: cloud
    steps:
      - { skill: bmad-epic-readiness-check, epic: 12 }
      - { story: "12.4", parts: [A, B, C] }
  C6:
    where: cloud
    needs: [C5, C1]
    steps:
      - { story: "12.5" }`;

const manifest = (): Manifest => parseManifest(doc(GOOD));
const bad = (yaml: string, pattern: RegExp) => assert.throws(() => parseManifest(doc(yaml)), (e: unknown) => e instanceof ManifestError && pattern.test(e.message));

describe("parseManifest", () => {
  it("reads slices, needs, story and skill steps in file order", () => {
    const m = manifest();
    assert.deepEqual([...m.keys()], ["C1", "L1", "C5", "C6"]);
    assert.deepEqual(storyIds(m.get("C1")!), ["11.9", "11.19"]);
    assert.deepEqual(m.get("L1")!.needs, ["C1"]);
    assert.deepEqual(m.get("C5")!.steps[0], { kind: "skill", skill: "bmad-epic-readiness-check", epic: "12" });
    assert.deepEqual(m.get("C5")!.steps[1], { kind: "story", story: "12.4", parts: ["A", "B", "C"] });
    assert.deepEqual(m.get("C5")!.needs, []);
  });

  it("ignores yaml blocks without the marker and refuses none or two with it", () => {
    const other = `${fence}yaml\nfoo: 1\n${fence}\n`;
    assert.equal(parseManifest(other + doc(GOOD)).size, 4);
    assert.throws(() => parseManifest(other), /no yaml block starting with/);
    assert.throws(() => parseManifest(doc(GOOD) + doc(GOOD)), /exactly one is allowed/);
  });

  it("refuses an unquoted story id, because yaml turns 11.10 into 11.1", () => {
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: 11.10 }`, /quoted string/);
  });

  it("refuses malformed slices and steps with a specific message", () => {
    bad(`slices:\n  C1:\n    where: moon\n    steps:\n      - { story: "1.1" }`, /"where" must be cloud or local/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps: []`, /non-empty list/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: "1.1", skill: bmad-dev-story }`, /exactly one of/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { notes: x }`, /exactly one of/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: "twelve" }`, /not a story id/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { skill: dev }`, /not a bmad-\* skill/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { skill: bmad-dev-story, parts: [A] }`, /only belongs to a story step/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: "1.1", parts: [] }`, /non-empty list of strings/);
    bad(`slices: {}`, /non-empty "slices"/);
    bad(`slices:\n  C1:\n    where: cloud\n    needs: C2\n    steps:\n      - { story: "1.1" }`, /"needs" must be a list/);
  });

  it("refuses a need that is unknown or is the slice itself", () => {
    bad(`slices:\n  C1:\n    where: cloud\n    needs: [C9]\n    steps:\n      - { story: "1.1" }`, /"C9", which is not a slice/);
    bad(`slices:\n  C1:\n    where: cloud\n    needs: [C1]\n    steps:\n      - { story: "1.1" }`, /needs itself/);
  });

  it("refuses a cycle in needs and names it", () => {
    bad(
      `slices:\n  A1:\n    where: cloud\n    needs: [B1]\n    steps:\n      - { story: "1.1" }\n  B1:\n    where: cloud\n    needs: [A1]\n    steps:\n      - { story: "1.2" }`,
      /cycle: A1 -> B1 -> A1/,
    );
  });

  it("refuses a story in two slices, or twice in one, and ids that differ only in case", () => {
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: "1.1" }\n  C2:\n    where: cloud\n    steps:\n      - { story: "1.1" }`, /in both slice C1 and slice C2/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: "1.1" }\n      - { story: "1.1" }`, /listed twice in slice C1/);
    bad(`slices:\n  C1:\n    where: cloud\n    steps:\n      - { story: "1.1" }\n  c1:\n    where: cloud\n    steps:\n      - { story: "1.2" }`, /differ only in case/);
  });
});

describe("outsideSlice", () => {
  it("returns the ids that are not in the slice", () => {
    const c1 = manifest().get("C1")!;
    assert.deepEqual(outsideSlice(c1, ["11.9", "11.20", "12.1"]), ["11.20", "12.1"]);
    assert.deepEqual(outsideSlice(c1, []), []);
  });
});

describe("sliceHash", () => {
  it("is stable, and changes with the slice's own entry only", () => {
    const a = sliceHash(manifest().get("C1")!);
    assert.equal(a, sliceHash(manifest().get("C1")!));
    assert.match(a, /^[0-9a-f]{64}$/);
    const edited = parseManifest(doc(GOOD.replace(`- { story: "11.19" }`, `- { story: "11.19" }\n      - { story: "11.21" }`)));
    assert.notEqual(sliceHash(edited.get("C1")!), a);
    const otherEdited = parseManifest(doc(GOOD.replace(`- { story: "12.5" }`, `- { story: "12.6" }`)));
    assert.equal(sliceHash(otherEdited.get("C1")!), a);
  });

  it("does not depend on the order of needs, and does depend on the order of steps", () => {
    const m1 = parseManifest(doc(GOOD));
    const m2 = parseManifest(doc(GOOD.replace("needs: [C5, C1]", "needs: [C1, C5]")));
    assert.equal(sliceHash(m1.get("C6")!), sliceHash(m2.get("C6")!));
    const m3 = parseManifest(doc(GOOD.replace(`- { story: "11.9" }\n      - { story: "11.19" }`, `- { story: "11.19" }\n      - { story: "11.9" }`)));
    assert.notEqual(sliceHash(m3.get("C1")!), sliceHash(m1.get("C1")!));
  });
});

describe("statusOfFrom", () => {
  it("matches a story by its dashed prefix, so 11.9 does not match 11-19-...", () => {
    const status = statusOfFrom({ "11-19-inherit-the-account-default": "review", "11-9-skip-geocoding": "done", "epic-11": "in-progress" });
    assert.equal(status("11.9"), "done");
    assert.equal(status("11.19"), "review");
    assert.equal(status("11.1"), undefined);
  });
});

describe("resolveSlice", () => {
  const done = (...stories: string[]) => (s: string) => (stories.includes(s) ? "done" : "review");

  it("accepts a slice that runs where the root runs, lists its stories, and returns the hash", () => {
    const r = resolveSlice(manifest(), { slice: "C1", runsIn: "cloud" });
    assert.ok(r.ok);
    if (r.ok) {
      assert.deepEqual(r.stories, ["11.9", "11.19"]);
      assert.equal(r.hash, sliceHash(manifest().get("C1")!));
    }
  });

  it("takes the slice id in any case, and skips skill steps in the story list", () => {
    const r = resolveSlice(manifest(), { slice: " c5 ", runsIn: "cloud" });
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.stories, ["12.4"]);
  });

  it("refuses an unknown slice and lists the known ones", () => {
    const r = resolveSlice(manifest(), { slice: "C9", runsIn: "cloud" });
    assert.ok(!r.ok);
    if (!r.ok) assert.match(r.refusals[0], /"C9" is not in the manifest \(known: C1, L1, C5, C6\)/);
  });

  it("refuses a local slice in a cloud root, and the reverse", () => {
    const local = resolveSlice(manifest(), { slice: "L1", runsIn: "cloud", statusOf: done("11.9", "11.19") });
    assert.ok(!local.ok);
    if (!local.ok) assert.match(local.refusals.join("\n"), /slice L1 runs in local, and this root runs in cloud/);
    const cloud = resolveSlice(manifest(), { slice: "C1", runsIn: "local" });
    assert.ok(!cloud.ok);
  });

  it("refuses stories outside the slice, even when the rest is fine", () => {
    const r = resolveSlice(manifest(), { slice: "C1", runsIn: "cloud", stories: ["11.9", "12.5", "11.20"] });
    assert.ok(!r.ok);
    if (!r.ok) assert.match(r.refusals.join("\n"), /stories 12\.5, 11\.20 are outside slice C1 \(its stories: 11\.9, 11\.19\)/);
  });

  it("accepts a subset of the slice's own stories", () => {
    assert.ok(resolveSlice(manifest(), { slice: "C1", runsIn: "cloud", stories: ["11.19"] }).ok);
  });

  it("refuses when the stored hash differs, and accepts when it matches", () => {
    const hash = sliceHash(manifest().get("C1")!);
    assert.ok(resolveSlice(manifest(), { slice: "C1", runsIn: "cloud", storedHash: hash }).ok);
    const r = resolveSlice(manifest(), { slice: "C1", runsIn: "cloud", storedHash: "0".repeat(64) });
    assert.ok(!r.ok);
    if (!r.ok) assert.match(r.refusals[0], /changed since this run started/);
  });

  it("needs every story of a needed slice done on the checked branch", () => {
    const m = manifest();
    assert.ok(resolveSlice(m, { slice: "C6", runsIn: "cloud", statusOf: (s) => (["11.9", "11.19", "12.4"].includes(s) ? "done" : undefined) }).ok);
    const r = resolveSlice(m, { slice: "C6", runsIn: "cloud", statusOf: (s) => (s === "11.9" ? "done" : s === "11.19" ? "review" : undefined) });
    assert.ok(!r.ok);
    if (!r.ok) {
      assert.match(r.refusals.join("\n"), /needs slice C5 merged: not done in sprint-status\.yaml: 12\.4 \(no entry\)/);
      assert.match(r.refusals.join("\n"), /needs slice C1 merged: not done in sprint-status\.yaml: 11\.19 \(review\)/);
    }
  });

  it("refuses when there are needs to check and no sprint-status was given", () => {
    const r = resolveSlice(manifest(), { slice: "C6", runsIn: "cloud" });
    assert.ok(!r.ok);
    if (!r.ok) assert.match(r.refusals.join("\n"), /no sprint-status was given/);
  });

  it("needs nothing from a needed slice that has no stories", () => {
    const m = parseManifest(
      doc(`slices:\n  S1:\n    where: cloud\n    steps:\n      - { skill: bmad-epic-readiness-check, epic: 3 }\n  S2:\n    where: cloud\n    needs: [S1]\n    steps:\n      - { story: "3.1" }`),
    );
    assert.ok(resolveSlice(m, { slice: "S2", runsIn: "cloud" }).ok);
  });

  it("reports every refusal at once", () => {
    const r = resolveSlice(manifest(), { slice: "L1", runsIn: "cloud", stories: ["9.9"], storedHash: "x", statusOf: () => "backlog" });
    assert.ok(!r.ok);
    if (!r.ok) assert.equal(r.refusals.length, 4);
  });
});

/** The real registry: the table for people and the manifest for the program must say the same. */
describe("the real registry", () => {
  const file = fileURLToPath(new URL("../../../../planning-artifacts/epic-11-12-execution-slices.md", import.meta.url));

  it("parses, and every slice of the table is in the manifest with the same place, stories in order, and needs", async () => {
    const text = await readFile(file, "utf-8");
    const m = parseManifest(text);
    const rows = text
      .split(/\r?\n/)
      .map((l) => /^\|\s*([CL]\d)\s[^|]*\|\s*(cloud|local)\s*\|([^|]*)\|([^|]*)\|\s*$/.exec(l))
      .filter((x): x is RegExpExecArray => x !== null);
    assert.ok(rows.length >= 12, `expected the 12 rows of the table, found ${rows.length}`);

    for (const [, id, where, storiesCell, needsCell] of rows) {
      const slice = m.get(id);
      assert.ok(slice, `slice ${id} is in the table but not in the manifest`);
      assert.equal(slice.where, where, `slice ${id}: where`);
      assert.deepEqual(storyIds(slice), storiesCell.match(/\b\d+\.[0-9a-z]+\b/g) ?? [], `slice ${id}: stories and their order`);
      // The manifest may list more than the table's prose says (L5 names "all other Epic 12 stories"), never less.
      for (const need of needsCell.match(/\b[CL]\d\b/g) ?? []) assert.ok(slice.needs.includes(need), `slice ${id}: the table needs ${need}`);
    }
    assert.deepEqual([...m.keys()].sort(), rows.map((r) => r[1]).sort(), "the manifest has a slice the table does not, or the reverse");
  });

  it("resolves C5 to its three stories, and refuses a local slice and a story from another slice", async () => {
    const m = parseManifest(await readFile(file, "utf-8"));
    const ok = resolveSlice(m, { slice: "C5", runsIn: "cloud" });
    assert.ok(ok.ok);
    if (ok.ok) assert.deepEqual(ok.stories, ["12.1", "12.3", "12.4"]);
    assert.ok(!resolveSlice(m, { slice: "L2", runsIn: "cloud", statusOf: () => "done" }).ok);
    assert.ok(!resolveSlice(m, { slice: "C5", runsIn: "cloud", stories: ["12.5"] }).ok);
  });
});
