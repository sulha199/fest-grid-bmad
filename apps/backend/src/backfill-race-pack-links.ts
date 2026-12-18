#!/usr/bin/env tsx
/**
 * Story 11.11 (AC 5) -- operator script of the race-pack step: links the ACTIVE stored race-pack events to their main events through the
 * Story 11.10 matcher (suggestions unless the tier is high). All logic, rails and the exact behaviour are in
 * `lib/events/backfill-race-pack-links.ts`; this file only wires the real process environment and connections.
 *
 *   npx tsx src/backfill-race-pack-links.ts                                                (dry run, read only; DATABASE_URL = the `backup_ro` URL)
 *   npx tsx src/backfill-race-pack-links.ts --apply --moderator-id <users.id> --expect-plan <fingerprint> [--rollback-dir <dir>]
 *   npx tsx src/backfill-race-pack-links.ts --restore <applied-file> [--apply]
 *
 * Run it after `scripts/run-data-script.ts src/lib/data-scripts/backfill-active-events.ts --apply` (the matcher reads stored core names
 * and activity types). `--apply` needs DATA_SCRIPT_WRITER_DATABASE_URL.
 */
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@festgrid/database';
import { runRacePackBackfill } from './lib/events/backfill-race-pack-links.js';

if (process.argv[1] && /backfill-race-pack-links\.[tj]s$/.test(process.argv[1])) {
  runRacePackBackfill({
    argv: process.argv.slice(2),
    env: process.env,
    async connect(connectionString: string) {
      const client = postgres(connectionString, { max: 1, prepare: false });
      return { db: drizzle(client, { schema }), close: () => client.end() };
    },
    now: () => new Date(),
    log: (line: string) => console.log(line),
    error: (line: string) => console.error(line),
    defaultRollbackDir: path.resolve(__dirname, '..', '.data-script-rollback'),
  }).then(
    (code) => process.exit(code),
    () => {
      console.error('Race-pack script failed.');
      process.exit(1);
    }
  );
}
