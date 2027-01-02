/**
 * Epic 13 local POC (`_bmad-output/poc/event-groups/local-poc-runbook.md`): the one way its scripts read production. The URL comes from
 * `DATABASE_URL` only, the transaction is `REPEATABLE READ, READ ONLY`, and a role that cannot bypass row level security is refused.
 * No script of the POC writes.
 */
import { inArray } from 'drizzle-orm';
import { posts } from '@festgrid/database';
import { describeUnexpectedFailure } from '../src/lib/events/dedup-review-failure.js';
import { assertRoleBypassesRls, runInReadOnlyTransaction } from '../src/lib/events/dedup-review-export.js';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';

const CHUNK = 500;

export function chunked<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function openReadOnly<T>(url: string, work: (executor: DbExecutor) => Promise<T>): Promise<T> {
  const { default: postgres } = await import('postgres');
  const { drizzle } = await import('drizzle-orm/postgres-js');
  const schema = await import('@festgrid/database');
  const client = postgres(url, { max: 1, prepare: false, connect_timeout: 30 });
  try {
    return await runInReadOnlyTransaction(drizzle(client, { schema }) as never, async (executor) => {
      await assertRoleBypassesRls(executor);
      return work(executor);
    });
  } finally {
    await client.end();
  }
}

export async function readPostUrls(executor: DbExecutor, postIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of chunked([...new Set(postIds)])) {
    for (const row of await executor.select({ id: posts.id, url: posts.postUrl }).from(posts).where(inArray(posts.id, part))) out.set(row.id, row.url);
  }
  return out;
}

/** Runs a POC script against `DATABASE_URL`; a failure never prints the URL. */
export async function runPocScript(label: string, work: (executor: DbExecutor) => Promise<void>): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error('Refused: DATABASE_URL (the backup_ro URL, for this one command) is not set.');
    process.exit(2);
  }
  try {
    await openReadOnly(url, work);
    process.exit(0);
  } catch (error) {
    console.error(describeUnexpectedFailure(error, label));
    process.exit(1);
  }
}
