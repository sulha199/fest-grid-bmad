#!/usr/bin/env tsx
/**
 * Times the paths of the shared Discovery read on a deployed API, one request at a time, and checks that the rotation works there. It goes
 * with `load-test-discovery.ts`: that one puts load on the first visit (almost all answered from the 60 s cache), this one takes small samples
 * of the other paths (return visit with seen keys, with a location, with nothing cached).
 *
 *   cd apps/backend && npx tsx scripts/measure-discovery-read.ts --url <GraphQL URL> [--samples 20] [--log-group <API Lambda log group>]
 *
 * With `--log-group` it also reads the server time of each path from CloudWatch (`discovery_read`, `durationMs`), which does not depend on
 * where the script runs. That needs the AWS CLI, signed in; `--region` defaults to us-east-1. Run it while nobody else reads much: every
 * `discovery_read` line in a path's time window is counted.
 *
 * It sends reads only, but the first read of a day can make the API build and store the shared list. The URL and the log group are arguments
 * and are never committed (the repo is public). It prints counts and timings, never an id or event content. The location is the public centre
 * of Yogyakarta, not anybody's position. Behind an HTTP proxy, set NODE_USE_ENV_PROXY=1.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// The web's own query (`use-discovery-events.ts`, page size 10).
const QUERY = readFileSync(resolve(__dirname, '../../web/src/features/discovery/get-discovery.graphql'), 'utf8');
const CITY = { latitude: -7.7956, longitude: 110.3695 };
/** Each zone is its own cache key, so its first read finds nothing cached. */
const ZONES = [
  'Asia/Bangkok', 'Asia/Singapore', 'Asia/Makassar', 'Asia/Jayapura',
  'Asia/Manila', 'Asia/Ho_Chi_Minh', 'Asia/Kuala_Lumpur', 'Asia/Pontianak',
];
const HOME_ZONE = 'Asia/Jakarta';
const SEEN_KEYS = 200;
const MAX_SAMPLES = 100;

interface Read {
  ms: number;
  error: string | null;
  source: string | null;
  ids: string[];
  items: string[];
}

interface Window {
  name: string;
  from: number;
  to: number;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const dayIn = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
const percentile = (sorted: number[], p: number) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

/** `--flag value` pairs only: a misspelled or valueless flag must not run against a live API. */
function parseArguments(argv: string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const [flag, value] = [argv[index], argv[index + 1]];
    if (!['--url', '--samples', '--log-group', '--region'].includes(flag) || value === undefined) {
      throw new Error(`unknown or incomplete argument: ${flag}`);
    }
    values.set(flag, value);
  }
  return values;
}

async function read(url: string, input: Record<string, unknown> = {}, timezone = HOME_ZONE): Promise<Read> {
  const start = performance.now();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: QUERY, variables: { input: { list: 'ANYTIME', personalized: true, ...input }, limit: 10, offset: 0, timezone } }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  const ms = performance.now() - start;
  if (!response.ok) return { ms, error: `HTTP ${response.status}`, source: null, ids: [], items: [] };
  const answer = JSON.parse(text) as {
    errors?: unknown;
    data?: { events?: { items?: { id: string }[]; discovery?: { source?: string; ids?: string[] } | null } };
  };
  const events = answer.data?.events;
  return {
    ms,
    error: answer.errors ? 'GraphQL error' : null,
    source: events?.discovery?.source ?? null,
    ids: events?.discovery?.ids ?? [],
    items: (events?.items ?? []).map((item) => item.id),
  };
}

