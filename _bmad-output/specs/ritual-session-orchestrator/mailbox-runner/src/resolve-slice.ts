/**
 * Slice resolution and scope guard for the root consultant (spec: ../../root-consultant-spec.md, section 2).
 *
 * Reads the machine-readable `# slice-manifest` yaml block of
 * `_bmad-output/planning-artifacts/epic-11-12-execution-slices.md` and answers one question before any child starts:
 * may this root run this slice, and which stories belong to it. It makes no model call and writes nothing.
 *
 * Usage:
 *   tsx src/resolve-slice.ts --slice C5 [--runs-in cloud] [--stories 12.1,12.3] [--stored-hash <hash>] [--json | --csv]
 *       [--cwd <repo root>] [--manifest-file <path>] [--sprint-status-file <path> | --sprint-status-ref origin/master]
 *
 * stdout: the slice's story ids in order, one per line; with --csv on one line, comma separated (the form run-pipeline.ts
 * --stories takes); with --json the whole result (steps, stories, hash). Refusals go to stderr as `REFUSED: <reason>` lines and
 * the exit code is 1. Call it with tsx directly, or `npm run -s`: plain `npm run` prints a banner on stdout.
 *
 * The arguments are strict: an unknown flag, a flag without a value, an empty value, or a positional argument is refused, because a
 * flag that is silently ignored would switch a guard off (`--stories=12.5` once did). Leaving `--stories` out means the whole slice;
 * giving it an empty list is an error.
 *
 * Refused: an unknown slice; a slice whose `where` is not where this root runs; a story in --stories that is outside the slice;
 * a needed slice whose stories are not all `done` in sprint-status.yaml on origin/master (the proxy for "merged"); a slice entry
 * that differs from the hash stored when the run started.
 */

import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs as nodeParseArgs, promisify } from "node:util";
import YAML from "yaml";
import { findStatusEntry } from "./bmad-artifacts.js";

const execFileP = promisify(execFile);

export type Where = "cloud" | "local";
export type SliceStep =
  | { kind: "story"; story: string; parts?: string[] }
  | { kind: "skill"; skill: string; epic?: string };

export interface Slice {
  id: string;
  where: Where;
  needs: string[];
  steps: SliceStep[];
  note?: string;
}

/** Slices in file order, keyed by their id as written. */
export type Manifest = Map<string, Slice>;

export class ManifestError extends Error {}

const STORY_RE = /^\d+\.[0-9a-z]+$/;
const SLICE_RE = /^[A-Za-z][A-Za-z0-9]*$/;
const SKILL_RE = /^bmad-[a-z0-9-]+$/;
const MARKER = "# slice-manifest";
const MARKER_RE = /^# slice-manifest(\s.*)?$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The one yaml block that starts with the `# slice-manifest` comment. */
function manifestBlock(markdown: string): string {
  const found: string[] = [];
  const re = /```ya?ml[^\S\r\n]*\r?\n([\s\S]*?)```/g;
  for (let m = re.exec(markdown); m; m = re.exec(markdown)) {
    const first = m[1].split(/\r?\n/).find((l) => l.trim() !== "");
    if (first !== undefined && MARKER_RE.test(first.trim())) found.push(m[1]);
  }
  if (found.length === 0) throw new ManifestError(`no yaml block starting with "${MARKER}" in the registry`);
  if (found.length > 1) throw new ManifestError(`${found.length} yaml blocks start with "${MARKER}"; exactly one is allowed`);
  return found[0];
}

/** A key that is not known is an error: a typo such as `need:` would otherwise drop a dependency without a word. */
function onlyKeys(raw: Record<string, unknown>, allowed: string[], at: string): void {
  const unknown = Object.keys(raw).filter((k) => !allowed.includes(k));
  if (unknown.length > 0) throw new ManifestError(`${at}: unknown key ${unknown.map((k) => `"${k}"`).join(", ")} (allowed: ${allowed.join(", ")})`);
}

