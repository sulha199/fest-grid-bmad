// POC (W3): scores private/rc-captions-runs.jsonl (rc-captions.ts: RC main call, text only, fresh set 4) with the highlight composer. OFFLINE, no network.
// Writes out/rc-captions-summary.json: aggregates only (no captions, no composed text, no names). The console prints counts; with --detail also the SHORT
// ids (U07#1) of the wrong runs with the composed kind and the label kind, never any text.
//   node rc-captions-analyze.mjs [--in private/rc-captions-runs.jsonl] [--labels private/labels-set4.json] [--captions private/captions-set4.jsonl]
//                                [--out out/rc-captions-summary.json] [--detail]
//
// Scoring = the definition of ab-highlight-analyze.mjs "captions mode" (the one behind findings 11.17: first look precision 0.86, recall 0.85, counted per run):
//   - one event list per run: isEvent false -> none, else events[]; the composer runs on each EVENT exactly as stored (composeHighlight(e, { caption }));
//   - caption-level presence: has = at least one composed highlight, want = the label has a highlight text (L.hl truthy);
//     tp = has and want, fp = has and not want, fn = not has and want, tn = neither; precision = tp/(tp+fp), recall = tp/(tp+fn)  (kind is NOT part of tp);
//   - kind agreement is reported on its own: every composed highlight of a caption whose label has a kind (L.hk) is compared through KIND_MAP;
//   - runs that hit the output cap, did not parse or did not finish with STOP are reported on their own and left out of the other metrics.
// Added here (not in the earlier analyzer, reported next to it): per-run verdict `kind mismatch` (a tp whose composed kinds do not include the label kind) and a
// strict precision/recall that counts a kind mismatch as a false positive and a miss.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { composeHighlight, ruleTypeOf } from './compose-highlight.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const detail = process.argv.includes('--detail');
const IN = arg('in', 'private/rc-captions-runs.jsonl');
const LABELS = arg('labels', 'private/labels-set4.json');
const CAPTIONS = arg('captions', 'private/captions-set4.jsonl');
const OUT = arg('out', 'out/rc-captions-summary.json');
if (!existsSync(IN)) { console.log(`no runs file at ${IN} (run rc-captions.ts first, or pass --in); nothing to analyze`); process.exit(0); }
const readLines = (f) => readFileSync(f, 'utf8').trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const lines = readLines(IN);
if (!lines.length) { console.log(`runs file ${IN} is empty; nothing to analyze`); process.exit(0); }
if (!existsSync(LABELS)) { console.log(`labels file not found: ${LABELS}`); process.exit(0); }
const labels = JSON.parse(readFileSync(LABELS, 'utf8'));
const captionById = existsSync(CAPTIONS) ? new Map(readLines(CAPTIONS).map((r) => [r.id, r.caption ?? ''])) : new Map();

const sum = (a) => a.reduce((x, y) => x + y, 0);
const avg = (a) => (a.length ? Math.round(sum(a) / a.length) : null);
const count = (a, f) => a.reduce((c, x) => ((c[f(x)] = (c[f(x)] ?? 0) + 1), c), {});
const flat = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');
const numTokens = (s) => (String(s).match(/\d[\d.,]*/g) ?? []).map((t) => t.replace(/\D/g, '')).filter(Boolean);
const KIND_MAP = { PRIZE: ['prize'], DISCOUNT: ['discount'], FREE: ['free'], BENEFIT: ['benefit', 'gift'], PERFORMERS: ['guest'] }; // same as ab-highlight-analyze.mjs
const MAX_TOKENS_DEFAULT = 8192;
const nonEmpty = (v) => Array.isArray(v) && v.length > 0;
const isOpenLabel = (L) => /ESCALATE/i.test(JSON.stringify(L ?? {}));

