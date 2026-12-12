// Analysis of the v4 second-call replay (v3 plus participationMode). Aggregates only; per-post lines use the short post id prefix of the private export.
//   node merge-v4-analyze.mjs
import { readFileSync, existsSync } from 'node:fs';
const L = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const gold = JSON.parse(readFileSync('private/v4-gold.json', 'utf8')).post;
const samp = L('private/v4-x-sample.jsonl'), byId = new Map(samp.map((s) => [s.sampleId, s]));
const runs = L('private/merge-v4-runs.jsonl').filter((j) => j.ok && j.arm === 'X' && j.parsedOk);
// 1. participationMode against the pre-registered post-level gold, per run
const perRun = new Map(); for (const j of runs) { (perRun.get(j.run) ?? perRun.set(j.run, []).get(j.run)).push(j); }
const conf = {}; const wrong = [];
for (const [run, js] of perRun) for (const j of js) { const s = byId.get(j.id); const g = gold[s.pid]; if (!g) continue;
  for (const e of j.result.events) { const k = `${g}->${e.participationMode}`; conf[k] = (conf[k] || 0) + 1; if (e.participationMode !== g) wrong.push(`run${run} ${j.id} ${s.pid} ${e.event.slice(0, 30)}: ${e.participationMode} (gold ${g})`); } }
const tot = Object.values(conf).reduce((a, b) => a + b, 0), ok = Object.entries(conf).filter(([k]) => k.split('->')[0] === k.split('->')[1]).reduce((a, [, v]) => a + v, 0);
console.log(`participationMode vs post-level gold, events over all runs: exact ${ok}/${tot}`); console.log('gold->predicted:', conf);
const byGold = {}; for (const [k, v] of Object.entries(conf)) { const g = k.split('->')[0]; byGold[g] ??= { n: 0, ok: 0 }; byGold[g].n += v; if (k.split('->')[1] === g) byGold[g].ok += v; } console.log('per gold mode:', byGold);
console.log('wrong events (private ids):'); for (const w of wrong.slice(0, 40)) console.log('  ' + w);
// 2. run-to-run stability of participationMode (per event)
let st = 0, stOk = 0; const r1 = new Map(), r2 = new Map();
for (const j of runs) for (const e of j.result.events) (j.run === 1 ? r1 : r2).set(`${j.id}|${e.event}`, e.participationMode);
for (const [k, v] of r1) if (r2.has(k)) { st++; if (r2.get(k) === v) stOk++; } console.log(`\nstability run1 vs run2: ${stOk}/${st} events same participationMode`);
// 3. units of one post agree with each other (needed for a merge rule)
let posts = 0, uni = 0; for (const j of runs.filter((x) => x.run === 1)) { const s = byId.get(j.id); if (!gold[s.pid]) continue; posts++; if (new Set(j.result.events.map((e) => e.participationMode)).size === 1) uni++; }
console.log(`posts whose events all got the same mode (run 1): ${uni}/${posts}`);
// 4. core name sharing inside tier-like posts (do the units get one core name?)
const nm = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
let shared = 0, tl = 0; const rep = [];
for (const j of runs.filter((x) => x.run === 1)) { const s = byId.get(j.id); const g = gold[s.pid]; if (g !== 'move' && g !== 'spend') continue; tl++; const cores = new Set(j.result.events.map((e) => nm(e.coreEventName))); if (cores.size === 1) shared++; else rep.push(`${s.pid}(${g}): ${cores.size} distinct core names / ${j.result.events.length} events`); }
console.log(`move or spend posts where all units share one core name (run 1): ${shared}/${tl}`); for (const r of rep) console.log('  ' + r);
// 5. regression against v3 on the old sets (S and X)
const lat = (rows, arm) => { const m = new Map(); for (const j of rows) if (j.ok && j.arm === arm && j.parsedOk) m.set(j.id, j); return m; };
const v3 = L('private/merge-v3-regress-runs.jsonl'), v4 = L('private/merge-v4-regress-runs.jsonl');
let n = 0, core = 0, act = 0, reg = 0, emit = 0, amt = 0; const S3 = lat(v3, 'S'), S4 = lat(v4, 'S');
for (const [id, a] of S4) { const b = S3.get(id); if (!b) continue; n++; const x = a.result, y = b.result; if (nm(x.coreEventName) === nm(y.coreEventName)) core++; if (x.activityType === y.activityType) act++; if (x.registrationAudience === y.registrationAudience) reg++; if ((x.options.length > 0) === (y.options.length > 0)) emit++; const f = (o) => (o.price ?? '').replace(/[^0-9]/g, ''); if (x.options.map(f).sort().join() === y.options.map(f).sort().join()) amt++; }
console.log(`\nREGRESSION S v4 vs v3 (${n} posts): core name ${core}/${n}, activityType ${act}/${n}, registrationAudience ${reg}/${n}, emit ${emit}/${n}, amounts ${amt}/${n}`);
let xn = 0, xc = 0, xa = 0, xr = 0; const X3 = lat(v3, 'X'), X4 = lat(v4, 'X');
for (const [id, a] of X4) { const b = X3.get(id); if (!b) continue; const bm = new Map(b.result.events.map((e) => [e.event, e])); for (const e of a.result.events) { const o = bm.get(e.event); if (!o) continue; xn++; if (nm(o.coreEventName) === nm(e.coreEventName)) xc++; if (o.activityType === e.activityType) xa++; if (o.registrationAudience === e.registrationAudience) xr++; } }
console.log(`REGRESSION X v4 vs v3 (${xn} events): core name ${xc}/${xn}, activityType ${xa}/${xn}, registrationAudience ${xr}/${xn}`);
// 6. mode distribution on the 59 new posts
const S = L('private/merge-v4-runs.jsonl').filter((j) => j.ok && j.arm === 'S' && j.parsedOk); const dist = {}; for (const j of S) dist[j.result.participationMode] = (dist[j.result.participationMode] || 0) + 1;
console.log(`\nmode distribution on ${S.length} one-event posts (59-post set):`, dist);
console.log(`cap hits ${L('private/merge-v4-runs.jsonl').filter((j) => j.ok && j.finish === 'MAX_TOKENS').length}`);
