import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { REPO_ROOT, type ReadAtRef } from './gate-baseline-variant.js';
import { GateRefusal, executeGateCommand, maskPostFolders, parseGateArgs, type GateArgs, type GateDeps } from './extraction-replay-gate-commands.js';
import { EXTRACTION_FINGERPRINTS } from '../ai-processor/extraction-fingerprints.js';
import type { CallGemini } from './extraction-eval-run.js';
import type { GateHistory, GateRecording } from '@festgrid/domain/extraction-eval';

// Offline end to end over the committed synthetic set (made-up captions, placeholder images, a recording of both arms). The numbers pinned
// here are calculated by hand from the cell table in the set's README. No call is made: `callGemini` is a stub or absent.
const FIXTURES = resolve(REPO_ROOT, 'apps/backend/scripts/fixtures/extraction-replay-gate-synthetic');
const fromWorkingTree: ReadAtRef = (_ref, repoPath) => readFileSync(resolve(REPO_ROOT, repoPath), 'utf8').replaceAll('\r\n', '\n');
const FROZEN_AT = new Date('2026-12-01T00:00:00Z'); // before the recordings (2026-12-02)

interface Env {
  root: string;
  set: string;
  out: string;
  history: string;
  lines: string[];
}

const withEnv = async (body: (env: Env) => Promise<void>, prepare?: (env: Env) => void): Promise<void> => {
  const root = mkdtempSync(join(tmpdir(), 'gate-cmd-'));
  const env: Env = { root, set: join(root, 'set'), out: join(root, 'out'), history: join(root, 'history.json'), lines: [] };
  try {
    cpSync(FIXTURES, env.set, { recursive: true, filter: (src) => !/recording-.*\.json$/.test(src) });
    prepare?.(env);
    await body(env);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const args = (env: Env, command: GateArgs['command'], over: string[] = []): GateArgs => parseGateArgs([command, '--set', env.set, '--out', env.out, '--history', env.history, ...over], {});
const deps = (env: Env, over: Partial<GateDeps> = {}): GateDeps => ({ log: (l) => env.lines.push(l), now: () => FROZEN_AT, readAtRef: fromWorkingTree, ...over });
const run = (env: Env, command: GateArgs['command'], over: string[] = [], d: Partial<GateDeps> = {}) => executeGateCommand(args(env, command, over), deps(env, d));

/** Puts a recording of the fixtures into the output folder, with the freeze id of the set as frozen now. */
function placeRecording(env: Env, name: 'mixed' | 'clean', change: (r: GateRecording) => void = () => undefined): GateRecording {
  const frozen = JSON.parse(readFileSync(join(env.set, 'frozen.json'), 'utf8')) as { freezeId: string };
  const recording = JSON.parse(readFileSync(join(FIXTURES, `recording-${name}.json`), 'utf8')) as GateRecording;
  recording.freezeId = frozen.freezeId;
  change(recording);
  mkdirSync(env.out, { recursive: true });
  writeFileSync(join(env.out, 'gate-recording.json'), JSON.stringify(recording));
  return recording;
}
const history = (env: Env): GateHistory => JSON.parse(readFileSync(env.history, 'utf8')) as GateHistory;
const priorRelease = (precision: number | null, over: object = {}) => ({
  version: 1,
  releases: [{ releaseId: 'old', freezeId: 'old-freeze', date: '2026-11-01', postCount: 60, runs: 6, verdict: 'PASS', model: 'm', promptHashB: 'x', postKeyHashes: ['not-these-posts'], composer: { shown: 50, correct: 43, precision }, ...over }],
});

test('freeze writes frozen.json, refuses a set already used by an earlier release, and refuses once a recording exists (AC 12, 13)', async () => {
  await withEnv(async (env) => {
    assert.equal((await run(env, 'freeze')).exitCode, 0);
    const frozen = JSON.parse(readFileSync(join(env.set, 'frozen.json'), 'utf8')) as { postCount: number; frozenAt: string; freezeId: string; posts: Record<string, string> };
    assert.equal(frozen.postCount, 3);
    assert.equal(frozen.frozenAt, FROZEN_AT.toISOString());
    assert.match(frozen.freezeId, /^[0-9a-f]{64}$/);
    assert.deepEqual(Object.keys(frozen.posts).sort(), ['synthetic-001', 'synthetic-002', 'synthetic-003']);
    // a second freeze is refused (a recording under another --out would not be seen here); --refreeze says it is meant
    assert.equal((await run(env, 'freeze')).exitCode, 1);
    assert.match(env.lines.join('\n'), /already exists: freezing again is refused/);
    assert.equal((await run(env, 'freeze', ['--refreeze'])).exitCode, 0);
    placeRecording(env, 'clean');
    const refused = await run(env, 'freeze');
    assert.equal(refused.exitCode, 1);
    assert.match(env.lines.join('\n'), /labels cannot change after a recording exists/);
  });
  await withEnv(async (env) => {
    // a history in which two of the three posts were already used: the message gives the count, never the posts
    assert.equal((await run(env, 'freeze')).exitCode, 0);
    assert.equal((await run(env, 'score')).exitCode, 1); // no recording yet
    placeRecording(env, 'clean');
    await run(env, 'release', ['--record']); // appends this very set
    const used = history(env);
    assert.equal(used.releases.length, 1);
    rmSync(join(env.out, 'gate-recording.json'));
    rmSync(join(env.set, 'frozen.json'));
    env.lines.length = 0;
    assert.equal((await run(env, 'freeze')).exitCode, 1);
    assert.match(env.lines.join('\n'), /3 of 3 posts of this set were used by an earlier release/);
    assert.ok(!env.lines.join('\n').includes('synthetic-00'));
  });
});

test('every path of the gate must be outside the checkout (AC 11)', async () => {
  await withEnv(async (env) => {
    const inside = join(REPO_ROOT, 'apps', 'backend', 'gate-set-must-not-exist');
    for (const flag of [['--set', inside], ['--out', join(REPO_ROOT, 'out')], ['--history', join(REPO_ROOT, 'history.json')]]) {
      const base = ['freeze', '--set', env.set, '--out', env.out, '--history', env.history];
      const at = base.indexOf(flag[0]!);
      base[at + 1] = flag[1]!;
      env.lines.length = 0;
      const outcome = await executeGateCommand(parseGateArgs(base, {}), deps(env));
      assert.equal(outcome.exitCode, 1);
      assert.match(env.lines.join('\n'), /must be outside the git checkout/);
    }
    assert.ok(!existsSync(inside));
  });
});

test('score over the mixed recording pins the hand-calculated numbers and fails on every gated criterion it breaks (AC 14, 15, 16, 23)', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'mixed');
    const outcome = await run(env, 'score');
    assert.equal(outcome.exitCode, 2, env.lines.join('\n'));
    const report = JSON.parse(readFileSync(join(env.out, 'gate-report.json'), 'utf8')) as {
      verdict: { verdict: string; failures: string[] };
      score: { posts: Array<{ A: { lost: number; invalid: number }; B: { lost: number; capped: number; rejected: number } }>; pooled: { A: { lost: number }; B: { lost: number; capped: number; rejected: number } } };
      composer: { A: { shown: number; correctShown: number; labelled: number }; B: { shown: number; correctShown: number } };
      items: { B: { ticketPrices: Array<{ missed: number }>; tiers: Array<{ extra: number; eventsWithError: number }> } };
      requests: { total: number };
    };
    // lost runs per post, A then B: post 1: 0, 1 (one MAX_TOKENS); post 2: 1 (one run with one event), 2 (a one-schedule run and a rejection); post 3: 1 (invalid text), 0
    assert.deepEqual(report.score.posts.map((p) => [p.A.lost, p.B.lost]), [[0, 1], [1, 2], [1, 0]]);
    assert.deepEqual([report.score.pooled.A.lost, report.score.pooled.B.lost, report.score.pooled.B.capped, report.score.pooled.B.rejected, report.score.posts[2]!.A.invalid], [2, 3, 1, 1, 1]);
    // composer, run 1 of each arm: A shows 3 cards, all correct; B shows 4 (one wrong prize, one card on a "none" label), 2 correct
    assert.deepEqual(report.composer.A, { labelled: 3, shown: 3, correctShown: 3 });
    assert.deepEqual(report.composer.B, { labelled: 3, shown: 4, correctShown: 2 });
    assert.deepEqual([report.items.B.ticketPrices.reduce((n, p) => n + p.missed, 0), report.items.B.tiers[1]!.extra, report.items.B.tiers[1]!.eventsWithError], [1, 1, 1]);
    assert.equal(report.requests.total, 44);
    assert.equal(report.verdict.failures.length, 4);
    const markdown = readFileSync(join(env.out, 'gate-report.md'), 'utf8');
    assert.match(markdown, /\*\*Verdict: FAIL\*\* \(exit code 2\)/);
    assert.match(markdown, /\| B \| 4 \| 2 \| 50\.0% \(15\.0% to 85\.0%\) \| 66\.7% of 3 \|/);
    assert.match(markdown, /\| A \| 3 \| 3 \| 100\.0% /);
  });
});

