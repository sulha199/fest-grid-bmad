// Analysis of the v3 second-call replay (registrationAudience, tier kind VARIANT, VENDOR/SPONSOR audiences, unpriced variants).
// Reads private/merge-v3-runs.jsonl (new sets), private/merge-v3-regress-runs.jsonl (old sets) and private/merge-v2-runs.jsonl (baseline). Aggregates only on stdout.
//   node merge-v3-analyze.mjs
import { readFileSync, existsSync } from 'node:fs';
const L = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const latest = (rows, arm) => { const m = new Map(); for (const j of rows) if (j.ok && j.arm === arm && j.parsedOk) m.set(j.id, j); return m; };
const gold = JSON.parse(readFileSync('private/v3-gold.json', 'utf8'));
const v3 = L('private/merge-v3-runs.jsonl'), reg = L('private/merge-v3-regress-runs.jsonl'), v2 = L('private/merge-v2-runs.jsonl');
const S3 = latest(v3, 'S'), X3 = latest(v3, 'X');
console.log(`new sets: S ok ${S3.size}, X ok ${X3.size}; failures: ${v3.filter((j) => !j.ok && !j.willRetry).length}; truncated/cap: ${v3.filter((j) => j.ok && j.finish !== 'STOP').length}`);

// 1. registrationAudience against gold
const preds = new Map();
for (const [id, j] of S3) preds.set(id, j.result.registrationAudience);
for (const [id, j] of X3) preds.set(id, j.result.events?.map((e) => e.registrationAudience).join('+')); // multi-event post: one value per event
const conf = {}; let exact = 0, tot = 0, unsureOk = 0, unsureN = 0;
const bySet = {};
for (const [id, g] of Object.entries(gold.reg)) {
  const p = preds.get(id); if (!p) continue;
  const first = String(p).split('+')[0];
  const set = id[0]; bySet[set] ??= { n: 0, ok: 0 };
  if (g.endsWith('?')) { unsureN++; if (first === 'MIXED' || first === 'PUBLIC') unsureOk++; continue; }
  tot++; bySet[set].n++; conf[`${g}->${first}`] = (conf[`${g}->${first}`] || 0) + 1;
  if (first === g) { exact++; bySet[set].ok++; }
}
console.log(`\nregistrationAudience (confident gold): exact ${exact}/${tot}`, bySet);
console.log('confusion gold->predicted:', conf);
console.log(`unsure (public event + sponsorship footer, MIXED or PUBLIC accepted): ${unsureOk}/${unsureN} in {MIXED, PUBLIC}; predicted: ${Object.entries(gold.reg).filter(([, g]) => g.endsWith('?')).map(([id]) => preds.get(id)).join(', ')}`);
const vendGold = Object.entries(gold.reg).filter(([, g]) => g === 'VENDOR'), pubGold = Object.entries(gold.reg).filter(([, g]) => g === 'PUBLIC');
console.log(`VENDOR recall ${vendGold.filter(([id]) => String(preds.get(id)).startsWith('VENDOR')).length}/${vendGold.filter(([id]) => preds.has(id)).length}; PUBLIC posts wrongly non-PUBLIC ${pubGold.filter(([id]) => preds.has(id) && !String(preds.get(id)).startsWith('PUBLIC')).length}/${pubGold.filter(([id]) => preds.has(id)).length}`);