// ---- requests (one line per attempt)
const http200 = lines.filter((l) => l.http === 200);
const capOf = (l) => l.capHit === true || l.finish === 'MAX_TOKENS' || (l.outputTokens != null && l.outputTokens >= 0.99 * (l.maxOutputTokens ?? MAX_TOKENS_DEFAULT));
const requests = {
  calls: lines.length,
  models: [...new Set(lines.map((l) => l.model))],
  ok: lines.filter((l) => l.ok).length,
  failedCalls: lines.filter((l) => l.http !== 200).length,
  failedByHttp: count(lines.filter((l) => l.http !== 200), (l) => String(l.http ?? 'none')),
  parseFailures: http200.filter((l) => l.parseError != null || l.result == null).length,
  finishReasons: count(http200, (l) => String(l.finish ?? 'none')),
  outputCapHits: lines.filter(capOf).length,
  retriedAttempts: lines.filter((l) => (l.attempt ?? 1) > 1).length,
  tokensAvg: { prompt: avg(http200.filter((l) => l.promptTokens != null).map((l) => l.promptTokens)), output: avg(http200.filter((l) => l.outputTokens != null).map((l) => l.outputTokens)) },
  msAvg: avg(http200.map((l) => l.ms ?? 0)),
};

// ---- one final result per (id, run): the last ok line
const final = new Map();
for (const l of lines) if (l.ok && l.result) final.set(`${l.id}|${l.run}`, l);
const finalRuns = [...final.values()];
const unscored = finalRuns.filter((l) => l.finish !== 'STOP' || capOf(l));
const scored = finalRuns.filter((l) => l.finish === 'STOP' && !capOf(l));
const eventsOf = (l) => (l.result?.isEvent === false ? [] : Array.isArray(l.result?.events) ? l.result.events : []);
const stripEvidence = (e) => ({ ...e, prizes: (e.prizes ?? []).map(({ evidence, ...p }) => p), promos: (e.promos ?? []).map(({ evidence, ...p }) => p) });

