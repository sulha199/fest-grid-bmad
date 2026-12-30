#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 1: scores the series key on the labelled set of POC findings 12.16. Offline, no database, no model call.
 * Prints counts only. The missed and wrongly linked pairs, which hold real names, go to `<private directory>/series-key-misses.json`.
 *
 *   npx tsx scripts/eval-event-group-series-key.ts <private directory of the 12.16 set>
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { seriesKey, seriesKeysLinked } from './event-group-series-key.js';

type Label = 'P' | 'G' | 'N';
interface SetEvent { n: number; role: 'P' | 'X'; id: string; tag: string; name: string; post_id: string; dates: string; loc: string | null }
interface Pair { id: string; a: SetEvent; b: SetEvent; label: Label; unsure: boolean }
interface Gold { POSTS: Record<string, [Label, boolean?]>; PAIRS: Record<string, [Label, boolean?]> }

const directory = process.argv[2];
if (!directory || path.basename(path.resolve(directory)) !== 'private') {
  console.error('usage: eval-event-group-series-key.ts <directory named private/>');
  process.exit(2);
}
const file = (name: string) => path.join(directory, name);
const lines = (name: string) => fs.readFileSync(file(name), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
const sha = (name: string) => createHash('sha256').update(fs.readFileSync(file(name))).digest('hex');

const set: SetEvent[] = lines('core-name-group-set.jsonl').map((row, i) => ({ n: i + 1, ...row }));
const core = new Map<number, string>();
for (const run of lines('group-core-runs.jsonl')) {
  if (run.ok && run.result && !core.has(Number(run.id))) core.set(Number(run.id), run.result.coreEventName ?? '');
}
const byId = new Map(set.map((event) => [event.id, event]));
const xPairs: Array<{ id: string; a: string; b: string }> = JSON.parse(fs.readFileSync(file('core-name-group-pairs.json'), 'utf8'));

function buildPairs(gold: Gold): Pair[] {
  const pairs: Pair[] = [];
  const posts = new Map<string, SetEvent[]>();
  for (const event of set) if (event.role === 'P') posts.set(event.tag, [...(posts.get(event.tag) ?? []), event]);
  for (const [tag, list] of posts) {
    const [label, unsure] = gold.POSTS[tag];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) pairs.push({ id: `${tag}:${i + 1}-${j + 1}`, a: list[i], b: list[j], label, unsure: !!unsure });
  }
  for (const { id, a, b } of xPairs) {
    const [label, unsure] = gold.PAIRS[id];
    pairs.push({ id, a: byId.get(a)!, b: byId.get(b)!, label, unsure: !!unsure });
  }
  return pairs;
}

/** The 12.16 normaliser and containment test, kept to reproduce the baseline. */
const oldKey = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/\b(19|20)\d\d\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const oldLinked = (a: string, b: string) => a === b || seriesKeysLinked(a, b);
/** The stricter reading of "contains": the shorter key stands as consecutive words inside the longer one. */
const contiguousLinked = (a: string, b: string) => {
  if (a === '' || b === '') return false;
  if (a === b) return true;
  const [smaller, larger] = a.length <= b.length ? [a, b] : [b, a];
  return smaller.split(' ').length >= 2 && ` ${larger} `.includes(` ${smaller} `);
};

const coreOf = (event: SetEvent) => core.get(event.n) ?? '';
const VARIANTS: Array<{ name: string; linked: (p: Pair) => boolean }> = [
  { name: '12.16 baseline, core name', linked: (p) => oldLinked(oldKey(coreOf(p.a)), oldKey(coreOf(p.b))) },
  { name: 'series key, core name', linked: (p) => seriesKeysLinked(seriesKey(coreOf(p.a)), seriesKey(coreOf(p.b))) },
  { name: 'series key, core name, consecutive words only', linked: (p) => contiguousLinked(seriesKey(coreOf(p.a)), seriesKey(coreOf(p.b))) },
  { name: 'series key, raw event name', linked: (p) => seriesKeysLinked(seriesKey(p.a.name), seriesKey(p.b.name)) },
];

async function main(): Promise<void> {
  const misses: Record<string, unknown[]> = {};
  for (const goldFile of ['core-name-group-gold.before-triage.mjs', 'core-name-group-gold.mjs']) {
    console.log(`\ngold ${goldFile} sha256 ${sha(goldFile)}`);
    const gold = (await import(pathToFileURL(path.resolve(file(goldFile))).href)) as Gold;
    const scored = buildPairs(gold).filter((pair) => !pair.unsure && core.has(pair.a.n) && core.has(pair.b.n));
    for (const variant of VARIANTS) {
      const count = (label: Label) => {
        const of = scored.filter((pair) => pair.label === label);
        return `${of.filter(variant.linked).length}/${of.length}`;
      };
      console.log(`  ${variant.name.padEnd(48)} same family ${count('P').padEnd(7)} programme ${count('G').padEnd(7)} unrelated ${count('N')}`);
    }
    misses[goldFile] = scored
      .map((pair) => ({ pair, linked: VARIANTS[1].linked(pair) }))
      .filter(({ pair, linked }) => (pair.label === 'P' && !linked) || (pair.label !== 'P' && linked))
      .map(({ pair, linked }) => ({
        id: pair.id,
        gold: pair.label,
        linked,
        events: [pair.a, pair.b].map((event) => ({ name: event.name, core: coreOf(event), key: seriesKey(coreOf(event)), dates: event.dates, loc: event.loc, postId: event.post_id })),
      }));
  }
  fs.writeFileSync(file('series-key-misses.json'), JSON.stringify(misses, null, 1));
  console.log(`\nset sha256 ${sha('core-name-group-set.jsonl')}\nruns sha256 ${sha('group-core-runs.jsonl')}`);
}

void main();
