/**
 * Thin runner for data scripts (Story 0.55). No business logic: it wires the real process
 * environment and a real connection into `runDataScript`.
 *
 * Usage: npx tsx scripts/run-data-script.ts <definition-module> [--dry-run | --apply] [--restore <file>] [--rollback-dir <dir>]
 * The definition module must export `definition` (or a default export) of type DataScriptDefinition.
 */
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@festgrid/database';
import { EXIT_REFUSED, runDataScript, type DataScriptDefinition } from '../src/lib/data-scripts/data-script-harness.js';

async function main(): Promise<number> {
  const [modulePath, ...rest] = process.argv.slice(2);
  if (!modulePath || modulePath.startsWith('--')) {
    console.error('Usage: run-data-script.ts <definition-module> [--dry-run | --apply] [--restore <file>] [--rollback-dir <dir>]');
    return EXIT_REFUSED;
  }
  const loaded = (await import(path.resolve(modulePath))) as { definition?: DataScriptDefinition; default?: DataScriptDefinition };
  const definition = loaded.definition ?? loaded.default;
  if (!definition) {
    console.error('The definition module must export `definition` or a default export.');
    return EXIT_REFUSED;
  }
  return runDataScript(definition, {
    argv: rest,
    env: process.env,
    async connect(connectionString: string) {
      const client = postgres(connectionString, { max: 1, prepare: false });
      return { db: drizzle(client, { schema }), close: () => client.end() };
    },
    now: () => new Date(),
    log: (line: string) => console.log(line),
    error: (line: string) => console.error(line),
    defaultRollbackDir: path.resolve(__dirname, '..', '.data-script-rollback'),
  });
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    console.error('Data script runner failed.');
    process.exitCode = 1;
  }
);
