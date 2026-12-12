// POC (Story 11.8): scores private/merge-v2-runs.jsonl (merge-call-v2.ts, arms S and X). Writes out/merge-v2-summary.json (aggregates only: no captions, names or post ids).
//   node merge-v2-analyze.mjs [--detail] [--runs private/merge-v2-runs.jsonl]
//   (a) locations : arm S (and X) against arm L and arm M run 1 of private/merge-runs.jsonl, per string (same metrics as merge-analyze.mjs)
//   (b) options   : arm S against the tier baseline tier-call-runs-C.jsonl via decideTiers (same emit decision, same amounts); arm M run 1 beside it
//   (c) calls     : average prompt/output tokens, finish reasons, parse failures, cap hits (outputTokens >= 0.99 * maxOutputTokens or finish MAX_TOKENS)
//   (d) arm X     : per event coreEventName and activityType counts, events missing from the answer, locations answered
//   (e) stability : run 2 against run 1 (identical locations, same emit decision, same normalised coreEventName)
// With --detail only short generic post ids (S01, ...) and counts are printed, never a caption or a name.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { decideTiers } from './tier-options.mjs';

const NL = String.fromCharCode(10);
const detail = process.argv.includes('--detail');
const ri = process.argv.indexOf('--runs');
const RUNS = ri > 0 ? process.argv[ri + 1] : 'private/merge-v2-runs.jsonl';
const read = (f) => readFileSync(f, 'utf8').trim().split(NL).filter(Boolean).map((l) => JSON.parse(l));

if (!existsSync(RUNS) || !readFileSync(RUNS, 'utf8').trim()) {
  console.log(`no results yet: ${RUNS} is missing or empty. Run merge-call-v2.ts (arm S and/or X, without --dry-run) first; nothing to analyse.`);
  process.exit(0);
}
const rows = read(RUNS);
const ok = rows.filter((r) => r.ok);
const good = ok.filter((r) => r.parsedOk && r.finish === 'STOP');
if (!ok.length) {
  console.log(`${RUNS} holds ${rows.length} line(s) but no ok result (all failed attempts); nothing to analyse.`);
  process.exit(0);
}
const optional = (f) => (existsSync(f) ? read(f) : (console.log(`note: ${f} not found, the comparisons that need it are skipped`), []));
const old = optional('private/merge-runs.jsonl').filter((r) => r.ok && r.parsedOk && r.finish === 'STOP');
const sampleRows = optional('private/sample.jsonl');
const baseC = new Map(optional('private/tier-call-runs-C.jsonl').filter((r) => r.ok && r.run === 1 && r.parsedOk && r.finish === 'STOP').map((r) => [r.id, r]));

const sum = (a) => a.reduce((x, y) => x + y, 0);
const avg = (a) => (a.length ? Math.round(sum(a) / a.length) : 0);
const flat = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const key = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const locOf = (r) => (r.arm === 'L' ? (Array.isArray(r.result) ? r.result : []) : (Array.isArray(r.result?.locations) ? r.result.locations : []));
const kwKey = (a) => JSON.stringify([(a.locationKeywords ?? []).map(flat), flat(a.countryCode)]);
const byIdRun = (rs, arm, run) => new Map(rs.filter((r) => r.arm === arm && r.run === run).map((r) => [r.id, r]));
const namesOfPost = new Map(sampleRows.map((r) => {
  let v = r.event_names; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = []; } }
  return [r.sampleId, Array.isArray(v) ? v.map(String) : []];
}));

const out = { notes: 'aggregates only', runsFile: RUNS, models: [...new Set(rows.map((r) => r.model).filter(Boolean))], calls: { lines: rows.length, ok: ok.length, failedAttempts: rows.filter((r) => !r.ok).length, byArm: {} }, location: {}, options: {}, armX: {}, stability: {} };

// ---- (c) calls
for (const arm of ['S', 'X']) {
  const all = ok.filter((r) => r.arm === arm); if (!all.length) continue;
  const finish = {}; for (const r of all) finish[r.finish ?? 'null'] = (finish[r.finish ?? 'null'] ?? 0) + 1;
  const cap = all.filter((r) => r.finish === 'MAX_TOKENS' || (r.maxOutputTokens && (r.usage?.outputTokens ?? 0) >= 0.99 * r.maxOutputTokens));
  const g = all.filter((r) => r.parsedOk);
  out.calls.byArm[arm] = {
    okCalls: all.length, failedAttempts: rows.filter((r) => !r.ok && r.arm === arm).length, parseFailures: all.filter((r) => !r.parsedOk).length, notStopOrBadJson: all.filter((r) => !r.parsedOk || r.finish !== 'STOP').length,
    capHits: cap.length, finishReasons: finish, promptAvg: avg(g.map((r) => r.usage?.promptTokens ?? 0)), outputAvg: avg(g.map((r) => r.usage?.outputTokens ?? 0)), thinkingAvg: avg(g.map((r) => r.usage?.thinkingTokens ?? 0)),
    secondsAvg: +(sum(g.map((r) => r.ms)) / Math.max(1, g.length) / 1000).toFixed(1),
  };
  if (detail && cap.length) console.log(`cap hits, arm ${arm}:`, cap.map((r) => `${r.id}#${r.run}`));
}
// reference calls of the old arms, for the token comparison on the same posts
for (const arm of ['L', 'M']) {
  const rs = old.filter((r) => r.arm === arm && r.run === 1 && good.some((g) => g.arm === 'S' && g.id === r.id));
  if (rs.length) out.calls.byArm[`${arm} (merge-runs.jsonl, same posts as S)`] = { calls: rs.length, promptAvg: avg(rs.map((r) => r.usage?.promptTokens ?? 0)), outputAvg: avg(rs.map((r) => r.usage?.outputTokens ?? 0)) };
}

