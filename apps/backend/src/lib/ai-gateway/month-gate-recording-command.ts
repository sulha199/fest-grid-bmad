/*
 * Story 11.34 (AC 9, 10): the read-only month report of an owner-run replay gate. Library part of
 * `scripts/score-month-from-gate-recording.ts`: it reads `gate-recording.json` and a private `month-labels.json`, both OUTSIDE the
 * checkout (the repository is public), and returns counts only (`#n` post numbers, the gate's own numbering; an item is its position in a
 * post's label list). It writes no file, makes no network call and names no post, URL, caption or event name. Library code: no gateway
 * client (gate-library-no-gateway.test.ts). The Story 11.2 gate tool is not edited.
 */
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { formatMonthReport, parseGateRecording, parseMonthLabels, scoreMonth, type MonthCell } from '@festgrid/domain/extraction-eval';
import { readJsonFile } from './extraction-eval-run.js';
import { loadFrozen, refuseInsideCheckout } from './gate-files.js';

export class MonthReportRefusal extends Error {}

export interface MonthReportArgs {
  recording: string;
  labels: string;
}

const USAGE = 'usage: score-month-from-gate-recording.ts --recording <gate-recording.json> --labels <month-labels.json> (both outside the git checkout)';

export function parseMonthReportArgs(argv: readonly string[]): MonthReportArgs {
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if ((flag !== '--recording' && flag !== '--labels') || value === undefined || value.startsWith('--')) {
      throw new MonthReportRefusal(`${USAGE}; unexpected argument: ${flag ?? ''}`);
    }
    if (values[flag.slice(2)] !== undefined) throw new MonthReportRefusal(`${flag} is given twice`);
    values[flag.slice(2)] = value;
  }
  if (values.recording === undefined || values.labels === undefined) throw new MonthReportRefusal(USAGE);
  return { recording: values.recording, labels: values.labels };
}

/** The report lines of one recording and one labels file. Refuses a path inside the checkout or a missing file; never prints a file's content. */
export function runMonthReport(args: MonthReportArgs): string[] {
  refuseInsideCheckout(args.recording, 'the gate recording');
  refuseInsideCheckout(args.labels, 'the month labels file');
  for (const [what, path] of [['gate recording', args.recording], ['month labels file', args.labels]] as const) {
    if (!existsSync(path)) throw new MonthReportRefusal(`the ${what} does not exist: ${path}`);
  }
  const recording = parseGateRecording(readJsonFile(args.recording), args.recording);
  const labels = parseMonthLabels(readJsonFile(args.labels), args.labels);
  // `frozen.json` sits in the set folder beside the labels: it gives the gate's own post list and numbering.
  const frozen = loadFrozen(dirname(args.labels));
  if (!frozen) throw new MonthReportRefusal('no frozen.json beside the month labels file: keep the labels file in the frozen set folder');
  if (frozen.freezeId !== recording.freezeId) throw new MonthReportRefusal('the recording was made against another frozen set (its freeze id differs)');
  const cells: MonthCell[] = recording.cells.map((c) => ({ postId: c.postId, arm: c.arm, runIndex: c.runIndex, outcome: c.outcome, ...(c.text === undefined ? {} : { text: c.text }) }));
  const header = recording.rehearsal ? ['> REHEARSAL recording, not a gate. These figures are not a release result.', ''] : [];
  return [...header, ...formatMonthReport(scoreMonth(cells, labels, Object.keys(frozen.posts)))];
}