test('the clean recording passes (the composer sets the baseline), and the composer criterion then follows the previous release (AC 16, 17)', async () => {
  const cases: Array<[number | null, number, string]> = [
    [null, 0, 'baseline set'],
    [0.4, 0, 'pass'],
    [0.8, 3, 'below, within noise'], // 0.5 against 0.8: 0.8 lies inside 15.0% to 85.0%
    [0.86, 2, 'fail'], // 0.86 is above the interval's upper bound (the POC's 0.86 hand reading)
  ];
  for (const [previous, exitCode, state] of cases) {
    await withEnv(async (env) => {
      if (previous !== null) writeFileSync(env.history, JSON.stringify(priorRelease(previous)));
      await run(env, 'freeze');
      placeRecording(env, 'clean');
      const outcome = await run(env, 'score');
      assert.equal(outcome.exitCode, exitCode, `${previous}: ${env.lines.join('\n').slice(0, 300)}`);
      assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), new RegExp(`Criterion: ${state.replace(/[()]/g, '\\$&')} `));
    });
  }
});

test('INCOMPLETE, REHEARSAL and STOP AND ASK (labels not frozen, edited after the freeze, a stale post, a fingerprint difference)', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'clean', (r) => {
      r.cells = r.cells.filter((c) => !(c.postId === 'synthetic-001' && c.arm === 'B' && c.runIndex === 3));
    });
    assert.equal((await run(env, 'score')).exitCode, 4, 'a missing cell is unavailable: incomplete');
    placeRecording(env, 'clean', (r) => {
      r.rehearsal = true;
    });
    assert.equal((await run(env, 'score')).exitCode, 0);
    assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), /REHEARSAL, not a gate/);
    placeRecording(env, 'clean', (r) => {
      r.secondCallProblems = ['tier call: system text differs'];
    });
    assert.equal((await run(env, 'score')).exitCode, 5);
    placeRecording(env, 'clean');
    // a label edited after the freeze
    const gateFile = join(env.set, 'synthetic-003', 'gate.json');
    writeFileSync(gateFile, readFileSync(gateFile, 'utf8').replace('"FREE"', '"FREE", "PROMO"'));
    assert.equal((await run(env, 'score')).exitCode, 5);
    assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), /1 post label file\(s\) changed after the freeze/);
  });
  await withEnv(async (env) => {
    // never frozen
    mkdirSync(env.out, { recursive: true });
    const recording = JSON.parse(readFileSync(join(FIXTURES, 'recording-clean.json'), 'utf8')) as GateRecording;
    writeFileSync(join(env.out, 'gate-recording.json'), JSON.stringify(recording));
    assert.equal((await run(env, 'score')).exitCode, 5);
    assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), /the labels are not frozen/);
  });
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'clean');
    // a stale post: another release already used these posts
    await run(env, 'release', ['--record']);
    const first = history(env);
    writeFileSync(env.history, JSON.stringify({ version: 1, releases: [{ ...first.releases[0]!, freezeId: 'another-freeze' }] }));
    assert.equal((await run(env, 'score')).exitCode, 5);
    assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), /3 of 3 posts of this set were used by an earlier release/);
  });
});

