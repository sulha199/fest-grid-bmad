// Analysis of the blind gate for the second call v4 (see blind-gate-plan.md for the pre-registered criteria). Aggregates only; per-item lines use the short sample ids
// (L01, R05, F14 ...) of the gitignored sets in private/.
//   node blind-gate-analyze.mjs                 scores the real posts (S arm) and the fictional multi-event posts (X arm) from private/blind-v4-S-runs.jsonl and blind-v4-X-runs.jsonl
//   node blind-gate-analyze.mjs --gold-modes    X arm only, offline: feeds the GOLD modes into the merge code to test the code rule alone (no model, no quota)
import { readFileSync, existsSync } from 'node:fs';
const L = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const J = (f) => JSON.parse(readFileSync(f, 'utf8'));
const goldModesOnly = process.argv.includes('--gold-modes');
const nm = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const HIDE = new Set(['RACE_PACK_COLLECTION', 'TECHNICAL_MEETING', 'AWARDING', 'REGISTRATION', 'ANNOUNCEMENT']);
const fails = [];
const say = (s) => console.log(s);

// ------------------------------------------------------------------ S arm: real, never used posts
const gold = existsSync('private/blind-gold.json') ? J('private/blind-gold.json') : null;
const sRuns = L('private/blind-v4-S-runs.jsonl').filter((j) => j.ok && j.arm === 'S' && j.parsedOk);
if (gold && sRuns.length && !goldModesOnly) {
  const byRun = new Map();
  for (const j of sRuns) (byRun.get(j.run) ?? byRun.set(j.run, new Map()).get(j.run)).set(j.id, j.result);
  say(`== S arm (real posts): runs ${[...byRun.keys()].join(',')}; items per run ${[...byRun.values()].map((m) => m.size).join(',')} ==`);
  const hardWrong = [], hideWrong = [], trapWrong = [];
  for (const [run, m] of byRun) {
    let strict = 0, lenient = 0, n = 0; const conf = {};
    for (const [id, r] of m) {
      const g = gold.mode[id]; const pm = r.participationMode;
      if (g && !g.unsure) { n++; if (pm === g.m) strict++; if (pm === g.m || g.alt.includes(pm)) lenient++; const k = `${g.m}->${pm}`; conf[k] = (conf[k] || 0) + 1; }
      if (gold.hardCompete.includes(id) && (pm === 'move' || pm === 'spend')) hardWrong.push(`run${run} ${id}: ${pm}`);
      const isHide = HIDE.has(r.activityType);
      if (isHide && !gold.hideType[id]) { hideWrong.push(`run${run} ${id}: ${r.activityType}${gold.traps.includes(id) ? ' (trap)' : ''}`); if (gold.traps.includes(id)) trapWrong.push(id); }
    }
    say(`run ${run}: mode strict ${strict}/${n}, lenient ${lenient}/${n}`);
    const wrongPairs = Object.entries(conf).filter(([k]) => k.split('->')[0] !== k.split('->')[1]).map(([k, v]) => `${k}:${v}`).join(' ');
    say(`   confusions (gold->predicted): ${wrongPairs || 'none'}`);
    let tp = 0, fn = 0, act = 0, actN = 0; const missed = [];
    for (const [id, a] of Object.entries(gold.hideType)) { if (!a || !m.has(id)) continue; const t = m.get(id).activityType; if (HIDE.has(t)) tp++; else { fn++; missed.push(`${id}:${t}`); } actN++; if (gold.activity[id].includes(t)) act++; }
    say(`   logistics events: hide-type recognised ${tp}/${tp + fn}, exact activityType ${act}/${actN}${missed.length ? '; missed ' + missed.join(' ') : ''}`);
    // tiers
    let tOk = 0, tN = 0; const tBad = [];
    for (const [id, e] of Object.entries(gold.tiers)) { if (e === 'unsure' || !m.has(id)) continue; const v = (m.get(id).options || []).filter((o) => o.kind === 'VARIANT').length; tN++; const ok = e === 'variants' ? v >= 2 : v <= 1; if (ok) tOk++; else tBad.push(`${id}(${e},${v})`); }
    say(`   tier list on run posts: ${tOk}/${tN} as expected${tBad.length ? '; off ' + tBad.join(' ') : ''}`);
  }
  // stability between runs
  const r1 = byRun.get(1), r2 = byRun.get(2);
  if (r1 && r2) { let n = 0, c = 0, a = 0, md = 0; for (const [id, x] of r1) { const y = r2.get(id); if (!y) continue; n++; if (nm(x.coreEventName) === nm(y.coreEventName)) c++; if (x.activityType === y.activityType) a++; if (x.participationMode === y.participationMode) md++; }
    say(`stability run1 vs run2 (${n} items): core name ${c}/${n}, activityType ${a}/${n}, participationMode ${md}/${n}`); }
  say(`GUARD 1 (a compete post read as move or spend, any run): ${hardWrong.length} ${hardWrong.length ? hardWrong.join('; ') : ''}`);
  say(`GUARD 2 (a non-logistics post read as a hideable activity type, any run, worst case that an anchor exists): ${hideWrong.length} ${hideWrong.length ? hideWrong.join('; ') : ''}`);
  if (hardWrong.length) fails.push('GUARD 1'); if (hideWrong.length) fails.push('GUARD 2');
} else if (!goldModesOnly) say('S arm: no runs yet (private/blind-v4-S-runs.jsonl)');

