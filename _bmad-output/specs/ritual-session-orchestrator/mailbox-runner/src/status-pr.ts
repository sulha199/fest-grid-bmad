/**
 * The early status PR (CLAUDE.md section 6, pipeline-design.md "Status PRs and master sync").
 *
 * A story that moves up in sprint-status.yaml has to reach `master` through a pull request, and the first `in-progress`
 * is the highest status that gets a PR of its own: it marks the story as taken, so no other session starts it, and it
 * merges only the story file and the one row, never unfinished code. `review` and `done` ride with the batch's code PR.
 *
 * The PR is built from a fresh `origin/master` in a throwaway worktree, so it holds exactly the story file and the row
 * and merges cleanly whatever the batch branch looks like. A slice run (`ritual-run-slice`) asks for auto-merge on it
 * (`autoMerge`): GitHub then merges it when the required checks pass, so the story shows as taken on `master` without the
 * owner. Only this PR, which carries no code; the batch's own PR is merged by `merge.ts` under its own rules.
 */

import { rank, SPRINT_STATUS_FILE } from "./sync-master.js";

export { rank, SPRINT_STATUS_FILE };

/** The status of `key` in the text of sprint-status.yaml; undefined when the row is not there. */
export function statusOfKey(yaml: string, key: string): string | undefined {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^[ \\t]+${esc}:[ \\t]*([a-z-]+)`, "m").exec(yaml)?.[1];
}

/** `claude/<batch>-status-<story>-<status>`: cloud sessions push only `claude/*` branches. */
export function statusBranch(batch: string, story: string, status: string): string {
  return `claude/${batch}-status-${story.replace(/\./g, "-")}-${status}`;
}

export interface StatusPrInput {
  repo: string; // owner/name
  batch: string;
  story: string;
  title?: string;
  /** The sprint-status.yaml key of the story. */
  key: string;
  status: "in-progress" | "ready-for-dev";
  /** Repo-relative files taken from `headRef` (the story file). */
  files: string[];
  /** The commit of the batch branch the files are read from. */
  headRef: string;
  /** Turn on auto-merge on the PR that was opened or found. Off by default; a slice run turns it on. */
  autoMerge?: boolean;
}

/** What turning on auto-merge came to. A refusal never stops the run: the PR stays open for the owner. */
export type AutoMergeOutcome = { enabled: true } | { enabled: false; reason: string };

export type StatusPrResult =
  | { kind: "opened"; pr: number; branch: string; autoMerge?: AutoMergeOutcome }
  | { kind: "exists"; pr: number; branch: string; autoMerge?: AutoMergeOutcome }
  /** master already shows this status or a later one: there is nothing to merge. */
  | { kind: "behind"; masterStatus: string };

export interface StatusPrIo {
  /** `git <args>` in the batch tree, or in `cwd`. */
  git(args: string[], cwd?: string): Promise<string>;
  /** `gh api ...` (REST only). */
  gh(args: string[]): Promise<string>;
  /** Runs `sprint-status-tool.py <args>` with `cwd` as the project root. */
  tool(cwd: string, args: string[]): Promise<string>;
  mktemp(): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
  rm(path: string): Promise<void>;
}

/** The status of the story on origin/master, after a fetch. */
export async function masterStatusOf(io: Pick<StatusPrIo, "git">, key: string): Promise<string | undefined> {
  await io.git(["fetch", "-q", "origin", "master"]);
  return statusOfKey(await io.git(["show", `origin/master:${SPRINT_STATUS_FILE}`]), key);
}

export function statusPrBody(i: Pick<StatusPrInput, "batch" | "story" | "title" | "status" | "files" | "autoMerge">): string {
  return (
    `## What and why\n\n` +
    `Story ${i.story}${i.title ? ` (${i.title})` : ""}: status \`${i.status}\` on \`master\` before the work is merged, ` +
    `so no other session starts the same story. Batch \`${i.batch}\`; the code follows in the batch's own pull request.\n\n` +
    `## Checks\n\n` +
    `- Changes only ${i.files.map((f) => `\`${f}\``).join(", ")} and the story's row in \`sprint-status.yaml\`. No code.\n` +
    `- Built from \`origin/master\` at the time it was opened, so it needs no update.\n` +
    `- Merge it before the batch's own pull request; it is not a statement that the story is finished.\n` +
    (i.autoMerge ? `- The pipeline turns on auto-merge for it, so GitHub merges it when the required checks pass; if that was refused, merge it by hand.\n` : "")
  );
}