test('score refuses a recording older than the freeze, and one made against another freeze', async () => {
  await withEnv(async (env) => {
    // frozen after the recording was made (2026-12-02): the labels were not written first
    const later = (): Date => new Date('2026-12-05T00:00:00Z');
    assert.equal((await executeGateCommand(args(env, 'freeze'), deps(env, { now: later }))).exitCode, 0);
    placeRecording(env, 'clean');
    env.lines.length = 0;
    assert.equal((await run(env, 'score')).exitCode, 1);
    assert.match(env.lines.join('\n'), /older than the freeze/);
    placeRecording(env, 'clean', (r) => {
      r.freezeId = 'another';
    });
    // placeRecording overwrote the id with the real one; write the other id by hand
    const file = join(env.out, 'gate-recording.json');
    const recording = JSON.parse(readFileSync(file, 'utf8')) as GateRecording;
    writeFileSync(file, JSON.stringify({ ...recording, freezeId: 'another' }));
    env.lines.length = 0;
    assert.equal((await run(env, 'score')).exitCode, 1);
    assert.match(env.lines.join('\n'), /another frozen set/);
  });
});

test('release prints the fingerprint and the gate reference for Story 11.27 only for a PASS, and edits no repository file (AC 19)', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'clean');
    env.lines.length = 0;
    const outcome = await run(env, 'release');
    assert.equal(outcome.exitCode, 0);
    const text = env.lines.join('\n');
    // arm B is the working-tree production variant here, so the printed fingerprint is the recorded one: the ratchet's conventions are kept
    const main = EXTRACTION_FINGERPRINTS.main;
    assert.ok(text.includes(`main: { system: '${main.system}', schema: '${main.schema}' },`), text.slice(-900));
    assert.ok(text.includes(`${main.system}+${main.schema}`));
    assert.match(text, /export const EXTRACTION_FINGERPRINT_GATE_REFERENCE =\n {2}'main production: Story 11\.2 replay gate 2026-12-01, 6 runs of 3 posts, verdict PASS;/);
    assert.ok(!existsSync(env.history), 'without --record the history is not written');
  });
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'mixed');
    env.lines.length = 0;
    assert.equal((await run(env, 'release')).exitCode, 2);
    assert.match(env.lines.join('\n'), /no release output: the verdict is FAIL/);
    assert.ok(!env.lines.join('\n').includes('EXTRACTION_FINGERPRINT_GATE_REFERENCE'));
  });
});