// ------------------------------------------------------------------ X arm: fictional multi-event posts, code rule + model modes
const sg = existsSync('private/blind-synth-gold.json') ? J('private/blind-synth-gold.json') : null;
const xRuns = L('private/blind-v4-X-runs.jsonl').filter((j) => j.ok && j.arm === 'X' && j.parsedOk);
// The merge code rule exactly as 3.7 of the PRD states it, plus the same-place condition under test, plus the age and gender class tokens that the owner's rule needs.
const TOK = [/\b\d{1,3}([.,]\d)? ?(k|km)\b/i, /\blaps?\b|\bputaran\b/i, /half|full|marathon/i, /\bpaket\b|\bpackage\b|\bgold\b|\bsilver\b|\bbronze\b|\bplatinum\b|\bbasic\b|\bpremium\b|\bvip\b|early ?bird|\bregular\b|\breguler\b/i,
  /\b\d+ ?x ?\d+\b/i, /\bputra\b|\bputri\b|\bpria\b|\bwanita\b|\blaki-?laki\b|\bperempuan\b|\bmen\b|\bwomen\b|\bmale\b|\bfemale\b/i, /\b\d{1,2} ?- ?\d{1,2} ?(tahun|th)\b|\busia\b|\bu-?\d{2}\b/i];
const split = (n) => { const i = n.search(/ - |: /); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i).replace(/^( - |: )/, '')]; };
const hasTok = (v) => TOK.some((r) => r.test(v));
function decide(evs, post, usePlace) { // evs: [{name, mode}]
  const parts = evs.map((e) => split(e.name));
  const sameUmb = new Set(parts.map((p) => nm(p[0]))).size === 1 && parts.every((p) => p[1]);
  const tokens = parts.every((p) => hasTok(p[1]));
  const dates = Array.isArray(post.dates) ? new Set(post.dates).size === 1 : true;
  const place = !usePlace || new Set(post.places.map(nm)).size === 1;
  if (!(sameUmb && tokens && dates && place)) return false;
  const never = evs.some((e) => ['enjoy', 'learn', 'other'].includes(e.mode));
  const ms = evs.filter((e) => e.mode === 'move' || e.mode === 'spend').length;
  return !never && ms * 2 >= evs.length && ms > 0;
}
if (sg) {
  const sample = L('private/blind-synth-sample.jsonl'); const byId = new Map(sample.map((s) => [s.sampleId, s]));
  const runsX = new Map(); for (const j of xRuns) (runsX.get(j.run) ?? runsX.set(j.run, new Map()).get(j.run)).set(j.id, j.result.events);
  const sources = goldModesOnly ? new Map([[0, null]]) : runsX;
  say(`\n== X arm (fictional posts): ${goldModesOnly ? 'GOLD modes into the code rule (no model)' : 'runs ' + [...runsX.keys()].join(',')} ==`);
  for (const [run, m] of sources) for (const usePlace of [false, true]) {
    let wrong = [], miss = [], merged = 0, rightMerge = 0, probe = []; let modeOk = 0, modeN = 0;
    for (const [id, post] of Object.entries(sg.posts)) {
      let evs;
      if (goldModesOnly) evs = post.events.map((e) => ({ name: e.name, mode: e.mode }));
      else { const out = m.get(id); if (!out) continue; evs = post.events.map((e) => ({ name: e.name, mode: (out.find((o) => o.event === e.name) || {}).participationMode })); for (let i = 0; i < evs.length; i++) { modeN++; if (evs[i].mode === post.events[i].mode) modeOk++; } }
      const d = decide(evs, post, usePlace);
      if (d) merged++;
      if (post.decision === 'separate' && d) wrong.push(id); else if (post.decision === 'merge' && !d && !post.missOk) miss.push(id); else if (post.decision === 'merge' && d) rightMerge++;
      if (post.decision === 'probe') probe.push(`${id}:${d ? 'merged' : 'separate'}`);
    }
    say(`${goldModesOnly ? 'gold modes' : 'run ' + run}, ${usePlace ? 'WITH' : 'without'} the same-place condition: merged ${merged}; right merges ${rightMerge}; WRONG merges ${wrong.length}${wrong.length ? ' (' + wrong.join(' ') + ')' : ''}; missed ${miss.length}${miss.length ? ' (' + miss.join(' ') + ')' : ''}; probe ${probe.join(' ')}${goldModesOnly ? '' : `; model mode ${modeOk}/${modeN}`}`);
    if (usePlace && wrong.length) fails.push(`GUARD 3 (${goldModesOnly ? 'gold' : 'run ' + run})`);
  }
}
say(`\nGATE RESULT: ${fails.length ? 'FAIL: ' + fails.join(', ') : (xRuns.length || sRuns.length ? 'no guard violated in what was scored' : 'nothing scored yet')}`);
