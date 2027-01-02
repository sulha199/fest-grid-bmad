// Splits the Playwright spec files into shards for the CI matrix (ci.yml `e2e-run`).
//
// Why: the suite runs with one worker, so one job took about 19 minutes. Each shard runs in its own job with its own
// Postgres service and servers. Playwright's own `--shard` balances by test count, not by time, and two thirds of the
// time is in a handful of files, so the split is by measured seconds instead.
//
// How: longest-processing-time-first bin packing, the same as `apps/backend/scripts/shard-plan.ts`. A file's weight is
// HEAVY_SPEC_SECONDS when listed, else DEFAULT_SPEC_SECONDS. A new spec file is picked up automatically; a stale
// weight only makes the split less even, never drops a test. `apps/infrastructure/lib/ci-wiring.test.ts` checks that
// the shards together are every spec file exactly once.

export const DEFAULT_SPEC_SECONDS = 4;

// Measured in a CI run of 2026-12-24 (sum of the test durations of each file).
export const HEAVY_SPEC_SECONDS: Readonly<Record<string, number>> = {
  'responsive-overflow.spec.ts': 343,
  'responsive-popups.spec.ts': 239,
  'responsive-overflow-events.spec.ts': 176,
  'a11y.spec.ts': 136,
  'event-details.spec.ts': 29,
};

/** "2/3" is shard 2 of 3. Throws on anything else so a typo cannot silently run everything or nothing. */
export function parseShardSpec(raw: string): { index: number; count: number } {
  const match = /^(\d+)\/(\d+)$/.exec(raw.trim());
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (!match || index < 1 || index > count) throw new Error(`E2E_SHARD must look like "2/3" (shard 2 of 3), got "${raw}"`);
  return { index, count };
}

/** Every shard's file list for `count` shards. Each input file appears in exactly one list. */
export function planShards(files: readonly string[], count: number): string[][] {
  if (!Number.isInteger(count) || count < 1) throw new Error(`shard count must be a positive integer, got ${count}`);
  const weighted = [...new Set(files.map((file) => file.replace(/\\/g, '/')))]
    .map((file) => ({ file, weight: HEAVY_SPEC_SECONDS[file] ?? DEFAULT_SPEC_SECONDS }))
    .sort((a, b) => b.weight - a.weight || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const shards: string[][] = Array.from({ length: count }, () => []);
  const load = new Array<number>(count).fill(0);
  for (const { file, weight } of weighted) {
    const lightest = load.indexOf(Math.min(...load));
    shards[lightest].push(file);
    load[lightest] += weight;
  }
  return shards.map((shard) => shard.sort());
}

export function specsForShard(files: readonly string[], raw: string): string[] {
  const { index, count } = parseShardSpec(raw);
  const shard = planShards(files, count)[index - 1];
  // Playwright reports "no tests found" for an empty match, but say why.
  if (shard.length === 0) throw new Error(`E2E_SHARD "${raw}" has no spec files: there are fewer files than shards`);
  return shard;
}
