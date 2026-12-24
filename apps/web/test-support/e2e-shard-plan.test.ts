// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HEAVY_SPEC_SECONDS, parseShardSpec, planShards, specsForShard } from '../e2e/shard-plan';

// The CI matrix runs 3 shards (ci.yml `e2e-run`; apps/infrastructure/lib/ci-wiring.test.ts pins the matrix).
// A spec file that lands in no shard would silently stop running, so the plan is checked against the folder.
const SHARDS = 3;
const webRoot = resolve(__dirname, '..');
const specFiles = (readdirSync(join(webRoot, 'e2e'), { recursive: true }) as string[])
  .filter((file) => /\.(spec|test)\.ts$/.test(file))
  .map((file) => file.replace(/\\/g, '/'));

describe('end-to-end shard plan', () => {
  it('runs every spec file in exactly one shard', () => {
    expect(specFiles.length).toBeGreaterThan(25);
    const plan = planShards(specFiles, SHARDS);
    expect(plan).toHaveLength(SHARDS);
    expect(plan.flat().sort()).toEqual([...specFiles].sort());
    for (const shard of plan) expect(shard.length).toBeGreaterThan(0);
    expect(planShards([...specFiles].reverse(), SHARDS)).toEqual(plan);
  });

  it('names only heavy files that exist', () => {
    for (const heavy of Object.keys(HEAVY_SPEC_SECONDS)) expect(specFiles).toContain(heavy);
  });

  it('refuses a bad E2E_SHARD instead of running everything or nothing', () => {
    expect(parseShardSpec('2/3')).toEqual({ index: 2, count: 3 });
    for (const bad of ['', '0/3', '4/3', '2', 'a/b', '2/0', '1/3/3']) expect(() => parseShardSpec(bad)).toThrow();
    expect(() => specsForShard(['only.spec.ts'], '2/2')).toThrow(/no spec files/);
  });

  it('is applied by the Playwright config', () => {
    const config = readFileSync(join(webRoot, 'playwright.config.ts'), 'utf8');
    expect(config).toContain('specsForShard(');
    expect(config).toContain('process.env.E2E_SHARD');
  });
});
