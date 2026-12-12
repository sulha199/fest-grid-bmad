// Offline scorer for the "read, then structure" experiment (read-structure.ts). No model call, no network. Short post numbers (#n) only; no ids, names or captions.
//   node read-structure-analyze.mjs [--posts private/rc-gate-posts.json] [--gate private/rc-gate-runs.jsonl] [--out out/read-structure-summary.json] [--detail]
// Compares, on the gate posts: A (production), RC (stored gate runs), the call-1 event list ("READ"), and the final structured answer of V1 (call 1 decides the
// events) and V2 (call 2 decides the grouping from the text). Reference per post = most frequent A event count (tie: stored), second view = stored count.
// "lost" = share of calls with fewer events than the reference, averaged with equal weight over the posts whose reference is 2 events or more.
// Date check (information loss): dates that at least half of the OK A calls of a post agree on = consensus; coverage = share of those present in a call;
// novel = share of a call's dates that no A or RC call of that post ever produced.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
const a = process.argv.slice(2); const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const posts = JSON.parse(readFileSync(arg('--posts', 'private/rc-gate-posts.json'), 'utf8'));
const gateFile = arg('--gate', 'private/rc-gate-runs.jsonl'), outFile = arg('--out', 'out/read-structure-summary.json'), detail = a.includes('--detail');
const rd = (f) => (existsSync(f) ? readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const gate = rd(gateFile).filter((l) => l.ok && posts.includes(l.pid) && (l.arm === 'A' || l.arm === 'RC'));
const read = rd('private/rs-read-runs.jsonl').filter((l) => posts.includes(l.pid));
const V = { V1: rd('private/rs-V1-runs.jsonl').filter((l) => posts.includes(l.pid)), V2: rd('private/rs-V2-runs.jsonl').filter((l) => posts.includes(l.pid)) };
const models = [...new Set([...read, ...V.V1, ...V.V2].map((l) => l.model))];
const stored = {}, ref = {};
for (const pid of posts) {
  const A = gate.filter((l) => l.pid === pid && l.arm === 'A');
  stored[pid] = (A[0] ?? gate.find((l) => l.pid === pid))?.storedEvents ?? null;
  const f = new Map(); for (const l of A) f.set(l.events, (f.get(l.events) ?? 0) + 1);
  const s = [...f.entries()].sort((p, q) => q[1] - p[1]);
  ref[pid] = s.length === 0 ? stored[pid] : s.length > 1 && s[0][1] === s[1][1] ? stored[pid] : s[0][0];
}
const dist = (xs) => { const m = new Map(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m.entries()].sort((p, q) => p[0] - q[0]).map(([k, v]) => `${k}x${v}`).join(' ') || '-'; };
const avg = (xs) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

// ---- call 1
const rOk = read.filter((l) => l.ok);
console.log(`models ${models.join(', ')}`);
console.log(`\n== call 1 (read): requests ${read.length}, OK ${rOk.length}, cap hits ${read.filter((l) => l.capHit).length}, parse errors ${read.filter((l) => l.parseError).length}; average ${avg(rOk.map((l) => l.promptTokens))} prompt and ${avg(rOk.map((l) => l.outputTokens))} output tokens (A extraction: ${avg(gate.filter((l) => l.arm === 'A').map((l) => l.promptTokens))} and ${avg(gate.filter((l) => l.arm === 'A').map((l) => l.outputTokens))})`);
const chars = rOk.flatMap((l) => l.slideChars ?? []);
console.log(`slide text: ${chars.length} slides, average ${avg(chars)} chars, longest ${Math.max(0, ...chars)}; slides ended with "(more text omitted)": ${rOk.reduce((s, l) => s + (l.omittedMarkers ?? 0), 0)}; calls whose slide count differs from the images sent: ${rOk.filter((l) => l.slidesReturned !== l.imagesSent).length}/${rOk.length}`);

// ---- per post table
const rows = [];
posts.forEach((pid, i) => {
  rows.push({
    post: detail ? pid : `#${i + 1}`, stored: stored[pid], ref: ref[pid],
    A: dist(gate.filter((l) => l.pid === pid && l.arm === 'A').map((l) => l.events)),
    RC: dist(gate.filter((l) => l.pid === pid && l.arm === 'RC').map((l) => l.events)),
    call1_list: dist(rOk.filter((l) => l.pid === pid).map((l) => l.eventsListed)),
    V1: dist(V.V1.filter((l) => l.pid === pid && l.ok).map((l) => l.events)),
    V2: dist(V.V2.filter((l) => l.pid === pid && l.ok).map((l) => l.events)),
  });
});
console.log('\nEvent counts per post (value x calls):'); console.table(rows);

// ---- pooled lost/extra
const multi = (R) => posts.filter((p) => R[p] >= 2);
const pooled = (calls, R, f) => {
  const per = multi(R).map((p) => { const xs = calls.filter((l) => l.pid === p).map((l) => l.n); return xs.length ? xs.filter(f(p, R)).length / xs.length : null; }).filter((x) => x !== null);
  return per.length ? +(per.reduce((s, x) => s + x, 0) / per.length).toFixed(3) : null;
};
const sets = {
  'A (production)': gate.filter((l) => l.arm === 'A').map((l) => ({ pid: l.pid, n: l.events })),
  'RC (six stage values)': gate.filter((l) => l.arm === 'RC').map((l) => ({ pid: l.pid, n: l.events })),
  'call 1 event list': rOk.map((l) => ({ pid: l.pid, n: l.eventsListed })),
  'V1 final (call 1 decides events)': V.V1.filter((l) => l.ok).map((l) => ({ pid: l.pid, n: l.events })),
  'V2 final (call 2 decides grouping)': V.V2.filter((l) => l.ok).map((l) => ({ pid: l.pid, n: l.events })),
};
const summary = { generated: new Date().toISOString().slice(0, 10), models, rows: [], dates: {} };
const out = [];
for (const [name, calls] of Object.entries(sets)) {
  const row = {
    arm: name, calls: calls.length,
    lost_vs_A_mode: pooled(calls, ref, (p, R) => (n) => n < R[p]),
    lost_vs_stored: pooled(calls, stored, (p, R) => (n) => n < R[p]),
    extra_vs_A_mode: pooled(calls, ref, (p, R) => (n) => n > R[p]),
    equals_stored: (() => { const xs = calls.filter((c) => stored[c.pid] >= 2); return xs.length ? `${xs.filter((c) => c.n === stored[c.pid]).length}/${xs.length}` : '-'; })(),
    zero_events: calls.filter((c) => c.n === 0).length,
  };
  out.push(row); summary.rows.push(row);
}
console.log('\nPooled over posts whose reference is 2 events or more (equal weight per post):'); console.table(out);
for (const [name, L] of Object.entries(V)) {
  const ok = L.filter((l) => l.ok);
  console.log(`${name} call 2: requests ${L.length}, OK ${ok.length}, cap hits ${L.filter((l) => l.capHit).length}, parse errors ${L.filter((l) => l.parseError).length}, zero-event answers ${ok.filter((l) => l.events === 0).length}; average ${avg(ok.map((l) => l.promptTokens))} prompt and ${avg(ok.map((l) => l.outputTokens))} output tokens; stage on every row ${ok.filter((l) => l.stageOnAll && l.stageValid === l.stageRows).length}/${ok.length}`);
}

// ---- dates
const datesOf = (file) => { try { const j = JSON.parse(readFileSync(file, 'utf8')); return new Set((j.events ?? []).flatMap((e) => (e.schedules ?? []).map((s) => s.eventStartDate).filter(Boolean))); } catch { return null; } };
const gateDates = (pid, arm) => gate.filter((l) => l.pid === pid && l.arm === arm).map((l) => datesOf(`private/rc-raw/${pid}-${l.arm}-${l.run}-${l.attempt}.json`)).filter(Boolean);
const dateRows = [];
for (const [name, L] of [['RC', null], ['V1', V.V1], ['V2', V.V2]]) {
  let cov = [], novel = [];
  for (const pid of posts) {
    const aSets = gateDates(pid, 'A'); if (aSets.length < 2) continue;
    const cnt = new Map(); for (const s of aSets) for (const d of s) cnt.set(d, (cnt.get(d) ?? 0) + 1);
    const consensus = [...cnt.entries()].filter(([, v]) => v >= aSets.length / 2).map(([d]) => d);
    const known = new Set([...cnt.keys(), ...gateDates(pid, 'RC').flatMap((s) => [...s])]);
    const sets2 = name === 'RC' ? gateDates(pid, 'RC') : L.filter((l) => l.pid === pid && l.ok).map((l) => datesOf(`private/rs-${name}-raw/${pid}-${l.run}-${l.attempt}.json`)).filter(Boolean);
    for (const s of sets2) {
      if (consensus.length) cov.push(consensus.filter((d) => s.has(d)).length / consensus.length);
      if (s.size && name !== 'RC') novel.push([...s].filter((d) => !known.has(d)).length / s.size);
    }
  }
  const m = (xs) => (xs.length ? +(xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(3) : null);
  dateRows.push({ arm: name, calls: cov.length, consensus_date_coverage: m(cov), novel_date_share: name === 'RC' ? '-' : m(novel) });
}
console.log('\nDates (A consensus = dates at least half of the A calls of a post produce):'); console.table(dateRows);
summary.dates = dateRows;
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, JSON.stringify(summary, null, 2));
console.log(`written ${outFile}`);
