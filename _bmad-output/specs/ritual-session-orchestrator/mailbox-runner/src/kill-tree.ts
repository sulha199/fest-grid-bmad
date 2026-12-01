/**
 * Kills a whole process tree, not just the one PID we hold.
 *
 * run-check.ts spawns through a shell (`shell: true`), so the PID it holds is the shell's; pnpm,
 * turbo and the test runners are its descendants. A bare SIGKILL on the shell leaves them running
 * after the timeout has already been reported (seen on Windows 2026-09-13, and the same on Linux:
 * the shell dies, its children are re-parented and keep going).
 *
 * Windows: `taskkill /T /F`. POSIX: the child must have been spawned with `detached: true` (see
 * `treeSpawnOptions`) so it leads its own process group; the group is then killed with `-pid`.
 */

import { execFile } from "node:child_process";

/** Spawn options that make `killTree` work: a POSIX child leads its own process group. */
export function treeSpawnOptions(): { detached: boolean } {
  return { detached: process.platform !== "win32" };
}

export function killTree(pid: number): Promise<void> {
  return new Promise((resolve) => {
    if (process.platform === "win32") {
      execFile("taskkill", ["/pid", String(pid), "/T", "/F"], () => resolve());
      return;
    }
    try {
      process.kill(-pid, "SIGKILL"); // the whole group
    } catch {
      try {
        process.kill(pid, "SIGKILL"); // not a group leader after all
      } catch {
        // already dead
      }
    }
    resolve();
  });
}