/**
 * Turns on auto-merge by REST (`gh pr merge --auto` needs GraphQL, which a cloud session cannot reach; see merge.ts), after
 * checking that the PR changes nothing but the story files and the sprint-status file. The held-path rules of merge.ts do not
 * apply: they guard code, and a story file is not code even when its name says auth or login.
 */
export async function enableStatusPrAutoMerge(i: Pick<StatusPrInput, "repo" | "files">, pr: number, io: Pick<StatusPrIo, "gh">): Promise<AutoMergeOutcome> {
  try {
    const allowed = new Set([...i.files, SPRINT_STATUS_FILE]);
    const changed = JSON.parse(await io.gh(["api", `repos/${i.repo}/pulls/${pr}/files?per_page=100`])) as Array<{ filename: string; previous_filename?: string }>;
    const extra = changed.flatMap((f) => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]).filter((f) => !allowed.has(f));
    if (extra.length) return { enabled: false, reason: `pull request ${pr} changes more than the story file and its row (${extra.slice(0, 3).join(", ")})` };
    await io.gh(["api", "-X", "PUT", `repos/${i.repo}/pulls/${pr}/ccr/auto_merge`, "-f", "merge_method=merge"]);
    return { enabled: true };
  } catch (err) {
    return { enabled: false, reason: `auto-merge was refused on pull request ${pr}: ${String(err instanceof Error ? err.message : err).replace(/\s+/g, " ").slice(0, 200)}` };
  }
}

export async function openStatusPr(i: StatusPrInput, io: StatusPrIo): Promise<StatusPrResult> {
  const master = await masterStatusOf(io, i.key);
  if (master === undefined) throw new Error(`REFUSED: the row ${i.key} is not in sprint-status.yaml on origin/master, so a status PR has nothing to change`);
  if (rank(master) >= rank(i.status)) return { kind: "behind", masterStatus: master };

  const branch = statusBranch(i.batch, i.story, i.status);
  const owner = i.repo.split("/")[0];
  const open = JSON.parse(await io.gh(["api", `repos/${i.repo}/pulls?head=${owner}:${branch}&state=open`])) as Array<{ number: number }>;
  // An open PR is found again when a run died between opening it and saving its number: turn on auto-merge there too, in case that was lost.
  if (open[0]) return { kind: "exists", pr: open[0].number, branch, ...(i.autoMerge ? { autoMerge: await enableStatusPrAutoMerge(i, open[0].number, io) } : {}) };

  const dir = await io.mktemp();
  try {
    await io.git(["worktree", "add", "-q", "--detach", dir, "origin/master"]);
    await io.git(["checkout", "-q", "-b", branch], dir);
    for (const f of i.files) await io.writeFile(`${dir}/${f}`, await io.git(["show", `${i.headRef}:${f}`]));
    // --no-timestamp: the batch branch makes the same one-line change, so the two merge without a conflict on `last_updated`.
    await io.tool(dir, ["set", i.key, i.status, "--expect", master, "--no-timestamp"]);
    await io.git(["add", "--", ...i.files, SPRINT_STATUS_FILE], dir);
    await io.git(["commit", "-q", "-m", `pipeline(${i.batch}): Story ${i.story}, ${i.status} (early status checkpoint)`], dir);
    await io.git(["push", "-q", "-u", "origin", branch], dir);
    const created = JSON.parse(
      await io.gh([
        "api", `repos/${i.repo}/pulls`,
        "-f", `title=pipeline(${i.batch}): Story ${i.story} ${i.status}`,
        "-f", `head=${branch}`, "-f", "base=master", "-f", `body=${statusPrBody(i)}`,
      ]),
    ) as { number: number };
    return { kind: "opened", pr: created.number, branch, ...(i.autoMerge ? { autoMerge: await enableStatusPrAutoMerge(i, created.number, io) } : {}) };
  } finally {
    await io.git(["worktree", "remove", "--force", dir]).catch(() => undefined);
    await io.rm(dir).catch(() => undefined);
  }
}
