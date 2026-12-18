#!/usr/bin/env tsx
/**
 * Story 11.11 (AC 11, absorbs Story 11.12): the READ-ONLY count of display-flag drift. It runs `findDisplayFlagDrift` (the one
 * definition of drift, also used by the sweep's healing step) over every active event in a `REPEATABLE READ, READ ONLY` transaction and
 * prints counts and ids only: active events scanned, drifted events and rows by kind, the first 50 ids and, per drifted event, the newest
 * schedule write time (a pointer for finding the write path that left the drift). Exit 0 whatever the count.
 *
 *   npx tsx scripts/count-display-flag-drift.ts        (DATABASE_URL; a read role is enough)
 *
 * After Story 11.11's backfill has run the count is 0; a non-zero count means a write path stored flags without
 * `refreshEventDerivedFields`: use the kinds and write times to find it. The healing step repairs the drift on its next tick.
 */
import { selectActiveEventIds } from '../src/lib/data-scripts/active-selector.js';
import { findDisplayFlagDrift, type DisplayFlagDrift } from '../src/lib/events/heal-display-flags.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';

const PAGE_SIZE = 200;
const ID_PRINT_CAP = 50;

export interface DriftCountReport {
  eventsScanned: number;
  drift: DisplayFlagDrift[];
}

export async function countDisplayFlagDrift(executor: DbExecutor, now: Date): Promise<DriftCountReport> {
  const ids = await selectActiveEventIds(executor, { now });
  const drift: DisplayFlagDrift[] = [];
  for (let start = 0; start < ids.length; start += PAGE_SIZE) {
    drift.push(...(await findDisplayFlagDrift(executor, ids.slice(start, start + PAGE_SIZE))));
  }
  return { eventsScanned: ids.length, drift };
}

export function formatDriftReport(report: DriftCountReport): string[] {
  const rows = report.drift.reduce((sum, d) => sum + d.rows, 0);
  const byKind = (kind: string) => report.drift.filter((d) => (d.kinds as string[]).includes(kind)).length;
  const lines = [
    `active events scanned: ${report.eventsScanned}`,
    `drifted events: ${report.drift.length}, drifted schedule rows: ${rows}`,
    `drifted events by kind: is_display=${byKind('is_display')} is_main_schedule=${byKind('is_main_schedule')}`,
  ];
  for (const d of report.drift.slice(0, ID_PRINT_CAP)) {
    lines.push(`  ${d.eventId} kinds=${d.kinds.join(',')} rows=${d.rows} latest-schedule-write=${d.latestScheduleWriteAt?.toISOString() ?? 'none'}`);
  }
  if (report.drift.length > ID_PRINT_CAP) lines.push(`  ... and ${report.drift.length - ID_PRINT_CAP} more`);
  if (report.drift.length > 0) lines.push('drift found: a write path stored flags without refreshEventDerivedFields; the healing step repairs it on its next tick');
  return lines;
}

async function main(): Promise<void> {
  // Imported here, not at the top, so importing this module (the test) opens no connection of its own.
  const { db } = await import('../src/db/client.js');
  const report = await db.transaction(async (tx) => countDisplayFlagDrift(tx, new Date()), { isolationLevel: 'repeatable read', accessMode: 'read only' });
  for (const line of formatDriftReport(report)) console.log(line);
  // The database client keeps the process open.
  process.exit(0);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Drift count failed (${error instanceof Error ? error.name : 'unknown error'}).`);
    process.exit(1);
  });
}
