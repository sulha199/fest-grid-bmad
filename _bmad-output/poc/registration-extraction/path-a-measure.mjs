// POC (offline, no Gemini, no DB writes): measures "path A" = merge a qualification/supporting-looking sibling event into its origin event in CODE,
// using only the title rule (stage-classifier.mjs v1 keywords), dates, venue and name overlap. Real names stay in private/.
//   node path-a-measure.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { classifyStage } from './stage-classifier.mjs';

const CHILD = new Set(['qualification', 'supporting']);
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['dan', 'di', 'the', 'of', 'and', 'for', 'yang', 'untuk', 'dengan', 'a', 'in', 'with', '2025', '2026', '2027', 'acara', 'event', 'festival', 'workshop', 'talkshow', 'talk', 'show', 'final', 'semi', 'babak', 'day', 'hari', 'ke', 'tahun']);
const words = (s) => new Set(norm(s).split(' ').filter((w) => w.length >= 3 && !STOP.has(w)));
const shares = (a, b) => { const A = words(a), B = words(b); for (const w of A) if (B.has(w)) return true; return false; };
const day = (d) => (d ? Date.parse(String(d).slice(0, 10)) : NaN);
const DAY = 864e5;

// An event here = { name, d0, d1, loc }. Candidate child: its NAME classifies as qualification/supporting. Parent: another event of the same post whose name does not.
function applyRule(events, v) {
  const merged = []; // [childIndex, parentIndex]
  events.forEach((x, i) => {
    if (!CHILD.has(classifyStage(x.name ?? ''))) return;
    const parents = events.map((p, j) => [p, j]).filter(([p, j]) => j !== i && !CHILD.has(classifyStage(p.name ?? '')));
    const ok = parents.filter(([p]) => {
      const slack = v.slackDays * DAY;
      if (!(day(x.d0) >= day(p.d0) - slack && day(x.d1 ?? x.d0) <= day(p.d1 ?? p.d0) + slack)) return false;
      if (v.venue && x.loc && p.loc && norm(x.loc) !== norm(p.loc)) return false;
      if (v.names && !shares(x.name, p.name)) return false;
      return true;
    });
    if (ok.length === 1) merged.push([i, ok[0][1]]);
  });
  return merged;
}
const VARIANTS = {
  'V1 inside parent span, same venue': { slackDays: 0, venue: true, names: false },
  'V2 span +-3 days, same venue': { slackDays: 3, venue: true, names: false },
  'V3 inside parent span, same venue, shared name word': { slackDays: 0, venue: true, names: true },
  'V4 span +-3 days, same venue, shared name word': { slackDays: 3, venue: true, names: true },
};

// ---- M1: hand labels (260 title rows), v1 title rule for the two child kinds
{
  const sample = JSON.parse(readFileSync('private/title-sample.json', 'utf8'));
  const FULL = { E: 'event', Q: 'qualification', S: 'supporting', R: 'registration', U: 'submission', A: 'announcement', P: 'preparation', O: 'other' };
  const labels = Object.fromEntries(readFileSync('private/title-labels.txt', 'utf8').split(/\s+/).filter(Boolean).map((x) => { const m = /^(\d+)([EQSRUAPO])(\?)?$/.exec(x); return [+m[1], FULL[m[2]]]; }));
  const rows = sample.filter((r) => labels[r.i]);
  const out = {};
  for (const kind of ['qualification', 'supporting']) {
    const predicted = rows.filter((r) => classifyStage(r.t) === kind), truth = rows.filter((r) => labels[r.i] === kind);
    const tp = predicted.filter((r) => labels[r.i] === kind).length;
    out[kind] = { labelled: truth.length, predicted: predicted.length, truePositive: tp, precision: +(tp / predicted.length).toFixed(2), recall: +(tp / truth.length).toFixed(2) };
  }
  console.log('M1 hand labels (260 rows, v1 title rule):', JSON.stringify(out));
  console.log('   of the rows the rule calls qualification or supporting, labelled event:', rows.filter((r) => CHILD.has(classifyStage(r.t)) && labels[r.i] === 'event').length, 'of', rows.filter((r) => CHILD.has(classifyStage(r.t))).length);
}

