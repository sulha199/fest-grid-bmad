#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 5 (AD-63 Rule 3, across accounts): which `similarity()` (pg_trgm, the dedup matcher's function) of two series
 * keys is safe as a cross-account link. A candidate is two events of different accounts, at different places, whose dates overlap or are
 * at most 30 days apart. Stubs are left out (AD-63 Rule 4). Two commands:
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/measure-event-group-cross-similarity.ts read <private directory>
 *   LOCAL_DATABASE_URL=<localhost url> npx tsx scripts/measure-event-group-cross-similarity.ts score <private directory>
 *
 * `read` only reads production. `score` computes the scores on a local database (a temporary table, dropped with the transaction), so
 * production carries no load. Names, places and URLs stay in the private directory; only counts are printed.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { venueTextsSamePlace } from '@festgrid/domain/events';
import { runPocScript } from './event-groups-poc-db.js';
import { CROSS_WINDOW_DAYS, readSeriesEvents, type SeriesEvent } from './measure-event-group-series-gaps.js';

export const SCORE_MIN = 0.75;
export const SCORE_MAX = 0.95;
export const SAMPLE_SIZE = 30;
export const BANDS = [0.75, 0.8, 0.85, 0.9];
const SEED = 'epic13-step5';
const DAY_MS = 86_400_000;

export interface KeyScore {
  a: string;
  b: string;
  score: number;
}

export interface CrossPair {
  score: number;
  first: SeriesEvent;
  second: SeriesEvent;
}

type Sql = import('postgres').Sql;

/** Every pair of distinct keys whose `similarity()` is within [SCORE_MIN, max]. Writes only a temporary table. */
export async function scoreKeys(sql: Sql, keys: readonly string[], max = SCORE_MAX): Promise<KeyScore[]> {
  const distinct = [...new Set(keys.filter((key) => key))].sort();
  return await sql.begin(async (tx) => {
    await tx`CREATE TEMP TABLE poc_keys (key text NOT NULL) ON COMMIT DROP`;
    await tx`INSERT INTO poc_keys SELECT jsonb_array_elements_text(${tx.json(distinct)}::jsonb)`;
    await tx`CREATE INDEX ON poc_keys USING gin (key gin_trgm_ops)`;
    await tx`ANALYZE poc_keys`;
    await tx`SELECT set_config('pg_trgm.similarity_threshold', ${String(SCORE_MIN)}, true)`;
    const rows = await tx`
      SELECT x.key AS a, y.key AS b, round(similarity(x.key, y.key)::numeric, 4)::float8 AS score
      FROM poc_keys x JOIN poc_keys y ON x.key % y.key AND x.key < y.key
      WHERE round(similarity(x.key, y.key)::numeric, 4) BETWEEN ${SCORE_MIN} AND ${max}`;
    return rows.map((row) => ({ a: String(row.a), b: String(row.b), score: Number(row.score) }));
  }) as KeyScore[];
}

function daysBetween(a: SeriesEvent, b: SeriesEvent): number {
  const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
  return Math.max(0, at(b.start!) - at(a.end ?? a.start!), at(a.start!) - at(b.end ?? b.start!)) / DAY_MS;
}

/** AD-63 Rule 3's other conditions: two accounts, two places (both named), dates overlapping or within the cross-account window. */
export function isCandidate(a: SeriesEvent, b: SeriesEvent): boolean {
  if (a.stub || b.stub || !a.start || !b.start) return false;
  if (!a.accountId || !b.accountId || a.accountId === b.accountId) return false;
  if (!a.place?.trim() || !b.place?.trim() || venueTextsSamePlace(a.place, b.place)) return false;
  return daysBetween(a, b) <= CROSS_WINDOW_DAYS;
}

export function crossPairs(list: readonly SeriesEvent[], scores: readonly KeyScore[]): CrossPair[] {
  const byKey = new Map<string, SeriesEvent[]>();
  for (const event of list) if (event.key && !event.stub) byKey.set(event.key, [...(byKey.get(event.key) ?? []), event]);
  return scores.flatMap(({ a, b, score }) =>
    (byKey.get(a) ?? []).flatMap((first) => (byKey.get(b) ?? []).filter((second) => isCandidate(first, second)).map((second) => ({ score, first, second }))),
  );
}

