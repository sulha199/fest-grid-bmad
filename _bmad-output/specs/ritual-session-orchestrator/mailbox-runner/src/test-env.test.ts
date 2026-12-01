import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { withTestEnv } from "./test-env.js";

describe("withTestEnv", () => {
  it("fills a missing or empty value with the dummy", () => {
    assert.equal(withTestEnv({}).GEOAPIFY_API_KEY, "test-api-key");
    assert.equal(withTestEnv({ GEOAPIFY_API_KEY: "" }).GEOAPIFY_API_KEY, "test-api-key");
  });
  it("never replaces a value that is set, and leaves the rest alone", () => {
    const env = withTestEnv({ GEOAPIFY_API_KEY: "real", OTHER: "x" });
    assert.deepEqual([env.GEOAPIFY_API_KEY, env.OTHER], ["real", "x"]);
  });
  it("does not change the caller's object", () => {
    const env = { A: "1" };
    withTestEnv(env);
    assert.deepEqual(env, { A: "1" });
  });
});

describe("run-check passes it to a test run only", () => {
  // run-check prints a summary, not the raw output: read the raw log it saves.
  const run = (kind: string) => {
    const log = path.join(mkdtempSync(path.join(tmpdir(), "te-")), "raw.log");
    execFileSync("npx", ["tsx", `${import.meta.dirname}/run-check.ts`, "--kind", kind, "--cwd", ".", "--log-file", log, "--command", 'echo "KEY=[$GEOAPIFY_API_KEY]"; echo "Tasks:    1 successful, 1 total"'], {
      encoding: "utf-8",
      env: { ...process.env, GEOAPIFY_API_KEY: "" },
    });
    return readFileSync(log, "utf-8");
  };
  it("test kind sees the dummy", () => assert.match(run("test"), /KEY=\[test-api-key\]/));
  it("lint kind does not", () => assert.doesNotMatch(run("lint"), /KEY=\[test-api-key\]/));
});
