#!/usr/bin/env tsx
/**
 * AD-30 Rule 7 (amended 2026-10-25) -- operator tool that drains the pending
 * `event_match_candidates` backlog: it re-evaluates every pending suggestion with the same
 * decision ingestion now uses and accepts the pairs that would auto-link today. Accepting calls
 * `mergeEvents()` (existing event wins, the suggested event is the loser), exactly what the
 * moderator's accept button does, so every merge is journaled in `event_merges` and reversible
 * with `undoEventMerge`.
 *
 *   tsx src/drain-event-match-backlog.ts --moderator-id <users.id uuid> \
 *       [--exclude <suggestion id> ...] [--evaluate-only | --apply]
 *
 * Default (dry run): runs the real merges inside one transaction that is always rolled back, then
 * prints the counts and every qualifying pair so a moderator can spot-check them.
 * `--scan-stubs` (AD-30 Rule 7, 2026-10-25) switches to the stub-repeat scan: it finds active stub
 * events that repeat one another (same strict name, start date and venue; any account), merges each
 * cluster into its OLDEST event through the same journaled `mergeEvents()`, and lists the
 * "near-misses" (same name and date, deliberately not merged). `--exclude` then takes an EVENT id.
 * It also covers the 11 "Yonex French Open 2026" events, which have no suggestion row to drain.
 *
 * `--core-name-shadow --evaluate-only` (Story 11.30): the read-only evaluation of the core-name dedup clue. It re-scores the active pairs of existing events
 * with the clue ON and prints counts by `coreGate` and by tier change plus the lifted pairs by event id only. SELECT only; it refuses a role that cannot bypass
 * row level security; `--moderator-id` is not needed. No session runs it against production.
 *
 * `--month-rule-shadow --evaluate-only` (Story 11.35): the read-only evaluation of rule M, the month-placeholder match. It re-scores the active pairs of a month event and a day event
 * (or two month events) of one month with the switch at `all` and prints counts by case, by gate and by tier change plus the lifted pairs by event id only. Same read-only
 * rules as above; `--moderator-id` is not needed. No session runs it against production.
 *
 * `--evaluate-only`: does not merge at all, so it needs only SELECT (the read-only prod role works).
 * `--apply`: commits every qualifying merge in one transaction (all or none), minus any
 * `--exclude`d suggestion. Spot-check the dry-run output before using it.
 *
 * Point DATABASE_URL at the database to change. The `PROD_READONLY_DATABASE_URL` role can only run
 * `--evaluate-only`.
 */
import { TransactionRollbackError } from 'drizzle-orm';
import { db } from './db/client.js';
import { drainMatchBacklog, formatBacklogEvaluation, type DrainReport } from './lib/events/drain-match-backlog.js';
import { scanStubRepeats, type StubScanEvent, type StubScanReport } from './lib/events/scan-stub-repeats.js';