function parseStep(sliceId: string, i: number, raw: unknown): SliceStep {
  const at = `slice ${sliceId}, step ${i + 1}`;
  if (!isRecord(raw)) throw new ManifestError(`${at}: a step must be a mapping with "story" or "skill"`);
  const hasStory = "story" in raw;
  const hasSkill = "skill" in raw;
  if (hasStory === hasSkill) throw new ManifestError(`${at}: a step has exactly one of "story" or "skill"`);
  if (hasStory) {
    const story = raw.story;
    // `story: 11.10` is a yaml number and becomes 11.1: refuse it instead of guessing.
    if (typeof story !== "string") throw new ManifestError(`${at}: write the story id as a quoted string, for example "11.10"`);
    if (!STORY_RE.test(story)) throw new ManifestError(`${at}: "${story}" is not a story id like 12.1 or 11.18z`);
    onlyKeys(raw, ["story", "parts"], at);
    const step: SliceStep = { kind: "story", story };
    if ("parts" in raw) {
      const parts = raw.parts;
      if (!Array.isArray(parts) || parts.length === 0 || !parts.every((p) => typeof p === "string" && p !== "")) {
        throw new ManifestError(`${at}: "parts" must be a non-empty list of strings`);
      }
      step.parts = parts as string[];
    }
    return step;
  }
  if ("parts" in raw) throw new ManifestError(`${at}: "parts" only belongs to a story step`);
  const skill = raw.skill;
  if (typeof skill !== "string" || !SKILL_RE.test(skill)) throw new ManifestError(`${at}: "${String(skill)}" is not a bmad-* skill name`);
  onlyKeys(raw, ["skill", "epic"], at);
  const step: SliceStep = { kind: "skill", skill };
  if (raw.epic !== undefined && raw.epic !== null) {
    if (typeof raw.epic !== "string" && typeof raw.epic !== "number") throw new ManifestError(`${at}: "epic" must be a single number or string`);
    step.epic = String(raw.epic);
  }
  return step;
}

export function parseManifest(markdown: string): Manifest {
  let doc: unknown;
  try {
    doc = YAML.parse(manifestBlock(markdown));
  } catch (e) {
    if (e instanceof ManifestError) throw e;
    throw new ManifestError(`the slice manifest is not valid yaml: ${(e as Error).message}`);
  }
  if (!isRecord(doc) || !isRecord(doc.slices) || Object.keys(doc.slices).length === 0) {
    throw new ManifestError(`the manifest needs a non-empty "slices" mapping`);
  }
  onlyKeys(doc, ["slices"], "the manifest");

  const manifest: Manifest = new Map();
  const lower = new Map<string, string>();
  for (const [id, raw] of Object.entries(doc.slices)) {
    if (!SLICE_RE.test(id)) throw new ManifestError(`"${id}" is not a slice id like C5`);
    const clash = lower.get(id.toLowerCase());
    if (clash) throw new ManifestError(`slice ids "${clash}" and "${id}" differ only in case`);
    lower.set(id.toLowerCase(), id);
    if (!isRecord(raw)) throw new ManifestError(`slice ${id}: must be a mapping`);
    onlyKeys(raw, ["where", "needs", "steps", "note"], `slice ${id}`);
    if (raw.where !== "cloud" && raw.where !== "local") throw new ManifestError(`slice ${id}: "where" must be cloud or local`);
    const needsRaw = raw.needs ?? [];
    if (!Array.isArray(needsRaw) || !needsRaw.every((n) => typeof n === "string")) throw new ManifestError(`slice ${id}: "needs" must be a list of slice ids`);
    if (!Array.isArray(raw.steps) || raw.steps.length === 0) throw new ManifestError(`slice ${id}: "steps" must be a non-empty list`);
    const slice: Slice = {
      id,
      where: raw.where,
      needs: needsRaw as string[],
      steps: raw.steps.map((s, i) => parseStep(id, i, s)),
    };
    if (raw.note !== undefined && typeof raw.note !== "string") throw new ManifestError(`slice ${id}: "note" must be a string`);
    if (typeof raw.note === "string") slice.note = raw.note;
    manifest.set(id, slice);
  }

  const owner = new Map<string, string>();
  for (const slice of manifest.values()) {
    for (const need of slice.needs) {
      if (need === slice.id) throw new ManifestError(`slice ${slice.id} needs itself`);
      if (!manifest.has(need)) throw new ManifestError(`slice ${slice.id} needs "${need}", which is not a slice of the manifest`);
    }
    for (const story of storyIds(slice)) {
      const other = owner.get(story);
      if (other === slice.id) throw new ManifestError(`story ${story} is listed twice in slice ${slice.id}`);
      if (other) throw new ManifestError(`story ${story} is in both slice ${other} and slice ${slice.id}`);
      owner.set(story, slice.id);
    }
  }

  // A cycle in `needs` would make every slice in it wait for itself.
  const state = new Map<string, "open" | "done">();
  const visit = (id: string, trail: string[]) => {
    if (state.get(id) === "done") return;
    if (state.get(id) === "open") throw new ManifestError(`the needs of the slices form a cycle: ${[...trail, id].join(" -> ")}`);
    state.set(id, "open");
    for (const need of manifest.get(id)!.needs) visit(need, [...trail, id]);
    state.set(id, "done");
  };
  for (const id of manifest.keys()) visit(id, []);

  return manifest;
}

