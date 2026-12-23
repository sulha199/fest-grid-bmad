import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@festgrid/database';
import {
  WRITER_ENV_VAR,
  runDataScript,
  type DataScriptConnection,
  type DataScriptDefinition,
  type DataScriptIO,
} from '../data-scripts/data-script-harness.js';

/**
 * Test helper (Story 11.16): runs a data-script definition through the real harness against the LOCAL database, with a synthetic writer
 * variable. `apply` without `--expect-plan` first runs a dry run and takes its fingerprint, so a test reads like the owner's two steps.
 * Rollback and applied files go to OS temp folders the caller removes with `cleanup()`.
 */
export function makeDataScriptRunner(localUrl: string, now: Date) {
  const tempDirs: string[] = [];
  const tempDir = (prefix = 'ds-run-'): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  async function go(def: DataScriptDefinition, argv: string[]): Promise<{ code: number; out: string[]; err: string[]; printed: string[] }> {
    const out: string[] = [];
    const err: string[] = [];
    const printed: string[] = [];
    const io: DataScriptIO = {
      argv,
      env: { DATABASE_URL: 'synthetic-read-marker', [WRITER_ENV_VAR]: 'synthetic-writer-marker' },
      async connect(): Promise<DataScriptConnection> {
        const client = postgres(localUrl, { max: 1, prepare: false });
        return { db: drizzle(client, { schema }), close: () => client.end() };
      },
      now: () => now,
      log: (line) => out.push(line),
      error: (line) => err.push(line),
      defaultRollbackDir: path.join(tempDir(), 'default'),
    };
    const original = console.log;
    console.log = (line: unknown) => void printed.push(String(line));
    try {
      return { code: await runDataScript(def, io), out, err, printed };
    } finally {
      console.log = original;
    }
  }

  async function run(def: DataScriptDefinition, argv: string[]): Promise<{ code: number; out: string[]; err: string[]; printed: string[] }> {
    if (!argv.includes('--apply') || argv.includes('--expect-plan')) return go(def, argv);
    const review = await go(def, argv.filter((arg) => arg !== '--apply'));
    const fingerprint = review.out.find((line) => line.startsWith('Plan fingerprint: '))?.slice('Plan fingerprint: '.length) ?? '000000000000';
    return go(def, [...argv, '--expect-plan', fingerprint]);
  }

  return {
    run,
    tempDir,
    cleanup: () => {
      for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function textOf(result: { out: string[]; err: string[]; printed: string[] }): string {
  return [...result.out, ...result.err, ...result.printed].join('\n');
}
