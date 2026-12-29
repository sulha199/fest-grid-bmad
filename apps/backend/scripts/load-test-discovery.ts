#!/usr/bin/env tsx
/**
 * Story 17.4: load test of the anonymous Discovery read on a deployed API, next to a `{__typename}` control that reads no data. The control is
 * the network, API Gateway and Lambda alone; what the read takes on top of it is the server's work for the read.
 *
 *   cd apps/backend && npx tsx scripts/load-test-discovery.ts --url <GraphQL URL> [--levels 1,20,50] [--requests 100]
 *
 * It sends reads only, but the first read of a day can make the API build and store the anonymous list. A run can slow the live API and, with a
 * low Lambda limit, throttle the scheduled jobs. Run it off-peak and only while no deploy runs. It takes at most 50 requests in flight and
 * 1,000 requests, stops a pass once more than 5% of it failed, and stops climbing after such a pass or a p95 above 10 s (exit code 1). The URL
 * is an argument and is never committed (the repo is public). Behind an HTTP proxy, set NODE_USE_ENV_PROXY=1.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The web's own query and its first request (`use-discovery-events.ts`, page size 10).
const QUERY = readFileSync(resolve(__dirname, '../../web/src/features/discovery/get-discovery.graphql'), 'utf8');
const TIMEOUT_MS = 30_000;
const MAX_ERROR_RATE = 0.05;
const MAX_P95_MS = 10_000;
const MAX_IN_FLIGHT = 50;
const MAX_TOTAL = 1_000;
const PASSES_PER_LEVEL = 3;

interface Answer {
  errors?: unknown;
  data?: { __typename?: string; events?: { items?: unknown[]; discovery?: { source?: string } | null } };
}

/** What is sent, and what a good answer must hold: an answer without errors can still be empty or the date order. */
interface Probe {
  body: object;
  check: (data: NonNullable<Answer['data']>) => string | null;
}

const READ: Probe = {
  body: { query: QUERY, variables: { input: { list: 'ANYTIME', personalized: true }, limit: 10, offset: 0, timezone: 'Asia/Jakarta' } },
  check: (data) => (data.events?.items?.length && data.events.discovery?.source === 'ANONYMOUS' ? null : 'not the anonymous list'),
};
const CONTROL: Probe = { body: { query: '{__typename}' }, check: (data) => (data.__typename ? null : 'empty answer') };

interface Sample {
  ms: number;
  error: string | null;
}

/** `--flag value` pairs only: a misspelled or valueless flag must not fall back to the full default run against a live API. */
function parseArguments(argv: string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (!['--url', '--levels', '--requests'].includes(flag) || value === undefined) throw new Error(`unknown or incomplete argument: ${flag}`);
    values.set(flag, value);
  }
  return values;
}

/** Nearest rank: the smallest value that at least p% of the values do not exceed. */
const percentile = (sorted: number[], p: number) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

/** One request: how long it took, and `null` or the kind of failure. */
async function send(url: string, request: Probe): Promise<Sample> {
  const start = performance.now();
  let error: string | null = null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    if (!response.ok) error = `HTTP ${response.status}`;
    else {
      const answer = JSON.parse(text) as Answer;
      error = answer.errors ? 'GraphQL error' : request.check(answer.data ?? {});
    }
  } catch (caught) {
    // `fetch` names every network failure `TypeError`; the cause carries the code (ECONNRESET, ENOTFOUND).
    const code = (caught as { cause?: { code?: string } }).cause?.code;
    error = code ?? (caught instanceof Error ? caught.name : 'error');
  }
  return { ms: performance.now() - start, error };
}

/** Sends `requests` requests with `concurrency` of them in flight, prints the figures, and says whether to go on. */
async function pass(url: string, name: string, request: Probe, concurrency: number, requests: number): Promise<boolean> {
  const samples: Sample[] = [];
  const allowed = Math.floor(requests * MAX_ERROR_RATE);
  let sent = 0;
  let failed = 0;
  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    // Stops sending once the pass has failed, so a broken or hanging API is not sent the rest.
    while (sent < requests && failed <= allowed) {
      sent += 1;
      const sample = await send(url, request);
      if (sample.error) failed += 1;
      samples.push(sample);
    }
  }));
  const seconds = (performance.now() - started) / 1000;
  const sorted = samples.map((sample) => sample.ms).sort((a, b) => a - b);
  const errors: Record<string, number> = {};
  for (const { error } of samples) if (error) errors[error] = (errors[error] ?? 0) + 1;
  const p95 = percentile(sorted, 95);
  console.log(JSON.stringify({
    name,
    concurrency,
    requests: samples.length,
    failed,
    errors,
    p50Ms: Math.round(percentile(sorted, 50)),
    p95Ms: Math.round(p95),
    maxMs: Math.round(sorted[sorted.length - 1]),
    requestsPerSecond: Math.round((samples.length / seconds) * 10) / 10,
  }));
  return failed <= allowed && p95 <= MAX_P95_MS;
}

async function main() {
  const values = parseArguments(process.argv.slice(2));
  const url = values.get('--url');
  if (!url) throw new Error('--url <GraphQL URL> is required');
  const levels = (values.get('--levels') ?? '1,20,50').split(',').map(Number);
  const requests = Number(values.get('--requests') ?? 100);
  if (![...levels, requests].every((value) => Number.isInteger(value) && value > 0)) throw new Error('--levels and --requests take positive whole numbers');
  if (levels.some((level) => level > MAX_IN_FLIGHT || level > requests)) throw new Error(`each level must be at most ${MAX_IN_FLIGHT} and at most --requests`);
  if (levels.length * PASSES_PER_LEVEL * requests > MAX_TOTAL) throw new Error(`the run would send more than ${MAX_TOTAL} requests`);
  console.log(JSON.stringify({ startedAt: new Date().toISOString() }));

  for (const concurrency of levels) {
    // The read twice: the first pass pays the cold starts of new Lambdas, the second finds them warm.
    const passed = (await pass(url, 'read, first pass', READ, concurrency, requests))
      && (await pass(url, 'read, second pass', READ, concurrency, requests))
      && (await pass(url, 'control', CONTROL, concurrency, requests));
    if (!passed) {
      console.log(JSON.stringify({ stopped: `concurrency ${concurrency}: over 5% errors or a p95 above 10 s` }));
      process.exitCode = 1;
      return;
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