// ---- (a) locations: reference arm (L or M of merge-runs.jsonl) against a v2 arm, per string
function compareLoc(refMap, candMap) {
  let postsCompared = 0, strings = 0, answeredRef = 0, answeredCand = 0, refNotCand = 0, both = 0, same = 0, sameFirst = 0, sameCountry = 0; const diffs = [];
  for (const [id, ref] of refMap) {
    const cand = candMap.get(id); if (!cand) continue; postsCompared++;
    const rm = new Map(locOf(ref).map((a) => [a.id, a])), cm = new Map(locOf(cand).map((a) => [a.id, a]));
    for (let i = 0; i < ref.locStrings; i++) {
      const a = rm.get(`s${i}`), b = cm.get(`s${i}`); strings++;
      const ak = (a?.locationKeywords ?? []).length > 0, bk = (b?.locationKeywords ?? []).length > 0;
      if (ak) answeredRef++; if (bk) answeredCand++; if (ak && !bk) refNotCand++;
      if (ak && bk) {
        both++;
        if (kwKey(a) === kwKey(b)) same++; else if (detail && diffs.length < 8) diffs.push(`${id} s${i}`);
        if (flat(a.locationKeywords[0]) === flat(b.locationKeywords[0])) sameFirst++;
        if (flat(a.countryCode) === flat(b.countryCode)) sameCountry++;
      }
    }
  }
  return { postsCompared, strings, answeredByReference: answeredRef, answeredByV2: answeredCand, answeredByReferenceNotByV2: refNotCand, bothAnswered: both, identicalKeywordsAndCountry: same, sameMostSpecificKeyword: sameFirst, sameCountry, differingStrings: detail ? diffs : undefined };
}
const L1 = byIdRun(old, 'L', 1), M1 = byIdRun(old, 'M', 1);
const S1 = byIdRun(good, 'S', 1), X1 = byIdRun(good, 'X', 1);
for (const [name, cand] of [['S', S1], ['X', X1]]) {
  if (!cand.size) continue;
  out.location[`${name}_vs_L`] = compareLoc(L1, cand);
  out.location[`${name}_vs_M_run1`] = compareLoc(M1, cand);
}
if (detail) console.log('location differing strings (post id, string id):', JSON.stringify(Object.fromEntries(Object.entries(out.location).map(([k, v]) => [k, v.differingStrings]))));

// ---- (b) options: arm S (and old arm M) against the baseline tier call C
const amountsSig = (d) => JSON.stringify([...d.amounts].sort((a, b) => a - b));
function compareOptions(candMap) {
  let n = 0, sameDecision = 0, sameAmounts = 0, bEmit = 0, cEmit = 0, baseOptions = 0, candOptions = 0; const diffs = [];
  for (const [id, c] of candMap) {
    const b = baseC.get(id); if (!b) continue; n++;
    const co = c.result?.options ?? [], bo = b.options ?? [];
    const bd = decideTiers(bo), cd = decideTiers(co);
    baseOptions += bo.length; candOptions += co.length;
    if (bd.emit) bEmit++; if (cd.emit) cEmit++;
    if (bd.emit === cd.emit) sameDecision++;
    if (bd.emit === cd.emit && amountsSig(bd) === amountsSig(cd)) sameAmounts++; else if (detail && diffs.length < 10) diffs.push(`${id} baselineEmit=${bd.emit} v2Emit=${cd.emit}`);
  }
  return { postsCompared: n, sameEmitDecision: sameDecision, sameAmountsAndDecision: sameAmounts, baselineEmits: bEmit, candidateEmits: cEmit, baselineOptionCount: baseOptions, candidateOptionCount: candOptions, differing: detail ? diffs : undefined };
}
if (S1.size) {
  out.options.S_vs_baselineC = compareOptions(S1);
  const mOnS = new Map([...M1].filter(([id]) => S1.has(id)));
  if (mOnS.size) out.options.M_vs_baselineC_sameSelection = compareOptions(mOnS);
  if (detail) console.log('option differences:', JSON.stringify(out.options.S_vs_baselineC.differing));
}

