/*
 * Story 11.27 (AC 18): the taxonomy figures of an owner-run replay gate ("reported, not gated"): how ACTIVITY, PARENTING and
 * NATURE_AND_ADVENTURE land on the labelled posts, and false moves away from COMPETITION, FAMILY_AND_KIDS and SCIENCE_AND_ENGINEERING.
 * The Story 11.2 gate does not score types or categories and is not edited; this script reads its recording afterwards.
 *
 *   pnpm --filter backend exec tsx scripts/score-taxonomy-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/taxonomy-labels.json
 *
 * Read-only: reads the two files (both must be OUTSIDE the git checkout), prints counts and `#n` post numbers only, writes nothing, makes no
 * call (no key, no database, no AWS) and is never a CI step. `taxonomy-labels.json` is private: per post id `kind` (fun-run, mass-workout,
 * hike, parenting, nature-walk, none), `expectedTypes`, `mustNotTypes`, `expectedCategories`, `mustNotCategories`.
 */
import { parseTaxonomyArgs, runTaxonomyReport, TaxonomyRefusal } from '../src/lib/ai-gateway/taxonomy-gate-recording-command.js';

try {
  for (const line of runTaxonomyReport(parseTaxonomyArgs(process.argv.slice(2)))) console.log(line);
} catch (err) {
  console.error(err instanceof TaxonomyRefusal || err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