test('release with an OWNER DECISION needs --owner-accepted; a rehearsal can never produce release output or append to the history (AC 18)', async () => {
  await withEnv(async (env) => {
    writeFileSync(env.history, JSON.stringify(priorRelease(0.8)));
    await run(env, 'freeze');
    placeRecording(env, 'clean');
    env.lines.length = 0;
    assert.equal((await run(env, 'release')).exitCode, 3);
    assert.match(env.lines.join('\n'), /the owner accepts it with --owner-accepted/);
    assert.ok(!env.lines.join('\n').includes('EXTRACTION_FINGERPRINT_GATE_REFERENCE ='));
    env.lines.length = 0;
    assert.equal((await run(env, 'release', ['--owner-accepted', 'noise on a small set', '--record'])).exitCode, 0);
    assert.match(env.lines.join('\n'), /verdict OWNER DECISION \(owner accepted\)/);
    const releases = history(env).releases;
    assert.equal(releases.length, 2);
    assert.equal(releases[1]!.verdict, 'OWNER DECISION (accepted)');
    assert.deepEqual(releases[1]!.composer, { shown: 4, correct: 2, precision: 0.5 });
    assert.equal(releases[1]!.postKeyHashes.length, 3);
    assert.ok(!JSON.stringify(releases[1]).includes('synthetic-00'), 'the history holds counts and hashes, never an id or a caption');
  });
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'clean', (r) => {
      r.rehearsal = true;
    });
    env.lines.length = 0;
    assert.equal((await run(env, 'release')).exitCode, 1);
    assert.match(env.lines.join('\n'), /a rehearsal is not a gate/);
    assert.throws(() => parseGateArgs(['release', '--set', env.set, '--record', '--rehearsal'], {}), /a rehearsal never appends/);
    assert.ok(!existsSync(env.history));
  });
});

