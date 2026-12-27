/*
 * Story 11.39 (AC 10): the Public Service figures of an owner-run replay gate: recall on the labelled positives, false positives on the
 * controls and on the hard negatives, per arm and per set (old, fresh, both), counts only. The Story 11.2 gate does not score types and is
 * not edited; this script reads its recording afterwards.
 *
 *   pnpm --filter backend exec tsx scripts/score-public-service-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/public-service-labels.json
 *
 * Read-only: reads the two files (both must be OUTSIDE the git checkout), prints counts and `#n` post numbers only, writes nothing, makes no
 * call (no key, no database, no AWS) and is never a CI step. `public-service-labels.json` is private and written by the OWNER before any
 * model output is read: per post id `label` (PUBLIC_SERVICE, NOT or UNSURE), `group` (control or candidate) and `set` (old or fresh).
 */
import { parsePublicServiceArgs, runPublicServiceReport, PublicServiceRefusal } from '../src/lib/ai-gateway/public-service-gate-recording-command.js';

try {
  for (const line of runPublicServiceReport(parsePublicServiceArgs(process.argv.slice(2)))) console.log(line);
} catch (err) {
  console.error(err instanceof PublicServiceRefusal || err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
