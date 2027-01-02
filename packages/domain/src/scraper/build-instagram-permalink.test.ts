import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildInstagramPermalink } from "./build-instagram-permalink.js";

describe("buildInstagramPermalink", () => {
  it("builds a post permalink", () => {
    assert.equal(buildInstagramPermalink("p", "FakePost07"), "https://www.instagram.com/p/FakePost07/");
  });

  it("builds a reel permalink", () => {
    assert.equal(buildInstagramPermalink("reel", "FakePost07"), "https://www.instagram.com/reel/FakePost07/");
  });
});
