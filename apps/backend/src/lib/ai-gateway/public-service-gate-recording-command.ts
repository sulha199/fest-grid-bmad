/*
 * Story 11.39 (AC 10): the read-only Public Service report of an owner-run replay gate. Library part of
 * `scripts/score-public-service-from-gate-recording.ts`: it reads `gate-recording.json` and a private `public-service-labels.json`, both
 * OUTSIDE the checkout (the repository is public), and returns counts only (`#n` post numbers, the gate's own numbering). It writes no file,
 * makes no network call and names no post, URL, caption or event name. Library code: no gateway client (gate-library-no-gateway.test.ts).
 */
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { formatPublicServiceReport, parseGateRecording, parsePublicServiceLabels, scorePublicService, type PublicServiceCell } from '@festgrid/domain/extraction-eval';
import { readJsonFile } from './extraction-eval-run.js';
import { loadFrozen, refuseInsideCheckout } from './gate-files.js';

export class PublicServiceRefusal extends Error {}

export interface PublicServiceArgs {
  recording: string;
  labels: string;
}

const USAGE = 'usage: score-public-service-from-gate-recording.ts --recording <gate-recording.json> --labels <public-service-labels.json> (both outside the git checkout)';

export function parsePublicServiceArgs(argv: readonly string[]): PublicServiceArgs {
  const values: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i];
    const value = argv[i + 1];
    if ((flag !== '--recording' && flag !== '--labels') || value === undefined || value.startsWith('--')) {
      throw new PublicServiceRefusal(`${USAGE}; unexpected argument: ${flag ?? ''}`);
    }
    if (values[flag.slice(2)] !== undefined) throw new PublicServiceRefusal(`${flag} is given twice`);
    values[flag.slice(2)] = value;
  }
  if (values.recording === undefined || values.labels === undefined) throw new PublicServiceRefusal(USAGE);
  return { recording: values.recording, labels: values.labels };
}

/** The report lines of one recording and one labels file. Refuses a path inside the checkout or a missing file; never prints a file's content. */
export function runPublicServiceReport(args: PublicServiceArgs): string[] {
  refuseInsideCheckout(args.recording, 'the gate recording');
  refuseInsideCheckout(args.labels, 'the public-service labels file');
  for (const [what, path] of [['gate recording', args.recording], ['public-service labels file', args.labels]] as const) {
    if (!existsSync(path)) throw new PublicServiceRefusal(`the ${what} does not exist: ${path}`);
  }
  const recording = parseGateRecording(readJsonFile(args.recording), args.recording);
  const labels = parsePublicServiceLabels(readJsonFile(args.labels), args.labels);
  // `frozen.json` sits in the set folder beside the labels: it gives the gate's own post list and numbering.
  const frozen = loadFrozen(dirname(args.labels));
  if (!frozen) throw new PublicServiceRefusal('no frozen.json beside the public-service labels file: keep the labels file in the frozen set folder');
  // Story 11.39a: only a recording made with `--second-call-candidate` holds the second call of EVERY run and of both arms (one shared main answer per
  // post and run). Without it the gate keeps the second call of run 1 only, so the majority rule of the gate would read one run per post.
  if (!recording.secondCallCandidate) throw new PublicServiceRefusal('this recording was not made with --second-call-candidate: it holds the second call of run 1 only, so the figures would not be the gated ones');
  if (frozen.freezeId !== recording.freezeId) throw new PublicServiceRefusal('the recording was made against another frozen set (its freeze id differs)');
  const cells: PublicServiceCell[] = recording.cells.map((c) => ({
    postId: c.postId,
    arm: c.arm,
    runIndex: c.runIndex,
    outcome: c.outcome,
    ...(c.secondCall === undefined ? {} : { secondCall: { arm: c.secondCall.arm, incomplete: c.secondCall.incomplete, events: c.secondCall.events } }),
  }));
  const header = recording.rehearsal ? ['> REHEARSAL recording, not a gate. These figures are not a release result.', ''] : [];
  return [...header, ...formatPublicServiceReport(scorePublicService(cells, labels, Object.keys(frozen.posts), recording.runsPlanned))];
}