// ---- event naming of arm S (single event): counts
if (S1.size) {
  const act = {}; let emptyName = 0, sameAsEventName = 0;
  for (const [id, s] of S1) {
    const a = s.result?.activityType ?? 'MISSING'; act[a] = (act[a] ?? 0) + 1;
    const c = s.result?.coreEventName; if (!String(c ?? '').trim()) emptyName++;
    const nm = namesOfPost.get(id)?.[0]; if (nm && key(c) === key(nm)) sameAsEventName++;
  }
  out.armS = { posts: S1.size, activityType: act, emptyCoreEventName: emptyName, coreEventNameEqualsEventName: sameAsEventName };
}

// ---- (d) arm X
if (X1.size) {
  const act = {}; let events = 0, answered = 0, missing = 0, unknownEvent = 0, duplicates = 0, emptyName = 0, sameAsName = 0, postsCountDiffers = 0; const differs = [];
  for (const [id, x] of X1) {
    const names = namesOfPost.get(id) ?? [];
    const ents = Array.isArray(x.result?.events) ? x.result.events : [];
    events += names.length; answered += ents.length;
    const seen = new Set();
    for (const e of ents) {
      if (!names.includes(e.event)) unknownEvent++;
      if (seen.has(e.event)) duplicates++; seen.add(e.event);
      act[e.activityType ?? 'MISSING'] = (act[e.activityType ?? 'MISSING'] ?? 0) + 1;
      if (!String(e.coreEventName ?? '').trim()) emptyName++;
      if (key(e.coreEventName) === key(e.event)) sameAsName++;
    }
    missing += names.filter((n) => !seen.has(n)).length;
    if (ents.length !== names.length) { postsCountDiffers++; differs.push(`${id} post=${names.length} answer=${ents.length}`); }
  }
  let strings = 0, ans = 0;
  for (const x of X1.values()) { const m = new Map(locOf(x).map((a) => [a.id, a])); for (let i = 0; i < x.locStrings; i++) { strings++; if ((m.get(`s${i}`)?.locationKeywords ?? []).length) ans++; } }
  out.armX = { posts: X1.size, eventsOfPosts: events, eventsInAnswers: answered, eventsMissingInAnswer: missing, unknownEventValues: unknownEvent, duplicateEvents: duplicates, activityType: act, emptyCoreEventName: emptyName, coreEventNameEqualsEventName: sameAsName, postsWhereEventCountDiffers: postsCountDiffers, locationStrings: strings, locationStringsAnswered: ans };
  if (detail) console.log('multi-event posts where the answer has another event count:', differs);
}

// ---- (e) stability: run 2 against run 1
function stability(arm) {
  const r1 = byIdRun(good, arm, 1), r2 = byIdRun(good, arm, 2);
  let posts = 0, locIdent = 0, emitSame = 0, coreSame = 0, actSame = 0, allSame = 0;
  for (const [id, b] of r2) {
    const a = r1.get(id); if (!a) continue; posts++;
    const am = new Map(locOf(a).map((x) => [x.id, x])), bm = new Map(locOf(b).map((x) => [x.id, x]));
    let li = true; for (let i = 0; i < a.locStrings; i++) { const x = am.get(`s${i}`), y = bm.get(`s${i}`); if (!(x && y && kwKey(x) === kwKey(y))) li = false; }
    if (li) locIdent++;
    let es = true, cs, as;
    if (arm === 'S') {
      es = decideTiers(a.result?.options ?? []).emit === decideTiers(b.result?.options ?? []).emit; if (es) emitSame++;
      cs = key(a.result?.coreEventName) === key(b.result?.coreEventName); as = a.result?.activityType === b.result?.activityType;
    } else {
      const f = (r) => new Map((r.result?.events ?? []).map((e) => [e.event, e]));
      const ea = f(a), eb = f(b);
      cs = ea.size === eb.size && [...ea].every(([k, e]) => eb.has(k) && key(eb.get(k).coreEventName) === key(e.coreEventName));
      as = ea.size === eb.size && [...ea].every(([k, e]) => eb.has(k) && eb.get(k).activityType === e.activityType);
    }
    if (cs) coreSame++; if (as) actSame++;
    if (li && es && cs && as) allSame++;
  }
  return posts ? { posts, identicalLocations: locIdent, ...(arm === 'S' ? { sameEmitDecision: emitSame } : {}), sameNormalisedCoreEventName: coreSame, sameActivityType: actSame, everythingIdentical: allSame } : null;
}
for (const arm of ['S', 'X']) { const s = stability(arm); if (s) out.stability[arm] = s; }
if (!Object.keys(out.stability).length) out.stability = 'no run 2 in the file';

mkdirSync('out', { recursive: true }); writeFileSync('out/merge-v2-summary.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
