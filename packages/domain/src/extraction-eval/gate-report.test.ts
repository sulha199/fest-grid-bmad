import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPrivateReport,
  buildPublicReport,
  comparePeakMemory,
  decideVerdict,
  scoreGate,
  type ArmItems,
  type GateReportInput,
  type MemoryRecording,
} from './index.js';

// Fictional data only. The canary strings stand for a post id, a URL and a caption: the public report never receives them.
const CANARY_ID = 'CANARY-POST-ID-7731';
const CANARY_URL = 'https://example.invalid/CANARY-URL-7731';

const items = (over: Partial<ArmItems> = {}): ArmItems => ({
  ticketPrices: [{ labelled: 2, missed: 0 }],
  tiers: [{ labelledEvents: 1, eventsWithError: 0, missing: 0, extra: 0 }],
  firstLookEvents: 4,
  withCoreEventName: 3,
  withActivityType: 2,
  performersVarying: 1,
  prizeKindsVarying: 0,
  ...over,
});

const memory = (peak: number): MemoryRecording => ({ label: 'm', node: 'v24', platform: 'win32', mode: 'no-model', repeats: 2, posts: [{ postId: 'x', buildRssBytes: peak, buildHeapBytes: 1, callRssBytes: 1, callHeapBytes: 1 }] });

function input(over: Partial<GateReportInput> = {}): GateReportInput {
  const score = scoreGate([{ label: { postId: CANARY_ID, caption: 'c', images: [], publishedAt: '2026-12-01T00:00:00Z', events: [] }, cells: [{ arm: 'A', runIndex: 0, outcome: 'answered', events: [] }, { arm: 'B', runIndex: 0, outcome: 'answered', events: [] }] }], 1);
  return {
    rehearsal: false,
    verdict: decideVerdict({ rehearsal: false, runs: 6, stopReasons: [], score, composer: 'baseline set' }),
    model: 'test-model',
    armAId: 'baseline@origin/master',
    armBId: 'production',
    promptHashA: 'aaaaaaaaaaaa',
    promptHashB: 'bbbbbbbbbbbb',
    sizeLine: 'variant production: schema 1 enum values, size not proven by a live call',
    stageWrites: 'on',
    identicalArms: false,
    score,
    composer: { A: { labelled: 4, shown: 4, correctShown: 3 }, B: { labelled: 4, shown: 5, correctShown: 4 } },
    composerState: 'baseline set',
    previousPrecision: null,
    requests: { total: 30, perDay: { '2026-12-03': 10, '2026-12-02': 20 } },
    items: { A: items(), B: items() },
    memory: null,
    secondCallProblems: [],
    ...over,
  };
}

