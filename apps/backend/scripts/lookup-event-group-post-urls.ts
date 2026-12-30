#!/usr/bin/env tsx
/**
 * Epic 13 local POC, step 1: the post URLs of the missed pairs, so the owner can check the gold labels. Reads `posts.id` and
 * `posts.post_url` only. Writes `series-key-miss-urls.json` into the private directory and prints the counts.
 *
 *   DATABASE_URL=<backup_ro url> npx tsx scripts/lookup-event-group-post-urls.ts <private directory of the 12.16 set>
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { readPostUrls, runPocScript } from './event-groups-poc-db.js';

const directory = process.argv[2];
if (!directory || path.basename(path.resolve(directory)) !== 'private') {
  console.error('usage: lookup-event-group-post-urls.ts <directory named private/>');
  process.exit(2);
}

const misses: Record<string, Array<{ events: Array<{ postId: string }> }>> = JSON.parse(fs.readFileSync(path.join(directory, 'series-key-misses.json'), 'utf8'));
const ids = [...new Set(Object.values(misses).flatMap((pairs) => pairs.flatMap((pair) => pair.events.map((event) => event.postId))))];

void runPocScript('lookup-event-group-post-urls', async (executor) => {
  const urls = await readPostUrls(executor, ids);
  fs.writeFileSync(path.join(directory, 'series-key-miss-urls.json'), JSON.stringify(Object.fromEntries(urls), null, 1));
  console.log(`posts asked ${ids.length}, URL found ${urls.size}`);
});