/** The story ids of a slice, in order (skill steps carry no story id). */
export function storyIds(slice: Slice): string[] {
  return slice.steps.flatMap((s) => (s.kind === "story" ? [s.story] : []));
}

/** The ids in `ids` that do not belong to the slice. */
export function outsideSlice(slice: Slice, ids: string[]): string[] {
  const own = new Set(storyIds(slice));
  return ids.filter((id) => !own.has(id));
}

/**
 * A hash of this slice's own entry. It is stored when a run starts, so that a manifest edited mid-run cannot change the scope without
 * notice. Only this slice's entry counts: an edit to another slice does not trip it.
 */
export function sliceHash(slice: Slice): string {
  const canonical = {
    v: 1, // bump with any new field, so that a stored hash from an older shape is recognised, not silently equal
    id: slice.id,
    where: slice.where,
    needs: [...slice.needs].sort(),
    steps: slice.steps.map((s) => (s.kind === "story" ? { story: s.story, parts: s.parts ?? null } : { skill: s.skill, epic: s.epic ?? null })),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

/** Status lookup over the `development_status` map of sprint-status.yaml. */
export function statusOfFrom(devStatus: Record<string, string>): (story: string) => string | undefined {
  return (story) => findStatusEntry(devStatus, story)?.status;
}

export interface ResolveRequest {
  slice: string;
  /** Where this root runs. */
  runsIn: Where;
  /** Stories the caller asked for; any outside the slice is refused. */
  stories?: string[];
  /** The hash stored when the run started (on a resume). */
  storedHash?: string;
  /** Status of a story on the branch that counts as merged. Needed only when the slice has needs. */
  statusOf?: (story: string) => string | undefined;
}

export type Resolution =
  | { ok: true; slice: Slice; stories: string[]; hash: string }
  | { ok: false; refusals: string[] };

export function resolveSlice(manifest: Manifest, req: ResolveRequest): Resolution {
  const wanted = req.slice.trim().toLowerCase();
  const slice = [...manifest.values()].find((s) => s.id.toLowerCase() === wanted);
  if (!slice) {
    return { ok: false, refusals: [`slice "${req.slice}" is not in the manifest (known: ${[...manifest.keys()].join(", ")})`] };
  }

  const refusals: string[] = [];
  if (slice.where !== req.runsIn) {
    refusals.push(`slice ${slice.id} runs in ${slice.where}, and this root runs in ${req.runsIn}`);
  }

  const outside = outsideSlice(slice, req.stories ?? []);
  if (outside.length > 0) {
    refusals.push(`stories ${outside.join(", ")} are outside slice ${slice.id} (its stories: ${storyIds(slice).join(", ")})`);
  }

  const hash = sliceHash(slice);
  if (req.storedHash !== undefined && req.storedHash !== hash) {
    refusals.push(`slice ${slice.id} changed since this run started (stored hash ${req.storedHash.slice(0, 12)}, now ${hash.slice(0, 12)})`);
  }

  for (const need of slice.needs) {
    const needed = manifest.get(need)!;
    const stories = storyIds(needed);
    if (stories.length === 0) continue; // a slice of skill steps only has nothing to check
    if (!req.statusOf) {
      refusals.push(`slice ${slice.id} needs slice ${need}, and no sprint-status was given to check that it is merged`);
      continue;
    }
    const open = stories.filter((s) => req.statusOf!(s) !== "done").map((s) => `${s} (${req.statusOf!(s) ?? "no entry"})`);
    if (open.length > 0) refusals.push(`slice ${slice.id} needs slice ${need} merged: not done in sprint-status.yaml: ${open.join(", ")}`);
  }

  return refusals.length > 0 ? { ok: false, refusals } : { ok: true, slice, stories: storyIds(slice), hash };
}

// ---------------------------------------------------------------------------------------------------------------------
// CLI

const DEFAULT_MANIFEST = path.join("_bmad-output", "planning-artifacts", "epic-11-12-execution-slices.md");
const SPRINT_STATUS = "_bmad-output/implementation-artifacts/sprint-status.yaml";

interface Args {
  slice: string;
  runsIn: Where;
  stories?: string[];
  storedHash?: string;
  json: boolean;
  csv: boolean;
  cwd: string;
  manifestFile?: string;
  sprintStatusFile?: string;
  sprintStatusRef: string;
}

const USAGE =
  "Usage: --slice <id, e.g. C5> [--runs-in cloud|local, default cloud] [--stories a,b] [--stored-hash <hash>] [--json | --csv] " +
  "[--cwd <repo root>] [--manifest-file <path>] [--sprint-status-file <path> | --sprint-status-ref <git ref, default origin/master>]";

function parseArgs(argv: string[]): Args {
  let values: Record<string, string | boolean | undefined>;
  try {
    values = nodeParseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        slice: { type: "string" },
        "runs-in": { type: "string" },
        stories: { type: "string" },
        "stored-hash": { type: "string" },
        json: { type: "boolean" },
        csv: { type: "boolean" },
        cwd: { type: "string" },
        "manifest-file": { type: "string" },
        "sprint-status-file": { type: "string" },
        "sprint-status-ref": { type: "string" },
      },
    }).values;
  } catch (e) {
    throw new Error(`${(e as Error).message.split("\n")[0]}. ${USAGE}`);
  }
  /** A string option that is given must carry a value: an empty one would switch a guard off. */
  const str = (name: string): string | undefined => {
    const v = values[name];
    if (v === undefined) return undefined;
    if (typeof v !== "string" || v.trim() === "") throw new Error(`--${name} needs a value`);
    return v.trim();
  };
  const slice = str("slice");
  if (!slice) throw new Error(`--slice is required. ${USAGE}`);
  const runsIn = str("runs-in") ?? "cloud";
  if (runsIn !== "cloud" && runsIn !== "local") throw new Error(`--runs-in must be cloud or local, got "${runsIn}"`);
  const storiesRaw = str("stories");
  const stories = storiesRaw?.split(",").map((x) => x.trim()).filter(Boolean);
  if (storiesRaw !== undefined && stories!.length === 0) {
    throw new Error("--stories needs at least one story id; leave it out to take the whole slice");
  }
  if (values.json && values.csv) throw new Error("--json and --csv cannot be used together");
  return {
    slice,
    runsIn,
    stories,
    storedHash: str("stored-hash"),
    json: values.json === true,
    csv: values.csv === true,
    cwd: path.resolve(str("cwd") ?? process.cwd()),
    manifestFile: str("manifest-file"),
    sprintStatusFile: str("sprint-status-file"),
    sprintStatusRef: str("sprint-status-ref") ?? "origin/master",
  };
}

