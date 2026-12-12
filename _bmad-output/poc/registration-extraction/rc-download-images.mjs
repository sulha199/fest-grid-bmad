// POC helper (W2): downloads the cover and slides of the chosen posts into private/img/<pid>-<i>.jpg (the same naming as download-live-images.mjs, which
// is hard-wired to private/live-posts.jsonl). Images are public Instagram CDN files with a signed link that expires about 5 days after the scrape.
// Cover first, then the slides, de-duplicated by file name (a stored slide list can repeat the cover), at most 1 + MAX_SLIDES (5, the production
// MAX_CAROUSEL_IMAGES default). No database, no Gemini call. Prints counts and post ids only, never a link.
//   node rc-download-images.mjs --rows private/rc-live-now.jsonl --posts private/rc-smoke-posts.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith('--') ? [...a, [x.slice(2), all[i + 1]]] : a), []));
if (!args.rows || !args.posts) { console.error('usage: node rc-download-images.mjs --rows <jsonl[,jsonl]> --posts <json array of post ids>'); process.exit(2); }
const MAX_SLIDES = Number(args.slides ?? 5);
const wanted = new Set(JSON.parse(readFileSync(args.posts, 'utf8')));
const rows = args.rows.split(',').flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((r) => wanted.has(r.pid));
mkdirSync('private/img', { recursive: true });
const fileName = (u) => { try { return basename(new URL(u).pathname); } catch { return u; } };
for (const r of rows) {
  let extra = [];
  try { extra = typeof r.addl === 'string' ? JSON.parse(r.addl) : Array.isArray(r.addl) ? r.addl : []; } catch { extra = []; }
  const seen = new Set();
  const urls = [r.image, ...extra].filter(Boolean).filter((u) => (seen.has(fileName(u)) ? false : (seen.add(fileName(u)), true))).slice(0, 1 + MAX_SLIDES);
  let ok = 0, skipped = 0, fail = 0;
  for (const [i, u] of urls.entries()) {
    const file = `private/img/${r.pid}-${i}.jpg`;
    if (existsSync(file)) { skipped++; continue; }
    try {
      const res = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } });
      if (!res.ok) throw new Error(String(res.status));
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
      ok++;
    } catch { fail++; }
  }
  console.log(`${r.pid}: listed ${urls.length}, downloaded ${ok}, already there ${skipped}, failed ${fail}`);
}
const missing = [...wanted].filter((p) => !rows.some((r) => r.pid === p));
if (missing.length) console.log('post ids not found in the rows file:', missing.join(', '));
