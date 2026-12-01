/**
 * Merge after a finished batch, no model involved (pipeline-design.md, Autonomy). The script opens
 * (or finds) the pull request and turns on auto-merge; GitHub then merges when the required checks
 * pass, even if the cloud session is gone. It does that only when every step finished, no review
 * item is open and every delegated answer is recorded, and never when the diff touches a held path.
 *
 * `gh pr merge --auto` needs GraphQL, which a cloud session cannot reach (verified 2026-12-01), so
 * this uses the REST route `PUT /repos/{o}/{r}/pulls/{n}/ccr/auto_merge`.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

export interface Gh {
  (args: string[]): Promise<string>;
}

/** The real `gh`; `gh api` (REST) only, since GraphQL is not reachable from a cloud session. */
export const realGh: Gh = async (args) => (await promisify(execFile)("gh", args, { maxBuffer: 32 * 1024 * 1024 })).stdout;

/** "owner/name" from an origin URL (https or ssh). */
export function repoFromRemote(url: string): string | undefined {
  return /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(url.trim())?.[1];
}

/** Paths the owner merges by hand. A path rule, no judgement; edit here to change it. */
export const HELD_PATHS: Array<{ re: RegExp; why: string }> = [
  { re: /^packages\/database\/migrations\//, why: "database migration" },
  { re: /^apps\/infrastructure\//, why: "infrastructure" },
  { re: /^\.github\/workflows\//, why: "workflow" },
  // The pipeline's own guards and instructions: it must not be able to merge a change to them.
  { re: /^\.claude\//, why: "pipeline guard (.claude)" },
  { re: /^_bmad\//, why: "pipeline guard (_bmad)" },
  { re: /^_bmad-output\/specs\/ritual-session-orchestrator\//, why: "pipeline guard (ritual-session-orchestrator)" },
  // Auth code: a path segment or file name that is, or starts or ends a word with, auth or login
  // (apps/backend/src/lib/auth/, features/auth/, auth-session-provider.tsx, app/auth/callback, login/).
  { re: /(^|[/._-])(auth|login)([/._-]|$)/i, why: "auth" },
];

export function heldPaths(files: string[]): string[] {
  return files.filter((f) => HELD_PATHS.some((h) => h.re.test(f))).map((f) => `${f} (${HELD_PATHS.find((h) => h.re.test(f))!.why})`);
}

/**
 * Authorization lives outside any auth directory too (resolvers call `requireModerator(ctx)`), so a
 * path rule is not enough: an added or removed line that calls an authentication or role check holds
 * the PR. Context lines do not count, only lines the PR adds or removes.
 */
export const AUTH_CALL =
  /\b(requireAuth|requireModerator|requireAdmin|isModerator|isAdmin|hasRole|hasPermission|checkRole|checkPermission|assertRole\w*|authorize\w*|authenticat\w*|verifyToken|verifySupabaseJwt|verifyJwt|signOut|signInWith\w*|UNAUTHENTICATED|FORBIDDEN|getSession|getUser|Authorization|Bearer)\b|\.role\b|\brole\s*(===|!==|==|!=)|\b(context|ctx|session)\.user\b/;

/** The first added or removed line of a patch that calls an auth or role check. */
export function authDiffHit(patch: string | undefined): string | undefined {
  for (const line of (patch ?? "").split("\n")) {
    if (!/^[+-]/.test(line) || /^(\+\+\+|---)/.test(line)) continue;
    if (AUTH_CALL.test(line)) return line.trim().slice(0, 80);
  }
  return undefined;
}

const CODE_FILE = /\.(tsx?|jsx?|mjs|cjs|graphql|sql)$/;

export interface ChangedFile {
  filename: string;
  previous_filename?: string;
  patch?: string;
  changes?: number;
}

/** Everything that holds a PR: held paths, and auth or role calls in the diff of any file. */
export function heldReasons(files: ChangedFile[]): string[] {
  const out = heldPaths(files.flatMap((f) => [f.filename, ...(f.previous_filename ? [f.previous_filename] : [])]));
  for (const f of files) {
    const hit = authDiffHit(f.patch);
    if (hit) out.push(`${f.filename} (changes a line that calls authentication or role checks: ${hit})`);
    else if (f.patch === undefined && (f.changes ?? 0) > 0 && CODE_FILE.test(f.filename)) out.push(`${f.filename} (GitHub gave no patch to scan for auth or role checks)`);
  }
  return out;
}

export interface MergeInput {
  repo: string; // owner/name
  branch: string;
  base: string;
  batch: string;
  stories: Array<{ id: string; title?: string }>;
  finished: string[];
  unrecorded: string[];
  delegations: number;
  /** Lines for the PR body: what ran, what was delegated. */
  summary: string[];
}

export type MergeResult =
  | { kind: "enabled"; pr: number }
  | { kind: "held"; reason: string; pr?: number };

/** The reason the batch may not merge on its own, or undefined when it may. */
export function mergeBlocker(i: Pick<MergeInput, "stories" | "finished" | "unrecorded">): string | undefined {
  const missing = i.stories.filter((s) => !i.finished.includes(s.id)).map((s) => s.id);
  if (missing.length) return `not every step finished (${missing.join(", ")} left)`;
  if (i.unrecorded.length) return `${i.unrecorded.length} delegated answer(s) not recorded in the decisions file`;
  return undefined;
}

const json = <T>(s: string): T => JSON.parse(s) as T;

async function changedFiles(gh: Gh, repo: string, pr: number): Promise<ChangedFile[]> {
  const files: ChangedFile[] = [];
  for (let page = 1; ; page++) {
    const rows = json<ChangedFile[]>(await gh(["api", `repos/${repo}/pulls/${pr}/files?per_page=100&page=${page}`]));
    files.push(...rows);
    if (rows.length < 100) return files;
  }
}

function prBody(i: MergeInput): string {
  return (
    `## What and why\n\n${i.stories.map((s) => `- Story ${s.id}${s.title ? ` (${s.title})` : ""}`).join("\n")}\n\n` +
    `Batch \`${i.batch}\`, run by the ritual pipeline. Delegated decisions: ${i.delegations}, each recorded in the decisions file with its source.\n\n` +
    `## Checks\n\n${i.summary.map((l) => `- ${l}`).join("\n")}\n`
  );
}

export async function mergeStep(i: MergeInput, gh: Gh, log: (line: string) => void): Promise<MergeResult> {
  const blocker = mergeBlocker(i);
  if (blocker) {
    log(`HOLD: not merging: ${blocker}`);
    return { kind: "held", reason: blocker };
  }
  const owner = i.repo.split("/")[0];
  const open = json<Array<{ number: number }>>(await gh(["api", `repos/${i.repo}/pulls?head=${owner}:${i.branch}&state=open`]));
  let pr = open[0]?.number;
  if (!pr) {
    const title = `pipeline(${i.batch}): ${i.stories.map((s) => s.id).join(", ")}`;
    const created = json<{ number: number }>(await gh(["api", `repos/${i.repo}/pulls`, "-f", `title=${title}`, "-f", `head=${i.branch}`, "-f", `base=${i.base}`, "-f", `body=${prBody(i)}`]));
    pr = created.number;
    log(`MERGE: opened PR ${i.repo}#${pr}`);
  }
  const held = heldReasons(await changedFiles(gh, i.repo, pr));
  if (held.length) {
    const reason = `PR ${i.repo}#${pr} is held, the owner merges: ${held.slice(0, 5).join("; ")}${held.length > 5 ? `; +${held.length - 5} more` : ""}`;
    log(`HOLD: ${reason}`);
    return { kind: "held", reason, pr };
  }
  try {
    await gh(["api", "-X", "PUT", `repos/${i.repo}/pulls/${pr}/ccr/auto_merge`, "-f", "merge_method=merge"]);
  } catch (err) {
    const reason = `auto-merge was refused on ${i.repo}#${pr}: ${String(err instanceof Error ? err.message : err).replace(/\s+/g, " ").slice(0, 200)}`;
    log(`HOLD: ${reason}`);
    return { kind: "held", reason, pr };
  }
  log(`MERGE: auto-merge enabled on ${i.repo}#${pr}; GitHub merges when the required checks pass`);
  return { kind: "enabled", pr };
}
