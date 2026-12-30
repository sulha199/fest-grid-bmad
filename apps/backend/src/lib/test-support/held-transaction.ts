import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { db } from '../../db/client.js';
import { loadBackendEnv } from '../../env.js';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * The app's `db` is one connection (`max: 1`), so two of its transactions never interleave. A second client holds a transaction open (and
 * what it locked) while the app's own work runs, the shape of two concurrent requests. `hold` runs first and its locks stay; `during` starts
 * after it; `whileWaiting` (optional) runs in the holder after `during` had time to reach its lock; then the holder commits.
 */
export async function withHeldTransaction<T>(
  hold: (tx: Tx) => Promise<unknown>,
  during: () => Promise<T>,
  whileWaiting?: (tx: Tx) => Promise<unknown>,
): Promise<PromiseSettledResult<T>> {
  const client = postgres(loadBackendEnv().databaseUrl!, { max: 1, prepare: false });
  const other = drizzle(client);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held!: () => void;
  const holding = new Promise<void>((resolve) => (held = resolve));
  const holder = other.transaction(async (tx) => {
    await hold(tx as never);
    held();
    await gate;
    if (whileWaiting) await whileWaiting(tx as never);
  });
  try {
    await holding;
    const racing = during();
    // Give the racing work time to reach the lock (it waits there) before the holder goes on.
    await new Promise((resolve) => setTimeout(resolve, 300));
    release();
    await holder;
    return (await Promise.allSettled([racing]))[0];
  } finally {
    release();
    await client.end({ timeout: 5 });
  }
}
