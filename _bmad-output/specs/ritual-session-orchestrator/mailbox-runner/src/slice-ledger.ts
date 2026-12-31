/**
 * The slice ledger and the end-of-slice review, as pure functions (root-consultant-spec.md, section 6).
 * The ledger is the only cross-story context a reviewer gets, so each entry is built from the git range
 * of the story and nothing else: no model writes it, and nothing in it needs a judgement.
 */

export interface FileChange {
  /** Repo-relative path. */
  path: string;
  /** `git diff --name-status` letter: A, M, D, R, C ... */
  status: string;
}

/** Paths other stories build on: a change here is what a cross-story review looks at first. */
export const SHARED_SURFACES: { name: string; re: RegExp }[] = [
  { name: "database migrations", re: /^packages\/database\/migrations\// },
  { name: "shared-types", re: /^packages\/shared-types\// },
  { name: "domain", re: /^packages\/domain\// },
  { name: "GraphQL schema", re: /^apps\/backend\/src\/schema\// },
];

export const LEDGER_DIR = "_bmad-output/implementation-artifacts/slice-ledgers";
export const ledgerPath = (slice: string) => `${LEDGER_DIR}/${slice}.md`;

/** Files of the ledger directory are bookkeeping of the pipeline, not work of a story. */
const isLedgerFile = (p: string) => p.startsWith(`${LEDGER_DIR}/`);

export function sharedSurfaces(files: FileChange[]): { name: string; paths: string[] }[] {
  return SHARED_SURFACES.flatMap((s) => {
    const paths = files.filter((f) => s.re.test(f.path)).map((f) => f.path);
    return paths.length ? [{ name: s.name, paths }] : [];
  });
}

const MAX_LISTED = 12;
const list = (xs: string[]) => (xs.length > MAX_LISTED ? `${xs.slice(0, MAX_LISTED).join(", ")}, +${xs.length - MAX_LISTED} more` : xs.join(", "));

export interface EntryInput {
  story: string;
  /** The batch that finished it: the parts of one story (12.4 A, B, C) run as separate batches of one slice. */
  batch: string;
  title?: string;
  date: string;
  /** HEAD when the story's first step started, and HEAD when its review finished; absent after a restart without state. */
  from?: string;
  to: string;
  files?: FileChange[];
}

export function ledgerEntry(i: EntryInput): string {
  const lines = [`## Story ${i.story}: ${i.title ?? "(no title)"}`, "", `- Batch: ${i.batch}. Done: ${i.date}.`];
  if (!i.from || !i.files) {
    lines.push(`- Range: not recorded (the story started in a session without pipeline state); ended at ${i.to.slice(0, 9)}.`);
    return lines.join("\n") + "\n";
  }
  const files = i.files.filter((f) => !isLedgerFile(f.path));
  const added = files.filter((f) => f.status.startsWith("A")).map((f) => f.path);
  const rest = files.filter((f) => !f.status.startsWith("A")).map((f) => f.path);
  lines.push(`- Range: \`${i.from.slice(0, 9)}..${i.to.slice(0, 9)}\`, ${files.length} files.`);
  lines.push(`- Added: ${added.length ? list(added) : "none"}.`);
  lines.push(`- Changed or removed: ${rest.length ? list(rest) : "none"}.`);
  const shared = sharedSurfaces(files);
  lines.push(`- Shared surfaces touched: ${shared.length ? shared.map((s) => `${s.name} (${list(s.paths)})`).join("; ") : "none"}.`);
  return lines.join("\n") + "\n";
}

/** Token usage of a slice, apart from the ledger: a reviewer reads the ledger and has no use for costs. */
export const usagePath = (slice: string) => `${LEDGER_DIR}/${slice}-usage.md`;

/** Puts the section of one mailbox into the usage file: replaced when it is there, appended when it is new. */
export function setUsageSection(text: string, slice: string, id: string, section: string): string {
  const head = text.trim()
    ? text
    : `# Usage of slice ${slice}\n\nWritten by the pipeline (tokens of every child and decider, and of the root session). One section per mailbox, that is per root container; costs marked "~" or "estimate" are not bills.\n`;
  const parts = head.split(/^(?=## Mailbox )/m);
  const at = parts.findIndex((p) => p.startsWith(`## Mailbox ${id}\n`));
  if (at === -1) parts.push(section);
  else parts[at] = section;
  return parts.map((p) => p.replace(/\n*$/, "\n")).join("\n");
}

/** Adds `entry` for `story` once per batch: a resumed run leaves the file as it is, a later part batch of the same story adds its own. */
export function addLedgerEntry(text: string, slice: string, story: string, batch: string, entry: string): string {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const has = new RegExp(`^## Story ${esc(story)}:[^\\n]*\\n\\n- Batch: ${esc(batch)}\\.`, "m");
  if (has.test(text)) return text;
  const head = text.trim() ? text.replace(/\n*$/, "\n\n") : `# Ledger of slice ${slice}\n\nOne entry per finished story, written by the pipeline from its git range. The slice review reads it.\n\n`;
  return head + entry;
}
