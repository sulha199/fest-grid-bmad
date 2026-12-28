/**
 * Merges the early status PR once its required checks are green (owner's rule of 2026-12-28, every run with --push; from 2026-12-20 slice runs only).
 *
 * The repository has "Allow auto-merge" switched off (`ccr/auto_merge` answers 422 "Auto merge is not allowed for this
 * repository", seen 2026-12-20), so the script cannot hand the merge to GitHub. It waits itself: it reads the PR until GitHub
 * calls it `clean` (every required check passed, no conflict) and merges it with `PUT /pulls/<n>/merge`, REST only like
 * `merge.ts`. Only the status PR is merged this way: it carries the story file and one row of sprint-status.yaml, no code.
 *
 * Nothing here throws and nothing stops the pipeline. A check that failed, a conflict, a closed PR, a timeout or a refusal
 * come back as `{ merged: false, reason }`; the PR stays open for the owner.
 */

import { foreignFiles, type StatusPrInput, type StatusPrIo } from "./status-pr.js";

export type StatusPrMergeOutcome =
  /** `by: "other"`: somebody else merged it first (the owner by hand, or an earlier run of this script). */
  | { merged: true; by: "script" | "other" }
  | { merged: false; reason: string };

export interface StatusPrMergeIo extends Pick<StatusPrIo, "gh"> {
  sleep(ms: number): Promise<void>;
  now(): number;
}

export interface StatusPrMergeInput extends Pick<StatusPrInput, "repo" | "files"> {
  pr: number;
  /** Time between two reads of the PR. */
  pollMs: number;
  /** Time after which it gives up; the PR is left open. */
  timeoutMs: number;
}

/** A completed check run with one of these conclusions has failed; `skipped`, `neutral` and `success` are fine. */
const FAILED = new Set(["failure", "cancelled", "timed_out", "action_required", "startup_failure", "stale"]);

/** Iterations that throw this many times in a row (network, rate limit, a refused merge call) end the wait. */
const MAX_READ_ERRORS = 3;

const message = (err: unknown) => String(err instanceof Error ? err.message : err).replace(/\s+/g, " ").slice(0, 200);

interface PrRead {
  state: string;
  merged: boolean;
  draft?: boolean;
  mergeable_state: string;
  head: { sha: string };
}

async function failedChecks(gh: StatusPrMergeIo["gh"], repo: string, sha: string): Promise<string[]> {
  const out: string[] = [];
  for (let page = 1; ; page++) {
    const r = JSON.parse(await gh(["api", `repos/${repo}/commits/${sha}/check-runs?per_page=100&page=${page}`])) as { check_runs: Array<{ name: string; status: string; conclusion: string | null }> };
    for (const c of r.check_runs) if (c.status === "completed" && c.conclusion && FAILED.has(c.conclusion)) out.push(`${c.name}: ${c.conclusion}`);
    if (r.check_runs.length < 100) return out;
  }
}

export async function mergeStatusPrWhenGreen(i: StatusPrMergeInput, io: StatusPrMergeIo): Promise<StatusPrMergeOutcome> {
  const { gh } = io;
  const deadline = io.now() + i.timeoutMs;
  let errors = 0;
  let last = "unknown";
  for (;;) {
    try {
      const pr = JSON.parse(await gh(["api", `repos/${i.repo}/pulls/${i.pr}`])) as PrRead;
      last = pr.mergeable_state;
      if (pr.merged) return { merged: true, by: "other" };
      if (pr.state !== "open") return { merged: false, reason: `pull request ${i.pr} was closed without a merge` };
      const failed = await failedChecks(gh, i.repo, pr.head.sha);
      if (failed.length) return { merged: false, reason: `a check failed (${failed.slice(0, 3).join("; ")}${failed.length > 3 ? `; +${failed.length - 3} more` : ""})` };
      if (pr.mergeable_state === "dirty") return { merged: false, reason: "it conflicts with master" };
      if (pr.mergeable_state === "clean" && !pr.draft) {
        const foreign = await foreignFiles(i, i.pr, io);
        if (foreign.length) return { merged: false, reason: `it changes more than the story file and its row (${foreign.slice(0, 3).join(", ")})` };
        // `sha` makes GitHub refuse the merge when somebody pushed to the branch after the checks passed.
        await gh(["api", "-X", "PUT", `repos/${i.repo}/pulls/${i.pr}/merge`, "-f", "merge_method=merge", "-f", `sha=${pr.head.sha}`]);
        return { merged: true, by: "script" };
      }
      errors = 0; // an iteration that read everything and had nothing to do yet; a failing merge call must not reset the count
    } catch (err) {
      if (++errors >= MAX_READ_ERRORS) return { merged: false, reason: `GitHub could not be read or refused the merge: ${message(err)}` };
    }
    if (io.now() >= deadline) return { merged: false, reason: `the checks were not green after ${Math.round(i.timeoutMs / 60000)} minutes (GitHub says ${last})` };
    await io.sleep(i.pollMs);
  }
}