let tp = 0, fp = 0, fn = 0, tn = 0, kindMismatch = 0, kindBoth = 0, kindAgree = 0, grounded = 0, verbatim = 0, composed = 0;
let evTotal = 0, evWithPerf = 0, schedRows = 0, schedRowsWithPerf = 0, zeroEventRuns = 0, notEventRuns = 0, multiEventRuns = 0, evidenceDiffs = 0, hitEventsWithEvidence = 0;
let guestRuns = 0, guestRunsWithPerf = 0, guestRunsComposedPerformers = 0, nonGuestRunsWithPerf = 0, openLabelRuns = 0, missingLabel = 0;
const bySource = {}, byRuleType = {}, evByType = {}, wrong = [], perId = new Map();
for (const r of scored) {
  const L = labels[r.id];
  if (!L) { missingLabel++; continue; }
  const caption = captionById.get(r.id) ?? null;
  const evs = eventsOf(r);
  if (r.result?.isEvent === false) notEventRuns++;
  if (evs.length === 0) zeroEventRuns++;
  if (evs.length > 1) multiEventRuns++;
  if (isOpenLabel(L)) openLabelRuns++;
  const comps = evs.map((e) => composeHighlight(e, caption == null ? undefined : { caption })).filter(Boolean);
  // the same composer on the same events with `evidence` removed from prizes and promos
  const stripped = evs.map((e) => composeHighlight(stripEvidence(e), caption == null ? undefined : { caption })).filter(Boolean);
  if (JSON.stringify(comps.map((h) => [h.text, h.kind])) !== JSON.stringify(stripped.map((h) => [h.text, h.kind]))) evidenceDiffs++;
  hitEventsWithEvidence += evs.filter((e) => [...(e.prizes ?? []), ...(e.promos ?? [])].some((p) => p && 'evidence' in p)).length;
  composed += comps.length;
  for (const e of evs) { const ty = ruleTypeOf(e.types); evByType[ty] = (evByType[ty] ?? 0) + 1; }
  for (const h of comps) {
    bySource[h.source] = (bySource[h.source] ?? 0) + 1; byRuleType[h.type] = (byRuleType[h.type] ?? 0) + 1;
    if (caption != null) {
      const capD = digitsOf(caption), capF = flat(caption);
      if (numTokens(h.text).every((t) => capD.includes(t))) grounded++;
      const valuePart = h.text.replace(/^(Total hadiah|Hadiah|Beasiswa|Doorprize|Diskon|Potongan|Gratis|Cashback|Paket|Termasuk|Penampil:)\s*/i, '');
      if (valuePart.split(/,\s*/).every((p) => capF.includes(flat(p.replace(/\s\+\d+$/, ''))))) verbatim++;
    }
    if (L.hk) { kindBoth++; if ((KIND_MAP[h.kind] ?? []).includes(L.hk)) kindAgree++; }
  }
  // speaker item 17: performers filled by the model
  evTotal += evs.length; evWithPerf += evs.filter((e) => (e.schedules ?? []).some((s) => nonEmpty(s.performers))).length;
  const rows = evs.flatMap((e) => e.schedules ?? []); schedRows += rows.length; schedRowsWithPerf += rows.filter((s) => nonEmpty(s.performers)).length;
  const anyPerf = evs.some((e) => (e.schedules ?? []).some((s) => nonEmpty(s.performers)));
  if (L.hk === 'guest') { guestRuns++; if (anyPerf) guestRunsWithPerf++; if (comps.some((h) => h.kind === 'PERFORMERS')) guestRunsComposedPerformers++; } else if (anyPerf) nonGuestRunsWithPerf++;
  // verdict
  const has = comps.length > 0, want = !!L.hl;
  let verdict;
  if (has && want) { tp++; const agrees = !L.hk || comps.some((h) => (KIND_MAP[h.kind] ?? []).includes(L.hk)); if (!agrees) { kindMismatch++; verdict = 'KIND_MISMATCH'; } else verdict = 'TP'; }
  else if (has) { fp++; verdict = 'FP'; } else if (want) { fn++; verdict = 'FN'; } else { tn++; verdict = 'TN'; }
  if (verdict !== 'TP' && verdict !== 'TN') wrong.push({ id: r.id, run: r.run, verdict, composedKind: comps.map((h) => h.kind).join('|') || '-', labelKind: L.hk ?? '-', events: evs.length });
  perId.set(r.id, [...(perId.get(r.id) ?? []), comps.map((h) => h.text).join('|')]);
}
const r3 = (x) => +x.toFixed(3);
const multi = [...perId.values()].filter((v) => v.length > 1);
const verdicts = { truePositive: tp - kindMismatch, kindMismatch, falsePositive: fp, falseNegative: fn, trueNegative: tn, scoredRuns: tp + fp + fn + tn };
const scoring = {
  definition: 'ab-highlight-analyze.mjs captions mode (findings 11.17), counted per run; kind not part of tp',
  precision: r3(tp / Math.max(1, tp + fp)), recall: r3(tp / Math.max(1, tp + fn)), tp, fp, fn, tn,
  strict: { note: 'a kind mismatch counts as a false positive and as a miss', precision: r3((tp - kindMismatch) / Math.max(1, tp - kindMismatch + fp + kindMismatch)), recall: r3((tp - kindMismatch) / Math.max(1, tp - kindMismatch + fn + kindMismatch)) },
  earlierFirstLookSet3: { precision: 0.86, recall: 0.85, note: 'findings 11.17, arm F-end with evidence, draft labels, 2 runs' },
  kindAgreesWithLabel: `${kindAgree}/${kindBoth}`,
  numbersGroundedInCaption: `${grounded}/${composed}`, valueVerbatimInCaption: `${verbatim}/${composed}`,
  identicalAcrossRuns: multi.length ? `${multi.filter((v) => new Set(v).size === 1).length}/${multi.length}` : 'n/a (one run)',
};