test('no public output and no log line holds a post id, a caption, a name, an account or a URL (canary, AC 22)', async () => {
  await withEnv(
    async (env) => {
      await run(env, 'freeze');
      const recording = JSON.parse(readFileSync(join(FIXTURES, 'recording-mixed.json'), 'utf8').replaceAll('synthetic-00', 'CANARY-ID-').replaceAll('Event Alpha', 'Event CANARY-NAME')) as GateRecording;
      const frozen = JSON.parse(readFileSync(join(env.set, 'frozen.json'), 'utf8')) as { freezeId: string };
      recording.freezeId = frozen.freezeId;
      mkdirSync(env.out, { recursive: true });
      writeFileSync(join(env.out, 'gate-recording.json'), JSON.stringify(recording));
      env.lines.length = 0;
      await run(env, 'score');
      await run(env, 'release');
      const secrets = ['CANARY-ID-', 'CANARY-CAPTION', 'CANARY-NAME', 'canary_account', 'CANARY-URL'];
      const publicText = [readFileSync(join(env.out, 'gate-report.md'), 'utf8'), readFileSync(join(env.out, 'gate-report.json'), 'utf8'), env.lines.filter((l) => !l.startsWith('public report:')).join('\n')].join('\n');
      for (const secret of secrets) assert.ok(!publicText.includes(secret), `public output holds ${secret}`);
      const privateText = readFileSync(join(env.out, 'gate-report-private.md'), 'utf8');
      assert.ok(privateText.includes('CANARY-ID-1') && privateText.includes('https://example.invalid/CANARY-URL/1'), 'the private report names the post and the URL');
    },
    (env) => {
      // plant the canaries in the set itself: the caption, an event name, the post id (folder and label), an account and the URL
      for (const n of ['1', '2', '3']) {
        const from = join(env.set, `synthetic-00${n}`);
        const to = join(env.set, `CANARY-ID-${n}`);
        cpSync(from, to, { recursive: true });
        rmSync(from, { recursive: true });
        const edit = (file: string, change: (text: string) => string): void => writeFileSync(file, change(readFileSync(file, 'utf8')));
        edit(join(to, 'label.json'), (t) => t.replace(`synthetic-00${n}`, `CANARY-ID-${n}`).replace('"caption": "', '"caption": "CANARY-CAPTION ').replace('Event Alpha', 'Event CANARY-NAME').replace('"images"', '"ownerUsername": "canary_account", "images"'));
        edit(join(to, 'gate.json'), (t) => t.replace(`example.invalid/synthetic/${n}`, `example.invalid/CANARY-URL/${n}`));
      }
    }
  );
});

test('plan prints the ceiling, the pre-flight and the second-call check with no key; identical arms are refused unless --allow-identical-arms (AC 3, 4, 7)', async () => {
  await withEnv(async (env) => {
    env.lines.length = 0;
    const refused = await run(env, 'plan');
    assert.equal(refused.exitCode, 1);
    assert.match(env.lines.join('\n'), /48 request\(s\)/);
    assert.match(env.lines.join('\n'), /nothing to compare/);
    env.lines.length = 0;
    const control = await run(env, 'plan', ['--allow-identical-arms']);
    assert.equal(control.exitCode, 0, env.lines.join('\n'));
    const text = env.lines.join('\n');
    assert.match(text, /36 main call\(s\) \+ at most 12 second-call request\(s\) = a ceiling of 48/);
    assert.match(text, /requests already recorded: 0/);
    assert.match(text, /identical: an A\/A control run/);
    assert.match(text, /size not proven by a live call/);
    assert.match(text, /second and tier calls match the record/);
  });
});

