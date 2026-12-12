import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addLedgerEntry, ledgerEntry, ledgerPath, sharedSurfaces } from "./slice-ledger.js";

describe("sharedSurfaces", () => {
  it("names the shared surface of each path and ignores the rest", () => {
    const got = sharedSurfaces([
      { path: "packages/database/migrations/0001.sql", status: "A" },
      { path: "apps/backend/src/schema/auth.graphql", status: "M" },
      { path: "packages/shared-types/src/a.ts", status: "M" },
      { path: "packages/domain/src/b.ts", status: "M" },
      { path: "apps/web/src/c.ts", status: "M" },
      { path: "apps/backend/src/resolvers/x.ts", status: "M" },
    ]);
    assert.deepEqual(got.map((s) => s.name), ["database migrations", "shared-types", "domain", "GraphQL schema"]);
  });
});

describe("ledgerEntry", () => {
  const base = { story: "11.4", batch: "b1", title: "Thing", date: "2026-12-04", from: "abcdef0123456", to: "123456789abcd" };
  it("lists added and changed files and the range, without the ledger itself", () => {
    const e = ledgerEntry({ ...base, files: [{ path: "a.ts", status: "A" }, { path: "b.ts", status: "M" }, { path: "x/slice-ledgers/y.md", status: "M" }, { path: "_bmad-output/implementation-artifacts/slice-ledgers/S1.md", status: "M" }] });
    assert.match(e, /^## Story 11\.4: Thing/);
    assert.match(e, /`abcdef012\.\.123456789`, 3 files/);
    assert.match(e, /Added: a\.ts\./);
    assert.match(e, /Changed or removed: b\.ts, x\/slice-ledgers\/y\.md\./);
    assert.match(e, /Shared surfaces touched: none/);
  });
  it("cuts a long list and says how many more", () => {
    const files = Array.from({ length: 15 }, (_, i) => ({ path: `f${i}.ts`, status: "M" }));
    assert.match(ledgerEntry({ ...base, files }), /f11\.ts, \+3 more/);
  });
  it("says so when the range is not known", () => {
    assert.match(ledgerEntry({ story: "1.1", batch: "b1", date: "d", to: "123456789abcd" }), /Range: not recorded.*ended at 123456789/);
  });
});

describe("addLedgerEntry", () => {
  const e = (id: string, batch = "b1") => `## Story ${id}: T\n\n- Batch: ${batch}. Done: d.\n`;
  it("starts the file with a header and adds a story once", () => {
    const a = addLedgerEntry("", "S1", "1.1", "b1", e("1.1"));
    assert.match(a, /^# Ledger of slice S1\n/);
    assert.equal(addLedgerEntry(a, "S1", "1.1", "b1", e("1.1")), a);
  });
  it("appends the next story and does not mistake 1.1 for 11 or 1.10", () => {
    const a = addLedgerEntry("", "S1", "1.10", "b1", e("1.10"));
    const b = addLedgerEntry(a, "S1", "1.1", "b1", e("1.1"));
    assert.equal((b.match(/^## Story /gm) ?? []).length, 2);
  });
  it("the parts of one story are separate batches: each adds its own entry, a resume of the same batch adds none", () => {
    const a = addLedgerEntry("", "S1", "12.4", "p-partA", e("12.4", "p-partA"));
    const b = addLedgerEntry(a, "S1", "12.4", "p-partB", e("12.4", "p-partB"));
    assert.equal((b.match(/^## Story 12\.4:/gm) ?? []).length, 2);
    assert.equal(addLedgerEntry(b, "S1", "12.4", "p-partB", e("12.4", "p-partB")), b);
  });
  it("ledgerPath is under implementation-artifacts", () => {
    assert.equal(ledgerPath("C5"), "_bmad-output/implementation-artifacts/slice-ledgers/C5.md");
  });
});