// ---- the composer's use of `evidence` (static read of compose-highlight.mjs)
const src = readFileSync(new URL('./compose-highlight.mjs', import.meta.url), 'utf8').split(/\r?\n/);
const evidenceLines = src.map((t, i) => [i + 1, t]).filter(([, t]) => /\.evidence|evidence\s*\?\?/.test(t) && !t.trim().startsWith('//')).map(([n]) => n);
const promoTextUses = src.map((t, i) => [i + 1, t]).filter(([, t]) => /promoText\(/.test(t) && !/^const promoText/.test(t.trim())).map(([n]) => n);
const composerEvidence = {
  linesReadingEvidence: evidenceLines, linesCallingPromoText: promoTextUses,
  readBy: 'promoText() only (it appends promo.evidence to value and conditions); used by realPromo (discount cue), priceStyle, the promo candidate (early-bird label) and priceHook. Prizes, performers, inclusions and isFree never read it.',
  rerunWithEvidenceStripped: { runsWhoseComposedHighlightsChanged: evidenceDiffs, prizesOrPromosCarryingEvidenceInStoredOutput: hitEventsWithEvidence, note: 'RC has no evidence field, so a difference of 0 is expected; the composer needs no evidence field' },
};

const summary = {
  notes: 'aggregates only: no captions, no composed text, no names, no post ids',
  generatedFrom: { runsFile: IN, labelsFile: LABELS },
  requests,
  finalRuns: { runsWithAnOkResult: finalRuns.length, captionsWithAnOkResult: new Set(finalRuns.map((l) => l.id)).size, captionsInLabels: Object.keys(labels).length, captionsWithNoOkResult: Object.keys(labels).filter((id) => !finalRuns.some((l) => l.id === id)).length, leftOutOfScoring: { count: unscored.length, reason: 'finish reason other than STOP or output cap hit' }, runsWithoutLabel: missingLabel },
  events: { captionRunsWithZeroEvents: zeroEventRuns, ofWhichIsEventFalse: notEventRuns, captionRunsWithMoreThanOneEvent: multiEventRuns, eventsTotal: evTotal, composedHighlights: composed, byRuleType: Object.fromEntries(Object.keys(evByType).sort().map((k) => [k, `${byRuleType[k] ?? 0}/${evByType[k]}`])), bySource },
  verdictsPerRun: verdicts,
  scoring,
  speakers: {
    eventsWithPerformers: `${evWithPerf}/${evTotal}`, scheduleRowsWithPerformers: `${schedRowsWithPerf}/${schedRows}`,
    labelsGuestTotal: Object.values(labels).filter((L) => L.hk === 'guest').length,
    guestLabelRuns: guestRuns, guestLabelRunsWithPerformersFilled: guestRunsWithPerf, guestLabelRunsComposedAsPerformers: guestRunsComposedPerformers,
    nonGuestLabelRunsWithPerformersFilled: nonGuestRunsWithPerf,
  },
  openLabelRuns,
  composerEvidence,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(summary, null, 1));

// ---- console (counts only)
console.log(`calls ${requests.calls} (ok ${requests.ok}, failed ${requests.failedCalls}, retried attempts ${requests.retriedAttempts}); parse failures ${requests.parseFailures}; output-cap hits ${requests.outputCapHits}; finish ${JSON.stringify(requests.finishReasons)}; model ${requests.models.join(',')}`);
console.log(`tokens avg in ${requests.tokensAvg.prompt} out ${requests.tokensAvg.output}; avg ${requests.msAvg} ms`);
console.log(`runs with a result ${finalRuns.length} (scored ${verdicts.scoredRuns}, left out ${unscored.length}); zero-event runs ${zeroEventRuns}; multi-event runs ${multiEventRuns}; open (ESCALATE) labels in scored runs ${openLabelRuns}`);
console.log(`verdicts per run: TP ${verdicts.truePositive}, FP ${fp}, FN ${fn}, TN ${tn}, kind mismatch ${kindMismatch}`);
console.log(`precision ${scoring.precision}, recall ${scoring.recall} (strict ${scoring.strict.precision}/${scoring.strict.recall}); earlier first look ${scoring.earlierFirstLookSet3.precision}/${scoring.earlierFirstLookSet3.recall}; kind agrees ${scoring.kindAgreesWithLabel}`);
console.log(`speakers: events with performers ${summary.speakers.eventsWithPerformers}; guest labels ${summary.speakers.labelsGuestTotal}, guest-label runs with performers filled ${guestRunsWithPerf}/${guestRuns}`);
console.log(`evidence: composer reads it only in promoText (lines ${evidenceLines.join(',')}); stripped re-run changed ${evidenceDiffs} runs`);
if (detail) for (const w of wrong) console.log(`${w.id}#${w.run} ${w.verdict} composed=${w.composedKind} label=${w.labelKind} events=${w.events}`);
console.log(`wrote ${OUT}`);
