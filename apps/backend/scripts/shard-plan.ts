// Splits the backend test files into shards for the CI matrix (ci.yml `backend-tests`).
//
// Why: `run-tests-with-row-count-ratchet.ts` runs every file serially against one database (about 27 minutes on a
// runner). Each shard runs in its own job with its own Postgres service, so the row-count ratchet stays exact per
// shard. The split is deterministic: the same file list and the same shard count give the same plan on every
// runner, which is what makes "every file runs in exactly one shard" checkable.
//
// How: longest-processing-time-first bin packing. A file's weight is its measured wall time in seconds when it is in
// HEAVY_FILE_SECONDS, else DEFAULT_FILE_SECONDS (the measured median, which is mostly `tsx` start-up). Files are sorted
// by weight (heaviest first, then by path) and each goes to the currently lightest shard (lowest index on a tie).
// Update HEAVY_FILE_SECONDS when a new slow file appears; a stale entry only makes the split less even, never wrong.

export const DEFAULT_FILE_SECONDS = 5.6;

// Measured 2026-12-16, one file at a time on a seeded local database (a 4 vCPU container; a CI runner is about 1.13x slower).
export const HEAVY_FILE_SECONDS: Readonly<Record<string, number>> = {
  'src/lib/scraper/instagram-adapter.test.ts': 106,
  'src/dedup-review-apply.test.ts': 21,
  'src/lib/vendor-gateway/guarded-call.test.ts': 15,
  'src/lib/data-scripts/data-script-harness.test.ts': 10,
  'src/lib/ai-gateway/adapter.test.ts': 10,
  'src/lib/events/dedup-review-apply.test.ts': 9,
  'src/lib/scraper/call-apify-actor.test.ts': 8.6,
  'src/lib/ai-processor/process-ai-job.test.ts': 8.6,
  'src/schema/resolvers.test.ts': 7.5,
  'src/lib/job-engine/run-job.test.ts': 7.1,
};

export interface ShardSpec {
  index: number; // 1-based
  count: number;
}

// "2/4" -> { index: 2, count: 4 }. Throws on anything else so a typo cannot silently run everything or nothing.
export function parseShardSpec(raw: string): ShardSpec {
  const match = /^(\d+)\/(\d+)$/.exec(raw.trim());
  if (!match) throw new Error(`TEST_SHARD must look like "2/4" (shard 2 of 4), got "${raw}"`);
  const index = Number(match[1]);
  const count = Number(match[2]);
  if (count < 1 || index < 1 || index > count) {
    throw new Error(`TEST_SHARD "${raw}" is out of range: the index must be between 1 and the count`);
  }
  return { index, count };
}

function normalise(file: string): string {
  return file.replace(/\\/g, '/');
}

// Every shard's file list for `count` shards. Each input file appears in exactly one list.
export function planShards(files: readonly string[], count: number): string[][] {
  if (!Number.isInteger(count) || count < 1) throw new Error(`shard count must be a positive integer, got ${count}`);
  const weighted = [...new Set(files.map(normalise))]
    .map((file) => ({ file, weight: HEAVY_FILE_SECONDS[file] ?? DEFAULT_FILE_SECONDS }))
    .sort((a, b) => b.weight - a.weight || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
  const shards: string[][] = Array.from({ length: count }, () => []);
  const load: number[] = new Array<number>(count).fill(0);
  for (const { file, weight } of weighted) {
    let lightest = 0;
    for (let i = 1; i < count; i += 1) if (load[i] < load[lightest]) lightest = i;
    shards[lightest].push(file);
    load[lightest] += weight;
  }
  return shards.map((shard) => shard.sort());
}

export function filesForShard(files: readonly string[], spec: ShardSpec): string[] {
  const plan = planShards(files, spec.count);
  // Self-check, runs in every shard: the shards together must be exactly the input, each file once. A bug here would
  // silently drop tests from CI, so it fails the run instead.
  const all = plan.flat();
  const expected = [...new Set(files.map(normalise))];
  if (all.length !== expected.length || new Set(all).size !== expected.length || expected.some((file) => !all.includes(file))) {
    throw new Error('shard plan does not cover every test file exactly once');
  }
  return plan[spec.index - 1];
}