// 2. tiers on the run posts
const opts = (id) => S3.get(id)?.result.options ?? [];
const variants = (id) => opts(id).filter((o) => o.kind === 'VARIANT').length;
const line = (ids) => ids.filter((id) => S3.has(id)).map((id) => `${id}:${opts(id).length}o/${variants(id)}V/${opts(id).filter((o) => o.price).length}p`).join(' ');
console.log(`\nrun posts, options/VARIANT/priced per post. positives (need >=2 VARIANT): ${line(gold.tiersPositive)}`);
console.log(`positives with >=2 VARIANT: ${gold.tiersPositive.filter((id) => variants(id) >= 2).length}/${gold.tiersPositive.filter((id) => S3.has(id)).length}`);
console.log(`negatives (single activity; expect <2 VARIANT): ${line(gold.tiersNegative)}; false tier lists ${gold.tiersNegative.filter((id) => variants(id) >= 2).length}/${gold.tiersNegative.filter((id) => S3.has(id)).length}`);
console.log(`unverified: ${line(gold.tiersUnverified)}`);
const all = [...S3.values()].flatMap((j) => j.result.options ?? []);
console.log(`all new-set options ${all.length}: by kind ${JSON.stringify(all.reduce((a, o) => ((a[o.kind] = (a[o.kind] || 0) + 1), a), {}))}; by audience ${JSON.stringify(all.reduce((a, o) => ((a[o.audience] = (a[o.audience] || 0) + 1), a), {}))}; price over 20 chars ${all.filter((o) => (o.price ?? '').length > 20).length}; unpriced ${all.filter((o) => !o.price).length}`);
const vendOpts = [...S3].filter(([id]) => /^V|^M08/.test(id)).map(([id, j]) => [id, (j.result.options ?? []).map((o) => `${o.audience}/${o.kind}${o.price ? '/p' : ''}`)]).filter(([, o]) => o.length);
console.log('options on vendor-call posts:', JSON.stringify(vendOpts));

// 3. regression against v2 on the old sets
const S2 = latest(v2, 'S'), X2 = latest(v2, 'X'), RS = latest(reg, 'S'), RX = latest(reg, 'X');
const nm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const amt = (o) => (o.price ?? '').replace(/[^0-9]/g, '');
let n = 0, emitSame = 0, amtSame = 0, coreSame = 0, actSame = 0, locSame = 0, locN = 0, regPublic = 0, newUnpriced = 0, kindMap = 0;
for (const [id, j] of RS) { const b = S2.get(id); if (!b) continue; n++;
  const a = j.result, c = b.result;
  if ((a.options.length > 0) === (c.options.length > 0)) emitSame++; else if (a.options.length > 0 && c.options.length === 0) newUnpriced++;
  if (JSON.stringify(a.options.map(amt).sort()) === JSON.stringify(c.options.map(amt).sort())) amtSame++;
  if (nm(a.coreEventName) === nm(c.coreEventName)) coreSame++;
  if (a.activityType === c.activityType) actSame++;
  const kw = (r) => new Map(r.locations.map((l) => [l.id, nm(l.locationKeywords?.[0])]));
  const ka = kw(a), kb = kw(c); for (const [k, v] of kb) { locN++; if (ka.get(k) === v) locSame++; }
  if (a.registrationAudience === 'PUBLIC') regPublic++;
}
console.log(`\nREGRESSION arm S, same ${n} posts v3 vs v2: same emit decision ${emitSame}/${n} (new options where v2 had none: ${newUnpriced}); same amounts ${amtSame}/${n}; same normalised core name ${coreSame}/${n}; same activityType ${actSame}/${n}; same first location keyword ${locSame}/${locN}; registrationAudience PUBLIC ${regPublic}/${n}`);
let xn = 0, xmiss = 0, xcore = 0, xact = 0, xreg = 0, xtot = 0;
for (const [id, j] of RX) { const b = X2.get(id); if (!b) continue; xn++;
  const bm = new Map(b.result.events.map((e) => [e.event, e])); xtot += j.result.events.length;
  if (j.result.events.length !== b.result.events.length) xmiss++;
  for (const e of j.result.events) { const o = bm.get(e.event); if (o && nm(o.coreEventName) === nm(e.coreEventName)) xcore++; if (o && o.activityType === e.activityType) xact++; if (e.registrationAudience === 'PUBLIC') xreg++; } }
console.log(`REGRESSION arm X, ${xn} posts (${xtot} events): posts with a different event count ${xmiss}; same core name ${xcore}/${xtot}; same activityType ${xact}/${xtot}; registrationAudience PUBLIC ${xreg}/${xtot}`);
console.log(`tokens: S avg output ${Math.round([...S3.values(), ...RS.values()].reduce((a, j) => a + (j.usage?.outputTokens ?? 0), 0) / Math.max(1, S3.size + RS.size))}; cap hits ${[...v3, ...reg].filter((j) => j.ok && j.finish === 'MAX_TOKENS').length}`);