test('arm A that is not the last gate stops the run before any call, with both values printed (AC 2)', async () => {
  await withEnv(async (env) => {
    const drifted: ReadAtRef = (ref, path) => (path.endsWith('instruction-default.txt') || path.endsWith('instruction-L2.txt') ? fromWorkingTree(ref, path).replace('Strictly adhere', 'Strictly Adhere') : fromWorkingTree(ref, path));
    env.lines.length = 0;
    const outcome = await run(env, 'plan', ['--allow-identical-arms'], { readAtRef: drifted });
    assert.equal(outcome.exitCode, 5);
    assert.match(env.lines.join('\n'), /STOP AND ASK: arm A is not the last passed gate's prompt \(the fixtures at origin\/master hash to [0-9a-f]{16}\+[0-9a-f]{16}, extraction-fingerprints\.ts records [0-9a-f]{16}\+[0-9a-f]{16}\); nothing was called/);
  });
  await withEnv(async (env) => {
    env.lines.length = 0;
    assert.equal((await run(env, 'plan', ['--baseline-ref', 'no-such-ref-for-the-gate'], { readAtRef: undefined })).exitCode, 1);
    assert.match(env.lines.join('\n'), /cannot read .* at git ref no-such-ref-for-the-gate/);
  });
});

test('run refuses without a freeze, a key, --max-requests, six runs, or a recording to resume; with them it records a rehearsal that scores as "not a gate"', async () => {
  const stub: CallGemini = async (_key, request) => {
    const text = JSON.stringify(request.contents);
    const post = text.includes('caption one') ? 1 : text.includes('caption two') ? 2 : 3;
    const names = ['Event Alpha', 'Event Beta', 'Event Delta'];
    const events = [{ eventName: names[post - 1], types: ['OTHER'], categories: ['OTHER'], schedules: [{ isMainSchedule: true, eventStartDate: '2026-12-10' }], confidenceScore: 0.9 }];
    const isMain = !String(request.systemInstruction).includes('JSON') && String(request.systemInstruction).includes('event information extraction');
    return { text: isMain ? JSON.stringify({ isEvent: true, groupingReason: 'single-event', events }) : '{}', finishReason: 'STOP' };
  };
  await withEnv(async (env) => {
    const attempt = async (over: string[], d: Partial<GateDeps>): Promise<string> => {
      env.lines.length = 0;
      const outcome = await run(env, 'run', over, d);
      assert.equal(outcome.exitCode, 1, env.lines.join('\n'));
      return env.lines.join('\n');
    };
    assert.match(await attempt(['--max-requests', '5', '--allow-identical-arms'], { apiKey: 'k', callGemini: stub }), /labels are not frozen/);
    await run(env, 'freeze');
    assert.match(await attempt(['--max-requests', '5', '--allow-identical-arms'], { callGemini: stub }), /no Gemini key/);
    assert.match(await attempt(['--allow-identical-arms'], { apiKey: 'k', callGemini: stub }), /--max-requests is required/);
    assert.match(await attempt(['--max-requests', '5', '--allow-identical-arms', '--resume'], { apiKey: 'k', callGemini: stub }), /there is no recording to continue/);
    assert.throws(() => args(env, 'run', ['--runs', '5', '--max-requests', '5']), /below the 6 a gate needs/);

    env.lines.length = 0;
    const done = await run(env, 'run', ['--rehearsal', '--runs', '1', '--max-requests', '100', '--allow-identical-arms', '--interval-ms', '0'], { apiKey: 'k', callGemini: stub, sleep: async () => undefined });
    assert.equal(done.exitCode, 0, env.lines.join('\n'));
    const recording = JSON.parse(readFileSync(join(env.out, 'gate-recording.json'), 'utf8')) as GateRecording;
    assert.equal(recording.rehearsal, true);
    assert.equal(recording.cells.length, 6);
    assert.match(recording.sizeLine ?? '', /size not proven by a live call/);
    assert.deepEqual(recording.secondCallProblems, []);
    assert.match(env.lines.join('\n'), /REHEARSAL, not a gate/);
    // a second run into the same folder needs --resume
    assert.match(await attempt(['--rehearsal', '--runs', '1', '--max-requests', '5', '--allow-identical-arms'], { apiKey: 'k', callGemini: stub }), /a recording exists: --resume continues it/);
    env.lines.length = 0;
    assert.equal((await run(env, 'score')).exitCode, 0);
    assert.match(readFileSync(join(env.out, 'gate-report.md'), 'utf8'), /REHEARSAL, not a gate/);
  });
});

test('a run stopped by its request budget exits 4 and says --resume continues it', async () => {
  const stub: CallGemini = async () => ({ text: '{}', finishReason: 'STOP' });
  await withEnv(async (env) => {
    await run(env, 'freeze');
    env.lines.length = 0;
    const outcome = await run(env, 'run', ['--rehearsal', '--runs', '1', '--max-requests', '2', '--allow-identical-arms', '--interval-ms', '0'], { apiKey: 'k', callGemini: stub, sleep: async () => undefined });
    assert.equal(outcome.exitCode, 4);
    assert.match(env.lines.join('\n'), /stopped by the --max-requests budget; the recording is kept: --resume continues it/);
  });
});

test('--no-model records the memory peaks with no key and no call, and memory-compare reports the ratio of two recordings (AC 20)', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    const make = async (label: string, out: string): Promise<string> => {
      const a = parseGateArgs(['run', '--set', env.set, '--out', out, '--no-model', '--repeats', '1', '--memory-label', label, '--allow-identical-arms'], {});
      const outcome = await executeGateCommand(a, deps(env));
      assert.equal(outcome.exitCode, 0, env.lines.join('\n'));
      return join(out, 'memory-recording.json');
    };
    const without = await make('without decoder', join(env.root, 'out-without'));
    const withFile = await make('with decoder', join(env.root, 'out-with'));
    const recording = JSON.parse(readFileSync(without, 'utf8')) as GateRecording;
    assert.equal(recording.memory!.mode, 'no-model');
    assert.equal(recording.memory!.posts.length, 3);
    assert.equal(recording.cells.length, 0);
    env.lines.length = 0;
    const compare = await executeGateCommand(parseGateArgs(['memory-compare', '--without', without, '--with', withFile, '--max-ratio', '100'], {}), deps(env));
    assert.equal(compare.exitCode, 0);
    assert.match(env.lines.join('\n'), /ratio \d\.\d{3} against the limit 100\.00: within the limit/);
    // one recording made over the limit: the same peaks multiplied
    const bigger = JSON.parse(readFileSync(withFile, 'utf8')) as GateRecording;
    for (const p of bigger.memory!.posts) p.buildRssBytes *= 1000;
    writeFileSync(withFile, JSON.stringify(bigger));
    assert.equal((await executeGateCommand(parseGateArgs(['memory-compare', '--without', without, '--with', withFile], {}), deps(env))).exitCode, 2);
    // a recording without samples
    placeRecording(env, 'clean');
    env.lines.length = 0;
    assert.equal((await executeGateCommand(parseGateArgs(['memory-compare', '--without', join(env.out, 'gate-recording.json'), '--with', withFile], {}), deps(env))).exitCode, 1);
    assert.match(env.lines.join('\n'), /no memory samples/);
    assert.equal(readdirSync(env.root).includes('out-with'), true);
  });
});