/** The server times of one window, from CloudWatch Logs Insights. */
function serverTimes(logGroup: string, region: string, window: Window): Promise<Record<string, string>> {
  const aws = (args: string[]) => JSON.parse(execFileSync('aws', [...args, '--region', region, '--output', 'json'], { encoding: 'utf8' }));
  const { queryId } = aws([
    'logs', 'start-query', '--log-group-name', logGroup,
    '--start-time', String(window.from), '--end-time', String(window.to),
    '--query-string',
    'filter @message like /"event":"discovery_read"/ | parse @message /"durationMs":(?<ms>\\d+)/ | stats count() as n, pct(ms,50) as p50, pct(ms,95) as p95, max(ms) as maxMs',
  ]) as { queryId: string };
  const poll = async (attempt: number): Promise<Record<string, string>> => {
    const result = aws(['logs', 'get-query-results', '--query-id', queryId]) as { status: string; results: { field: string; value: string }[][] };
    if (result.status === 'Complete') return Object.fromEntries((result.results[0] ?? []).map((cell) => [cell.field, cell.value]));
    if (attempt >= 30 || result.status === 'Failed') return { status: result.status };
    await sleep(2000);
    return poll(attempt + 1);
  };
  return poll(0);
}

async function main() {
  const values = parseArguments(process.argv.slice(2));
  const url = values.get('--url');
  if (!url) throw new Error('--url <GraphQL URL> is required');
  const samples = Number(values.get('--samples') ?? 20);
  if (!Number.isInteger(samples) || samples < 1 || samples > MAX_SAMPLES) throw new Error(`--samples takes 1 to ${MAX_SAMPLES}`);
  console.log(JSON.stringify({ startedAt: new Date().toISOString() }));

  const first = await read(url);
  if (first.error || first.source !== 'ANONYMOUS') throw new Error(`the first read did not answer the shared list: ${first.error ?? first.source}`);
  const seen = first.ids.slice(0, SEEN_KEYS).map((id) => id.slice(0, 8));
  const back = await read(url, { seen });
  console.log(JSON.stringify({
    rotation: {
      ids: back.ids.length,
      // Both are 0 while the list holds enough unseen events.
      firstPageCardsRepeated: back.items.filter((id) => first.items.includes(id)).length,
      seenAmongFirst300: back.ids.slice(0, 300).filter((id) => seen.includes(id.slice(0, 8))).length,
    },
  }));

  // A zone already on another day than the list would make the API build it again, so only zones on today's date are used.
  const coldZones = ZONES.filter((zone) => dayIn(zone) === dayIn(HOME_ZONE));
  const repeat = (input: Record<string, unknown>) => Array.from({ length: samples }, () => ({ input, zone: HOME_ZONE }));
  const paths = [
    { name: 'first visit', requests: repeat({}) },
    { name: 'return visit', requests: repeat({ seen }) },
    { name: 'return visit with location', requests: repeat({ seen, ...CITY }) },
    { name: 'with location, nothing cached', requests: coldZones.map((zone) => ({ input: { seen, ...CITY }, zone })) },
  ];

  const windows: Window[] = [];
  for (const path of paths) {
    // A gap on each side keeps the paths apart in the log, whose query takes whole seconds.
    await sleep(2500);
    const from = Math.floor(Date.now() / 1000);
    const times: number[] = [];
    let failed = 0;
    for (const { input, zone } of path.requests) {
      const answer = await read(url, input, zone);
      times.push(answer.ms);
      if (answer.error || answer.source !== 'ANONYMOUS') failed += 1;
    }
    await sleep(1500);
    windows.push({ name: path.name, from, to: Math.floor(Date.now() / 1000) });
    times.sort((a, b) => a - b);
    console.log(JSON.stringify({
      path: path.name,
      requests: times.length,
      failed,
      p50Ms: Math.round(percentile(times, 50)),
      p95Ms: Math.round(percentile(times, 95)),
    }));
    if (failed > 0) process.exitCode = 1;
  }

  // Git Bash on Windows turns a name that starts with `/` into a Windows path (`C:/Program Files/Git/aws/...`): take that prefix off again.
  const logGroup = values.get('--log-group')?.replace(/^[A-Za-z]:.*?(?=\/aws\/)/, '');
  if (!logGroup) return;
  // The log lines take a moment to become readable.
  await sleep(30_000);
  for (const window of windows) {
    // `n` below the number of requests means that some lines were not readable yet.
    console.log(JSON.stringify({ path: window.name, server: await serverTimes(logGroup, values.get('--region') ?? 'us-east-1', window) }));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
