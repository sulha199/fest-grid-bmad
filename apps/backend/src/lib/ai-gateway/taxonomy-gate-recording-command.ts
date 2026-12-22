/*
 * Story 11.27 (AC 18): the read-only taxonomy report of an owner-run replay gate. Library part of
 * `scripts/score-taxonomy-from-gate-recording.ts`: it reads `gate-recording.json` and a private `taxonomy-labels.json`, both OUTSIDE the
 * checkout (the repository is public), and returns counts only (`#n` post numbers, the gate's own numbering). It writes no file, makes no
 * network call and names no post, URL, caption or event name. Library code: no gateway client (gate-library-no-gateway.test.ts).
 */
import { existsSync } from 'node:fs';
import { formatTaxonomyReport, parseGateRecording, parseTaxonomyLabels, scoreTaxonomy, type TaxonomyCell } from '@festgrid/domain/extraction-eval';
import { readJsonFile } from './extraction-eval-run.js';
import { refuseInsideCheckout } from './gate-files.js';

export class TaxonomyRefusal extends Error {}

export interface TaxonomyArgs {
  recording: string;
  labels: string;
}

export function parseTaxonomyArgs(argv: readonly string[]): TaxonomyArgs {
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if ((flag !== '--recording' && flag !== '--labels') || value === undefined || value.startsWith('--')) {
      throw new TaxonomyRefusal(`usage: score-taxonomy-from-gate-recording.ts --recording <gate-recording.json> --labels <taxonomy-labels.json> (both outside the git checkout); unexpected argument: ${flag ?? ''}`);
    }
    values[flag.slice(2)] = value;
  }
  if (values.recording === undefined || values.labels === undefined) {
    throw new TaxonomyRefusal('usage: score-taxonomy-from-gate-recording.ts --recording <gate-recording.json> --labels <taxonomy-labels.json> (both outside the git checkout)');
  }
  return { recording: values.recording, labels: values.labels };
}

/** The report lines of one recording and one labels file. Refuses a path inside the checkout or a missing file; never prints a file's content. */
export function runTaxonomyReport(args: TaxonomyArgs): string[] {
  refuseInsideCheckout(args.recording, 'the gate recording');
  refuseInsideCheckout(args.labels, 'the taxonomy labels file');
  for (const [what, path] of [['gate recording', args.recording], ['taxonomy labels file', args.labels]] as const) {
    if (!existsSync(path)) throw new TaxonomyRefusal(`the ${what} does not exist: ${path}`);
  }
  const recording = parseGateRecording(readJsonFile(args.recording), args.recording);
  const labels = parseTaxonomyLabels(readJsonFile(args.labels), args.labels);
  const cells: TaxonomyCell[] = recording.cells.map((c) => ({ postId: c.postId, arm: c.arm, runIndex: c.runIndex, outcome: c.outcome, ...(c.text === undefined ? {} : { text: c.text }) }));
  const header = recording.rehearsal ? ['> REHEARSAL recording, not a gate. These figures are not a release result.', ''] : [];
  return [...header, ...formatTaxonomyReport(scoreTaxonomy(cells, labels))];
}