export function bandOf(score: number): number {
  return BANDS.reduce((found, low, index) => (score >= low ? index : found), 0);
}

const rank = (text: string) => createHash('sha256').update(`${SEED}:${text}`).digest('hex');
const pairId = (pair: CrossPair) => [pair.first.id, pair.second.id].sort().join('|');

/**
 * Up to SAMPLE_SIZE pairs, taken in turns from the score bands, so a threshold can be told apart from the next one. One pair per two
 * keys and every event at most once; the order within a band and in the result comes from the fixed seed, never from the score.
 */
export function samplePairs(pairs: readonly CrossPair[], size = SAMPLE_SIZE): CrossPair[] {
  const queues = BANDS.map((_, band) => pairs.filter((p) => bandOf(p.score) === band).sort((x, y) => rank(pairId(x)).localeCompare(rank(pairId(y)))));
  const usedKeys = new Set<string>();
  const usedEvents = new Set<string>();
  const picked: CrossPair[] = [];
  let progressed = true;
  while (picked.length < size && progressed) {
    progressed = false;
    for (const queue of queues) {
      while (queue.length && picked.length < size) {
        const pair = queue.shift()!;
        const keys = [pair.first.key, pair.second.key].sort().join('|');
        if (usedKeys.has(keys) || usedEvents.has(pair.first.id) || usedEvents.has(pair.second.id)) continue;
        usedKeys.add(keys);
        usedEvents.add(pair.first.id).add(pair.second.id);
        picked.push(pair);
        progressed = true;
        break;
      }
    }
  }
  return picked.sort((x, y) => rank(`order:${pairId(x)}`).localeCompare(rank(`order:${pairId(y)}`)));
}

export function formatCross(list: readonly SeriesEvent[], scores: readonly KeyScore[], pairs: readonly CrossPair[], sample: readonly CrossPair[]): string[] {
  const perBand = (items: readonly CrossPair[]) => BANDS.map((low, band) => `${low.toFixed(2)}+: ${items.filter((p) => bandOf(p.score) === band).length}`).join(', ');
  const real = list.filter((e) => !e.stub);
  return [
    `events that are not stubs: ${real.length}, with a day date ${real.filter((e) => e.start).length}, with a place ${real.filter((e) => e.place?.trim()).length}`,
    `key pairs scored ${SCORE_MIN}-${SCORE_MAX}: ${scores.length}`,
    `candidate event pairs: ${pairs.length}, distinct key pairs ${new Set(pairs.map((p) => [p.first.key, p.second.key].sort().join('|'))).size}; ${perBand(pairs)}`,
    `sample: ${sample.length}; ${perBand(sample)}`,
  ];
}

function privateDirectory(value: string | undefined): string {
  if (!value || path.basename(path.resolve(value)) !== 'private') {
    console.error('usage: measure-event-group-cross-similarity.ts read|score <directory named private/>');
    process.exit(2);
  }
  return value;
}

async function score(directory: string): Promise<void> {
  const url = process.env.LOCAL_DATABASE_URL?.trim();
  if (!url || !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
    console.error('Refused: LOCAL_DATABASE_URL must name a database on localhost.');
    process.exit(2);
  }
  const list = JSON.parse(fs.readFileSync(path.join(directory, 'series-events.json'), 'utf8')) as SeriesEvent[];
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const scores = await scoreKeys(sql, list.filter((e) => !e.stub).map((e) => e.key));
    const pairs = crossPairs(list, scores);
    const sample = samplePairs(pairs);
    for (const line of formatCross(list, scores, pairs, sample)) console.log(line);
    const file = path.join(directory, 'cross-pairs.json');
    fs.writeFileSync(file, JSON.stringify(sample, null, 1));
    console.log(`cross-pairs.json sha256 ${createHash('sha256').update(fs.readFileSync(file)).digest('hex')}`);
  } finally {
    await sql.end();
  }
}

if (require.main === module) {
  const [command, target] = process.argv.slice(2);
  const directory = privateDirectory(target);
  if (command === 'score') void score(directory);
  else if (command === 'read') {
    void runPocScript('measure-event-group-cross-similarity', async (executor) => {
      const list = await readSeriesEvents(executor);
      fs.writeFileSync(path.join(directory, 'series-events.json'), JSON.stringify(list));
      console.log(`events read: ${list.length}`);
    });
  } else privateDirectory(undefined);
}
