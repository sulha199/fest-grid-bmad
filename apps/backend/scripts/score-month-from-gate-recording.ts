/*
 * Story 11.34 (AC 9, 10): the month-only figures of an owner-run replay gate. The gated figure ("no item labelled with an exact day comes
 * back as `month` in a majority of runs") and the reported ones (month-only items returned as `month`, items moved to skippedItems, the five
 * counts of `applyMonthPrecision`, daily or weekly items that still come back as events, the stepped-path share). The Story 11.2 gate does
 * not score precision and is not edited; this script reads its recording afterwards.
 *
 *   pnpm --filter backend exec tsx scripts/score-month-from-gate-recording.ts --recording <set-or-out>/gate-recording.json --labels <set>/month-labels.json
 *
 * Read-only: reads the two files (both must be OUTSIDE the git checkout), prints counts and `#n` post numbers only, writes nothing, makes no
 * call (no key, no database, no AWS) and is never a CI step. `month-labels.json` is private: per post id a list of items, each
 * `{ "name": "<the event's name>", "kind": "exact-day" | "month-only" | "recurring-daily-weekly" | "other", "startDate": "YYYY-MM-DD" (optional) }`.
 */
import { parseMonthReportArgs, runMonthReport, MonthReportRefusal } from '../src/lib/ai-gateway/month-gate-recording-command.js';

try {
  for (const line of runMonthReport(parseMonthReportArgs(process.argv.slice(2)))) console.log(line);
} catch (err) {
  console.error(err instanceof MonthReportRefusal || err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