// ---- M2: prod posts that already hold 2+ live events (sibling events of one post)
const prod = readFileSync('private/prod-sibling-events.jsonl', 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const byPost = new Map();
for (const r of prod) {
  const ds = r.sched.filter((s) => s.s).map((s) => s.s).sort(); const xs = r.sched.map((s) => s.x ?? s.s).filter(Boolean).sort();
  const loc = r.sched.map((s) => s.loc).find(Boolean) ?? null;
  const ev = { name: r.event_name, d0: ds[0] ?? null, d1: xs.at(-1) ?? null, loc };
  if (!byPost.has(r.post_id)) byPost.set(r.post_id, []);
  byPost.get(r.post_id).push(ev);
}
const posts = [...byPost.values()];
console.log(`\nM2 prod: ${posts.length} posts with 2+ live events, ${prod.length} events`);
const childEvents = posts.flat().filter((e) => CHILD.has(classifyStage(e.name ?? '')));
console.log(`   events whose NAME the title rule calls qualification or supporting: ${childEvents.length}`);
const firings = {};
const sample = [];
for (const [name, v] of Object.entries(VARIANTS)) {
  let fires = 0, postsHit = 0;
  for (const evs of posts) { const m = applyRule(evs, v); if (m.length) postsHit++; fires += m.length; if (name.startsWith('V2')) for (const [c, p] of m) sample.push(`${evs[c].name}  <-  child of  ->  ${evs[p].name}   [${evs[c].d0}..${evs[c].d1} | ${evs[p].d0}..${evs[p].d1}]`); }
  firings[name] = { merges: fires, posts: postsHit };
}
console.log('   merges the rule would make:', JSON.stringify(firings, null, 1));
writeFileSync('private/path-a-prod-firings-V2.txt', sample.join('\n'));

// ---- M3: model output on the 11 gate posts (A, RC, RC8 raw answers): count after merge against the verified count
const truth = JSON.parse(readFileSync('private/rc-gate-truth.json', 'utf8')).counts;
const files = readdirSync('private/rc-raw').filter((f) => /^[\w-]+-(A|RC|RC8)-\d+-\d+\.json$/.test(f));
console.log(`\nM3 gate-post model answers: ${files.length} raw files`);
for (const [name, v] of Object.entries(VARIANTS)) {
  const t = { n: 0, fires: 0, better: 0, worse: 0, same: 0 }; const per = {};
  for (const f of files) {
    const m = /^(.+)-(A|RC|RC8)-\d+-\d+\.json$/.exec(f); const pid = m[1]; if (!(pid in truth)) continue;
    let j; try { j = JSON.parse(readFileSync('private/rc-raw/' + f, 'utf8')); } catch { continue; }
    if (!Array.isArray(j.events) || !j.events.length) continue;
    const evs = j.events.map((e) => { const ds = (e.schedules ?? []).map((s) => s.eventStartDate).filter(Boolean).sort(); const xs = (e.schedules ?? []).map((s) => s.eventEndDate ?? s.eventStartDate).filter(Boolean).sort(); const l = typeof e.location === 'string' ? e.location : e.location?.name ?? e.location?.address ?? null; return { name: e.eventName, d0: ds[0], d1: xs.at(-1), loc: l }; });
    const merges = applyRule(evs, v); const after = evs.length - new Set(merges.map(([c]) => c)).size;
    t.n++; if (!merges.length) continue; t.fires++;
    const before = Math.abs(evs.length - truth[pid]), aft = Math.abs(after - truth[pid]);
    if (aft < before) t.better++; else if (aft > before) { t.worse++; per[pid] = (per[pid] ?? 0) + 1; } else t.same++;
  }
  console.log(' ', name, JSON.stringify(t), 'worse by post:', JSON.stringify(per));
}
