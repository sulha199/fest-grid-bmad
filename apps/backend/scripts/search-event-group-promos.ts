#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 3 follow-up (owner, 2026-12-27): the events of a promo named in several places, to see whether the series key
 * links one brand across venues and keeps different tenants apart (the venue-removed form it was compared with is in git history). Read only. The rows hold names, account handles and post URLs, so
 * they go to `promo-search.json` in the private directory; only counts are printed.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/search-event-group-promos.ts <private directory> [brand term...]
 *
 * Brand terms are arguments, never written here: the repository is public.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { inArray } from 'drizzle-orm';
import { socialMediaAccountProfiles } from '@festgrid/database';
import type { DbExecutor } from '../src/lib/events/set-event-primary-post.js';
import { chunked, runPocScript } from './event-groups-poc-db.js';
import { readSeriesEvents } from './measure-event-group-series-gaps.js';

export const PROMO_PATTERNS: Record<string, RegExp> = {
  'buy 1 get 1': /\bbuy\s*(1|one)\s*(get|free)\s*(1|one)\b|\bb1g1\b|\bbeli\s*1\s*gratis\s*1\b/i,
};

/** The offer patterns plus one case-insensitive substring pattern per brand term, the brands first so a branded offer is listed under its brand. */
export function promoPatterns(brands: string[]): Record<string, RegExp> {
  const escaped = (term: string) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { ...Object.fromEntries(brands.map((term) => [term, new RegExp(escaped(term), 'i')])), ...PROMO_PATTERNS };
}

export async function searchPromos(executor: DbExecutor, patterns: Record<string, RegExp> = PROMO_PATTERNS) {
  const list = await readSeriesEvents(executor);
  const found = list.flatMap((event) => {
    const term = Object.keys(patterns).find((name) => patterns[name].test(`${event.name}\n${event.core ?? ''}`));
    return term ? [{ term, event }] : [];
  });
  const handles = new Map<string, string>();
  for (const part of chunked([...new Set(found.flatMap(({ event }) => (event.accountId ? [event.accountId] : [])))])) {
    const rows = await executor.select({ id: socialMediaAccountProfiles.id, username: socialMediaAccountProfiles.username }).from(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, part));
    for (const row of rows) handles.set(row.id, row.username);
  }
  return found.map(({ term, event }) => ({
    term,
    id: event.id,
    name: event.name,
    core: event.core ?? null,
    account: event.accountId ? (handles.get(event.accountId) ?? null) : null,
    place: event.place,
    start: event.start,
    stub: event.stub,
    url: event.url,
    key: event.key,
  }));
}

if (require.main === module) {
  const directory = process.argv[2];
  if (!directory || path.basename(path.resolve(directory)) !== 'private') {
    console.error('usage: search-event-group-promos.ts <directory named private/>');
    process.exit(2);
  }
  void runPocScript('search-event-group-promos', async (executor) => {
    const patterns = promoPatterns(process.argv.slice(3));
    const rows = await searchPromos(executor, patterns);
    fs.writeFileSync(path.join(directory, 'promo-search.json'), JSON.stringify(rows, null, 1));
    for (const term of Object.keys(patterns)) {
      const of = rows.filter((row) => row.term === term);
      console.log(`${term}: events ${of.length}, accounts ${new Set(of.map((r) => r.account)).size}, places ${new Set(of.map((r) => r.place)).size}, stubs ${of.filter((r) => r.stub).length}`);
    }
  });
}
