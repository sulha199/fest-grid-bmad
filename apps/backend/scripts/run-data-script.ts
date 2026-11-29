/**
 * Thin runner for data scripts (Story 0.55). No business logic: it wires the real process
 * environment and a real connection into `runDataScript`.
 *
 * Usage: npx tsx scripts/run-data-script.ts <definition-module> [--dry-run | --apply --expect-plan <fingerprint>]
 *        [--restore <file> [--all-planned]] [--rollback-dir <dir>]
 * The definition module must export `definition` (or a default export) of type DataScriptDefinition.
 */
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@festgrid/database';
import { EXIT_REFUSED, runDataScript, type DataScriptDefinition } from '../src/lib/data-scripts/data-script-harness.js';

async function main(): Promise<number> {
  const [modulePath, ...rest] = process.argv.slice(2);
  if (!modulePath || modulePath.startsWith('--')) {
    console.error('Usage: run-data-script.ts <definition-module> [--dry-run | --apply --expect-plan <fp>] [--restore <file>] [--rollback-dir <dir>]');
    return EXIT_REFUSED;
  }
  // A file URL, not a path: on Windows `import('c:\\...')` is refused by the module loader.
  let loaded: { definition?: DataScriptDefinition; default?: DataScriptDefinition };
  try {
    loaded = await import(pathToFileURL(path.resolve(modulePath)).href);
  } catch (error) {
    // The class only: an import-time error text written by a script can quote a value or a connection string.
    console.error(`Could not load the definition module (${error instanceof Error ? error.name : 'unknown error'}).`);
    return EXIT_REFUSED;
  }
  const candidate = loaded.definition ?? loaded.default;
  const definition = candidate && typeof candidate === 'object' && 'definition' in candidate ? (candidate as { definition: DataScriptDefinition }).definition : candidate;
  if (!definition || typeof definition.name !== 'string' || definition.name === '' || typeof definition.plan !== 'function' || typeof definition.tables !== 'object' || definition.tables === null) {
    console.error('The definition module must export `definition` (or a default export) with a name, tables and a plan function.');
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
