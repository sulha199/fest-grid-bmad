/**
 * "Pull master first" for every pull request (CLAUDE.md section 6, pipeline-design.md "Status PRs and master sync").
 *
 * The batch branch merges `origin/master` (never a rebase: the branch is pushed and may be shared) before the pipeline
 * hands it over. sprint-status.yaml is the one file two branches always both touch: every status change refreshes the
 * `last_updated:` line, and stories that follow each other (12.5, 12.5a) sit on neighbouring lines, which git cannot
 * merge. Those two kinds of conflict are resolved here by a rule, because statuses only move up: the later timestamp
 * and, per row, the higher status. Any other conflict aborts the merge and stops the pipeline: it is not the script's.
 */

/** `git <args>` in the batch tree; rejects on a non-zero exit. */
export type GitRun = (args: string[]) => Promise<string>;

export interface SyncIo {
  git: GitRun;
  readFile(path: string): Promise<string>;
  writeFile(path: string, text: string): Promise<void>;
}

export const SPRINT_STATUS_FILE = "_bmad-output/implementation-artifacts/sprint-status.yaml";

/** The lifecycle of sprint-status.yaml, lowest first (the order sprint-status-tool.py `--no-regress` uses). */
export const STATUS_ORDER = ["backlog", "ready-for-dev", "in-progress", "review", "done"] as const;

/** -1 for a status the lifecycle does not know (or none). */
export function rank(status: string | undefined): number {
  return STATUS_ORDER.indexOf(status as (typeof STATUS_ORDER)[number]);
}

const TIMESTAMP_LINE = /^last_updated:\s*(\S+)\s*$/;
const ROW_LINE = /^(\s+)([\w.-]+):\s*([a-z-]+)(\s+#.*)?\s*$/;

/** The line both sides agree on in shape (same key), resolved by the rule; undefined when they differ in more than that. */
function resolveLine(ours: string, theirs: string): string | undefined {
  const a = TIMESTAMP_LINE.exec(ours);
  const b = TIMESTAMP_LINE.exec(theirs);
  if (a || b) return a && b ? (a[1] >= b[1] ? ours : theirs) : undefined;
  const x = ROW_LINE.exec(ours);
  const y = ROW_LINE.exec(theirs);
  if (!x || !y || x[2] !== y[2] || rank(x[3]) < 0 || rank(y[3]) < 0) return undefined;
  return rank(y[3]) > rank(x[3]) ? theirs : ours;
}

/**
 * The text with every conflict block resolved line by line (later `last_updated:`, higher status of a row), or undefined
 * when a block holds anything else, has sides of different shape, or has a diff3 base section.
 */
export function resolveSprintStatusConflicts(text: string): string | undefined {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith("<<<<<<< ")) {
      out.push(lines[i]);
      continue;
    }
    const ours: string[] = [];
    const theirs: string[] = [];
    let side = ours;
    let closed = false;
    for (i++; i < lines.length; i++) {
      const l = lines[i];
      if (l.startsWith("||||||| ")) return undefined;
      if (l === "=======") side = theirs;
      else if (l.startsWith(">>>>>>> ")) {
        closed = true;
        break;
      } else side.push(l);
    }
    if (!closed || !ours.length || ours.length !== theirs.length) return undefined;
    for (let k = 0; k < ours.length; k++) {
      const line = resolveLine(ours[k], theirs[k]);
      if (line === undefined) return undefined;
      out.push(line);
    }
  }
  return out.join("\n");
}

/**
 * Merges origin/master into the current branch. Returns a log line, or undefined when the branch already contains master.
 * Throws an Error whose message says what to do when master cannot be merged; the tree is left as it was.
 */
export async function syncMaster(io: SyncIo, branch: string): Promise<string | undefined> {
  await io.git(["fetch", "-q", "origin", "master"]);
  const contained = await io.git(["merge-base", "--is-ancestor", "origin/master", "HEAD"]).then(() => true, () => false);
  if (contained) return undefined;
  const behind = (await io.git(["rev-list", "--count", "HEAD..origin/master"])).trim();
  try {
    await io.git(["merge", "--no-edit", "origin/master"]);
    return `merged origin/master into ${branch} (${behind} commit${behind === "1" ? "" : "s"})`;
  } catch (e) {
    const conflicts = (await io.git(["diff", "--name-only", "--diff-filter=U"]).catch(() => "")).split("\n").filter(Boolean);
    if (conflicts.length === 1 && conflicts[0] === SPRINT_STATUS_FILE) {
      const fixed = resolveSprintStatusConflicts(await io.readFile(SPRINT_STATUS_FILE));
      if (fixed !== undefined) {
        await io.writeFile(SPRINT_STATUS_FILE, fixed);
        await io.git(["add", "--", SPRINT_STATUS_FILE]);
        await io.git(["commit", "--no-edit"]);
        return `merged origin/master into ${branch} (${behind} commit${behind === "1" ? "" : "s"}; in sprint-status.yaml the later last_updated and the higher status of each row won)`;
      }
    }
    await io.git(["merge", "--abort"]).catch(() => undefined);
    const why = conflicts.length ? `conflicts in ${conflicts.slice(0, 5).join(", ")}${conflicts.length > 5 ? " and more" : ""}` : (e instanceof Error ? e.message : String(e)).split("\n")[0];
    throw new Error(`REFUSED: master cannot be merged into ${branch} (${why}). Merge origin/master by hand, then resume with --resume`);
  }
}
