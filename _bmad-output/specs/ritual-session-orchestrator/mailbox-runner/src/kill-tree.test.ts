import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { killTree, treeSpawnOptions } from "./kill-tree.js";

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitFor<T>(fn: () => Promise<T | undefined>, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn().catch(() => undefined);
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("timed out waiting");
}

describe("killTree", { skip: process.platform === "win32" }, () => {
  it("kills a grandchild started through a shell", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "killtree-"));
    const pidFile = path.join(dir, "grandchild.pid");
    // The shell starts a node grandchild that records its pid, like pnpm -> turbo -> test runner.
    const child = spawn(
      `node -e "require('fs').writeFileSync('${pidFile}', String(process.pid)); setInterval(()=>{},1000)" & wait`,
      { shell: true, ...treeSpawnOptions(), stdio: "ignore" },
    );
    try {
      const grandchild = Number(
        await waitFor(async () => {
          const t = (await readFile(pidFile, "utf-8")).trim();
          return t || undefined;
        }),
      );
      assert.ok(alive(grandchild), "grandchild should be running before the kill");
      await killTree(child.pid!);
      await waitFor(async () => (alive(grandchild) ? undefined : true));
      assert.equal(alive(grandchild), false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("does not throw for a pid that is already gone", async () => {
    await killTree(2 ** 22 - 1);
  });
});