test('the public report holds counts, numbers #1..#n and the verdict, and never an id or a URL', () => {
  const report = buildPublicReport(input());
  assert.match(report.markdown, /\*\*Verdict: PASS\*\* \(exit code 0\)/);
  assert.match(report.markdown, /\| #1 \|/);
  assert.match(report.markdown, /Arm A: baseline@origin\/master, prompt hash aaaaaaaaaaaa/);
  assert.match(report.markdown, /\| B \| 5 \| 4 \| 80\.0% \(/);
  assert.match(report.markdown, /Validation: arm A answers are validated with the working-tree schema, a superset of the released one/);
  assert.match(report.markdown, /Per Pacific day: 2026-12-02 20, 2026-12-03 10/);
  assert.match(report.markdown, /No image ticket price missed by arm B/);
  assert.match(report.markdown, /No memory pair in this report/);
  const everything = report.markdown + JSON.stringify(report.json);
  assert.ok(!everything.includes(CANARY_ID));
  assert.ok(!everything.includes(CANARY_URL));
  assert.equal((report.json as { kind: string }).kind, 'extraction-replay-gate-report');
});

test('a rehearsal is stamped, identical arms and a non-default slack are said, failures and fingerprint problems are listed', () => {
  const rehearsalScore = scoreGate(
    [{ label: { postId: 'p', caption: 'c', images: [], publishedAt: '2026-12-01T00:00:00Z', events: [{ eventName: 'E', schedules: [{ eventStartDate: '2026-12-10' }] }] }, cells: [{ arm: 'A', runIndex: 0, outcome: 'answered', events: [{ eventName: 'E', schedules: [{ eventStartDate: '2026-12-10' }] }] }, { arm: 'B', runIndex: 0, outcome: 'capped' }, { arm: 'B', runIndex: 1, outcome: 'capped' }] }],
    2
  );
  const report = buildPublicReport(
    input({
      rehearsal: true,
      identicalArms: true,
      score: rehearsalScore,
      sizeLine: null,
      verdict: decideVerdict({ rehearsal: true, runs: 2, stopReasons: ['arm A is not the last gate'], score: rehearsalScore, composer: 'fail' }),
      secondCallProblems: ['tier call: system text differs'],
      previousPrecision: 0.86,
      composerState: 'fail',
    })
  );
  assert.match(report.markdown, /REHEARSAL, not a gate/);
  assert.match(report.markdown, /identical arms: an A\/A control run/);
  assert.match(report.markdown, /per-post slack: 0/);
  assert.match(report.markdown, /worse/);
  const slackReport = buildPublicReport(input({ score: scoreGate([], 2, 1) })).markdown;
  assert.match(slackReport, /per-post slack: 1 \(not the A4 default of 0\)/);
  assert.match(report.markdown, /Schema size: not measured/);
  assert.match(report.markdown, /- Failed: first-look composer precision/);
  assert.match(report.markdown, /- Reason: arm A is not the last gate/);
  assert.match(report.markdown, /- Second-call fingerprint: tier call: system text differs/);
  assert.match(report.markdown, /previous release precision 86\.0%/);
});

test('the reported items: one missed price is watched, two trigger IDEA-261124-ofm, the memory pair is stated', () => {
  const one = buildPublicReport(input({ items: { A: items(), B: items({ ticketPrices: [{ labelled: 2, missed: 1 }] }) } })).markdown;
  assert.match(one, /1 image ticket price missed by arm B: reported and watched/);
  const two = buildPublicReport(input({ items: { A: items(), B: items({ ticketPrices: [{ labelled: 2, missed: 1 }, { labelled: 1, missed: 1 }] }) } })).markdown;
  assert.match(two, /2 image ticket prices missed by arm B: two or more trigger IDEA-261124-ofm/);
  const within = buildPublicReport(input({ memory: comparePeakMemory(memory(100), memory(105)) })).markdown;
  assert.match(within, /Ratio 1\.050 against the limit 1\.10: within the limit/);
  const over = buildPublicReport(input({ memory: comparePeakMemory(memory(100), memory(120)) })).markdown;
  assert.match(over, /OVER the limit/);
  assert.match(two, /Posts whose performers differ between runs: arm A 1, arm B 1/);
});

test('the private report adds the post id and URL beside each index', () => {
  const text = buildPrivateReport(input(), [{ postId: CANARY_ID, postUrl: CANARY_URL }]);
  assert.ok(text.includes(`| #1 | ${CANARY_ID} | ${CANARY_URL} |`));
  assert.match(text, /#1 CANARY-POST-ID-7731/);
  assert.match(text, /PRIVATE/);
  assert.match(buildPrivateReport(input(), [{ postId: 'p' }]), /\(no URL written\)/);
});

test('a cut-off shared main answer is said in the report, and only when there is one', () => {
  const line = /Cut off \(MAX_TOKENS\) on the shared main answer: 2 run\(s\)/;
  const base = scoreGate([], 1);
  assert.match(buildPublicReport(input({ score: { ...base, sharedMainCaps: 2 } })).markdown, line);
  assert.doesNotMatch(buildPublicReport(input({ score: base })).markdown, /shared main answer/);
});