test('argument errors say what to pass', () => {
  const refuses = (argv: string[], pattern: RegExp): void => assert.throws(() => parseGateArgs(argv, {}), (err: Error) => err instanceof GateRefusal && pattern.test(err.message));
  refuses([], /usage: run-extraction-replay-gate/);
  refuses(['nonsense', '--set', 'x'], /usage:/);
  refuses(['run', 'extra', '--set', 'x'], /usage:/);
  refuses(['run'], /--set <gate set folder> is required for run/);
  refuses(['memory-compare', '--without', 'a'], /needs --without <recording> and --with <recording>/);
  refuses(['run', '--set', 'x', '--bogus'], /Unknown option/);
  refuses(['run', '--set', 'x', '--stage-writes', 'maybe'], /--stage-writes must be on or off/);
  refuses(['run', '--set', 'x', '--runs', 'six'], /--runs must be a whole number of at least 1/);
  refuses(['run', '--set', 'x', '--max-requests', '0'], /--max-requests must be a whole number of at least 1/);
  refuses(['run', '--set', 'x', '--per-post-slack', '-1'], /--per-post-slack/);
  refuses(['memory-compare', '--without', 'a', '--with', 'b', '--max-ratio', '0.5'], /--max-ratio/);
  refuses(['run', '--set', 'x', '--interval-ms', 'fast'], /--interval-ms/);
  const ok = parseGateArgs(['run', '--set', 'x', '--runs', '8', '--max-requests', '900', '--stage-writes', 'off', '--per-post-slack', '1', '--candidate-module', 'c.ts', '--memory-label', 'm', '--owner-accepted', 'because', '--baseline-ref', 'main'], { EXTRACTION_EVAL_MIN_INTERVAL_MS: '1200' });
  assert.deepEqual([ok.runs, ok.maxRequests, ok.stageWrites, ok.perPostSlack, ok.intervalMs, ok.baselineRef, ok.memoryLabel, ok.ownerAccepted], [8, 900, 'off', 1, 1200, 'main', 'm', 'because']);
  assert.equal(parseGateArgs(['plan', '--set', 'x'], {}).baselineRef, 'origin/master');
  assert.equal(parseGateArgs(['plan', '--set', 'x'], {}).runs, 6);
  assert.equal(parseGateArgs(['run', '--set', 'x', '--rehearsal', '--runs', '2'], {}).rehearsal, true);
});

