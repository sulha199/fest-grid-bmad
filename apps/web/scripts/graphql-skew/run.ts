import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { checkSkew, formatFinding } from './check-skew';
import { loadExceptions } from './exceptions';
import { assertHeadIsMergeCommit, DEFAULT_LOCATIONS, readGitRef, readWorkingTree, type SourceLocations } from './sources';

export const EXCEPTIONS_FILE = 'apps/web/graphql-skew-exceptions.json';

export interface RunOptions {
  /** Directory inside the repository (default: the current directory). */
  cwd?: string;
  locations?: SourceLocations;
  exceptionsFile?: string;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

interface Args {
  baseRef: string;
  headRef: string | null;
  requireMergeCommit: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { baseRef: 'HEAD^1', headRef: null, requireMergeCommit: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (arg === '--require-merge-commit') args.requireMergeCommit = true;
    else if (arg === '--base-ref' || arg === '--head-ref') {
      const value = argv[++i];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      if (arg === '--base-ref') args.baseRef = value;
      else args.headRef = value;
    } else throw new Error(`Unknown argument "${arg}" (allowed: --base-ref <ref>, --head-ref <ref>, --require-merge-commit)`);
  }
  return args;
}

/** Exit code: 0 pass, 1 skew found, 2 the check could not run (bad argument, missing base, not a merge commit). */
export function main(argv: string[], options: RunOptions = {}): number {
  const out = options.out ?? ((line: string) => console.log(line));
  const err = options.err ?? ((line: string) => console.error(line));
  const locations = options.locations ?? DEFAULT_LOCATIONS;
  try {
    const args = parseArgs(argv);
    const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: options.cwd ?? process.cwd(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

    // Before any schema is read: a non-merge HEAD never reaches the validation and never ends in a pass.
    if (args.requireMergeCommit) assertHeadIsMergeCommit(root, args.headRef ?? 'HEAD');

    const base = readGitRef(root, args.baseRef, locations);
    const head = args.headRef ? readGitRef(root, args.headRef, locations) : readWorkingTree(root, locations);
    const exceptions = loadExceptions(join(root, options.exceptionsFile ?? EXCEPTIONS_FILE));
    const result = checkSkew({ base, head, exceptions });

    for (const exception of result.unmatchedExceptions) {
      out(`warning: exception "${exception.name}" matches no finding in this run (remove it if the break is gone)`);
    }
    for (const { exception, finding } of result.accepted) {
      out(`accepted: ${finding.document} [${finding.direction}] "${exception.name}": ${exception.reason} (${exception.source})`);
    }
    if (result.findings.length > 0) {
      err(`GraphQL skew check failed: ${result.findings.length} finding(s)`);
      for (const finding of result.findings) err(formatFinding(finding));
      return 1;
    }
    out(
      `GraphQL skew check passed: ${result.counts.headDocumentFiles} head and ${result.counts.baseDocumentFiles} base document files, ` +
        `${result.counts.headSchemaFiles} head and ${result.counts.baseSchemaFiles} base schema files, ${result.accepted.length} accepted exception(s)`,
    );
    return 0;
  } catch (error) {
    err(`GraphQL skew check could not run: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}

// Run only when started directly (`tsx apps/web/scripts/graphql-skew/run.ts`), never when a test imports `main`.
if (process.argv[1]?.replace(/\\/g, '/').endsWith('graphql-skew/run.ts')) {
  process.exit(main(process.argv.slice(2)));
}