export interface DrainArgs {
  moderatorId: string;
  excludeSuggestionIds: string[];
  evaluateOnly: boolean;
  apply: boolean;
  /** Run the stub-repeat scan instead of draining pending suggestions. */
  scanStubs: boolean;
  /** Story 11.30: evaluate the core-name clue (read only; needs `--evaluate-only`, no moderator id). */
  coreNameShadow: boolean;
  /** Story 11.35: evaluate rule M (read only; needs `--evaluate-only`, no moderator id). */
  monthRuleShadow: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USAGE =
  'Usage: --moderator-id <uuid> [--scan-stubs] [--exclude <suggestion uuid, or event uuid with --scan-stubs> ...] [--evaluate-only | --apply]  |  --core-name-shadow --evaluate-only  |  --month-rule-shadow --evaluate-only';

export function parseArgs(argv: string[]): DrainArgs {
  const excludeSuggestionIds: string[] = [];
  let moderatorId: string | undefined;
  let sawModeratorId = false;
  let evaluateOnly = false;
  let apply = false;
  let scanStubs = false;
  let coreNameShadow = false;
  let monthRuleShadow = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--apply') apply = true;
    else if (arg === '--evaluate-only') evaluateOnly = true;
    else if (arg === '--scan-stubs') scanStubs = true;
    else if (arg === '--core-name-shadow') coreNameShadow = true;
    else if (arg === '--month-rule-shadow') monthRuleShadow = true;
    else if (arg === '--moderator-id') {
      sawModeratorId = true;
      moderatorId = argv[++i];
    }
    else if (arg === '--exclude') excludeSuggestionIds.push(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (coreNameShadow && monthRuleShadow) throw new Error('--core-name-shadow and --month-rule-shadow cannot be combined.');
  if (monthRuleShadow) {
    if (!evaluateOnly) throw new Error('--month-rule-shadow is read only and needs --evaluate-only.');
    if (apply || scanStubs || excludeSuggestionIds.length > 0 || sawModeratorId) {
      throw new Error('--month-rule-shadow cannot be combined with --apply, --scan-stubs, --exclude or --moderator-id.');
    }
    return { moderatorId: '', excludeSuggestionIds, evaluateOnly, apply, scanStubs, coreNameShadow, monthRuleShadow };
  }
  if (coreNameShadow) {
    if (!evaluateOnly) throw new Error('--core-name-shadow is read only and needs --evaluate-only.');
    if (apply || scanStubs || excludeSuggestionIds.length > 0 || sawModeratorId) {
      throw new Error('--core-name-shadow cannot be combined with --apply, --scan-stubs, --exclude or --moderator-id.');
    }
    return { moderatorId: '', excludeSuggestionIds, evaluateOnly, apply, scanStubs, coreNameShadow, monthRuleShadow };
  }
  if (!moderatorId) throw new Error(USAGE);
  if (!UUID.test(moderatorId)) throw new Error('--moderator-id must be a users.id uuid.');
  if (excludeSuggestionIds.some((id) => !id || !UUID.test(id))) throw new Error('--exclude must be a uuid.');
  if (apply && evaluateOnly) throw new Error('--apply and --evaluate-only cannot be combined.');
  return { moderatorId, excludeSuggestionIds, evaluateOnly, apply, scanStubs, coreNameShadow, monthRuleShadow };
}

export function formatReport(report: DrainReport, args: DrainArgs): string[] {
  const mode = args.apply ? 'APPLIED' : args.evaluateOnly ? 'EVALUATE ONLY (nothing merged)' : 'DRY RUN (rolled back)';
  const lines = [
    `${mode}:`,
    `  pending suggestions:        ${report.pending}`,
    `  would auto-link / merged:   ${report.qualifying.length} / ${report.merged}`,
    `    promoted by the new rule: ${report.qualifying.filter((q) => q.decision.promotedByRule).length}`,
    `  stay for a moderator:       ${report.remaining}${report.excluded.length ? ` (${report.excluded.length} excluded by --exclude)` : ''}`,
    `  stale (skipped):            ${report.stale.length}`,
  ];
  if (report.qualifying.length > 0) lines.push('', 'Qualifying pairs (suggested event -> existing event):');
  for (const q of report.qualifying) {
    lines.push(`  ${formatBacklogEvaluation(q)}`);
  }
  if (report.stale.length > 0) lines.push('', 'Stale:');
  for (const s of report.stale) lines.push(`  ${s.suggestionId}: ${s.reason}`);
  if (report.mergeIds.length > 0) lines.push('', `event_merges journal ids (undoEventMerge): ${report.mergeIds.join(', ')}`);
  if (!args.apply) lines.push('', args.evaluateOnly ? 'Re-run without --evaluate-only for a dry run of the merges.' : 'Re-run with --apply to commit.');
  return lines;
}

function describe(e: StubScanEvent): string {
  return `"${e.eventName}" (${e.slug}, ${e.id}, created ${e.createdAt.toISOString()})`;
}

export function formatScanReport(report: StubScanReport, args: DrainArgs): string[] {
  const mode = args.apply ? 'APPLIED' : args.evaluateOnly ? 'EVALUATE ONLY (nothing merged)' : 'DRY RUN (rolled back)';
  const losers = report.clusters.reduce((n, c) => n + c.losers.length, 0);
  const lines = [
    `${mode} (stub-repeat scan):`,
    `  candidate pairs (same start date, similar name):  ${report.candidatePairs}`,
    `  clusters / events that would merge away / merged: ${report.clusters.length} / ${losers} / ${report.merged}`,
    `  near-misses left apart:                           ${report.nearMisses.length}`,
    `  stale (skipped):                                  ${report.stale.length}${report.excluded.length ? `   excluded by --exclude: ${report.excluded.length}` : ''}`,
  ];
  if (report.clusters.length > 0) lines.push('', 'Clusters (each loser merges into the oldest event, the winner):');
  for (const c of report.clusters) {
    lines.push(`  WINNER ${describe(c.winner)}`);
    for (const l of c.losers) lines.push(`    <- ${describe(l)}`);
  }
  if (report.nearMisses.length > 0) lines.push('', 'Near-misses (same strict name and start date, NOT merged):');
  for (const m of report.nearMisses) lines.push(`  [${m.reason}] ${describe(m.a)}  |  ${describe(m.b)}`);
  if (report.stale.length > 0) lines.push('', 'Stale:');
  for (const stale of report.stale) lines.push(`  ${stale.eventId}: ${stale.reason}`);
  if (report.mergeIds.length > 0) lines.push('', `event_merges journal ids (undoEventMerge): ${report.mergeIds.join(', ')}`);
  if (!args.apply) lines.push('', args.evaluateOnly ? 'Re-run without --evaluate-only for a dry run of the merges.' : 'Re-run with --apply to commit.');
  return lines;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.coreNameShadow) {
    // Read only by construction: a REPEATABLE READ, READ ONLY transaction; the role is checked first so an empty result is never mistaken for a clean one.
    const { assertRoleBypassesRls, runInReadOnlyTransaction } = await import('./lib/events/dedup-review-export.js');
    const { evaluateCoreNameShadow, formatCoreNameShadowReport } = await import('./lib/events/core-name-shadow-evaluation.js');
    const report = await runInReadOnlyTransaction(db, async (tx) => {
      await assertRoleBypassesRls(tx);
      return evaluateCoreNameShadow(tx);
    });
    for (const line of formatCoreNameShadowReport(report)) console.log(line);
    return;
  }
  if (args.monthRuleShadow) {
    // Read only by construction, the role checked first (as above).
    const { assertRoleBypassesRls, runInReadOnlyTransaction } = await import('./lib/events/dedup-review-export.js');
    const { evaluateMonthRuleShadow, formatMonthRuleShadowReport } = await import('./lib/events/month-rule-shadow-evaluation.js');
    const report = await runInReadOnlyTransaction(db, async (tx) => {
      await assertRoleBypassesRls(tx);
      return evaluateMonthRuleShadow(tx);
    });
    for (const line of formatMonthRuleShadowReport(report)) console.log(line);
    return;
  }
  if (args.scanStubs) {
    const scanResult: { report?: StubScanReport } = {};
    try {
      await db.transaction(async (tx) => {
        scanResult.report = await scanStubRepeats(tx, {
          moderatorId: args.moderatorId,
          merge: !args.evaluateOnly,
          excludeEventIds: args.excludeSuggestionIds,
        });
        if (!args.apply) await tx.rollback();
      });
    } catch (err) {
      if (!(err instanceof TransactionRollbackError)) throw err;
    }
    for (const line of formatScanReport(scanResult.report!, args)) console.log(line);
    return;
  }
  const result: { report?: DrainReport } = {};
  try {
    await db.transaction(async (tx) => {
      result.report = await drainMatchBacklog(tx, {
        moderatorId: args.moderatorId,
        merge: !args.evaluateOnly,
        excludeSuggestionIds: args.excludeSuggestionIds,
      });
      if (!args.apply) await tx.rollback();
    });
  } catch (err) {
    if (!(err instanceof TransactionRollbackError)) throw err;
  }
  for (const line of formatReport(result.report!, args)) console.log(line);
}

if (process.argv[1] && /drain-event-match-backlog\.[tj]s$/.test(process.argv[1])) {
  main().then(
    () => process.exit(0),
    (err) => {
      console.error(err);
      process.exit(1);
    }
  );
}