test('review of Story 11.2: score and release refuse other arms, identical arms and a blank number; a memory run needs a label and its own file', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    // the arms now are not the arms of the recording (a candidate edited after the run, or another maxOutputTokens)
    placeRecording(env, 'clean', (r) => {
      r.armFingerprint = { hashA: 'aaaa', hashB: 'bbbb', maxOutputTokensA: 1, maxOutputTokensB: 2 };
    });
    env.lines.length = 0;
    assert.equal((await run(env, 'score')).exitCode, 1);
    assert.match(env.lines.join('\n'), /not the ones this recording was made with/);
    assert.equal((await run(env, 'release')).exitCode, 1);
    // an A/A control never produces release output
    placeRecording(env, 'clean', (r) => {
      r.promptHashB = r.promptHashA;
    });
    env.lines.length = 0;
    assert.equal((await run(env, 'release')).exitCode, 1);
    assert.match(env.lines.join('\n'), /A\/A noise control/);
    // --record without --history is refused before anything is printed
    placeRecording(env, 'clean');
    env.lines.length = 0;
    const noHistory = parseGateArgs(['release', '--record', '--set', env.set, '--out', env.out], {});
    assert.equal((await executeGateCommand(noHistory, deps(env))).exitCode, 1);
    assert.doesNotMatch(env.lines.join('\n'), /Story 11.27 pastes/);
    // the same release is recorded once
    await run(env, 'release', ['--record']);
    await run(env, 'release', ['--record']);
    assert.equal(history(env).releases.length, 1);
    assert.match(env.lines.join('\n'), /already in the history/);
    // a memory run needs a label; a blank number is refused, not read as 0
    const memory = parseGateArgs(['run', '--set', env.set, '--out', env.out, '--no-model'], {});
    env.lines.length = 0;
    assert.equal((await executeGateCommand(memory, deps(env))).exitCode, 1);
    assert.match(env.lines.join('\n'), /--memory-label/);
  });
  assert.throws(() => parseGateArgs(['plan', '--set', 'x', '--interval-ms', ' '], {}), /blank/);
  assert.throws(() => parseGateArgs(['plan', '--set', 'x'], { EXTRACTION_EVAL_MIN_INTERVAL_MS: ' ' }), /blank/);
});

test('review of Story 11.2: freeze again needs --refreeze; a recording of no cells is not scored; post folders are masked in a message', async () => {
  await withEnv(async (env) => {
    await run(env, 'freeze');
    placeRecording(env, 'clean', (r) => {
      r.cells = [];
    });
    env.lines.length = 0;
    assert.equal((await run(env, 'score')).exitCode, 1);
    assert.match(env.lines.join('\n'), /holds no replay cells/);
  });
  const set = join(tmpdir(), 'some-set');
  assert.equal(maskPostFolders(`${join(set, 'post-id-123', 'gate.json')}: missing`, set), `<set>/<post>${sep}gate.json: missing`);
  assert.equal(maskPostFolders('nothing to mask', set), 'nothing to mask');
  assert.equal(maskPostFolders('unchanged', undefined), 'unchanged');
});