async function loadStatusOf(a: Pick<Args, "cwd" | "sprintStatusFile" | "sprintStatusRef">): Promise<(story: string) => string | undefined> {
  const raw = a.sprintStatusFile
    ? await readFile(path.resolve(a.cwd, a.sprintStatusFile), "utf-8")
    : (await execFileP("git", ["-C", a.cwd, "show", `${a.sprintStatusRef}:${SPRINT_STATUS}`], { maxBuffer: 16 * 1024 * 1024 })).stdout;
  const doc = YAML.parse(raw) as { development_status?: Record<string, string> };
  if (!doc?.development_status) throw new Error("sprint-status.yaml has no top-level development_status map");
  return statusOfFrom(doc.development_status);
}

export interface RepoRequest extends Pick<ResolveRequest, "slice" | "runsIn" | "stories" | "storedHash"> {
  cwd: string;
  manifestFile?: string;
  sprintStatusFile?: string;
  sprintStatusRef?: string;
}

/** resolveSlice over the registry file and sprint-status.yaml of a checkout; what both the CLI and run-pipeline.ts call. */
export async function resolveFromRepo(a: RepoRequest): Promise<Resolution> {
  const manifest = parseManifest(await readFile(path.resolve(a.cwd, a.manifestFile ?? DEFAULT_MANIFEST), "utf-8"));

  // The status is read only when a needed slice has stories to check.
  const target = [...manifest.values()].find((s) => s.id.toLowerCase() === a.slice.trim().toLowerCase());
  const needsCheck = target?.needs.some((n) => storyIds(manifest.get(n)!).length > 0) ?? false;
  let statusOf: ((story: string) => string | undefined) | undefined;
  let statusError: string | undefined;
  if (needsCheck) {
    try {
      statusOf = await loadStatusOf({ cwd: a.cwd, sprintStatusFile: a.sprintStatusFile, sprintStatusRef: a.sprintStatusRef ?? "origin/master" });
    } catch (e) {
      // git puts the reason ("fatal: invalid object name ...") on stderr; the message of the failed command only repeats the command line.
      const stderr = String((e as { stderr?: unknown }).stderr ?? "").trim().split("\n")[0];
      statusError = `cannot read sprint-status.yaml (${a.sprintStatusFile ?? `${a.sprintStatusRef ?? "origin/master"}:${SPRINT_STATUS}`}): ${stderr || (e as Error).message.split("\n")[0]}`;
    }
  }

  const res = resolveSlice(manifest, { slice: a.slice, runsIn: a.runsIn, stories: a.stories, storedHash: a.storedHash, statusOf });
  if (!res.ok && statusError) {
    return { ok: false, refusals: [...res.refusals.filter((x) => !x.includes("no sprint-status was given")), statusError] };
  }
  return res;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  const res = await resolveFromRepo(a);
  if (!res.ok) {
    for (const r of res.refusals) console.error(`REFUSED: ${r}`);
    process.exit(1);
  }
  if (a.json) {
    console.log(JSON.stringify({ slice: res.slice, stories: res.stories, hash: res.hash }, null, 2));
  } else if (a.csv) {
    console.log(res.stories.join(","));
  } else {
    for (const s of res.stories) console.log(s);
  }
  if (res.stories.length === 0) console.error(`NOTE: slice ${res.slice.id} has no story steps`);
}

if (process.argv[1] && process.argv[1].endsWith("resolve-slice.ts")) {
  main().catch((e) => {
    console.error(`REFUSED: ${(e as Error).message}`);
    process.exit(1);
  });
}
