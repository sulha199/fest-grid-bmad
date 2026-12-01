/**
 * Reports the migration and deploy jobs of a merge commit, by polling `gh api` (REST only: GraphQL
 * is not reachable from a cloud session). No automatic rollback: migrations are forward-only, so on
 * a failure it prints `STOP: ...` and the owner decides.
 *
 *   tsx src/watch-deploy.ts --repo owner/name --pr 123 [--timeout-min 90] [--poll-s 30]
 *   tsx src/watch-deploy.ts --repo owner/name --sha <merge commit>
 *
 * Run it detached (launch-detached.ts, label deploy/<batch>) and wait with wait-for-signal.ts: it
 * prints `DEPLOY <job>: <conclusion>` per tracked job, then `DONE` or `STOP`. Exit 0 on success.
 */

import { realGh, type Gh } from "./merge.js";

export const TRACKED_JOB = /migrat|deploy/i;

interface Job {
  name: string;
  status: string;
  conclusion: string | null;
  html_url?: string;
}

/** Which tracked jobs are finished, and whether the whole run is. Pure, so it is tested without gh. */
export function evaluateJobs(jobs: Job[], reported: Set<string>): { lines: string[]; failed: Job[]; allDone: boolean } {
  const tracked = jobs.filter((j) => TRACKED_JOB.test(j.name));
  const lines: string[] = [];
  const failed: Job[] = [];
  for (const j of tracked) {
    if (j.status !== "completed") continue;
    if (!reported.has(j.name)) {
      reported.add(j.name);
      lines.push(`DEPLOY ${j.name}: ${j.conclusion}`);
    }
    if (j.conclusion !== "success" && j.conclusion !== "skipped") failed.push(j);
  }
  return { lines, failed, allDone: tracked.length > 0 && tracked.every((j) => j.status === "completed") };
}

export interface WatchOptions {
  repo: string;
  pr?: number;
  sha?: string;
  timeoutMs: number;
  pollMs: number;
  gh: Gh;
  log: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/** Returns the exit code. */
export async function watchDeploy(o: WatchOptions): Promise<number> {
  const sleep = o.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const deadline = now() + o.timeoutMs;
  const api = async <T>(p: string) => JSON.parse(await o.gh(["api", p])) as T;
  const stop = (why: string) => {
    o.log(`STOP: ${why}`);
    return 1;
  };

  let sha = o.sha;
  while (!sha) {
    const pr = await api<{ merged_at: string | null; state: string; merge_commit_sha: string | null }>(`repos/${o.repo}/pulls/${o.pr}`);
    if (pr.merged_at && pr.merge_commit_sha) sha = pr.merge_commit_sha;
    else if (pr.state === "closed") return stop(`PR ${o.repo}#${o.pr} was closed without merging`);
    else if (now() >= deadline) return stop(`PR ${o.repo}#${o.pr} was not merged within the time limit`);
    else await sleep(o.pollMs);
  }
  o.log(`DEPLOY merged as ${sha.slice(0, 10)}; watching its run`);

  let runId: number | undefined;
  while (!runId) {
    const runs = await api<{ workflow_runs: Array<{ id: number; event: string; head_sha: string }> }>(`repos/${o.repo}/actions/runs?head_sha=${sha}&event=push&per_page=20`);
    runId = runs.workflow_runs.find((r) => r.head_sha === sha)?.id;
    if (!runId) {
      if (now() >= deadline) return stop(`no workflow run for ${sha.slice(0, 10)} appeared`);
      await sleep(o.pollMs);
    }
  }

  const reported = new Set<string>();
  for (;;) {
    const { jobs } = await api<{ jobs: Job[] }>(`repos/${o.repo}/actions/runs/${runId}/jobs?per_page=100`);
    const e = evaluateJobs(jobs, reported);
    e.lines.forEach((l) => o.log(l));
    if (e.failed.length) return stop(`${e.failed.map((j) => `${j.name} ${j.conclusion}`).join(", ")} (run ${runId}); no rollback, migrations are forward-only. Owner decides`);
    if (e.allDone) {
      o.log(`DONE: deploy of ${sha.slice(0, 10)} finished, ${[...reported].length} job(s) green`);
      return 0;
    }
    if (now() >= deadline) return stop(`deploy of ${sha.slice(0, 10)} still running after the time limit (run ${runId})`);
    await sleep(o.pollMs);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const get = (n: string) => {
    const i = argv.indexOf(n);
    return i === -1 ? undefined : argv[i + 1];
  };
  const repo = get("--repo");
  const pr = get("--pr");
  const sha = get("--sha");
  if (!repo || (!pr && !sha)) throw new Error("Usage: watch-deploy.ts --repo owner/name (--pr N | --sha <merge commit>) [--timeout-min 90] [--poll-s 30]");
  process.exitCode = await watchDeploy({
    repo,
    pr: pr ? Number(pr) : undefined,
    sha,
    timeoutMs: Number(get("--timeout-min") ?? 90) * 60_000,
    pollMs: Number(get("--poll-s") ?? 30) * 1000,
    gh: realGh,
    log: (l) => console.log(l),
  });
}

if (process.argv[1] && process.argv[1].endsWith("watch-deploy.ts")) {
  main().catch((err) => {
    console.log(`STOP: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
